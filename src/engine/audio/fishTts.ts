export interface FishTtsSettings { enabled:boolean; key:string; model:string; voiceId:string }
export const FISH_TTS_STORAGE_KEY='deep-blue-cabin.fish-tts.v1'
export const defaultFishTtsSettings:FishTtsSettings={enabled:false,key:'',model:'s2.1-pro-free',voiceId:'79b9954c15f24deeab2319ec5f44f3b0'}

function cleanSettings(value:Partial<FishTtsSettings>):FishTtsSettings {
  return {enabled:value.enabled===true,key:typeof value.key==='string'?value.key.trim():'',
    model:typeof value.model==='string'&&value.model.trim()?value.model.trim():defaultFishTtsSettings.model,
    voiceId:typeof value.voiceId==='string'&&value.voiceId.trim()?value.voiceId.trim():defaultFishTtsSettings.voiceId}
}
function readSettings():FishTtsSettings {
  try {return cleanSettings(JSON.parse(localStorage.getItem(FISH_TTS_STORAGE_KEY)||'{}')??{})}
  catch {return {...defaultFishTtsSettings}}
}
let settings=readSettings(), revision=0
interface PendingVoice {task:Promise<string>;controller:AbortController;owners:Set<string>}
const listeners=new Set<()=>void>(),cache=new Map<string,string>(),inflight=new Map<string,PendingVoice>()
function updateSettings(next:FishTtsSettings):void {
  if(next.enabled===settings.enabled && next.key===settings.key && next.model===settings.model && next.voiceId===settings.voiceId)return
  const voiceChanged=next.key!==settings.key || next.model!==settings.model || next.voiceId!==settings.voiceId
  if(voiceChanged){for(const url of cache.values())URL.revokeObjectURL(url);cache.clear()}
  if(voiceChanged || (!next.enabled && settings.enabled)){
    revision++;for(const pending of inflight.values())pending.controller.abort();inflight.clear()
  }
  settings=next
  for(const listener of [...listeners])listener()
}
function changed(event:StorageEvent):void {
  if(event.key===FISH_TTS_STORAGE_KEY || event.key===null)updateSettings(readSettings())
}
function subscribe(listener:()=>void):()=>void {
  if(!listeners.size && typeof window!=='undefined'){
    updateSettings(readSettings());window.addEventListener('storage',changed)
  }
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if(!listeners.size && typeof window!=='undefined')window.removeEventListener('storage',changed)
  }
}
function save(value:FishTtsSettings):void {
  const next=cleanSettings(value)
  try {localStorage.setItem(FISH_TTS_STORAGE_KEY,JSON.stringify(next))}
  catch {throw new Error('浏览器未能保存语音设置，请检查站点存储权限。')}
  updateSettings(next)
}
class FishTtsError extends Error {}
function requestKey(text:string):string {
  let hash=2166136261
  for(let i=0;i<text.length;i++)hash=Math.imul(hash^text.charCodeAt(i),16777619)>>>0
  return hash.toString(16)+':'+text
}
function synthesize(text:string,owner='fish-tts'):Promise<string> {
  const config=settings, epoch=revision, sentence=Array.from(text.trim()).slice(0,120).join('')
  if(!config.enabled)return Promise.reject(new FishTtsError('请先启用在线语音点播。'))
  if(!config.key)return Promise.reject(new FishTtsError('请先填写 Fish Audio API Key。'))
  if(!sentence)return Promise.reject(new FishTtsError('这条回复没有可朗读的文字。'))
  const key=requestKey(sentence),cached=cache.get(key),pending=inflight.get(key)
  if(cached)return Promise.resolve(cached)
  if(pending){pending.owners.add(owner);return pending.task}
  const controller=new AbortController()
  let entry:PendingVoice
  let task:Promise<string>
  task=(async()=>{
    try {
      const response=await fetch('/api/fish-tts',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+config.key,model:config.model},
        body:JSON.stringify({text:sentence,reference_id:config.voiceId,format:'mp3'}),signal:AbortSignal.any([controller.signal,AbortSignal.timeout(30000)])})
      if(!response.ok)throw new FishTtsError(response.status===401||response.status===403?'语音连接未成功，请核对 Fish Audio 密钥。':response.status===429?'语音服务忙碌，请稍后再试。':'语音合成未成功（'+response.status+'），请稍后再试。')
      const blob=await response.blob()
      if(!blob.size || !(blob.type.startsWith('audio/') || blob.type==='application/octet-stream'))throw new FishTtsError('语音服务未返回可播放的音频。')
      if(controller.signal.aborted)throw new FishTtsError('语音点播已取消。')
      if(epoch!==revision)throw new FishTtsError('语音设置已变化，请重新点击朗读。')
      const url=URL.createObjectURL(blob)
      cache.set(key,url)
      return url
    } catch(error) {
      if(error instanceof FishTtsError)throw error
      if(controller.signal.aborted)throw new FishTtsError('语音点播已取消。')
      throw new FishTtsError(error instanceof Error && (error.name==='TimeoutError'||error.name==='AbortError')?'语音合成等待超时，请稍后再试。':'语音连接暂时不可用，请稍后再试。')
    }
  })().finally(()=>{if(inflight.get(key)===entry)inflight.delete(key)})
  entry={task,controller,owners:new Set([owner])};inflight.set(key,entry)
  return task
}

function cancel(owner:string):void {
  for(const [key,pending] of inflight){
    pending.owners.delete(owner)
    if(!pending.owners.size){pending.controller.abort();inflight.delete(key)}
  }
}
export const fishTts={getSnapshot:()=>settings,subscribe,save,synthesize,cancel}

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const audio=()=>new Response(new Blob(['ID3-test-voice'],{type:'audio/mpeg'}),{status:200,headers:{'Content-Type':'audio/mpeg'}})
let records:Map<string,string>,fetcher:ReturnType<typeof vi.fn>,createUrl:ReturnType<typeof vi.fn>,revokeUrl:ReturnType<typeof vi.fn>
let addListener:ReturnType<typeof vi.fn>,removeListener:ReturnType<typeof vi.fn>
beforeEach(()=>{
  vi.resetModules();records=new Map()
  vi.stubGlobal('localStorage',{getItem:(key:string)=>records.get(key)??null,setItem:(key:string,value:string)=>records.set(key,value),removeItem:(key:string)=>records.delete(key)})
  fetcher=vi.fn().mockImplementation(()=>Promise.resolve(audio()));vi.stubGlobal('fetch',fetcher)
  createUrl=vi.fn().mockImplementation(()=> 'blob:voice-'+createUrl.mock.calls.length);revokeUrl=vi.fn()
  vi.spyOn(URL,'createObjectURL').mockImplementation(createUrl);vi.spyOn(URL,'revokeObjectURL').mockImplementation(revokeUrl)
  addListener=vi.fn();removeListener=vi.fn();vi.stubGlobal('window',{addEventListener:addListener,removeEventListener:removeListener})
})
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals()})
async function configured(){
  const mod=await import('../src/engine/audio/fishTts')
  mod.fishTts.save({...mod.defaultFishTtsSettings,enabled:true,key:'test-fish-key'})
  return mod
}

describe('manual Fish Audio voice requests',()=>{
  it('starts disabled and never requests merely by loading, subscribing or saving settings',async()=>{
    const {fishTts,defaultFishTtsSettings}=await import('../src/engine/audio/fishTts')
    expect(fishTts.getSnapshot()).toEqual(defaultFishTtsSettings)
    const unsubscribe=fishTts.subscribe(vi.fn())
    await expect(fishTts.synthesize('你好')).rejects.toThrow('启用')
    fishTts.save({...defaultFishTtsSettings,enabled:true,key:'test-fish-key'})
    expect(fetcher).not.toHaveBeenCalled();unsubscribe()
  })

  it('persists its own config, publishes updates and cleans its storage listener',async()=>{
    const {fishTts,defaultFishTtsSettings,FISH_TTS_STORAGE_KEY}=await import('../src/engine/audio/fishTts')
    const listener=vi.fn(),unsubscribe=fishTts.subscribe(listener),before=fishTts.getSnapshot()
    expect(fishTts.getSnapshot()).toBe(before)
    fishTts.save({...defaultFishTtsSettings,enabled:true,key:' test-fish-key '})
    expect(listener).toHaveBeenCalledTimes(1)
    expect([...records.keys()]).toEqual([FISH_TTS_STORAGE_KEY])
    expect(JSON.parse(records.get(FISH_TTS_STORAGE_KEY)!)).toMatchObject({key:'test-fish-key',enabled:true})
    records.set(FISH_TTS_STORAGE_KEY,JSON.stringify(defaultFishTtsSettings))
    const changed=addListener.mock.calls[0][1] as (event:StorageEvent)=>void
    changed({key:FISH_TTS_STORAGE_KEY} as StorageEvent)
    expect(fishTts.getSnapshot().enabled).toBe(false);expect(listener).toHaveBeenCalledTimes(2)
    unsubscribe();expect(removeListener).toHaveBeenCalledWith('storage',changed)
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('requests at most 120 codepoints with the required same-origin headers and caches one blob for repeated text',async()=>{
    const {fishTts,defaultFishTtsSettings}=await configured()
    const text='鲸'.repeat(119)+'🐋'+'多余文字'
    const first=await fishTts.synthesize(text,'chat')
    expect(await fishTts.synthesize(text,'chat')).toBe(first)
    expect(fetcher).toHaveBeenCalledTimes(1);expect(createUrl).toHaveBeenCalledTimes(1)
    const [url,options]=fetcher.mock.calls[0]
    expect(url).toBe('/api/fish-tts');expect(options.method).toBe('POST')
    expect(options.headers).toMatchObject({Authorization:'Bearer test-fish-key',model:defaultFishTtsSettings.model})
    expect(JSON.parse(options.body)).toEqual({text:'鲸'.repeat(119)+'🐋',reference_id:defaultFishTtsSettings.voiceId,format:'mp3'})
    expect(options.signal).toBeInstanceOf(AbortSignal)
  })

  it('deduplicates simultaneous clicks on the same sentence while synthesis is pending',async()=>{
    const {fishTts}=await configured()
    let resolve!:(response:Response)=>void
    fetcher.mockReturnValueOnce(new Promise<Response>(done=>{resolve=done}))
    const first=fishTts.synthesize('同一句话','chat'),second=fishTts.synthesize('  同一句话  ','chat')
    expect(first).toBe(second);expect(fetcher).toHaveBeenCalledTimes(1)
    resolve(audio());expect(await first).toBe(await second);expect(createUrl).toHaveBeenCalledTimes(1)
  })

  it('does not cache a failure or expose upstream error text, and permits a deliberate retry',async()=>{
    const {fishTts}=await configured(),log=vi.spyOn(console,'log'),error=vi.spyOn(console,'error')
    fetcher.mockResolvedValueOnce(new Response('upstream key details',{status:401})).mockResolvedValueOnce(audio())
    await expect(fishTts.synthesize('你好','chat')).rejects.toThrow('核对 Fish Audio 密钥')
    expect(createUrl).not.toHaveBeenCalled()
    await expect(fishTts.synthesize('你好','chat')).resolves.toMatch(/^blob:/)
    expect(fetcher).toHaveBeenCalledTimes(2);expect(log).not.toHaveBeenCalled();expect(error).not.toHaveBeenCalled()
  })

  it('rejects an empty or JSON response rather than treating it as playable audio',async()=>{
    const {fishTts}=await configured()
    fetcher.mockResolvedValueOnce(new Response('{}',{headers:{'Content-Type':'application/json'}}))
    await expect(fishTts.synthesize('你好')).rejects.toThrow('可播放的音频')
    expect(createUrl).not.toHaveBeenCalled()
  })

  it('invalidates cached speech for a new voice configuration and revokes the old blob',async()=>{
    const {fishTts}=await configured(),url=await fishTts.synthesize('你好')
    fishTts.save({...fishTts.getSnapshot(),voiceId:'another-voice'})
    expect(revokeUrl).toHaveBeenCalledWith(url)
    await fishTts.synthesize('你好')
    expect(fetcher).toHaveBeenCalledTimes(2)
    expect(JSON.parse(fetcher.mock.calls[1][1].body).reference_id).toBe('another-voice')
  })

  it('aborts only the cancelling owner and never cancels another owner sharing its inflight sentence',async()=>{
    const {fishTts}=await configured()
    fetcher.mockImplementation((_url:string,options:RequestInit)=>new Promise((_resolve,reject)=>options.signal!.addEventListener('abort',()=>reject(new DOMException('cancelled','AbortError')),{once:true})))
    const first=fishTts.synthesize('你好','chat'),second=fishTts.synthesize('你好','another-owner')
    expect(first).toBe(second);fishTts.cancel('chat')
    expect(fetcher.mock.calls[0][1].signal.aborted).toBe(false)
    const rejected=expect(first).rejects.toThrow('已取消')
    fishTts.cancel('another-owner');await rejected
    expect(fetcher.mock.calls[0][1].signal.aborted).toBe(true);expect(createUrl).not.toHaveBeenCalled()
  })

  it('rejects a late response after settings change even when the transport ignores abort',async()=>{
    const {fishTts}=await configured()
    let resolve!:(response:Response)=>void
    fetcher.mockReturnValueOnce(new Promise<Response>(done=>{resolve=done}))
    const pending=fishTts.synthesize('你好','chat'),rejected=expect(pending).rejects.toThrow(/设置已变化|已取消/)
    fishTts.save({...fishTts.getSnapshot(),model:'another-model'})
    resolve(audio());await rejected;expect(createUrl).not.toHaveBeenCalled()
  })

  it('does not cache a cancelled late response even if the transport ignores abort',async()=>{
    const {fishTts}=await configured()
    let resolve!:(response:Response)=>void
    fetcher.mockReturnValueOnce(new Promise<Response>(done=>{resolve=done}))
    const pending=fishTts.synthesize('你好','chat'),rejected=expect(pending).rejects.toThrow('已取消')
    fishTts.cancel('chat');resolve(audio());await rejected
    expect(createUrl).not.toHaveBeenCalled()
    await fishTts.synthesize('你好','chat');expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it('configures identical dev/preview proxies to the fixed Fish TTS endpoint',async()=>{
    const config=(await import('../vite.config')).default
    const proxy=config.server?.proxy?.['/api/fish-tts']
    expect(proxy).toBeTruthy();expect(config.preview?.proxy?.['/api/fish-tts']).toBe(proxy)
    if(!proxy || typeof proxy==='string')throw new Error('Expected Fish TTS proxy options')
    expect(proxy.target).toBe('https://api.fish.audio')
    expect(proxy.changeOrigin).toBe(true)
    expect(proxy.rewrite?.('/api/fish-tts')).toBe('/v1/tts')
  })
})

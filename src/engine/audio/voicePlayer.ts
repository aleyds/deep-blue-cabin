import { soundManager, type VoiceRoute } from './soundManager'

export type VoiceEndReason='ended'|'cancelled'|'failed'|'muted'
export interface VoiceSnapshot {
  owner:string|null;src:string|null;playing:boolean;level:number;zcr:number;brightness:number;analysed:boolean;endedAt:number
  status:'idle'|'loading'|'playing'|VoiceEndReason;requestId:number
}
export interface VoiceSoundPort {
  getSnapshot():{muted:boolean;voiceVolume:number}
  subscribe(listener:()=>void):()=>void
  getVoiceRoute():Promise<VoiceRoute|null>
  setVoiceDucking(active:boolean):void
}
interface Playback {
  owner:string;src:string;requestId:number;resolve(reason:VoiceEndReason):void
  abort:AbortController;loadTimer:ReturnType<typeof setTimeout>|undefined;raf:number
  source?:AudioBufferSourceNode;analyser?:AnalyserNode;audio?:HTMLAudioElement
}
export function voiceLevelFromSamples(samples:Float32Array):number {
  let squared=0
  for(const sample of samples)squared+=sample*sample
  const rms=Math.sqrt(squared/samples.length)
  return Math.max(0,Math.min(1,(rms-.006)*6))
}

export function voiceSpectralCuesFromSamples(samples:Float32Array):{zcr:number;brightness:number} {
  if(samples.length<2)return {zcr:0,brightness:0}
  let sq=0,crossings=0,diffSq=0,prev=samples[0]
  for(let i=0;i<samples.length;i++){
    const s=samples[i]
    sq+=s*s
    if(i>0){
      if((s>=0 && prev<0) || (s<0 && prev>=0))crossings++
      const d=s-prev
      diffSq+=d*d
      prev=s
    }
  }
  const rms=Math.sqrt(sq/samples.length)
  if(rms<=0.008)return {zcr:0,brightness:0}
  const zcr=Math.max(0,Math.min(1,crossings/(samples.length*0.25)))
  const diffRms=Math.sqrt(diffSq/(samples.length-1))
  const brightness=Math.max(0,Math.min(1,diffRms/(rms*1.4)))
  return {zcr,brightness}
}

export class VoicePlayer {
  private snapshot:VoiceSnapshot={owner:null,src:null,playing:false,level:0,zcr:0,brightness:0,analysed:false,endedAt:0,status:'idle',requestId:0}
  private listeners=new Set<()=>void>()
  private current:Playback|null=null
  private requestId=0
  private unsubscribeSound:()=>void

  constructor(private sound:VoiceSoundPort=soundManager) {
    this.unsubscribeSound=sound.subscribe(()=>{
      const {muted,voiceVolume}=sound.getSnapshot(),playback=this.current
      if(!playback)return
      if(muted || voiceVolume===0)this.finish(playback,'muted')
      else if(playback.audio)playback.audio.volume=voiceVolume
    })
  }
  getSnapshot=()=>this.snapshot
  subscribe=(listener:()=>void)=>{this.listeners.add(listener);return ()=>{this.listeners.delete(listener)}}
  private publish(patch:Partial<VoiceSnapshot>) {
    const next={...this.snapshot,...patch}
    if((Object.keys(next) as (keyof VoiceSnapshot)[]).every(key=>next[key]===this.snapshot[key]))return
    this.snapshot=next;for(const listener of [...this.listeners])listener()
  }
  private releaseGraph(playback:Playback) {
    if(playback.raf)cancelAnimationFrame(playback.raf)
    playback.raf=0
    if(playback.source){
      playback.source.onended=null
      try{playback.source.stop()}catch{/* A failed start has no running source to stop. */}
      playback.source.disconnect();playback.source=undefined
    }
    playback.analyser?.disconnect();playback.analyser=undefined
  }
  private finish(playback:Playback,reason:VoiceEndReason) {
    if(this.current!==playback)return
    this.current=null;playback.abort.abort();clearTimeout(playback.loadTimer);this.releaseGraph(playback)
    if(playback.audio){
      playback.audio.onended=null;playback.audio.onerror=null;playback.audio.pause()
      playback.audio.removeAttribute('src');playback.audio.load();playback.audio=undefined
    }
    this.sound.setVoiceDucking(false)
    this.publish({playing:false,level:0,zcr:0,brightness:0,analysed:false,status:reason,endedAt:Date.now()})
    playback.resolve(reason)
  }
  stop=(owner?:string)=>{
    const playback=this.current
    if(playback && (owner===undefined || owner===playback.owner))this.finish(playback,'cancelled')
  }
  play=(src:string,owner:string):Promise<VoiceEndReason>=>{
    this.stop()
    const requestId=++this.requestId
    this.publish({owner,src,playing:false,level:0,zcr:0,brightness:0,analysed:false,endedAt:0,status:'loading',requestId})
    const {muted,voiceVolume}=this.sound.getSnapshot()
    if(muted || voiceVolume===0){this.publish({status:'muted',endedAt:Date.now()});return Promise.resolve('muted')}
    if(!src){this.publish({status:'failed',endedAt:Date.now()});return Promise.resolve('failed')}
    return new Promise(resolve=>{
      const playback:Playback={owner,src,requestId,resolve,abort:new AbortController(),loadTimer:undefined,raf:0}
      this.current=playback
      playback.loadTimer=setTimeout(()=>this.finish(playback,'failed'),12000)
      void this.start(playback)
    })
  }
  private async start(playback:Playback) {
    let route:VoiceRoute|null=null
    try{route=await this.sound.getVoiceRoute()}catch{/* HTML media can play when Web Audio is unavailable. */}
    if(this.current!==playback)return
    if(route){
      try{
        const response=await fetch(playback.src,{signal:playback.abort.signal})
        if(this.current!==playback)return
        if(!response.ok){this.finish(playback,'failed');return}
        const buffer=await route.context.decodeAudioData(await response.arrayBuffer())
        if(this.current!==playback)return
        if(route.context.state!=='running')throw new Error('AudioContext is not running')
        const source=route.context.createBufferSource(),analyser=route.context.createAnalyser()
        playback.source=source;playback.analyser=analyser
        source.buffer=buffer;analyser.fftSize=1024
        source.connect(analyser);analyser.connect(route.gain)
        source.onended=()=>this.finish(playback,'ended');source.start()
        clearTimeout(playback.loadTimer);this.sound.setVoiceDucking(true)
        this.publish({status:'playing',playing:true,analysed:true})
        const samples=new Float32Array(analyser.fftSize),bytes=new Uint8Array(analyser.fftSize)
        let level=0,last=performance.now()
        const read=(now:number)=>{
          if(this.current!==playback)return
          if(typeof analyser.getFloatTimeDomainData==='function')analyser.getFloatTimeDomainData(samples)
          else{analyser.getByteTimeDomainData(bytes);for(let index=0;index<bytes.length;index++)samples[index]=(bytes[index]-128)/128}
          const target=voiceLevelFromSamples(samples),delta=Math.min(.1,Math.max(0,(now-last)/1000));last=now
          const cues=voiceSpectralCuesFromSamples(samples)
          level+=(target-level)*(1-Math.exp(-delta/(target>level?.04:.065)))
          this.publish({level,zcr:cues.zcr,brightness:cues.brightness});playback.raf=requestAnimationFrame(read)
        }
        playback.raf=requestAnimationFrame(read)
        return
      }catch{
        if(this.current!==playback)return
        this.releaseGraph(playback)
      }
    }
    try{
      const audio=new Audio()
      playback.audio=audio;audio.preload='auto';audio.volume=this.sound.getSnapshot().voiceVolume;audio.src=playback.src
      audio.onended=()=>this.finish(playback,'ended');audio.onerror=()=>this.finish(playback,'failed')
      await audio.play()
      if(this.current!==playback)return
      clearTimeout(playback.loadTimer);this.sound.setVoiceDucking(true)
      this.publish({status:'playing',playing:true,analysed:false,level:0,zcr:0,brightness:0})
    }catch{this.finish(playback,'failed')}
  }
  dispose=()=>{this.stop();this.unsubscribeSound();this.listeners.clear()}
}
export const voicePlayer=new VoicePlayer()

import type { WeatherKind } from '../../core/types'
import { AmbientWeatherAudio } from './ambientWeather'
import { Arranger, scores, type ScoreId, type SoundEffect } from './arranger'
import { audioFolder, audioManifest, audioNames } from './catalog'
export { scores, type ScoreId, type SoundEffect } from './arranger'
export type MusicTrack = ScoreId | 'local'
export type AudioScene = 'title' | 'day' | 'build' | 'dusk' | 'night'
export interface AudioSnapshot {
  muted:boolean; playing:boolean; unlocked:boolean; track:MusicTrack; title:string; locked:boolean
  bgmVolume:number; sfxVolume:number; voiceVolume:number; source:'synth'|'file'; localTitle:string
}
export interface VoiceRoute {context:AudioContext;gain:GainNode}
const tracks=Object.keys(scores) as ScoreId[]
export const CROSSFADE_SECONDS=1.5
const prefsKey='deep-blue-cabin.audio.v2'
const clamp=(n:number)=>Math.max(0,Math.min(1,n))
const sceneTrack=(scene:AudioScene):ScoreId=>scene==='title'?'morning':scene
const valid=(t:unknown):t is ScoreId=>tracks.includes(t as ScoreId)
const volume=(v:unknown,fallback:number)=>typeof v==='number'&&Number.isFinite(v)?clamp(v):fallback

function initial():AudioSnapshot {
  let stored:Partial<AudioSnapshot>={}
  try{stored=JSON.parse(localStorage.getItem(prefsKey)||'{}')??{}}catch{/* Storage can be unavailable in private mode. */}
  const track=stored.locked&&valid(stored.track)?stored.track:'morning'
  return {track,title:scores[track].title,muted:stored.muted===true,locked:stored.locked===true,bgmVolume:volume(stored.bgmVolume,.62),
    sfxVolume:volume(stored.sfxVolume,.72),voiceVolume:volume(stored.voiceVolume,.88),localTitle:'',source:'synth',playing:false,unlocked:false}
}

export function audioFiles(id:ScoreId,available:readonly string[]){
  return ['mp3','ogg'].map(ext=>scores[id].file+'.'+ext).filter(name=>available.includes(name)).map(name=>audioFolder+name)
}

interface Voice {gain:GainNode;id:MusicTrack;step:number;at:number;end:number;deck?:Deck}
interface Deck {audio:HTMLAudioElement;node:MediaElementAudioSourceNode;voice?:Voice;sequence:number}

export class SoundManager {
  private state=initial()
  private listeners=new Set<()=>void>()
  private ctx?:AudioContext
  private master?:GainNode
  private bgm?:GainNode
  private sfx?:GainNode
  private voiceGain?:GainNode
  private weather:WeatherKind='clear'
  private weatherAudio?:AmbientWeatherAudio
  private voiceDucking=false
  private duckRestoreUntil=0
  private arranger?:Arranger
  private decks:Deck[]=[]
  private voices=new Set<Voice>()
  private current?:Voice
  private gate?:Promise<void>
  private timer?:number
  private hover=-1
  private chimeIndex=0
  private scene:AudioScene='title'
  private dayAt=Infinity
  private localUrl=''
  private request=0
  private localRevision=0
  private available:string[]=[]
  private discovery?:Promise<void>
  private legacyChecked=false

  getSnapshot=()=>this.state
  subscribe=(fn:()=>void)=>{this.listeners.add(fn);return ()=>{this.listeners.delete(fn)}}

  private publish(patch:Partial<AudioSnapshot>){
    const next={...this.state,...patch}
    next.title=next.track==='local'?next.localTitle:scores[next.track].title
    next.playing=next.unlocked&&!next.muted&&next.bgmVolume>0
    if((Object.keys(next) as (keyof AudioSnapshot)[]).every(k=>next[k]===this.state[k]))return
    this.state=next;this.listeners.forEach(f=>f())
  }
  private save(){
    const {muted,locked,bgmVolume,sfxVolume,voiceVolume,track}=this.state
    try{localStorage.setItem(prefsKey,JSON.stringify({muted,locked,bgmVolume,sfxVolume,voiceVolume,track:track==='local'?'morning':track}))}catch{/* Private mode. */}
  }
  private discover(){
    if(!this.discovery){
      this.discovery=fetch(import.meta.env.BASE_URL+audioManifest,{cache:'no-store'})
        .then(async response=>{
          if(!response.ok)return
          const names:unknown=await response.json()
          if(!Array.isArray(names))return
          this.available=audioNames.filter(name=>names.includes(name))
          const track=this.state.track
          if(track!=='local'&&this.ctx?.state==='running'&&this.current&&!this.current.deck&&audioFiles(track,this.available).length)this.selectAudio()
        }).catch(()=>{})
    }
  }
  adoptLegacyMute=(sound:boolean)=>{
    if(this.legacyChecked)return
    this.legacyChecked=true
    try{if(localStorage.getItem(prefsKey)!==null)return}catch{return}
    if(sound===false)this.setMuted(true)
  }
  attach=()=>{
    this.discover()
    const activate=()=>{void this.unlock()}
    const key=(e:KeyboardEvent)=>{if(!e.metaKey&&!e.ctrlKey&&!e.altKey)activate()}
    window.addEventListener('pointerdown',activate,true);window.addEventListener('keydown',key,true)
    return ()=>{window.removeEventListener('pointerdown',activate,true);window.removeEventListener('keydown',key,true)}
  }
  unlock=():Promise<void>=>{
    this.discover()
    if(this.gate)return this.gate
    if(this.ctx?.state==='running'&&this.current)return Promise.resolve()
    try{
      const Audio=window.AudioContext||(window as Window&{webkitAudioContext?:typeof AudioContext}).webkitAudioContext
      if(!Audio)return Promise.resolve()
      if(!this.ctx){
        this.ctx=new Audio()
        this.master=this.ctx.createGain();this.master.gain.value=0;this.master.connect(this.ctx.destination)
        this.bgm=this.ctx.createGain();this.bgm.connect(this.master)
        this.sfx=this.ctx.createGain();this.sfx.connect(this.master)
        this.voiceGain=this.ctx.createGain();this.voiceGain.connect(this.master)
        this.arranger=new Arranger(this.ctx)
        this.ctx.onstatechange=()=>{
          this.publish({unlocked:this.ctx?.state==='running'});this.applyWeather()
        }
      }
      const ctx=this.ctx
      this.gate=ctx.resume().then(()=>{
        if(ctx.state!=='running')return
        this.publish({unlocked:true});this.applyVolumes()
        if(!this.current)this.selectAudio()
        if(this.timer===undefined)this.timer=window.setInterval(()=>this.schedule(),90)
      }).catch(()=>{}).finally(()=>{this.gate=undefined})
      return this.gate
    }catch{return Promise.resolve()}
  }
  private applyVolumes(){
    if(!this.ctx||!this.master||!this.bgm||!this.sfx)return
    const now=this.ctx.currentTime
    this.master.gain.setTargetAtTime(this.state.muted?0:.80,now,.045)
    if(!this.voiceDucking && now<this.duckRestoreUntil)this.bgm.gain.linearRampToValueAtTime(this.state.bgmVolume,this.duckRestoreUntil)
    else this.bgm.gain.setTargetAtTime(this.state.bgmVolume*(this.voiceDucking?.75:1),now,.04)
    this.sfx.gain.setTargetAtTime(this.state.sfxVolume,now,.04)
    this.voiceGain?.gain.setTargetAtTime(this.state.voiceVolume,now,.025)
    this.applyWeather()
  }
  private applyWeather(){
    const level=this.state.muted?0:this.state.bgmVolume*.22
    if(this.ctx?.state!=='running'||!this.master||this.weather==='clear'||!level){
      this.weatherAudio?.setWeather('clear',0)
      return
    }
    const audio=this.weatherAudio??=new AmbientWeatherAudio(this.ctx,this.master)
    audio.setWeather(this.weather,level)
  }
  setWeather=(weather:WeatherKind)=>{
    if(weather===this.weather)return
    this.weather=weather;this.applyWeather()
  }
  setMuted=(muted:boolean)=>{this.publish({muted});this.applyVolumes();this.save()}
  toggleMuted=()=>this.setMuted(!this.state.muted)
  setBgmVolume=(n:number)=>{this.publish({bgmVolume:volume(n,this.state.bgmVolume)});this.applyVolumes();this.save()}
  setSfxVolume=(n:number)=>{this.publish({sfxVolume:volume(n,this.state.sfxVolume)});this.applyVolumes();this.save()}
  setVoiceVolume=(n:number)=>{this.publish({voiceVolume:volume(n,this.state.voiceVolume)});this.applyVolumes();this.save()}
  getVoiceRoute=async():Promise<VoiceRoute|null>=>{
    await this.unlock()
    return this.ctx?.state==='running'&&this.voiceGain?{context:this.ctx,gain:this.voiceGain}:null
  }
  setVoiceDucking=(active:boolean)=>{
    if(active===this.voiceDucking)return
    this.voiceDucking=active
    if(!this.ctx||!this.bgm)return
    const now=this.ctx.currentTime,gain=this.bgm.gain
    this.duckRestoreUntil=active?0:now+.4
    if(typeof gain.cancelAndHoldAtTime==='function')gain.cancelAndHoldAtTime(now)
    else {gain.cancelScheduledValues(now);gain.setValueAtTime(gain.value,now)}
    gain.linearRampToValueAtTime(this.state.bgmVolume*(active?.75:1),now+(active?.12:.4))
  }
  setLocked=(locked:boolean)=>{
    this.publish({locked});this.save()
    if(!locked){this.dayAt=Infinity;this.switchTrack(sceneTrack(this.scene))}
  }
  private switchTrack(id:MusicTrack){
    if(id==='local'&&!this.localUrl||id===this.state.track)return
    this.publish({track:id,source:id==='local'?'file':'synth'});this.save()
    if(this.ctx?.state==='running')this.selectAudio()
  }
  setTrack=(id:MusicTrack)=>{this.dayAt=Infinity;this.switchTrack(id)}
  nextTrack=()=>{
    const order:MusicTrack[]=this.localUrl?[...tracks,'local']:tracks
    this.setTrack(order[(order.indexOf(this.state.track)+1)%order.length])
  }
  setScene=(scene:AudioScene)=>{
    if(scene===this.scene)return
    const previous=this.scene;this.scene=scene;this.dayAt=Infinity
    if(this.state.locked)return
    if(previous==='title'&&scene==='day'&&this.state.track==='morning'){
      // Hold two eight-bar phrases as the house arrives, then start its daytime arrangement.
      this.dayAt=(this.ctx?.currentTime??0)+2*8*4*60/scores.morning.bpm
      return
    }
    this.switchTrack(sceneTrack(scene))
  }

  private open(id:MusicTrack):Voice{
    const ctx=this.ctx!,gain=ctx.createGain()
    gain.gain.setValueAtTime(0,ctx.currentTime);gain.connect(this.bgm!)
    return {gain,id,step:0,at:ctx.currentTime+.01,end:Infinity}
  }
  private cross(next:Voice){
    const now=this.ctx!.currentTime
    if(this.current){
      const old=this.current
      if(typeof old.gain.gain.cancelAndHoldAtTime==='function')old.gain.gain.cancelAndHoldAtTime(now)
      else{const level=old.gain.gain.value;old.gain.gain.cancelScheduledValues(now);old.gain.gain.setValueAtTime(level,now)}
      old.gain.gain.linearRampToValueAtTime(0,now+CROSSFADE_SECONDS)
      old.end=now+CROSSFADE_SECONDS+.02
    }
    next.gain.gain.setValueAtTime(0,now);next.gain.gain.linearRampToValueAtTime(.83,now+CROSSFADE_SECONDS)
    this.current=next;this.voices.add(next)
  }
  private end(voice:Voice){
    if(voice.deck?.voice===voice){
      voice.deck.audio.pause();voice.deck.node.disconnect();voice.deck.voice=undefined
      voice.deck.audio.removeAttribute('src');voice.deck.audio.load()
    }
    voice.gain.disconnect();this.voices.delete(voice)
  }
  private deck(){
    if(this.decks.length<2){
      const audio=new Audio();audio.loop=true;audio.preload='auto'
      const deck={audio,node:this.ctx!.createMediaElementSource(audio),sequence:0}
      this.decks.push(deck);return deck as Deck
    }
    const deck=this.decks.find(d=>!d.voice)??this.decks.find(d=>d.voice!==this.current)??this.decks[0]
    if(deck.voice)this.end(deck.voice)
    return deck
  }
  private selectAudio(){
    const id=this.state.track,token=++this.request
    const urls=id==='local'?[this.localUrl]:audioFiles(id,this.available).map(s=>import.meta.env.BASE_URL+s)
    if(!urls.length){this.cross(this.open(id));this.publish({source:'synth'});this.schedule();return}
    // A local bank is validated by the media decoder. Keep the previous voice until the new one plays.
    if(!this.current&&id!=='local'){this.cross(this.open(id));this.schedule()}
    const deck=this.deck();const attempt=++deck.sequence
    const playFile=async()=>{
      for(const url of urls){
        if(token!==this.request||attempt!==deck.sequence)return
        deck.audio.src=url
        try{
          await deck.audio.play()
          if(token!==this.request||attempt!==deck.sequence){
            if(attempt===deck.sequence&&!deck.voice)deck.audio.pause()
            return
          }
          const voice=this.open(id);voice.deck=deck;deck.voice=voice;deck.node.connect(voice.gain)
          this.cross(voice);this.publish({source:'file'});return
        }catch{/* A damaged or unsupported MP3 can fall through to Ogg or the score. */}
      }
      if(token!==this.request||attempt!==deck.sequence)return
      if(id==='local'){this.switchTrack(sceneTrack(this.scene));return}
      if(this.current?.id!==id||this.current?.deck)this.cross(this.open(id))
      this.publish({source:'synth'})
    }
    void playFile()
  }

  private schedule(){
    const ctx=this.ctx
    if(!ctx||ctx.state!=='running')return
    const now=ctx.currentTime
    if(now>=this.dayAt){this.dayAt=Infinity;if(this.scene==='day'&&!this.state.locked)this.switchTrack('day')}
    for(const voice of this.voices){
      if(now>=voice.end){this.end(voice);continue}
      if(voice.deck||voice.id==='local')continue
      if(voice.at<now-.60)voice.at=now+.01
      while(voice.at<now+.27&&voice.at<voice.end){
        if(!this.state.muted&&this.state.bgmVolume>0)this.arranger!.beat(voice.gain,voice.id,voice.step,voice.at)
        voice.step++;voice.at+=30/scores[voice.id].bpm
      }
    }
  }
  playTitleChime=()=>{
    if(!this.ctx || !this.sfx || this.ctx.state!=='running' || this.state.muted || !this.state.sfxVolume)return
    const scale=[72,74,76,79,81]
    this.arranger!.titleChime(this.sfx,scale[this.chimeIndex])
    this.chimeIndex=(this.chimeIndex+1)%scale.length
  }
  play=(effect:SoundEffect)=>{
    if(!this.ctx||!this.sfx||this.ctx.state!=='running'||this.state.muted||this.state.sfxVolume===0)return
    if(effect==='hover'){if(this.ctx.currentTime-this.hover<.11)return;this.hover=this.ctx.currentTime}
    this.arranger!.effect(this.sfx,effect)
  }
  importFile=async(file:File)=>{
    if(!file.size||!(/^(audio\/)/i.test(file.type)||/\.(mp3|ogg|wav|m4a|flac|aac)$/i.test(file.name)))throw Error('请选择 MP3、Ogg 或其他音频文件。')
    const sequence=++this.localRevision,url=URL.createObjectURL(file)
    try{
      await this.unlock()
      await new Promise<void>((resolve,reject)=>{
        const probe=new Audio(),timer=window.setTimeout(()=>finish(false),9000)
        function finish(ok:boolean){
          clearTimeout(timer);probe.onloadedmetadata=null;probe.onerror=null;probe.removeAttribute('src');probe.load()
          if(ok)resolve();else reject(Error('浏览器无法播放这份音频。'))
        }
        probe.preload='metadata';probe.onloadedmetadata=()=>finish(true);probe.onerror=()=>finish(false);probe.src=url
      })
      if(sequence!==this.localRevision){URL.revokeObjectURL(url);return}
      const old=this.localUrl;this.localUrl=url;this.dayAt=Infinity
      this.publish({localTitle:file.name.replace(/\.[^.]+$/,''),track:'local',locked:true,source:'file'});this.save()
      if(this.ctx?.state==='running')this.selectAudio()
      if(old)window.setTimeout(()=>URL.revokeObjectURL(old),1800)
    }catch(error){URL.revokeObjectURL(url);throw error}
  }
}
export const soundManager=new SoundManager()

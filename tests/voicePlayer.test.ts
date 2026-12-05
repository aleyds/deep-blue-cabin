import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import { VoicePlayer, voiceLevelFromSamples, type VoiceSoundPort } from '../src/engine/audio/voicePlayer'
import { SoundManager } from '../src/engine/audio/soundManager'

const storageDescriptor=vi.hoisted(()=>{
  const previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  Object.defineProperty(globalThis,'localStorage',{configurable:true,writable:true,value:{getItem:()=>null,setItem:()=>{}}})
  return previous
})
afterAll(()=>{if(storageDescriptor)Object.defineProperty(globalThis,'localStorage',storageDescriptor);else Reflect.deleteProperty(globalThis,'localStorage')})

class FakeAudio {
  static items:FakeAudio[]=[]
  static playNext:(()=>Promise<void>)|null=null
  src='';volume=1;preload='';onended:(()=>void)|null=null;onerror:(()=>void)|null=null
  constructor(){FakeAudio.items.push(this)}
  play=vi.fn(()=>FakeAudio.playNext?.()??Promise.resolve())
  pause=vi.fn();removeAttribute=vi.fn();load=vi.fn()
}
const players:VoicePlayer[]=[]
afterEach(()=>{players.forEach(player=>player.dispose());players.length=0;vi.useRealTimers();vi.unstubAllGlobals();FakeAudio.items=[];FakeAudio.playNext=null})
async function flush(){for(let step=0;step<10;step++)await Promise.resolve()}
function session(webAudio=true) {
  vi.useFakeTimers();vi.stubGlobal('Audio',FakeAudio)
  let now=0,rafId=0,amplitude=.12
  const frames=new Map<number,FrameRequestCallback>()
  vi.stubGlobal('performance',{now:()=>now})
  vi.stubGlobal('requestAnimationFrame',(callback:FrameRequestCallback)=>{frames.set(++rafId,callback);return rafId})
  vi.stubGlobal('cancelAnimationFrame',(id:number)=>frames.delete(id))
  const sources:Array<{buffer:AudioBuffer|null;onended:(()=>void)|null;connect:ReturnType<typeof vi.fn>;disconnect:ReturnType<typeof vi.fn>;start:ReturnType<typeof vi.fn>;stop:ReturnType<typeof vi.fn>}>=[]
  const analysers:Array<{fftSize:number;connect:ReturnType<typeof vi.fn>;disconnect:ReturnType<typeof vi.fn>;getFloatTimeDomainData:ReturnType<typeof vi.fn>}>=[]
  const context={state:'running',decodeAudioData:vi.fn(async()=>({duration:1} as AudioBuffer)),
    createBufferSource:()=>{const source={buffer:null as AudioBuffer|null,onended:null as (()=>void)|null,connect:vi.fn(),disconnect:vi.fn(),start:vi.fn(),stop:vi.fn()};sources.push(source);return source},
    createAnalyser:()=>{const analyser={fftSize:1024,connect:vi.fn(),disconnect:vi.fn(),getFloatTimeDomainData:vi.fn((data:Float32Array)=>data.fill(amplitude))};analysers.push(analyser);return analyser},
  }
  const route={context:context as unknown as AudioContext,gain:{connect:vi.fn()} as unknown as GainNode}
  const changes=new Set<()=>void>(),settings={muted:false,voiceVolume:.88}
  const sound:VoiceSoundPort={getSnapshot:()=>settings,subscribe:fn=>{changes.add(fn);return ()=>{changes.delete(fn)}},
    getVoiceRoute:vi.fn(async()=>webAudio?route:null),setVoiceDucking:vi.fn()}
  const fetch=vi.fn(async()=>({ok:true,arrayBuffer:async()=>new ArrayBuffer(4)}));vi.stubGlobal('fetch',fetch)
  const player=new VoicePlayer(sound);players.push(player)
  return {player,sound,settings,fetch,sources,analysers,context,frames,changes,
    setAmplitude:(value:number)=>{amplitude=value},
    tick(ms:number){now+=ms;const current=[...frames.values()];frames.clear();current.forEach(callback=>callback(now))},
    mute(){settings.muted=true;changes.forEach(fn=>fn())},volume(value:number){settings.voiceVolume=value;changes.forEach(fn=>fn())},
  }
}

describe('single-owner voice playback',()=>{
  it('loads, emits true RMS while playing, and closes cleanly at the natural end',async()=>{
    const s=session(),ended=s.player.play('/assets/voice/a.mp3','story:1')
    expect(s.player.getSnapshot()).toMatchObject({status:'loading',requestId:1,owner:'story:1',playing:false})
    await flush();expect(s.sources).toHaveLength(1);expect(s.sources[0].start).toHaveBeenCalledTimes(1)
    expect(s.player.getSnapshot()).toMatchObject({status:'playing',playing:true,analysed:true})
    s.tick(80);expect(s.player.getSnapshot().level).toBeGreaterThan(.4)
    s.setAmplitude(0);s.tick(80);expect(s.player.getSnapshot().level).toBeLessThan(.4)
    s.sources[0].onended?.();expect(await ended).toBe('ended')
    expect(s.player.getSnapshot()).toMatchObject({status:'ended',owner:'story:1',requestId:1,playing:false,level:0})
    expect(s.player.getSnapshot().endedAt).toBeGreaterThan(0)
    expect(s.frames.size).toBe(0);expect(vi.getTimerCount()).toBe(0)
    expect(s.sources[0].disconnect).toHaveBeenCalledTimes(1);expect(s.analysers[0].disconnect).toHaveBeenCalledTimes(1)
    expect(s.sound.setVoiceDucking).toHaveBeenNthCalledWith(1,true);expect(s.sound.setVoiceDucking).toHaveBeenLastCalledWith(false)
  })

  it('cancels the old decode without starting it and ignores stale owner cleanup',async()=>{
    const s=session();let decoded!:(buffer:AudioBuffer)=>void
    s.context.decodeAudioData.mockImplementationOnce(()=>new Promise(resolve=>{decoded=resolve}))
    const first=s.player.play('/old.mp3','story:old');await flush()
    const second=s.player.play('/new.mp3','story:new');expect(await first).toBe('cancelled');await flush()
    decoded({duration:1} as AudioBuffer);await flush();expect(s.sources).toHaveLength(1)
    s.player.stop('story:old');expect(s.player.getSnapshot().playing).toBe(true)
    s.player.stop('story:new');expect(await second).toBe('cancelled')
    expect(s.player.getSnapshot()).toMatchObject({owner:'story:new',status:'cancelled',requestId:2})
  })

  it.each(['muted','zero-volume'])('settles %s before loading and cuts an already-playing line immediately',async mode=>{
    const s=session()
    const active=s.player.play('/line.mp3','story');await flush()
    if(mode==='muted')s.mute();else s.volume(0)
    expect(await active).toBe('muted');expect(s.player.getSnapshot().level).toBe(0)
    const calls=s.fetch.mock.calls.length
    expect(await s.player.play('/other.mp3','chat')).toBe('muted')
    expect(s.fetch).toHaveBeenCalledTimes(calls)
    expect(s.player.getSnapshot()).toMatchObject({owner:'chat',status:'muted',playing:false})
  })

  it('cleans subscriptions and every pending timer/RAF on disposal',async()=>{
    const s=session();const ended=s.player.play('/line.mp3','chat');await flush()
    expect(s.changes.size).toBe(1);expect(s.frames.size).toBe(1)
    s.player.dispose();expect(await ended).toBe('cancelled')
    expect(s.changes.size).toBe(0);expect(s.frames.size).toBe(0);expect(vi.getTimerCount()).toBe(0)
  })

  it('settles a muted loading request before a late context unlock can fetch or revive it',async()=>{
    const s=session();let unlocked!:(route:null)=>void
    vi.mocked(s.sound.getVoiceRoute).mockImplementationOnce(()=>new Promise(resolve=>{unlocked=resolve}))
    const ended=s.player.play('/loading.mp3','story');s.mute()
    expect(await ended).toBe('muted');unlocked(null);await flush()
    expect(s.fetch).not.toHaveBeenCalled();expect(FakeAudio.items).toHaveLength(0)
    expect(s.player.getSnapshot()).toMatchObject({status:'muted',playing:false})
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('HTML media fallback and failure settlement',()=>{
  it('plays fallback without inventing analysed levels and follows independent voice volume',async()=>{
    const s=session(false),ended=s.player.play('/fallback.mp3','title');await flush()
    const audio=FakeAudio.items[0]
    expect(audio.play).toHaveBeenCalledTimes(1);expect(s.fetch).not.toHaveBeenCalled()
    expect(s.player.getSnapshot()).toMatchObject({playing:true,analysed:false,level:0})
    s.volume(.32);expect(audio.volume).toBe(.32)
    audio.onended?.();expect(await ended).toBe('ended')
    expect(audio.pause).toHaveBeenCalledTimes(1);expect(audio.removeAttribute).toHaveBeenCalledWith('src')
    expect(audio.load).toHaveBeenCalledTimes(1);expect(s.frames.size).toBe(0)
  })

  it('uses native media when Web Audio decoding fails',async()=>{
    const s=session();s.context.decodeAudioData.mockRejectedValueOnce(new Error('decoder blocked'))
    const ended=s.player.play('/fallback.mp3','story');await flush()
    expect(FakeAudio.items).toHaveLength(1);expect(s.sources).toHaveLength(0)
    expect(s.player.getSnapshot()).toMatchObject({status:'playing',analysed:false})
    s.player.stop();expect(await ended).toBe('cancelled')
  })

  it('plays native media when the shared AudioContext fails to unlock',async()=>{
    const s=session();vi.mocked(s.sound.getVoiceRoute).mockRejectedValueOnce(new Error('context rejected'))
    const ended=s.player.play('/fallback.mp3','title');await flush()
    expect(FakeAudio.items).toHaveLength(1)
    expect(s.player.getSnapshot()).toMatchObject({status:'playing',playing:true,analysed:false})
    FakeAudio.items[0].onended?.();expect(await ended).toBe('ended')
  })

  it('settles playback rejection and media errors instead of leaving AUTO waiting',async()=>{
    const s=session(false);FakeAudio.playNext=()=>Promise.reject(new Error('autoplay rejected'))
    expect(await s.player.play('/a.mp3','a')).toBe('failed')
    FakeAudio.playNext=null
    const ended=s.player.play('/b.mp3','b');await flush();FakeAudio.items.at(-1)!.onerror?.()
    expect(await ended).toBe('failed');expect(s.player.getSnapshot()).toMatchObject({playing:false,status:'failed',level:0})
    expect(vi.getTimerCount()).toBe(0)
  })

  it('settles a stopped native play promise and never revives its stale completion',async()=>{
    const s=session(false);let started!:()=>void
    FakeAudio.playNext=()=>new Promise(resolve=>{started=resolve})
    const ended=s.player.play('/a.mp3','old');await flush();s.player.stop('old')
    expect(await ended).toBe('cancelled');started();await flush()
    expect(s.player.getSnapshot()).toMatchObject({status:'cancelled',playing:false})
    expect(vi.getTimerCount()).toBe(0)
  })

  it('bounds loading failures and releases a hanging native request',async()=>{
    const s=session(false);FakeAudio.playNext=()=>new Promise(()=>{})
    const ended=s.player.play('/hang.mp3','story');await flush()
    vi.advanceTimersByTime(12000)
    expect(await ended).toBe('failed');expect(vi.getTimerCount()).toBe(0)
  })
})

describe('independent voice settings and BGM ducking',()=>{
  it('defaults voice volume to .88 and persists it without changing music or effects volume',()=>{
    const items=new Map<string,string>();vi.stubGlobal('localStorage',{getItem:(key:string)=>items.get(key)??null,setItem:(key:string,value:string)=>items.set(key,value)})
    const manager=new SoundManager();expect(manager.getSnapshot().voiceVolume).toBe(.88)
    const before=manager.getSnapshot();manager.setVoiceVolume(.31)
    const reloaded=new SoundManager()
    expect(reloaded.getSnapshot()).toMatchObject({voiceVolume:.31,bgmVolume:before.bgmVolume,sfxVolume:before.sfxVolume})
    manager.setVoiceVolume(8);expect(manager.getSnapshot().voiceVolume).toBe(1)
  })

  it('ducks to 75 percent and restores the original BGM over 400 ms even when a slider updates',()=>{
    const parameter=()=>({value:.62,cancelAndHoldAtTime:vi.fn(),linearRampToValueAtTime:vi.fn(),setTargetAtTime:vi.fn()})
    const manager=new SoundManager(),bgm=parameter(),master=parameter(),sfx=parameter(),voice=parameter()
    Object.assign(manager,{ctx:{currentTime:8},bgm:{gain:bgm},master:{gain:master},sfx:{gain:sfx},voiceGain:{gain:voice}})
    manager.setVoiceDucking(true)
    expect(bgm.linearRampToValueAtTime).toHaveBeenLastCalledWith(manager.getSnapshot().bgmVolume*.75,8.12)
    manager.setVoiceDucking(false)
    expect(bgm.linearRampToValueAtTime).toHaveBeenLastCalledWith(manager.getSnapshot().bgmVolume,8.4)
    manager.setVoiceVolume(.5)
    expect(bgm.linearRampToValueAtTime).toHaveBeenLastCalledWith(manager.getSnapshot().bgmVolume,8.4)
    expect(voice.setTargetAtTime).toHaveBeenLastCalledWith(.5,8,.025)
  })

  it('normalises real signal energy while keeping silence closed',()=>{
    expect(voiceLevelFromSamples(new Float32Array([0,0,0,0]))).toBe(0)
    expect(voiceLevelFromSamples(new Float32Array([.1,-.1,.1,-.1]))).toBeGreaterThan(.5)
    expect(voiceLevelFromSamples(new Float32Array([1,-1]))).toBe(1)
  })
})

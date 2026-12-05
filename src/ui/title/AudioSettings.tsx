import { useRef, useState, useSyncExternalStore } from 'react'
import { Headphones, LockKeyhole, Music2, SkipForward, Sparkles, Upload, Volume2, VolumeX } from 'lucide-react'
import { scores, soundManager, type MusicTrack, type ScoreId } from '../../engine/audio/soundManager'
import { FishVoiceSettings } from './FishVoiceSettings'
import './audio.css'

export function AudioSettings() {
  const state=useSyncExternalStore(soundManager.subscribe,soundManager.getSnapshot)
  const picker=useRef<HTMLInputElement>(null)
  const [notice,setNotice]=useState(''),[reading,setReading]=useState(false)
  return <section className="cabin-audio" aria-label="音频与 BGM">
    <div className="cabin-audio-now">
      <span className="cabin-audio-song"><Headphones size={23}/><span><small>正在选播</small><strong>{state.title}</strong></span></span>
      <button type="button" className="cabin-audio-round" onClick={()=>soundManager.nextTrack()} title="下一首" aria-label="下一首"><SkipForward size={17}/></button>
    </div>
    <div className="cabin-audio-row"><label htmlFor="cabin-audio-track"><Music2 size={16}/>曲目</label>
      <select id="cabin-audio-track" value={state.track} onChange={e=>soundManager.setTrack(e.target.value as MusicTrack)}>
        {(Object.keys(scores) as ScoreId[]).map(k=><option key={k} value={k}>{scores[k].title}</option>)}
        {state.localTitle&&<option value="local">{state.localTitle}</option>}
      </select>
    </div>
    <label className="cabin-audio-level"><span><Music2 size={16}/>背景音乐</span><input type="range" min="0" max="100" aria-label="背景音乐音量" value={Math.round(state.bgmVolume*100)} onChange={e=>soundManager.setBgmVolume(Number(e.target.value)/100)}/><output>{Math.round(state.bgmVolume*100)}%</output></label>
    <label className="cabin-audio-level"><span><Sparkles size={16}/>互动音效</span><input type="range" min="0" max="100" aria-label="互动音效音量" value={Math.round(state.sfxVolume*100)} onChange={e=>soundManager.setSfxVolume(Number(e.target.value)/100)} onPointerUp={()=>soundManager.play('click')} onKeyUp={()=>soundManager.play('click')}/><output>{Math.round(state.sfxVolume*100)}%</output></label>
    <label className="cabin-audio-level"><span><Volume2 size={16}/>角色语音</span><input type="range" min="0" max="100" aria-label="角色语音音量" value={Math.round(state.voiceVolume*100)} onChange={e=>soundManager.setVoiceVolume(Number(e.target.value)/100)}/><output>{Math.round(state.voiceVolume*100)}%</output></label>
    <div className="cabin-audio-actions">
      <button type="button" aria-pressed={state.locked} onClick={()=>soundManager.setLocked(!state.locked)}><LockKeyhole size={15}/>{state.locked?'已锁定单曲':'锁定单曲'}</button>
      <button type="button" aria-pressed={state.muted} onClick={()=>soundManager.toggleMuted()}>{state.muted?<VolumeX size={15}/>:<Volume2 size={15}/>}静音</button>
      <button type="button" disabled={reading} onClick={()=>picker.current?.click()}><Upload size={15}/>{reading?'正在读取…':'导入本地 MP3 试听'}</button>
      <input ref={picker} type="file" accept="audio/*,.mp3,.ogg,.wav,.m4a" aria-label="本地音频文件" hidden onChange={async e=>{
        const file=e.currentTarget.files?.[0]
        e.currentTarget.value=''
        if(!file)return
        setReading(true);setNotice('')
        try {await soundManager.importFile(file);setNotice('正在试听 '+file.name)}
        catch(error){setNotice(error instanceof Error?error.message:'读取音频失败。')}
        finally{setReading(false)}
      }}/>
    </div>
    {notice&&<p className="cabin-audio-notice" role="status">{notice}</p>}
    <FishVoiceSettings/>
  </section>
}

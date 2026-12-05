import { useEffect, useState, useSyncExternalStore } from 'react'
import { Check, Volume2 } from 'lucide-react'
import { fishTts } from '../../engine/audio/fishTts'
import './fish-voice.css'

export function FishVoiceSettings() {
  const settings=useSyncExternalStore(fishTts.subscribe,fishTts.getSnapshot)
  const [form,setForm]=useState(settings),[notice,setNotice]=useState('')
  useEffect(()=>setForm(settings),[settings])
  return <form className="fish-voice-settings" aria-label="在线语音点播设置" onSubmit={event=>{
    event.preventDefault();setNotice('')
    try {fishTts.save(form);setNotice('语音点播设置已保存')}
    catch(error){setNotice(error instanceof Error?error.message:'语音设置未能保存。')}
  }}>
    <label className="option-row"><Volume2 size={19}/><span>在线语音合成<small>按需点播 · Fish Audio</small></span>
      <input type="checkbox" role="switch" aria-label="启用在线语音点播" checked={form.enabled} onChange={event=>setForm({...form,enabled:event.target.checked})}/>
    </label>
    <p className="fish-voice-note">聊天默认播放本地短语音。启用后，点回复旁的「朗读」才会合成整句，每句最多 120 字。</p>
    <div className="fish-voice-fields">
      <label>Fish Audio API Key<input type="password" autoComplete="off" autoCapitalize="off" spellCheck={false} aria-label="Fish Audio API Key" value={form.key} required={form.enabled} maxLength={512} onChange={event=>setForm({...form,key:event.target.value})}/></label>
      <label>语音模型<input aria-label="Fish Audio 模型" value={form.model} maxLength={100} onChange={event=>setForm({...form,model:event.target.value})}/></label>
      <label>声线 ID<input aria-label="Fish Audio 声线 ID" value={form.voiceId} maxLength={100} onChange={event=>setForm({...form,voiceId:event.target.value})}/></label>
    </div>
    <button type="submit" className="soft-btn"><Check size={15}/>保存语音设置</button>
    {notice&&<p className="fish-voice-note" role="status">{notice}</p>}
  </form>
}

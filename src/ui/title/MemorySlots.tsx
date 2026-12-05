import { UiSprite } from '../UiSprite'
import { useRef, useState } from 'react'
import { Check, ChevronRight, Coins, Download, Heart, MoonStar, Plus, Save, Sparkles, Sun, Sunset, Trash2, Upload, Waves, X } from 'lucide-react'
import { readBackup, slotIds, type SlotId } from '../../core/memorySlots'
import { clockLabel, phaseOf } from '../../core/timeSystem'
import * as store from '../../bridge/gameStore'
import './memory.css'

type Props = { v: store.Snapshot; onLoad: (id: SlotId) => void; onCreate: (id: SlotId) => void; purpose?: 'load' | 'new' | 'save' }
type Decision = { id: SlotId; action: 'delete' | 'new' | 'import' | 'save'; identity: string | null }

export function MemorySlots({ v, onLoad, onCreate, purpose = 'load' }: Props) {
  const [decision, setDecision] = useState<Decision | null>(null)
  const [incoming, setIncoming] = useState<string | null>(null)
  const [feedback, setFeedback] = useState('')
  const picker = useRef<HTMLInputElement>(null)

  function perform(id: SlotId, action: Decision['action']) {
    setDecision(null)
    setFeedback('')
    if(action === 'save') { if(store.saveManual(id))setFeedback('已保存到槽位 '+id+'。') }
    else if (action === 'delete') {
      if (store.deleteSlot(id)) setFeedback('已删除槽位 ' + id + ' 的记忆。')
    } else if (action === 'new') onCreate(id)
    else if (incoming) {
      try {
        if (store.restore(incoming,id)) { setFeedback('已导入槽位 ' + id + '。'); setIncoming(null) }
      } catch (err) { setFeedback(err instanceof Error ? err.message : '无法导入此存档。') }
    }
  }

  function choose(id: SlotId, action: Decision['action']) {
    if (!v.slots[id-1]) { perform(id, action); return }
    setDecision({ id, action, identity: store.slotIdentity(id) })
    setFeedback('')
  }

  function confirm() {
    if (!decision) return
    if (decision.identity !== store.slotIdentity(decision.id)) {
      setDecision(null); setFeedback('这个槽位刚刚发生了变化，请再次选择。'); return
    }
    perform(decision.id, decision.action)
  }

  async function importFile(file?: File) {
    if (!file) return
    try {
      const raw = await file.text()
      readBackup(raw)
      setDecision(null); setIncoming(raw); setFeedback('')
    } catch (error) { setFeedback(error instanceof Error ? error.message : '无法读取存档。') }
  }

  function download() {
    try {
      const data = store.saveText()
      const url = URL.createObjectURL(new Blob([data], {type:'application/json'}))
      const anchor = document.createElement('a')
      anchor.href = url; anchor.download = '深蓝小屋-记忆槽' + v.activeSlot + '.json'; anchor.click()
      setTimeout(() => URL.revokeObjectURL(url),1000)
    } catch (error) { setFeedback(error instanceof Error ? error.message : '无法导出记忆。') }
  }

  return <section className="memory-slots" aria-label="四个记忆槽">
    {incoming && <div className="memory-import-target" role="status"><Upload size={15}/>选择导入位置
      <button aria-label="取消导入" onClick={() => { setIncoming(null); setDecision(null) }}><X size={15}/></button></div>}
    <ol className="memory-list">
      {purpose !== 'new' && <li className="memory-row memory-auto" data-slot="auto">
        <div className="memory-thumb" aria-hidden="true">{v.autosave?.thumbnail ? <img src={v.autosave.thumbnail} alt=""/> : <UiSprite kind="whale"/>}</div>
        <div className="memory-info"><div className="memory-id"><span>AUTO · 自动记忆</span></div>
          <strong>{v.autosave ? '第 '+v.autosave.dayCount+' 天 · '+clockLabel(v.autosave.minutes) : '尚无自动记忆'}</strong>
          {v.autosave && <small className="memory-summary">{v.autosave.summary}</small>}</div>
        <div className="memory-actions"><button className="memory-open" aria-label="读取自动记忆" disabled={!v.autosave || purpose==='save'} onClick={()=>store.loadAutoSlot()}><ChevronRight/><span>读取</span></button></div>
      </li>}
      {slotIds.map(id => {
        const entry = v.slots[id-1]
        const asking = decision?.id === id
        const phase = entry ? phaseOf(entry.state) : 'day'
        const Sky = phase === 'night' ? MoonStar : phase === 'dusk' ? Sunset : Sun
        const action = incoming ? 'import' : purpose === 'save' ? 'save' : purpose === 'new' || !entry ? 'new' : 'load'
        const next = action === 'save' ? entry ? '覆盖保存' : '存入' : action === 'import' ? '导入' : action === 'load' ? '读取' : entry ? '覆盖' : '新建'
        return <li className={'memory-row '+(entry ? 'memory-filled' : 'memory-empty')} key={id} data-slot={id}>
          <div className="memory-thumb" aria-hidden="true">{entry
            ? <img src={entry.thumbnail ?? '/assets/ui/main_menu_bg.png'} alt=""/>
            : <UiSprite kind="whale"/>}</div>
          <div className="memory-info">
            <div className="memory-id"><span>槽位 {String(id).padStart(2,'0')}</span>{v.activeSlot === id && <i title="最近陪伴"/>}</div>
            {entry ? <><strong>第 {entry.dayCount} 天 · {clockLabel(entry.minutes)}</strong>
              <small className="memory-summary">{entry.summary}</small><div className="memory-badges"><span><Sky/>{phase === 'day' ? '晴昼' : phase === 'dusk' ? '黄昏' : '深夜'}</span>
                <span><UiSprite kind="heart"/>{entry.moodText}</span><span title="金币"><UiSprite kind="coin"/>{entry.coins}</span></div></> : <strong>空槽位</strong>}
          </div>
          <div className="memory-actions">
            <button className="memory-open" aria-label={next+'槽位 '+id}
              onClick={() => action === 'load' ? onLoad(id) : choose(id,action)}>
              {action === 'load' ? <ChevronRight/> : action === 'import' ? <Upload/> : <Plus/>}<span>{next}</span>
            </button>
            {entry && !incoming && <button className="memory-trash" aria-label={'删除槽位 '+id} title={'删除槽位 '+id}
              onClick={() => choose(id,'delete')}><Trash2 size={15}/></button>}
          </div>
          {asking && <div className="memory-confirm" role="alertdialog" aria-label={'确认更改槽位 '+id}>
            <strong>{decision.action === 'delete' ? '删除' : '覆盖'}槽位 {id} 的记忆？</strong>
            <button onClick={() => setDecision(null)}>取消</button>
            <button className="memory-confirm-yes" onClick={confirm} aria-label={'确认'+(decision.action==='delete'?'删除':'覆盖')+'槽位 '+id}>
              <Check size={15}/>确认{decision.action === 'delete' ? '删除' : '覆盖'}
            </button>
          </div>}
        </li>
      })}
    </ol>
    <div className="memory-files"><button onClick={() => picker.current?.click()}><Upload/>导入 JSON</button>
      <button disabled={!v.autosave&&!v.slots.some(Boolean)} onClick={download}><Download/>导出当前槽位 JSON</button></div>
    <input hidden ref={picker} type="file" accept=".json,application/json" aria-label="导入存档文件"
      onChange={e=>{const f=e.target.files?.[0]; e.target.value=''; void importFile(f)}}/>
    {feedback && <p role="status" className="memory-feedback"><Sparkles size={14}/>{feedback}</p>}
  </section>
}

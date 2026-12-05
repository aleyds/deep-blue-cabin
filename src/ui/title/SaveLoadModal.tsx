import { UiSprite } from '../UiSprite'
import { useLayoutEffect, useRef } from 'react'
import { FolderOpen, Save, X } from 'lucide-react'
import * as store from '../../bridge/gameStore'
import { MemorySlots } from './MemorySlots'
import './save-load.css'

export function SaveLoadModal({v}: {v:store.Snapshot}) {
  const dialog=useRef<HTMLDialogElement>(null)
  useLayoutEffect(()=>{
    const element=dialog.current!, before=document.activeElement as HTMLElement|null
    element.showModal()
    return ()=>{element.close();if(before?.isConnected)before.focus({preventScroll:true})}
  },[])
  return <dialog ref={dialog} className="save-load-modal" aria-label="水镜记忆簿" onCancel={event=>{event.preventDefault();store.closeMemory()}}>
    <header><h2><UiSprite kind="bow"/>水镜记忆簿</h2><button aria-label="关闭存读档" onClick={store.closeMemory}><X size={20}/></button></header>
    <nav aria-label="存读档模式">
      <button aria-label="保存进度 (SAVE)" aria-pressed={v.memoryMode==='save'} onClick={()=>store.openMemory('save')}><Save size={16}/>保存进度</button>
      <button aria-label="读取记忆 (LOAD)" aria-pressed={v.memoryMode==='load'} onClick={()=>store.openMemory('load')}><FolderOpen size={16}/>读取记忆</button>
    </nav>
    <p className="save-load-note">{v.memoryMode==='save'?'选择一格手动记忆，留下此刻的对白与小屋。':'回到存盘的那一刻，重新选择想说的话。'}</p>
    <MemorySlots v={v} purpose={v.memoryMode ?? 'load'} onLoad={store.loadSlot} onCreate={store.createSlot}/>
  </dialog>
}

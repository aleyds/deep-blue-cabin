import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, EyeOff, X } from 'lucide-react'
import { cgUrl, storyChapters } from '../../data/storyChapters'
import type { CgId } from '../../core/types'
import './gallery.css'

export function CgLightbox({ selected, unlocked, onClose }: { selected: CgId; unlocked: CgId[]; onClose: () => void }) {
  const [current, setCurrent] = useState(selected)
  const [hidden, setHidden] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const close = useRef(onClose)
  close.current = onClose
  const entries = Object.values(storyChapters).filter(chapter => unlocked.includes(chapter.cg))
  const index = entries.findIndex(chapter => chapter.cg === current)
  const chapter = entries[Math.max(0,index)]
  const sequence = entries.map(ch => ch.cg).join(' ')
  function step(delta: number) {
    if (entries.length) setCurrent(entries[(index + delta + entries.length) % entries.length].cg)
  }
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    root.current?.focus({ preventScroll:true })
    return () => { if(before?.isConnected) before.focus({preventScroll:true}) }
  }, [])
  useEffect(() => {
    const ids = sequence.split(' ') as CgId[]
    function key(e: KeyboardEvent) {
      if (e.altKey || e.metaKey || e.ctrlKey) return
      if (e.target instanceof Element && e.target.closest('dialog[open]')) return
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close.current(); return }
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault(); e.stopImmediatePropagation()
        setCurrent(id => ids[(ids.indexOf(id) + (e.key === 'ArrowRight' ? 1 : -1) + ids.length) % ids.length])
      } else if (e.key === 'Tab') {
        const controls = [...(root.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])].filter(b=>b.getClientRects().length)
        if (!controls.length) return
        const idx = controls.indexOf(document.activeElement as HTMLButtonElement)
        e.preventDefault(); e.stopImmediatePropagation()
        controls[(idx + (e.shiftKey ? -1 : 1) + controls.length) % controls.length].focus()
      } else { e.stopPropagation() }
    }
    window.addEventListener('keydown',key,true)
    return () => window.removeEventListener('keydown',key,true)
  }, [sequence])
  if (!chapter) return null
  return createPortal(<div className="cg-lightbox" ref={root} tabIndex={-1} role="dialog" aria-modal="true" aria-label="全屏鉴赏">
    <button type="button" className="cg-image-button" aria-label={hidden ? '显示鉴赏工具' : '隐藏鉴赏工具'} onClick={()=>setHidden(!hidden)}>
      <img src={cgUrl(chapter.cg)} alt={chapter.title} draggable={false}/>
    </button>
    {!hidden && <><div className="cg-top-tools">
      <button type="button" title="隐藏鉴赏工具" aria-label="纯图鉴赏" onClick={()=>setHidden(true)}><EyeOff/></button>
      <button type="button" title="关闭鉴赏" aria-label="关闭鉴赏" onClick={onClose}><X/></button>
    </div><div className="cg-caption">
      <button type="button" aria-label="上一张回忆" title="上一张" disabled={entries.length<2} onClick={()=>step(-1)}><ChevronLeft/></button>
      <div><small>{chapter.label}</small><strong>{chapter.title}</strong></div>
      <button type="button" aria-label="下一张回忆" title="下一张" disabled={entries.length<2} onClick={()=>step(1)}><ChevronRight/></button>
    </div></>}
  </div>,document.body)
}

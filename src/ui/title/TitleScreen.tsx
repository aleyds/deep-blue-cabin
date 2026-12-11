import { UiSprite } from '../UiSprite'
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { ArrowLeft, BookOpen, Expand, Images, Minimize, MoonStar, Music2, NotebookPen, Play, Settings2, SkipForward, Star, Sun, VolumeX } from 'lucide-react'
import type { SlotId } from '../../core/memorySlots'
import { clockLabel, timeOfDay } from '../../core/timeSystem'
import type { Snapshot } from '../../bridge/gameStore'
import { soundManager } from '../../engine/audio/soundManager'
import { SettingsPanel } from '../CompanionPanels'
import { MemorySlots } from './MemorySlots'
import { LivingIllustration } from './LivingIllustration'
import { TitleLogo } from './TitleLogo'
import { GalleryPanel } from './GalleryPanel'
import { cgUrl } from '../../data/storyChapters'
import { APP_VERSION } from '../../data/changelog'
import type { ReleaseNotesEntryProps } from '../ReleaseNotesModal'
import './title.css'

type Section = 'menu' | 'load' | 'new' | 'gallery' | 'settings'
export interface TitleScreenProps extends ReleaseNotesEntryProps {
  v: Snapshot
  leaving: boolean
  onContinue(): void
  onNew(): void
  onLoad(id: SlotId): void
  onCreate(id: SlotId): void
  onRetry(): void
  error: string
}
const names = { menu: '', load: '读取记忆', new: '新的开始', gallery:'回忆画廊', settings: '系统设置' }
const splitGallery = window.matchMedia('(min-width:1050px) and (min-aspect-ratio:1/1)')
function watchGalleryLayout(listener: () => void) {
  splitGallery.addEventListener('change', listener)
  return () => splitGallery.removeEventListener('change', listener)
}

/** Called once after a room has actually opened, including an entry queued during prewarm. */
export async function playTitleEntrance() {
  await soundManager.unlock()
  soundManager.play('enter')
}

function BgmPill() {
  const audio = useSyncExternalStore(soundManager.subscribe, soundManager.getSnapshot)
  return <div className="title-bgm" aria-label="背景音乐">
    <button type="button" className="title-music-main" onClick={async()=>{await soundManager.unlock();soundManager.toggleMuted()}} aria-pressed={!audio.muted} aria-label={audio.muted?'开启背景音乐':'静音背景音乐'} title={audio.muted?'开启背景音乐':'静音背景音乐'}>
      {audio.muted?<VolumeX size={15}/>:<Music2 size={15}/>}
      <span><small>BGM</small><i aria-hidden="true">//</i>{audio.title}</span>
      <b className={'title-beats '+(audio.playing?'is-playing':'')} aria-hidden="true"><i/><i/><i/></b>
    </button>
    <button type="button" className="title-next-music" aria-label="切换下一首 BGM" title="下一首" onClick={()=>{void soundManager.unlock();soundManager.nextTrack()}}><SkipForward size={15}/></button>
  </div>
}

export function TitleScreen({v,leaving,onContinue,onNew,onLoad,onCreate,onRetry,error,onOpenReleaseNotes,releaseNotesUnread}:TitleScreenProps) {
  const [section,setSection]=useState<Section>('menu')
  const wideGallery=useSyncExternalStore(watchGalleryLayout,()=>splitGallery.matches) && section==='gallery'
  const [full,setFull]=useState(Boolean(document.fullscreenElement))
  const [message,setMessage]=useState('')
  const nav=useRef<HTMLElement>(null),panel=useRef<HTMLElement>(null)
  const previous=useRef<HTMLButtonElement|null>(null)
  const slot=[v.autosave,...v.slots].filter(Boolean).sort((a,b)=>(b?.updatedAt??0)-(a?.updatedAt??0))[0]
  const isNight=slot && (slot.atmosphere==='auto'?timeOfDay(slot.minutes):slot.atmosphere)==='night'
  const DayIcon=isNight?MoonStar:Sun
  const open=(value:Section,trigger?:HTMLButtonElement)=>{
    previous.current=trigger??null;setMessage('');setSection(value);soundManager.play('panel')
  }
  const back=useCallback(()=>{
    setSection('menu');soundManager.play('panel')
    requestAnimationFrame(()=>previous.current?.focus({preventScroll:true}))
  },[])
  useEffect(()=>{
    const sync=()=>setFull(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange',sync)
    return ()=>document.removeEventListener('fullscreenchange',sync)
  },[])
  useEffect(()=>{
    if(section==='menu')return
    const id=requestAnimationFrame(()=>panel.current?.querySelector<HTMLButtonElement>('.title-back')?.focus({preventScroll:true}))
    return ()=>cancelAnimationFrame(id)
  },[section])
  useEffect(()=>{
    function keys(event:KeyboardEvent){
      if(v.story || leaving || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey)return
      const focused=document.activeElement as HTMLElement|null
      if(section!=='menu'){
        if(event.key==='Escape'){event.preventDefault();back();return}
        if(wideGallery && (event.key==='Tab' || nav.current?.contains(focused)))return
        if((event.key==='Tab'||event.key==='ArrowDown'||event.key==='ArrowUp') && panel.current){
          const items=[...panel.current.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select,textarea,[tabindex="0"]')].filter(el=>el.getClientRects().length>0)
          if(event.key!=='Tab'){
            if(!items.length||focused?.matches('input,select,textarea'))return
            const index=items.indexOf(focused as HTMLElement)
            event.preventDefault()
            items[(index+(event.key==='ArrowDown'?1:-1)+items.length)%items.length]?.focus()
          }else if(items.length && event.shiftKey && (focused===items[0]||!panel.current.contains(focused))){event.preventDefault();items.at(-1)?.focus()}
          else if(items.length && !event.shiftKey && (focused===items.at(-1)||!panel.current.contains(focused))){event.preventDefault();items[0].focus()}
        }
        return
      }
      const items=[...(nav.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')??[])]
      if(!items.length)return
      if(event.key==='ArrowDown'||event.key==='ArrowUp'){
        event.preventDefault()
        const i=items.indexOf(focused as HTMLButtonElement)
        const next=i<0?(event.key==='ArrowDown'?0:items.length-1):(i+(event.key==='ArrowDown'?1:-1)+items.length)%items.length
        items[next]?.focus({preventScroll:true})
      }else if(event.key==='Enter' && !(focused?.closest('button,a,input,select,textarea'))){
        event.preventDefault();items[0]?.click()
      }
    }
    window.addEventListener('keydown',keys)
    return ()=>window.removeEventListener('keydown',keys)
  },[section,leaving,back,v.story,wideGallery])
  async function fullscreen() {
    soundManager.play('click')
    try {
      if(document.fullscreenElement)await document.exitFullscreen()
      else if(document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen()
      else setMessage('此浏览器暂不支持全屏。')
    }catch{setMessage('此浏览器暂时无法切换全屏。')}
  }
  const newGame=(button:HTMLButtonElement)=>{
    if(v.slots.every(Boolean))open('new',button)
    else requestEntry(onNew)
  }
  function requestEntry(action:()=>void) {
    void soundManager.unlock()
    action()
  }
  const load=(id:SlotId)=>requestEntry(()=>onLoad(id))
  const create=(id:SlotId)=>requestEntry(()=>onCreate(id))
  return <section className={'title-screen'+(section==='menu'?'':' has-panel')+(leaving?' is-leaving':'')+(v.story&&!v.story.closing?' is-replaying':'')}
    data-menu={section} aria-label="深蓝小屋主标题页" inert={leaving||Boolean(v.story)}>
    <LivingIllustration active={section==='menu'&&!leaving&&!v.story} wallpaper={v.gallery.titleWallpaper ? cgUrl(v.gallery.titleWallpaper):undefined}/>
    <div className="title-edge-wash" aria-hidden="true"/>
    <h1 className="title-brand"><TitleLogo/></h1>
    {section==='menu'&&<button type="button" className="title-release-notes" aria-haspopup="dialog"
      aria-description={releaseNotesUnread?'有未读更新':undefined} onClick={onOpenReleaseNotes}>
      <NotebookPen size={16} aria-hidden="true"/>更新公告
      {releaseNotesUnread&&<i className="release-notes-unread" aria-hidden="true"/>}
    </button>}
    <nav className="title-menu" ref={nav} aria-label="主菜单" inert={(section!=='menu'&&!wideGallery)||leaving} aria-hidden={(section!=='menu'&&!wideGallery)||leaving||undefined} onPointerOver={e=>{const b=(e.target as HTMLElement).closest('button');if(b&&!b.contains(e.relatedTarget as Node|null))soundManager.play('hover')}}>
      <button type="button" className="title-choice title-primary" onClick={e=>slot?requestEntry(onContinue):newGame(e.currentTarget)}>
        <span className="title-command"><UiSprite kind="bow"/><strong>{slot?'继续陪伴':'新的开始'}</strong><small>{slot?'继续旅程':'初入小屋'}</small></span>
        {slot&&<span className="title-memory-info"><DayIcon size={16}/><span>第 {slot.dayCount} 天 · {clockLabel(slot.minutes)}</span><i/><span>心情：{slot.moodText}</span></span>}
      </button>
      {slot&&<button type="button" className="title-choice title-secondary" onClick={e=>newGame(e.currentTarget)}><Star size={21}/><strong>新的开始</strong><small>初入小屋</small></button>}
      <button type="button" className="title-choice title-secondary" onClick={e=>open('load',e.currentTarget)}><BookOpen size={21}/><strong>读取记忆</strong><small>水镜手账</small></button>
      <button type="button" className="title-choice title-secondary title-gallery-choice" aria-label="回忆画廊" aria-expanded={section==='gallery'} onClick={e=>section==='gallery'?back():open('gallery',e.currentTarget)}><Images size={21}/><strong>回忆画廊</strong><small>{v.gallery.unlockedCgs.length}/5 珍藏</small></button>
      <div className="title-system-row">
        <button type="button" className="title-choice title-secondary" onClick={e=>open('settings',e.currentTarget)}><Settings2 size={21}/><strong>系统设置</strong><small>偏好与AI</small></button>
        <button type="button" className="title-choice title-fullscreen" onClick={fullscreen} aria-label={full?'退出全屏':'进入全屏'} title={full?'退出全屏':'进入全屏'}>{full?<Minimize size={19}/>:<Expand size={19}/>}</button>
      </div>
      {(error||message)&&<div className="title-error" role="status"><span>{error||message}</span>{error&&<button type="button" onClick={onRetry}>重新准备</button>}</div>}
    </nav>
    {section!=='menu'&&!leaving&&<aside className={'title-subpanel'+(section==='gallery'?' title-gallery-panel':'')} role="dialog" aria-modal={!wideGallery} aria-labelledby="title-panel-heading" ref={panel} key={section}>
      <header className="title-panel-head"><button type="button" className="title-back" aria-label="返回主菜单" title="返回主菜单" onClick={back}><ArrowLeft size={19}/></button><UiSprite kind="bow"/><h2 id="title-panel-heading">{names[section]}</h2></header>
      <div className="title-panel-body">{section==='settings'?<SettingsPanel v={v} onLoad={load} onCreate={create} releaseNotesUnread={releaseNotesUnread} onOpenReleaseNotes={onOpenReleaseNotes}/>:section==='gallery'?<GalleryPanel v={v}/>:<MemorySlots v={v} purpose={section==='new'?'new':'load'} onLoad={load} onCreate={create}/>}</div>
    </aside>}
    <footer className="title-footer"><span className="title-version"><span>↑↓ 键盘导航 · Enter 确认</span><i/>v{APP_VERSION} DeepSeek Whale Maid</span><BgmPill/></footer>
    <div className="title-arrival" aria-hidden="true"/>
  </section>
}

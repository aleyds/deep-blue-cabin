import { UiSprite } from '../UiSprite'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Armchair, Check, CircleAlert, Frame, Grid2X2, Layers, LockKeyhole, Package, RotateCw, X } from 'lucide-react'
import * as store from '../../bridge/gameStore'
import { followBuildAnchor } from '../../bridge/scenePort'
import { validatePlacement } from '../../core/gridSystem'
import type { FurnitureKind, Layer, Placement, Rotation } from '../../core/types'
import { furnitureCatalog } from '../../data/furnitureCatalog'
import { FurnitureArt } from './FurnitureArt'
import './build.css'

const layers = [{id:'floor', name:'地面', Icon:Grid2X2}, {id:'wall', name:'墙面', Icon:Frame}, {id:'surface', name:'桌面', Icon:Layers}] as const

function BuildAction({label,title,children,apply,disabled,className}:{label:string;title?:string;children:ReactNode;apply:()=>void;disabled?:boolean;className?:string}) {
  const start=useRef<{id:number;x:number;y:number}|null>(null), handled=useRef(-Infinity)
  return <button type="button" aria-label={label} title={title??label} disabled={disabled} className={className}
    onPointerDown={e=>{if(e.pointerType==='touch')start.current={id:e.pointerId,x:e.clientX,y:e.clientY}}}
    onPointerCancel={()=>{start.current=null}}
    onPointerUp={e=>{
      const press=start.current;start.current=null
      if(e.pointerType==='touch'&&press?.id===e.pointerId&&Math.hypot(e.clientX-press.x,e.clientY-press.y)<10){
        e.preventDefault(); handled.current=performance.now(); apply()
      }
    }} onClick={e=>{if(e.detail===0||performance.now()-handled.current>650)apply()}}>{children}</button>
}

export function BuildRibbon({v}:{v:store.Snapshot}) {
  const {game, selection} = v
  const selectedRoomItem = selection ? game.room.find(x=>x.id===selection.id) : undefined
  const [source,setSource] = useState<'room'|'bag'>(()=>selection && !selectedRoomItem ? 'bag':'room')
  const [layer,setLayer] = useState<Layer|null>(null)
  const dock = useRef<HTMLElement>(null), toolbar = useRef<HTMLDivElement>(null)
  const strip = useRef<HTMLDivElement>(null)
  const selectionId=selection?.id
  const validity=useMemo(()=>selection ? validatePlacement(game,selection):null,[game.room, selection, Math.round(game.character.pos.x), Math.round(game.character.pos.z)])
  const entries = useMemo(()=>source==='room' ? game.room.map(item=>({key:item.id,kind:item.kind,item,count:1})) : (Object.entries(game.inventory) as [FurnitureKind,number][]).filter(([,count])=>count>0).map(([kind,count])=>({key:kind,kind,count,item:undefined as Placement|undefined})),[source,game.room,game.inventory])
  const visible=entries.filter(it=>!layer || furnitureCatalog[it.kind].layer===layer)
  useEffect(()=>{ if(strip.current)strip.current.scrollLeft=0 },[source,layer])
  useLayoutEffect(()=>followBuildAnchor(p=>{
    const el=toolbar.current
    if (!el) return
    if (!p || p.id!==selectionId) {el.hidden=true;return}
    // Follow projection in client pixels; keep controls above the furniture strip on narrow displays.
    const bottom=(dock.current?.getBoundingClientRect().top ?? window.innerHeight)-13
    el.hidden=false
    el.style.left=`${Math.max(83,Math.min(window.innerWidth-83,p.x))}px`
    el.style.top=`${Math.max(90,Math.min(bottom,p.y-8))}px`
  }),[selectionId])
  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{
      if (e.key!=='Escape' || e.defaultPrevented) return
      if (store.read().selection) store.select(null)
      else store.closePanel()
    }
    window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key)
  },[])
  const changeSource=(next:'room'|'bag')=>{
    if(next===source)return
    setSource(next);setLayer(null);store.select(null)
  }
  const chooseLayer=(next:Layer)=>{
    setLayer(layer===next?null:next)
    if(layer!==next && selection && furnitureCatalog[selection.kind].layer!==next)store.select(null)
  }
  return <>
    {selection && <div ref={toolbar} hidden className="build-follow-tools" role="toolbar" aria-label="选中家具操作">
      <BuildAction title="旋转 90°（R）" label="旋转家具" apply={()=>store.select({...selection,rot:((selection.rot+1)%4) as Rotation})}><RotateCw/></BuildAction>
      <BuildAction label="收回背包" apply={()=>selectedRoomItem ? store.dispatch({type:'store',id:selection.id}) : store.select(null)}><Package/></BuildAction>
      <BuildAction className="build-confirm" label="确认放置" disabled={!validity?.ok} apply={()=>store.dispatch({type:'place',item:selection})}><Check/></BuildAction>
    </div>}
    <section ref={dock} className="build-ribbon" aria-label="家具布置船坞">
      {validity && !validity.ok && <div className="build-conflict" role="status"><CircleAlert size={16}/>{validity.reason}</div>}
      <header className="build-ribbon-head"><UiSprite kind="bow"/>
        <div className="build-origin" aria-label="家具来源" role="group">
          <button type="button" aria-pressed={source==='room'} onClick={()=>changeSource('room')}><Armchair/>房间家具</button>
          <button type="button" aria-pressed={source==='bag'} onClick={()=>changeSource('bag')}><Package/>背包待摆</button>
        </div>
        <div className="build-layer" aria-label="放置层" role="group">{layers.map(({id,name,Icon})=><button key={id} type="button" onClick={()=>chooseLayer(id)} aria-pressed={layer===id}><Icon/>{name}</button>)}</div>
        <button type="button" className="build-exit" aria-label="退出建造" title="退出建造" onClick={store.closePanel}><X/></button>
      </header>
      <div ref={strip} className="build-film" aria-label={source==='room'?'房间家具列表':'待摆家具列表'} onWheel={e=>{if(Math.abs(e.deltaY)>Math.abs(e.deltaX))e.currentTarget.scrollLeft+=e.deltaY}}>
        {visible.map(({key,kind,item,count})=>{
          const def=furnitureCatalog[kind], isSelected=item?item.id===selectionId:selection?.kind===kind&&!selectedRoomItem
          return <button key={key} type="button" className="build-film-card" aria-label={(source==='room'?'选择':'摆放')+def.name} aria-pressed={isSelected}
            disabled={!!def.locked} onClick={()=>item?store.select({...item}):store.selectStock(kind)}>
            <span className={'build-paint build-paint-'+def.layer}><FurnitureArt kind={kind}/></span>
            {def.locked && <LockKeyhole className="build-count" size={13}/>}{source==='bag'&&<span className="build-count">×{count}</span>}
            <span className="build-card-title">{def.name}</span>
          </button>
        })}
        {!visible.length&&<span className="build-film-empty"><UiSprite kind="whale"/>{source==='bag'?'背包里暂无这类家具':'房间里暂无这类家具'}</span>}
      </div>
    </section>
  </>
}

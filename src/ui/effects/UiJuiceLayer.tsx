import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { UiSprite } from '../UiSprite'
import { soundManager } from '../../engine/audio/soundManager'
import { COIN_FLIGHT_MS, COIN_STAGGER_MS, coinFlightControl, createJuiceQueue, emitUiJuice, quadraticBezier, recordJuiceTapOrigin, subscribeUiJuice, type JuicePoint, type UiJuiceEvent } from './uiJuice'
import './ui-juice.css'

const motionMedia=()=>window.matchMedia('(prefers-reduced-motion: reduce)')
const subscribeMotion=(fn:()=>void)=>{const media=motionMedia();media.addEventListener('change',fn);return ()=>media.removeEventListener('change',fn)}
function visible(element:HTMLElement|null):element is HTMLElement {
  if(!element?.isConnected)return false
  const rect=element.getBoundingClientRect()
  if(!rect.width || !rect.height)return false
  for(let node:HTMLElement|null=element;node;node=node.parentElement){
    const style=getComputedStyle(node)
    if(node.hidden || node.inert || style.display==='none' || style.visibility==='hidden' || Number(style.opacity)<.03)return false
  }
  return true
}
const originStyle=(point:JuicePoint)=>({'--juice-x':point.x+'px','--juice-y':point.y+'px'} as CSSProperties)
const walletBounces=new WeakMap<HTMLElement,{timer:number}>()
function bounceWallet(wallet:HTMLElement):()=>void {
  const previous=walletBounces.get(wallet)
  if(previous)window.clearTimeout(previous.timer)
  wallet.classList.remove('is-bouncing');void wallet.offsetWidth;wallet.classList.add('is-bouncing')
  const token={timer:0}
  const clear=()=>{if(walletBounces.get(wallet)===token){wallet.classList.remove('is-bouncing');walletBounces.delete(wallet)}}
  token.timer=window.setTimeout(clear,360);walletBounces.set(wallet,token)
  return ()=>{if(walletBounces.get(wallet)===token){window.clearTimeout(token.timer);clear()}}
}

function Spark({index,total=8,bubble=false,reduced=false}:{index:number;total?:number;bubble?:boolean;reduced?:boolean}) {
  const angle=index*Math.PI*2/total,distance=total>5?42+index%3*12:20+index%3*4
  return <i className={'juice-spark'+(bubble?' is-bubble':'')} style={{'--dx':(reduced?0:Math.cos(angle)*distance)+'px','--dy':(reduced?0:Math.sin(angle)*distance)+'px','--spin':(index*47)+'deg'} as CSSProperties}/>
}

function Coin({origin,index,total,reduced}:{origin:JuicePoint;index:number;total:number;reduced:boolean}) {
  const ref=useRef<HTMLSpanElement>(null)
  useEffect(()=>{
    if(reduced)return
    const element=ref.current!,start=performance.now()+index*COIN_STAGGER_MS
    let raf=0,last=performance.now(),destination={x:origin.x+(index-total/2)*18,y:origin.y-100-index*4}
    let clearBounce=()=>{}
    const tick=(now:number)=>{
      const phase=(now-start)/COIN_FLIGHT_MS,dt=Math.max(0,Math.min(.1,(now-last)/1000));last=now
      if(phase<0){element.style.opacity='0';raf=requestAnimationFrame(tick);return}
      const target=document.querySelector<HTMLElement>('[data-hud="coins"]'),hasWallet=visible(target)
      const box=hasWallet?target.getBoundingClientRect():null
      const aim=box?{x:box.left+box.width/2,y:box.top+box.height/2}:{x:origin.x+(index-total/2)*18,y:origin.y-100-index*4}
      const blend=1-Math.exp(-dt/.055)
      destination={x:destination.x+(aim.x-destination.x)*blend,y:destination.y+(aim.y-destination.y)*blend}
      const t=Math.min(1,phase),point=quadraticBezier(origin,coinFlightControl(origin,destination,index),destination,t)
      element.classList.toggle('is-star',!hasWallet)
      element.style.transform=`translate(${point.x-14}px,${point.y-14}px) rotate(${index*23+t*280}deg) scale(${hasWallet?1:1-t*.65})`
      element.style.opacity=String(hasWallet?1:Math.max(0,1-Math.max(0,t-.65)/.35))
      if(t<1){raf=requestAnimationFrame(tick);return}
      element.style.opacity='0'
      if(hasWallet && (index===0 || index===total-1)){
        clearBounce=bounceWallet(target)
        soundManager.play('coin')
      }
    }
    raf=requestAnimationFrame(tick)
    return ()=>{cancelAnimationFrame(raf);clearBounce()}
  },[origin.x,origin.y,index,total,reduced])
  return <span ref={ref} className={'juice-coin'+(reduced?' reduced':'')} style={reduced?{left:origin.x-14,top:origin.y-14}:undefined}><UiSprite kind="coin"/><i className="juice-coin-star"/><i className="juice-coin-trail"/></span>
}

function RibbonShine({reduced}:{reduced:boolean}) {
  const [ribbons,setRibbons]=useState<DOMRect[]>([])
  useLayoutEffect(()=>{
    const targets=[...document.querySelectorAll<HTMLElement>('.drawer-header,.work-receipt-title,.save-load-head,.story-name,.title-panel-head')].filter(visible)
    setRibbons(targets.map(target=>target.getBoundingClientRect()))
    targets.forEach(target=>target.classList.add('ribbon-sheen'))
    return ()=>targets.forEach(target=>target.classList.remove('ribbon-sheen'))
  },[])
  return <>{ribbons.map((rect,index)=><span key={index} className={'juice-ribbon'+(reduced?' reduced':'')} style={{left:rect.left,top:rect.top,width:rect.width,height:rect.height}}><i/></span>)}</>
}

function JuiceEffect({event,reduced}:{event:UiJuiceEvent;reduced:boolean}) {
  if(event.type==='coinBurst')return <>{Array.from({length:reduced?2:event.count??8},(_,index)=><Coin key={index} origin={event} index={index} total={reduced?2:event.count??8} reduced={reduced}/>)}</>
  if(event.type==='bondLevelUp')return <><div className="juice-bond" style={originStyle(event)}>
    {Array.from({length:reduced?4:20},(_,index)=><i key={index} className="juice-confetti" style={{'--dx':(reduced?0:(index-9.5)*18)+'px','--dy':(reduced?0:100+index%4*16)+'px','--spin':(index*63)+'deg','--color':['#86c4ee','#f6aabc','#ffe39b'][index%3]} as CSSProperties}/>)}
    {Array.from({length:reduced?2:5},(_,index)=><span key={index} className="juice-heart" style={{'--dx':(reduced?0:(index-2)*36)+'px','--dy':(reduced?0:-80-index%3*15)+'px','--delay':(index*45)+'ms'} as CSSProperties}><UiSprite kind="heart"/></span>)}
  </div><RibbonShine reduced={reduced}/></>
  if(event.type==='purchase')return <div className="juice-purchase" style={originStyle(event)}>
    {[0,1].map(index=><span key={index} className="juice-purchase-coin" style={{'--dx':(reduced?0:index?20:-20)+'px','--dy':(reduced?0:-38-index*12)+'px'} as CSSProperties}><UiSprite kind="coin"/></span>)}
    <strong className="juice-price">−{event.amount}</strong><Spark index={0} total={4} reduced={reduced}/><Spark index={2} total={4} reduced={reduced}/>
  </div>
  const stamp=event.type==='stamp',total=reduced?2:stamp?8:5
  return <div className={'juice-pop'+(stamp?' juice-stamp':' juice-tap')+(stamp&&event.great?' is-great':'')} style={originStyle(event)}>
    {stamp&&!reduced&&<i className="juice-shockwave"/>}{Array.from({length:total},(_,index)=><Spark key={index} index={index} total={total} bubble={!stamp&&index%2===1} reduced={reduced}/>)}</div>
}

export function UiJuiceLayer({overlayKey}:{overlayKey:string}) {
  const [queue]=useState(createJuiceQueue),layer=useRef<HTMLDivElement>(null)
  const [popoverSupport,setPopoverSupport]=useState(()=>typeof HTMLElement.prototype.showPopover==='function')
  const [fallbackHost,setFallbackHost]=useState<HTMLDialogElement|null>(null)
  const items=useSyncExternalStore(queue.subscribe,queue.read)
  const reduced=useSyncExternalStore(subscribeMotion,()=>motionMedia().matches)
  const reducedRef=useRef(reduced)
  reducedRef.current=reduced
  useEffect(()=>{
    const shakes=new Map<number,{receipt:HTMLElement;animation?:Animation;originalTranslate:string}>()
    const unsubscribe=subscribeUiJuice(event=>{
      if(event.type==='stamp'){
        soundManager.play('stamp')
        if(!reducedRef.current && event.receipt?.isConnected){
          const receipt=event.receipt;receipt.classList.add('is-stamp-shaking')
          const originalTranslate=receipt.style.translate
          const animation=typeof receipt.animate==='function'?receipt.animate([
            {translate:'0 0'},{translate:'0 2.5px',offset:.3},{translate:'0 -1.1px',offset:.62},{translate:'0 0'},
          ],{duration:140,easing:'ease-out'}):undefined
          if(!animation)receipt.style.translate='0 2.5px'
          const timer=window.setTimeout(()=>{receipt.classList.remove('is-stamp-shaking');animation?.cancel();receipt.style.translate=originalTranslate;shakes.delete(timer)},140)
          shakes.set(timer,{receipt,animation,originalTranslate})
        }
      }
      if(event.type==='bondLevelUp')soundManager.play('levelup')
      if(event.type==='coinBurst' && reducedRef.current)soundManager.play('coin')
      queue.add(event)
    })
    const click=(event:MouseEvent)=>{
      const button=event.target instanceof Element?event.target.closest<HTMLButtonElement>('button'):null
      if(!button || button.disabled || button.closest('[inert]'))return
      const rect=button.getBoundingClientRect()
      const point=event.detail===0?{x:rect.left+rect.width/2,y:rect.top+rect.height/2}:{x:event.clientX,y:event.clientY}
      const price=Number(button.dataset.price)
      recordJuiceTapOrigin({...point,...(Number.isFinite(price)?{price}:{})});emitUiJuice({...point,type:'tapSparkle'})
    }
    document.addEventListener('click',click,true)
    return ()=>{
      unsubscribe();document.removeEventListener('click',click,true);recordJuiceTapOrigin(null);queue.dispose()
      for(const [timer,{receipt,animation,originalTranslate}] of shakes){window.clearTimeout(timer);receipt.classList.remove('is-stamp-shaking');animation?.cancel();receipt.style.translate=originalTranslate}
    }
  },[queue])
  useLayoutEffect(()=>{
    const element=layer.current!
    if(!popoverSupport){setFallbackHost([...document.querySelectorAll<HTMLDialogElement>('dialog[open]')].at(-1)??null);return}
    if(typeof element.showPopover!=='function'){setPopoverSupport(false);return}
    try {if(element.matches(':popover-open'))element.hidePopover();if(items.length)element.showPopover()}
    catch {setPopoverSupport(false)}
  },[items.length,overlayKey,popoverSupport,fallbackHost])
  const content=<div ref={layer} popover={popoverSupport?'manual':undefined} className="ui-juice-layer" aria-hidden="true" data-active={items.length>0} data-reduced-motion={reduced}>
    {items.map(item=><div key={item.id} className="ui-juice-effect" data-juice={item.event.type}><JuiceEffect event={item.event} reduced={reduced}/></div>)}
  </div>
  return !popoverSupport&&fallbackHost?createPortal(content,fallbackHost):content
}

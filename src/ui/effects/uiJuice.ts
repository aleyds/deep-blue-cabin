export interface JuicePoint { x:number; y:number }
export interface JuiceTapOrigin extends JuicePoint {price?:number}
export type UiJuiceEvent =
  | (JuicePoint & {type:'stamp';great?:boolean;receipt?:HTMLElement})
  | (JuicePoint & {type:'coinBurst';count?:number;amount?:number})
  | (JuicePoint & {type:'bondLevelUp'})
  | (JuicePoint & {type:'tapSparkle'})
  | (JuicePoint & {type:'purchase';amount:number})

const listeners=new Set<(event:UiJuiceEvent)=>void>()
let tapOrigin:JuiceTapOrigin|null=null
export function emitUiJuice(event:UiJuiceEvent):void { for(const listener of [...listeners])listener(event) }
export function subscribeUiJuice(listener:(event:UiJuiceEvent)=>void):()=>void {
  listeners.add(listener)
  return ()=>{listeners.delete(listener)}
}
export function recordJuiceTapOrigin(origin:JuiceTapOrigin|null):void {tapOrigin=origin}
export function getJuiceTapOrigin():JuiceTapOrigin {
  return tapOrigin ?? {x:typeof window==='undefined'?0:window.innerWidth/2,y:typeof window==='undefined'?0:window.innerHeight/2}
}

export function quadraticBezier(start:JuicePoint,control:JuicePoint,end:JuicePoint,t:number):JuicePoint {
  const p=Math.max(0,Math.min(1,t)),a=(1-p)*(1-p),b=2*(1-p)*p,c=p*p
  return {x:a*start.x+b*control.x+c*end.x,y:a*start.y+b*control.y+c*end.y}
}
export function coinFlightControl(start:JuicePoint,end:JuicePoint,index:number):JuicePoint {
  return {x:(start.x+end.x)/2+Math.sin(index*1.7)*36,y:Math.min(start.y,end.y)-110-index*5}
}
export const COIN_FLIGHT_MS=620,COIN_STAGGER_MS=45
export function juiceLifetime(event:UiJuiceEvent):number {
  if(event.type==='tapSparkle')return 360
  if(event.type==='stamp')return 720
  if(event.type==='purchase')return 760
  if(event.type==='bondLevelUp')return 1400
  return COIN_FLIGHT_MS+COIN_STAGGER_MS*((event.count??8)-1)+400
}
export interface UiJuiceItem {id:number;event:UiJuiceEvent}
export function createJuiceQueue() {
  let items:UiJuiceItem[]=[],sequence=0
  const changes=new Set<()=>void>(),timers=new Map<number,ReturnType<typeof setTimeout>>()
  const notify=()=>{for(const fn of [...changes])fn()}
  const clear=()=>{for(const timer of timers.values())clearTimeout(timer);timers.clear();items=[];notify()}
  return {
    read:()=>items,
    subscribe(fn:()=>void){changes.add(fn);return ()=>{changes.delete(fn)}},
    add(event:UiJuiceEvent){
      const id=++sequence
      items=[...items,{id,event}];notify()
      timers.set(id,setTimeout(()=>{timers.delete(id);items=items.filter(item=>item.id!==id);notify()},juiceLifetime(event)))
    },
    clear,
    dispose(){clear();changes.clear()},
  }
}

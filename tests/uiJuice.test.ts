import { afterEach, describe, expect, it, vi } from 'vitest'
import { COIN_FLIGHT_MS, COIN_STAGGER_MS, coinFlightControl, createJuiceQueue, emitUiJuice, getJuiceTapOrigin, juiceLifetime, quadraticBezier, recordJuiceTapOrigin, subscribeUiJuice, type UiJuiceEvent } from '../src/ui/effects/uiJuice'

afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();recordJuiceTapOrigin(null)})

describe('UI juice event bus',()=>{
  it('dispatches all five effects synchronously and unsubscribes cleanly',()=>{
    const first=vi.fn(),second=vi.fn(),offFirst=subscribeUiJuice(first),offSecond=subscribeUiJuice(second)
    const events:UiJuiceEvent[]=[
      {type:'stamp',x:10,y:20,great:true},{type:'coinBurst',x:30,y:40,count:6,amount:75},
      {type:'bondLevelUp',x:50,y:60},{type:'tapSparkle',x:70,y:80},{type:'purchase',x:90,y:100,amount:36},
    ]
    events.forEach(emitUiJuice)
    expect(first.mock.calls.map(([event])=>event)).toEqual(events)
    expect(second).toHaveBeenCalledTimes(5)
    offFirst();emitUiJuice(events[0]);expect(first).toHaveBeenCalledTimes(5);expect(second).toHaveBeenCalledTimes(6)
    offSecond();emitUiJuice(events[1]);expect(second).toHaveBeenCalledTimes(6)
  })

  it('supports a listener removing itself during dispatch without losing the other listener',()=>{
    const received:UiJuiceEvent[]=[]
    let remove=()=>{}
    remove=subscribeUiJuice(()=>remove())
    const off=subscribeUiJuice(event=>received.push(event)),event:UiJuiceEvent={type:'tapSparkle',x:10,y:10}
    emitUiJuice(event);emitUiJuice(event)
    expect(received).toEqual([event,event]);off()
  })

  it('retains actual pointer or keyboard button origin and price without changing the emitted event',()=>{
    vi.stubGlobal('window',{innerWidth:1280,innerHeight:720})
    expect(getJuiceTapOrigin()).toEqual({x:640,y:360})
    recordJuiceTapOrigin({x:45,y:68,price:36})
    expect(getJuiceTapOrigin()).toEqual({x:45,y:68,price:36})
  })
})

describe('effect lifetime and cleanup',()=>{
  it('expires tap, paper impact, purchases, coin flights and confetti independently',()=>{
    vi.useFakeTimers()
    const queue=createJuiceQueue(),changed=vi.fn(),off=queue.subscribe(changed)
    const events:UiJuiceEvent[]=[{type:'tapSparkle',x:0,y:0},{type:'stamp',x:0,y:0},{type:'purchase',x:0,y:0,amount:12},
      {type:'coinBurst',x:0,y:0,count:8},{type:'bondLevelUp',x:0,y:0}]
    events.forEach(event=>queue.add(event))
    expect(queue.read()).toHaveLength(5)
    expect(vi.getTimerCount()).toBe(5)
    vi.advanceTimersByTime(360);expect(queue.read().map(item=>item.event.type)).not.toContain('tapSparkle')
    vi.advanceTimersByTime(400);expect(queue.read().map(item=>item.event.type)).toEqual(['coinBurst','bondLevelUp'])
    vi.advanceTimersByTime(1000);expect(queue.read()).toEqual([]);expect(vi.getTimerCount()).toBe(0)
    expect(changed).toHaveBeenCalledTimes(10);off();queue.dispose()
  })

  it('clears pending timers and subscribers when the layer unmounts',()=>{
    vi.useFakeTimers()
    const queue=createJuiceQueue(),changed=vi.fn(),unsubscribe=subscribeUiJuice(queue.add)
    queue.subscribe(changed)
    emitUiJuice({type:'coinBurst',x:30,y:20,count:8})
    emitUiJuice({type:'bondLevelUp',x:30,y:20})
    expect(queue.read()).toHaveLength(2)
    unsubscribe();queue.dispose()
    const calls=changed.mock.calls.length
    expect(queue.read()).toEqual([]);expect(vi.getTimerCount()).toBe(0)
    emitUiJuice({type:'stamp',x:30,y:20});vi.advanceTimersByTime(3000)
    expect(changed).toHaveBeenCalledTimes(calls);expect(queue.read()).toEqual([])
  })

  it('keeps the last staggered coin alive through its wallet bounce',()=>{
    expect(COIN_FLIGHT_MS).toBe(620)
    expect(COIN_STAGGER_MS).toBe(45)
    expect(juiceLifetime({type:'coinBurst',x:0,y:0,count:8})).toBeGreaterThanOrEqual(620+7*45+360)
    expect(juiceLifetime({type:'coinBurst',x:0,y:0,count:6})).toBeGreaterThanOrEqual(620+5*45+360)
  })
})

describe('coin arc',()=>{
  it('starts at the reward, follows the quadratic control point, and finishes exactly at the wallet',()=>{
    const start={x:600,y:500},end={x:120,y:650},control=coinFlightControl(start,end,0)
    expect(control.y).toBeLessThan(start.y)
    expect(quadraticBezier(start,control,end,0)).toEqual(start)
    expect(quadraticBezier(start,control,end,1)).toEqual(end)
    expect(quadraticBezier(start,control,end,.5)).toEqual({x:(start.x+2*control.x+end.x)/4,y:(start.y+2*control.y+end.y)/4})
    expect(quadraticBezier(start,control,end,-1)).toEqual(start)
    expect(quadraticBezier(start,control,end,2)).toEqual(end)
  })

  it('gives adjacent coins distinct arcs while preserving their shared destination',()=>{
    const start={x:600,y:500},end={x:100,y:650}
    expect(coinFlightControl(start,end,0)).not.toEqual(coinFlightControl(start,end,1))
    for(let index=0;index<8;index++)expect(quadraticBezier(start,coinFlightControl(start,end,index),end,1)).toEqual(end)
  })
})

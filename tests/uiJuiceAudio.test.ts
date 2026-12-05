import { describe, expect, it, vi } from 'vitest'
import { Arranger, type SoundEffect } from '../src/engine/audio/arranger'

function param(){return {value:0,setValueAtTime:vi.fn(),exponentialRampToValueAtTime:vi.fn()}}
function audio(){
  const oscillators:Array<{type:string;frequency:ReturnType<typeof param>;connect:ReturnType<typeof vi.fn>;disconnect:ReturnType<typeof vi.fn>;start:ReturnType<typeof vi.fn>;stop:ReturnType<typeof vi.fn>;onended:(()=>void)|null}>=[]
  const gains:Array<{gain:ReturnType<typeof param>;connect:ReturnType<typeof vi.fn>;disconnect:ReturnType<typeof vi.fn>}>=[]
  const context={
    sampleRate:8000,currentTime:5,
    createBuffer:()=>({getChannelData:()=>new Float32Array(960)}),
    createOscillator:()=>{const node={type:'sine',frequency:param(),connect:vi.fn(),disconnect:vi.fn(),start:vi.fn(),stop:vi.fn(),onended:null as (()=>void)|null};oscillators.push(node);return node},
    createGain:()=>{const node={gain:param(),connect:vi.fn(),disconnect:vi.fn()};gains.push(node);return node},
  }
  const out={connect:vi.fn(),disconnect:vi.fn()} as unknown as AudioNode
  return {arranger:new Arranger(context as unknown as AudioContext),oscillators,gains,out}
}

describe('storybook juice sounds',()=>{
  it.each(['stamp','coin','levelup'] as SoundEffect[])('synthesizes %s and disconnects every finished voice',effect=>{
    const sound=audio()
    expect(()=>sound.arranger.effect(sound.out,effect)).not.toThrow()
    expect(sound.oscillators.length).toBeGreaterThan(0)
    for(const oscillator of sound.oscillators){
      expect(oscillator.start).toHaveBeenCalledTimes(1)
      expect(oscillator.stop).toHaveBeenCalledTimes(1)
      expect(oscillator.stop.mock.calls[0][0]).toBeGreaterThan(oscillator.start.mock.calls[0][0])
      oscillator.onended?.();expect(oscillator.disconnect).toHaveBeenCalledTimes(1)
    }
    for(const gain of sound.gains)expect(gain.disconnect).toHaveBeenCalledTimes(1)
  })

  it('combines a 135-to-68 Hz paper thump with brighter crystal voices for the stamp',()=>{
    const sound=audio();sound.arranger.effect(sound.out,'stamp')
    expect(sound.oscillators).toHaveLength(3)
    expect(sound.oscillators[0].type).toBe('triangle')
    expect(sound.oscillators[0].frequency.setValueAtTime).toHaveBeenCalledWith(135,5)
    expect(sound.oscillators[0].frequency.exponentialRampToValueAtTime.mock.calls[0][0]).toBe(68)
    expect(sound.oscillators[1].frequency.setValueAtTime.mock.calls[0][0]).toBeGreaterThan(700)
  })

  it('raises the two coin arrival pitches without scheduling a music track',()=>{
    const sound=audio();sound.arranger.effect(sound.out,'coin');sound.arranger.effect(sound.out,'coin')
    expect(sound.oscillators).toHaveLength(4)
    expect(sound.oscillators[2].frequency.setValueAtTime.mock.calls[0][0]).toBeGreaterThan(sound.oscillators[0].frequency.setValueAtTime.mock.calls[0][0])
    expect(sound.oscillators.map(node=>node.type)).toEqual(['sine','sine','sine','sine'])
  })

  it('plays a rising major-nine arpeggio and leaves the existing click intact',()=>{
    const sound=audio();sound.arranger.effect(sound.out,'levelup')
    expect(sound.oscillators).toHaveLength(12)
    const fundamentals=sound.oscillators.filter((_,index)=>index%2===0)
    expect(fundamentals.map(node=>node.start.mock.calls[0][0])).toEqual([5,5.06,5.12,5.18,5.24,5.3])
    const pitches=fundamentals.map(node=>node.frequency.setValueAtTime.mock.calls[0][0])
    expect(pitches).toEqual([...pitches].sort((a,b)=>a-b))
    const old=audio();old.arranger.effect(old.out,'click')
    expect(old.oscillators).toHaveLength(2)
    expect(old.oscillators[0].frequency.setValueAtTime).toHaveBeenCalledWith(920,5)
  })
})

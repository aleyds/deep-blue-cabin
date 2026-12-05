import { describe, expect, it } from 'vitest'
import { audioFaceCue, storyAutoDelay, type StoryVoiceStatus } from '../src/ui/story/storyVoice'

const cue={auto:true,complete:true,paused:false,choosing:false,length:30,voiceStatus:'playing' as StoryVoiceStatus,endedAt:0,now:10000}

describe('voice-aware story AUTO', () => {
  it.each(['loading','playing'] as const)('keeps the current line while voice is %s, even after early full-text reveal', voiceStatus => {
    expect(storyAutoDelay({...cue,voiceStatus})).toBeNull()
  })
  it('waits 420ms after the actual natural end, with no additional text timer', () => {
    expect(storyAutoDelay({...cue,voiceStatus:'ended',endedAt:10000})).toBe(420)
    expect(storyAutoDelay({...cue,voiceStatus:'ended',endedAt:10000,now:10419})).toBe(1)
    expect(storyAutoDelay({...cue,voiceStatus:'ended',endedAt:10000,now:10420})).toBe(0)
  })
  it('still waits for complete text, and advances immediately when text finishes after the voice pause', () => {
    expect(storyAutoDelay({...cue,voiceStatus:'ended',endedAt:9000,complete:false})).toBeNull()
    expect(storyAutoDelay({...cue,voiceStatus:'ended',endedAt:9000})).toBe(0)
  })
  it.each(['muted','failed','cancelled','idle'] as const)('retains the original text timing after %s', voiceStatus => {
    expect(storyAutoDelay({...cue,voiceStatus})).toBe(1300+30*29)
  })
  it('cannot progress behind memory/review overlays, choose a branch, or run with AUTO off', () => {
    const finished={...cue,voiceStatus:'ended' as const,endedAt:9000}
    expect(storyAutoDelay({...finished,paused:true})).toBeNull()
    expect(storyAutoDelay({...finished,choosing:true})).toBeNull()
    expect(storyAutoDelay({...finished,auto:false})).toBeNull()
  })
})

describe('RMS driving preserves crisp cel mouth states', () => {
  it('selects closed, half-open and peak mouths from the existing quantizer', () => {
    expect(audioFaceCue(.05,true,'peak-mouth')).toBe('closed-mouth')
    expect(audioFaceCue(.3,true,'closed-mouth')).toBe('open-mouth')
    expect(audioFaceCue(.9,true,'closed-mouth')).toBe('peak-mouth')
  })
  it('closes immediately when speech ends, even when the last energy reading was high', () => {
    expect(audioFaceCue(.9,false,'peak-mouth')).toBe('closed-mouth')
  })
  it('preserves the existing syllable and blink fallback when analysis is unavailable', () => {
    expect(audioFaceCue(undefined,true,'peak-mouth')).toBe('peak-mouth')
    expect(audioFaceCue(undefined,false,'blink')).toBe('blink')
    expect(audioFaceCue(undefined,false,'rest')).toBe('rest')
  })
})

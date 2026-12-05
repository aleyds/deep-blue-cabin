import { quantizeMouthState, type FaceCue } from './portraitFrames'

export type StoryVoiceStatus = 'idle' | 'loading' | 'playing' | 'ended' | 'cancelled' | 'failed' | 'muted'
interface AutoCue {
  auto:boolean; complete:boolean; paused:boolean; choosing:boolean; length:number
  voiceStatus:StoryVoiceStatus; endedAt:number; now:number
}

export function storyAutoDelay(cue:AutoCue):number | null {
  if(!cue.auto || !cue.complete || cue.paused || cue.choosing)return null
  if(cue.voiceStatus==='loading' || cue.voiceStatus==='playing')return null
  if(cue.voiceStatus==='ended')return Math.max(0,cue.endedAt+420-cue.now)
  return 1300+cue.length*29
}

export function audioFaceCue(level:number | undefined, playing:boolean, fallback:FaceCue):FaceCue {
  if(level===undefined)return fallback
  const state=quantizeMouthState(level,playing)
  return state===2 ? 'peak-mouth' : state===1 ? 'open-mouth' : 'closed-mouth'
}

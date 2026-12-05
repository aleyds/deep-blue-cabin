import { useEffect, useState } from 'react'
import type { PortraitEmotion } from '../../core/types'

export const emotions: PortraitEmotion[] = ['normal', 'happy', 'laugh', 'shy', 'surprised', 'sleepy']
export type PortraitFrame = PortraitEmotion | 'talk' | 'blink'
export const portraitFrames: PortraitFrame[] = [...emotions, 'talk', 'blink']
export const portraitUrl = (frame: PortraitFrame) => import.meta.env.BASE_URL + 'assets/portraits/dafeiyu_' + frame + '.webp'

const images = new Map<PortraitFrame, Promise<HTMLImageElement>>()
export function loadPortrait(frame: PortraitFrame): Promise<HTMLImageElement> {
  const cached = images.get(frame)
  if (cached) return cached
  const image = new Image()
  image.src = portraitUrl(frame)
  const task = image.decode().then(() => image).catch(error => { images.delete(frame); throw error })
  images.set(frame, task)
  return task
}

export function mouthTarget(seconds: number, speaking: boolean): number {
  return speaking ? Math.pow(.5 - .5 * Math.cos(seconds * 19.5), .85) * (.68 + .32 * Math.sin(seconds * 6.4)) : 0
}

export function smoothMouth(open: number, target: number, delta: number): number {
  return open + (target - open) * (1 - Math.exp(-Math.min(.1, delta) / .035))
}

/**
 * Quantize continuous syllable envelope into crisp anime cel states (0=closed, 1=mid talk, 2=open peak).
 * Never lingers at 0.5 alpha cross-dissolve, eliminating double-outline lip ghosting.
 */
export function quantizeMouthState(open: number, speaking: boolean): 0 | 1 | 2 {
  if (!speaking || open < .18) return 0
  return open >= .66 ? 2 : 1
}

export function celMouthFrame(emotion: PortraitEmotion, state: 0 | 1 | 2): PortraitFrame {
  if (state === 0) return emotion === 'shy' || emotion === 'sleepy' ? emotion : 'normal'
  if (state === 1) return 'talk'
  if (emotion === 'surprised') return 'surprised'
  if (emotion === 'shy' || emotion === 'sleepy') return 'talk'
  return 'happy'
}

export function canBlinkEmotion(emotion: PortraitEmotion): boolean {
  return emotion !== 'laugh'
}

export function mouthPair(emotion: PortraitEmotion): [PortraitFrame, PortraitFrame] {
  return emotion === 'happy' || emotion === 'laugh' ? ['talk', 'happy']
    : emotion === 'surprised' ? ['normal', 'surprised'] : [emotion, 'talk']
}

export type FaceCue = 'rest' | 'open-mouth' | 'peak-mouth' | 'closed-mouth' | 'blink'
export function useFaceCue(emotion: PortraitEmotion, speaking: boolean): FaceCue {
  const [frame, setFrame] = useState<{ emotion: PortraitEmotion; speaking: boolean; cue: FaceCue }>()
  useEffect(() => {
    let timer = 0, step = 0
    const show = (cue: FaceCue) => setFrame({ emotion, speaking, cue })
    if (speaking) {
      const cycle: FaceCue[] = ['open-mouth', 'peak-mouth', 'open-mouth', 'closed-mouth']
      const lip = () => { show(cycle[step % cycle.length]); step++ }
      lip(); timer = window.setInterval(lip, 115)
    } else {
      const schedule = () => {
        show('rest')
        if (!canBlinkEmotion(emotion)) return
        timer = window.setTimeout(() => {
          show('blink')
          timer = window.setTimeout(schedule, 110)
        }, 3400 + Math.random() * 2000)
      }
      schedule()
    }
    return () => window.clearTimeout(timer)
  }, [emotion, speaking])
  return frame?.emotion === emotion && frame.speaking === speaking ? frame.cue : 'rest'
}

export function frameEmotion(emotion: PortraitEmotion, cue: FaceCue): PortraitFrame {
  if (cue === 'blink') return canBlinkEmotion(emotion) ? 'blink' : emotion
  if (cue === 'rest') return emotion
  if (cue === 'closed-mouth') return celMouthFrame(emotion, 0)
  if (cue === 'peak-mouth') return celMouthFrame(emotion, 2)
  const pair = mouthPair(emotion)
  return emotion === 'happy' || emotion === 'laugh' ? pair[0] : pair[1]
}

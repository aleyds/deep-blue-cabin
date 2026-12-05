import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  emotions,
  frameEmotion,
  mouthPair,
  mouthTarget,
  portraitFrames,
  smoothMouth,
  quantizeMouthState,
  celMouthFrame,
  canBlinkEmotion,
} from '../src/ui/story/portraitFrames'

describe('natural portrait lip sync and blink', () => {
  it('keeps the six business emotions and loads aligned 960px talk and blink frames', () => {
    expect(emotions).toHaveLength(6)
    expect(emotions).not.toContain('talk')
    expect(emotions).not.toContain('blink')
    expect(portraitFrames).toHaveLength(8)
    for (const frame of portraitFrames) {
      const bytes = readFileSync(new URL('../public/assets/portraits/dafeiyu_' + frame + '.webp', import.meta.url))
      expect(bytes.toString('ascii', 0, 4)).toBe('RIFF')
      expect(bytes.toString('ascii', 8, 12)).toBe('WEBP')
      expect(bytes.toString('ascii', 12, 16)).toBe('VP8X')
      expect(bytes.readUIntLE(24, 3) + 1).toBe(960)
      expect(bytes.readUIntLE(27, 3) + 1).toBe(960)
    }
  })

  it.each(['normal', 'shy', 'sleepy'] as const)('uses crisp cel talk mouth while retaining %s resting mouth', emotion => {
    expect(mouthPair(emotion)).toEqual([emotion, 'talk'])
    expect(frameEmotion(emotion, 'rest')).toBe(emotion)
    expect(frameEmotion(emotion, 'open-mouth')).toBe('talk')
    expect(frameEmotion(emotion, 'closed-mouth')).toBe(emotion)
    expect(celMouthFrame(emotion, 0)).toBe(emotion)
    expect(celMouthFrame(emotion, 1)).toBe('talk')
  })

  it.each(['happy', 'laugh'] as const)('closes %s mouth cleanly when silent and cycles talk/happy while speaking', emotion => {
    expect(mouthPair(emotion)).toEqual(['talk', 'happy'])
    expect(frameEmotion(emotion, 'rest')).toBe(emotion)
    expect(celMouthFrame(emotion, 0)).toBe('normal')
    expect(celMouthFrame(emotion, 1)).toBe('talk')
    expect(celMouthFrame(emotion, 2)).toBe('happy')
  })

  it('uses dedicated calm blink frame and never blinks over laugh closed eyes', () => {
    expect(canBlinkEmotion('laugh')).toBe(false)
    expect(canBlinkEmotion('normal')).toBe(true)
    expect(canBlinkEmotion('shy')).toBe(true)
    expect(frameEmotion('normal', 'blink')).toBe('blink')
    expect(frameEmotion('laugh', 'blink')).toBe('laugh')
  })

  it('quantizes speech envelope into crisp 0/1/2 cel states without 50% alpha ghosting', () => {
    expect(quantizeMouthState(0.9, false)).toBe(0)
    expect(quantizeMouthState(0.1, true)).toBe(0)
    expect(quantizeMouthState(0.4, true)).toBe(1)
    expect(quantizeMouthState(0.8, true)).toBe(2)
    const samples = Array.from({ length: 600 }, (_, i) => mouthTarget(i / 60, true))
    expect(Math.min(...samples)).toBeGreaterThanOrEqual(0)
    expect(Math.max(...samples)).toBeLessThanOrEqual(1)
    expect(mouthTarget(1.4, false)).toBe(0)
  })

  it('damps opening and closes smoothly within 110ms during punctuation or completed lines', () => {
    let open = 1
    const steps = Array.from({ length: 7 }, () => (open = smoothMouth(open, 0, 1 / 60)))
    expect(steps.every((value, i) => value > 0 && (i === 0 || value < steps[i - 1]))).toBe(true)
    expect(steps[6]).toBeLessThan(.04)
    expect(smoothMouth(0, 1, 1 / 60)).toBeGreaterThan(0)
    expect(smoothMouth(0, 1, 1 / 60)).toBeLessThan(.4)
    expect(smoothMouth(.5, 1, 0)).toBe(.5)
  })
})

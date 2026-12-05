import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { storyIds } from '../src/core/bondSystem'
import { storyChapters } from '../src/data/storyChapters'
import { emotions, frameEmotion } from '../src/ui/story/portraitFrames'

describe('story performance assets and branches', () => {
  it.each(storyIds)('%s plays both branches and reveals its illustration once', id => {
    const chapter = storyChapters[id]
    expect(chapter.answers[0].text).not.toEqual(chapter.answers[1].text)
    expect(chapter.answers[0].reply).not.toEqual(chapter.answers[1].reply)
    for (const answer of chapter.answers) {
      const lines = [...chapter.opening, answer.reply, ...chapter.ending]
      expect(lines.length).toBeGreaterThanOrEqual(7)
      expect(lines.length).toBeLessThanOrEqual(9)
      expect(lines.filter(line => line.cgReveal)).toHaveLength(1)
      expect(lines.findIndex(line => line.cgReveal)).toBeGreaterThan(chapter.opening.length)
      expect(lines.every(line => line.text.length > 0 && emotions.includes(line.emotion))).toBe(true)
    }
    expect(existsSync('public/assets/cg/' + chapter.cg + '.webp')).toBe(true)
  })
  it('maps speech, blinking and resting frames to the shipped artwork', () => {
    for (const emotion of emotions) {
      expect(existsSync('public/assets/portraits/dafeiyu_' + emotion + '.webp')).toBe(true)
      expect(frameEmotion(emotion, 'rest')).toBe(emotion)
    }
    expect(frameEmotion('surprised','open-mouth')).toBe('surprised')
    expect(frameEmotion('happy','closed-mouth')).toBe('normal')
    expect(frameEmotion('normal','blink')).toBe('blink')
    expect(frameEmotion('laugh','blink')).toBe('laugh')
  })
})

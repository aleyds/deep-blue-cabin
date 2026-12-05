import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  ACTION_PERIOD,
  ACTION_TRANSITION,
  BACKGROUND_NOISE_THRESHOLD,
  WORK_STAGE_GRID,
  WORK_STAGE_SIZE,
  actionMixAt,
  celActionFrameAt,
  beatBounceAt,
  localMotionMask,
  localOffsetAt,
  stabilizeFramePixels,
} from '../src/ui/work/workStageMotion'

const jobs = ['aquarium_proofread', 'jellyfish_radio', 'seabed_illust', 'tide_patisserie'] as const
function art(name: string) { return readFileSync(new URL('../public/assets/jobs/job_' + name + '.webp', import.meta.url)) }
function webpSize(bytes: Buffer): [number, number] {
  expect(bytes.toString('ascii', 0, 4)).toBe('RIFF')
  expect(bytes.toString('ascii', 8, 12)).toBe('WEBP')
  for (let offset = 12; offset + 8 <= bytes.length;) {
    const type = bytes.toString('ascii', offset, offset + 4), size = bytes.readUInt32LE(offset + 4), data = offset + 8
    if (type === 'VP8X') return [bytes.readUIntLE(data + 4, 3) + 1, bytes.readUIntLE(data + 7, 3) + 1]
    if (type === 'VP8 ') return [bytes.readUInt16LE(data + 6) & 0x3fff, bytes.readUInt16LE(data + 8) & 0x3fff]
    if (type === 'VP8L') {
      const packed = bytes.readUInt32LE(data + 1)
      return [(packed & 0x3fff) + 1, ((packed >>> 14) & 0x3fff) + 1]
    }
    offset = data + size + (size % 2)
  }
  throw new Error('WebP dimensions missing')
}

describe('paired work-stage assets', () => {
  it.each(jobs)('loads matching, distinct 1672×941 A/B frames for %s', job => {
    const a = art(job), b = art(job + '_b')
    expect(webpSize(a)).toEqual([1672, 941])
    expect(webpSize(b)).toEqual(webpSize(a))
    expect(a.equals(b)).toBe(false)
    expect(a.length).toBeLessThan(1_000_000)
    expect(b.length).toBeLessThan(1_000_000)
  })
  it('keeps the local mesh at 28×16 segments in original image pixel space', () => {
    expect(WORK_STAGE_GRID).toEqual([28, 16])
    expect(WORK_STAGE_SIZE).toEqual([1672, 941])
  })
})

describe('crisp cel work action loop', () => {
  it('switches cleanly between A and B without prolonged alpha cross-dissolve', () => {
    expect(ACTION_PERIOD).toBe(1.53)
    expect(ACTION_TRANSITION).toBe(.035)
    const start = ACTION_PERIOD * .52
    expect(celActionFrameAt(0)).toBe(0)
    expect(celActionFrameAt(start - .01)).toBe(0)
    expect(celActionFrameAt(start + ACTION_TRANSITION)).toBe(1)
    expect(celActionFrameAt(1.1)).toBe(1)
    expect(beatBounceAt(start + ACTION_TRANSITION * 0.5)).toBeGreaterThan(0.95)
    expect(beatBounceAt(0.3)).toBe(0)
  })

  it('repeats across the complete performance with bounded weights and binary cel states', () => {
    for (let frame = 0; frame <= 4.6 * 60; frame++) {
      const seconds = frame / 60, mix = actionMixAt(seconds), cel = celActionFrameAt(seconds)
      expect(mix).toBeGreaterThanOrEqual(0)
      expect(mix).toBeLessThanOrEqual(1)
      expect([0, 1]).toContain(cel)
      expect(actionMixAt(seconds + ACTION_PERIOD)).toBeCloseTo(mix, 8)
    }
  })

  it.each([0, .3, 1.53, 4.6, 100])('holds the happy B frame after settlement at %f seconds', seconds => {
    expect(actionMixAt(seconds, true)).toBe(1)
    expect(celActionFrameAt(seconds, true)).toBe(1)
    expect(beatBounceAt(seconds, true)).toBe(0)
  })
})

describe('local soft motion and background protection', () => {
  it('retains pixel stabilization helper compatibility', () => {
    expect(BACKGROUND_NOISE_THRESHOLD).toBe(12)
    const a = new Uint8ClampedArray([40, 50, 60, 255, 40, 50, 60, 255])
    const b = new Uint8ClampedArray([52, 38, 72, 255, 53, 50, 60, 255])
    const result = stabilizeFramePixels(a, b)
    expect([...result.image]).toEqual([40, 50, 60, 255, 53, 50, 60, 255])
  })

  it.each([[0, 0], [1, 1], [.1, .5], [.2, .2], [.5, .95], [.95, .6], [.85, .1]])('leaves outer shelves and border UV (%f,%f) fixed', (u, v) => {
    expect(localMotionMask(u, v)).toBe(0)
    for (const seconds of [0, .3, .8, 1.7, 3.1, 4.6]) expect(localOffsetAt(u, v, seconds)).toEqual({ x: 0, y: 0 })
  })

  it('applies gentle breathing and beat pop inside the character core', () => {
    expect(localMotionMask(.54, .47)).toBe(1)
    const a = localOffsetAt(.54, .47, .2), b = localOffsetAt(.54, .47, .81)
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(.5)
    for (let frame = 0; frame < 120; frame++) {
      const offset = localOffsetAt(.54, .47, frame / 60)
      expect(Math.hypot(offset.x, offset.y)).toBeLessThan(12)
    }
  })
})

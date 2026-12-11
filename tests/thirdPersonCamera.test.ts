import { describe, expect, it } from 'vitest'
import { command, createGame } from '../src/core/simulation'
import {
  clampFollowCameraPosition, clampFollowDistance, computeFollowEntryPosition, FOLLOW_DISTANCE, type Vec3,
} from '../src/engine/interaction/followCameraMath'

const roomCenter: Vec3 = { x: 3, y: .70, z: 3 }
const frontAngle = 35 * Math.PI / 180

function distance(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
}

describe('third-person follow camera math', () => {
  it('enters at medium distance, 35° from the character front and near eye level', () => {
    expect(FOLLOW_DISTANCE).toEqual({ min: .72, closeup: .96, medium: 1.75, room: 3.15, max: 4.2 })
    const facing = .46
    const entry = computeFollowEntryPosition(roomCenter, facing)
    const radius = distance(entry, roomCenter)
    const rise = entry.y - roomCenter.y
    const polarAngle = Math.acos(rise / radius) * 180 / Math.PI
    expect(radius).toBeCloseTo(1.75, 9)
    expect(Math.atan2(entry.x - roomCenter.x, entry.z - roomCenter.z) - facing).toBeCloseTo(frontAngle, 9)
    expect(rise).toBeCloseTo(.26, 1)
    expect(polarAngle).toBeGreaterThanOrEqual(74 - 1e-6)
    expect(polarAngle).toBeLessThanOrEqual(80 + 1e-6)
  })

  it.each([[.1, .72], [10, 4.2]])('clamps requested distance %s to %s m', (requested, expected) => {
    expect(clampFollowDistance(requested)).toBe(expected)
    expect(distance(computeFollowEntryPosition(roomCenter, 0, requested), roomCenter)).toBeCloseTo(expected, 9)
  })

  it.each([
    { wall: 'x', target: { x: .76, y: .7, z: .76 }, requested: { x: -.24, y: .9, z: -.1 }, expected: { x: .26, y: .8, z: .33 } },
    { wall: 'z', target: { x: 2, y: .7, z: .76 }, requested: { x: 3, y: .9, z: -.24 }, expected: { x: 2.5, y: .8, z: .26 } },
  ])('stops along the target-to-camera ray at the $wall wall inset', ({ target, requested, expected }) => {
    const actual = clampFollowCameraPosition(requested, target)
    expect(actual.x).toBeCloseTo(expected.x, 9)
    expect(actual.y).toBeCloseTo(expected.y, 9)
    expect(actual.z).toBeCloseTo(expected.z, 9)
    expect(actual.x).toBeGreaterThanOrEqual(.26)
    expect(actual.z).toBeGreaterThanOrEqual(.26)
  })

  it('keeps the camera above the floor when aiming at a low sleeping target', () => {
    const target = { x: .76, y: .46, z: 2 }
    const requested = { x: 1.76, y: -.44, z: 3 }
    const actual = clampFollowCameraPosition(requested, target)
    expect(actual.y).toBeGreaterThanOrEqual(.28)
    expect(actual.y).toBeCloseTo(.28, 9)
  })

  it('keeps entry safe when the target itself is inside a wall inset', () => {
    const target = { x: .25, y: .46, z: 3 }
    const entry = computeFollowEntryPosition(target, -Math.PI / 2 - frontAngle)
    expect(entry.x).toBe(.26)
    expect(entry.y).toBeGreaterThan(target.y)
    expect(entry.z).toBeCloseTo(target.z, 9)
  })

  it.each([{ axis: 'x', edge: 6.8 }, { axis: 'y', edge: 3.6 }, { axis: 'z', edge: 6.8 }] as const)(
    'keeps the $axis coordinate within the upper bound of $edge m', ({ axis, edge }) => {
      const requested = { ...roomCenter, [axis]: edge + 2 }
      const actual = clampFollowCameraPosition(requested, roomCenter)
      expect(actual[axis]).toBeLessThanOrEqual(edge)
      expect(actual[axis]).toBeCloseTo(edge, 9)
    },
  )
})

describe('furniture life interactions', () => {
  it.each([
    { kind: 'tea_table', id: 'tea', mood: 4, social: 3, xp: 0, tip: '海盐花茶' },
    { kind: 'snack_tray', id: 'tray', mood: 4, social: 3, xp: 0, tip: '海盐花茶' },
    { kind: 'plant', id: 'succulent', mood: 3, social: 0, xp: 2, tip: '海盐多肉' },
    { kind: 'whale_toy', id: 'toy', mood: 3, social: 3, xp: 0, tip: '晴蓝小鲸' },
  ])('applies $kind rewards, caps stats and records a recent note', ({ id, mood, social, xp, tip }) => {
    const game = createGame()
    game.recent = Array.from({ length: 8 }, (_, index) => `先前互动 ${index}`)
    const interact = { type: 'interact', id } as const
    const result = command(game, interact)
    expect(result.ok).toBe(true)
    expect(result.message).toContain(tip)
    expect(result.state.stats).toEqual({ ...game.stats, mood: game.stats.mood + mood, social: game.stats.social + social })
    expect(result.state.bonding).toEqual({ ...game.bonding, xp: game.bonding.xp + xp })
    expect(result.state.recent).toEqual([...game.recent.slice(1), result.message])

    const nearLimit = { ...game, stats: { ...game.stats, mood: 99, social: 99 } }
    const bounded = command(nearLimit, interact)
    expect(bounded.state.stats).toEqual({ ...nearLimit.stats, mood: 100, social: social ? 100 : 99 })
  })

  it.each([
    { phase: 'day', hour: 8, tip: '天空好亮' },
    { phase: 'dusk', hour: 18, tip: '夕阳把海面染成蜜糖色' },
    { phase: 'night', hour: 23, tip: '海上的星星' },
  ])('looks out the window with a $phase line and two mood points', ({ hour, tip }) => {
    const game = { ...createGame(), minutes: hour * 60 }
    const result = command(game, { type: 'interact', id: 'window' })
    expect(result.ok).toBe(true)
    expect(result.message).toContain(tip)
    expect(result.state.stats).toEqual({ ...game.stats, mood: game.stats.mood + 2 })
    expect(result.state.bonding).toEqual(game.bonding)
    expect(result.state.recent).toEqual(game.recent)
  })

  it('uses the manual atmosphere for the window line and caps the mood gain', () => {
    const game = createGame()
    game.prefs.atmosphere = 'night'
    game.stats.mood = 99
    const result = command(game, { type: 'interact', id: 'window' })
    expect(result.ok).toBe(true)
    expect(result.message).toContain('海上的星星')
    expect(result.state.stats.mood).toBe(100)
  })

  it('offers to choose an accessory at the wardrobe without modifying game state', () => {
    const game = createGame()
    const result = command(game, { type: 'interact', id: 'wardrobe' })
    expect(result.ok).toBe(true)
    expect(result.message).toContain('配饰')
    expect(result.state).toEqual(game)
  })
})

import { describe, expect, it } from 'vitest'
import { advance, command, comfortMultiplier, comfortOf, createGame, moodLabel } from '../src/core/simulation'
import { clockLabel, phaseOf } from '../src/core/timeSystem'
import type { GameState } from '../src/core/types'

function arrive(state: GameState): GameState {
  return advance(state, 8, 8000).state
}

describe('cabin simulation', () => {
  it('distinguishes clock time from a manual sky and respects pause and triple speed', () => {
    const game = createGame()
    expect(clockLabel(game.minutes)).toBe('周一 08:15')
    expect(clockLabel(1440 + 9)).toBe('周二 00:09')
    expect(phaseOf({ ...game, minutes: 1100 })).toBe('dusk')
    expect(phaseOf({ ...game, minutes: 125 })).toBe('night')
    const changed = command(game, { type: 'prefs', patch: { speed: 3, atmosphere: 'night' } }).state
    expect(phaseOf(changed)).toBe('night')
    expect(advance(changed, 2).state.minutes).toBe(game.minutes + 6)
    const paused = command(game, { type: 'prefs', patch: { speed: 0 } }).state
    expect(advance(paused, 50).state).toBe(paused)
  })

  it('walks to the actual bed before changing pose and continues sleeping when petted', () => {
    const game = createGame()
    const heading = command(game, { type: 'interact', id: 'bed' }).state
    expect(heading.character).toMatchObject({ mode: 'Roaming', intent: 'sleep', targetId: 'bed' })
    const walking = advance(heading, 0.1).state
    expect(walking.character.pos).not.toEqual(heading.character.pos)
    expect(walking.character.mode).toBe('Roaming')
    const sleeping = arrive(walking)
    expect(sleeping.character.mode).toBe('Sleeping')
    const petted = command(sleeping, { type: 'pet' }).state
    expect(petted.character.mode).toBe('Sleeping')
    expect(petted.stats.mood).toBeGreaterThan(sleeping.stats.mood)
    expect(command(petted, { type: 'interact', id: 'bed' }).state.character.mode).toBe('Roaming')
    expect(game.character.pos).toEqual({ x: 6, z: 7 })
  })

  it('automatically heads to bed when exhausted or at night and only does so once per night', () => {
    const low = createGame()
    low.stats.energy = 24
    expect(advance(low, 0.2).state.character.intent).toBe('sleep')
    const night = createGame()
    night.minutes = 23 * 60 + 2
    const asleep = arrive(night)
    expect(asleep.character.mode).toBe('Sleeping')
    const awake = command(asleep, { type: 'roam' }).state
    expect(advance(awake, 0.5).state.character.intent).toBeUndefined()
  })

  it('works only with a usable computer desk and nearby chair, accrues coins and consumes energy', () => {
    const game = createGame()
    const work = arrive(command(game, { type: 'interact', id: 'computer' }).state)
    expect(work.character).toMatchObject({ mode: 'Working', targetId: 'chair' })
    const next = advance(work, 8).state
    expect(next.coins).toBeGreaterThan(work.coins)
    expect(next.stats.energy).toBeLessThan(work.stats.energy)
    const noPC = command(next, { type: 'store', id: 'computer' }).state
    expect(noPC.character.mode).toBe('Roaming')
    expect(command(noPC, { type: 'interact', id: 'desk' }).ok).toBe(false)
  })

  it('deduplicates comfort by type and applies it to sleep and income with a 2x ceiling', () => {
    const game = createGame()
    const clone = { ...game, room: [...game.room, { ...game.room[0]!, id: 'second-bed' }] }
    expect(comfortOf(clone)).toBe(comfortOf(game))
    expect(comfortMultiplier(0)).toBe(1)
    expect(comfortMultiplier(100)).toBe(1.5)
    expect(comfortMultiplier(240)).toBe(2)
    const rich = arrive(command(game, { type: 'interact', id: 'bed' }).state)
    rich.stats.energy = 40
    const bare = { ...rich, room: [rich.room.find(p => p.id === 'bed')!] }
    expect(advance(rich, 5).state.stats.energy).toBeGreaterThan(advance(bare, 5).state.stats.energy)
    const worker = arrive(command(game, { type: 'interact', id: 'desk' }).state)
    const simple = { ...worker, room: worker.room.filter(p => ['bed', 'desk', 'computer', 'chair'].includes(p.id)) }
    expect(advance(worker, 20).state.coins).toBeGreaterThan(advance(simple, 20).state.coins)
  })

  it('buys and consumes individual snacks, limits their use to stock, and runs short interaction states', () => {
    const game = createGame()
    game.stats.hunger = 30
    const bought = command(game, { type: 'buyFood', id: 'whale_cake' }).state
    expect(bought.coins).toBeLessThan(game.coins)
    const fed = command(bought, { type: 'feed', id: 'whale_cake' }).state
    expect(fed.character.mode).toBe('Eating')
    expect(fed.stats.hunger).toBeGreaterThan(bought.stats.hunger)
    expect(fed.foods.whale_cake).toBe(game.foods.whale_cake)
    expect(advance(fed, 4).state.character.mode).toBe('Roaming')
    const petted = command(fed, { type: 'pet' }).state
    expect(petted.character.mode).toBe('Petting')
    expect(petted.stats.social).toBeGreaterThan(fed.stats.social)
    const chatted = command(petted, { type: 'chat', moodDelta: 100 }).state
    expect(chatted.stats.social).toBeLessThanOrEqual(100)
    expect(chatted.stats.mood).toBeLessThanOrEqual(100)
    expect(command({ ...game, coins: 0 }, { type: 'buyFood', id: 'whale_cake' }).ok).toBe(false)
    expect(command({ ...game, foods: { ...game.foods, soda: 0 } }, { type: 'feed', id: 'soda' }).ok).toBe(false)
  })

  it('times focus in real minutes, keeps the seated state, pays once and gives no reward on cancellation', () => {
    const game = createGame(), now = 5000
    const focus = command(game, { type: 'focus', minutes: 15 }, now).state
    expect(focus.focus?.endsAt).toBe(now + 900_000)
    const seated = arrive(focus)
    expect(seated.character.mode).toBe('Focusing')
    expect(moodLabel(seated)).toBe('专注中')
    expect(command(seated, { type: 'pet' }, now + 8000).state.character.mode).toBe('Focusing')
    const paused = command(seated, { type: 'prefs', patch: { speed: 0 } }, now + 8000).state
    expect(advance(paused, 0, now + 899_999).state.focus).not.toBeNull()
    const paid = advance(paused, 0, now + 900_000)
    expect(paid.focusReward).toBe(true)
    expect(paid.state.coins).toBe(paused.coins + 75)
    expect(advance(paid.state, 0, now + 900_001).state.coins).toBe(paid.state.coins)
    expect(command(seated, { type: 'cancelFocus' }, now + 8000).state.coins).toBe(seated.coins)
    const dueCancellation = command(paused, { type: 'cancelFocus' }, now + 900_000)
    expect(dueCancellation.focusReward).toBe(true)
    expect(dueCancellation.state.coins).toBe(paused.coins + 75)
  })
})

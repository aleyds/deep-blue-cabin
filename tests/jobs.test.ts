import { afterEach, describe, expect, it, vi } from 'vitest'
import { exportSave, importSave } from '../src/core/saveSystem'
import { advance, command, comfortOf, createGame, jobPayout, jobUnavailable } from '../src/core/simulation'
import type { Command, GameState, JobId } from '../src/core/types'
import { jobCatalog } from '../src/data/jobCatalog'

function atDesk(): GameState {
  const game = createGame()
  game.character.pos = { x: 3, z: 8 }
  return game
}

const proofread = 'aquarium_proofread'
afterEach(() => vi.restoreAllMocks())

describe('sea-breeze jobs', () => {
  it('checks bond, energy, hunger, focus and a reachable workstation', () => {
    const game = createGame()
    expect(jobUnavailable(game, 'seabed_illust')).toMatch(/Lv.2/)
    expect(jobUnavailable(game, 'tide_patisserie')).toMatch(/Lv.3/)
    game.bonding.xp = 30
    expect(jobUnavailable(game, 'seabed_illust')).toBeNull()
    game.stats.energy = 21.99
    expect(command(game, { type: 'startJob', id: proofread }).ok).toBe(false)
    game.stats.energy = 22
    game.stats.hunger = 14.99
    expect(command(game, { type: 'startJob', id: proofread }).ok).toBe(false)
    game.stats.hunger = 15
    expect(command(game, { type: 'startJob', id: proofread }).ok).toBe(true)
    const focusing = command(game, { type: 'focus', minutes: 15 }).state
    expect(jobUnavailable(focusing, proofread)).toMatch(/专注/)
    expect(command(focusing, { type: 'startJob', id: proofread }).ok).toBe(false)
    const missingDesk = command(game, { type: 'store', id: 'desk' }).state
    expect(command(missingDesk, { type: 'startJob', id: proofread }).ok).toBe(false)
    expect(jobUnavailable(missingDesk, proofread)).toMatch(/能走到/)
  })

  it('starts the clock on arrival, preserves the old frame, and respects pause and triple speed', () => {
    const initial = createGame()
    const walking = command(initial, { type: 'startJob', id: proofread }).state
    expect(walking.character.intent).toBe('work')
    expect(command(walking, { type: 'startJob', id: 'jellyfish_radio' }).ok).toBe(false)
    const beforeDesk = advance(walking, 0.1).state
    expect(beforeDesk.bonding.activeJob?.remaining).toBe(20)
    const paused = command(beforeDesk, { type: 'prefs', patch: { speed: 0 } }).state
    expect(advance(paused, 900).state).toBe(paused)
    const faster = command(paused, { type: 'prefs', patch: { speed: 3 } }).state
    const working = advance(faster, 2).state
    expect(working.character.mode).toBe('Working')
    expect(working.bonding.activeJob!.remaining).toBeLessThan(20)
    expect(working.bonding.activeJob!.remaining).toBeGreaterThan(14)
    expect(advance(working, 2).state.bonding.activeJob!.remaining).toBeCloseTo(working.bonding.activeJob!.remaining - 6)
    expect(walking.bonding.activeJob?.remaining).toBe(20)
    expect(initial.bonding.activeJob).toBeNull()
  })

  it.each(Object.keys(jobCatalog) as JobId[])('pays %s exactly once and charges its costs linearly', id => {
    const game = atDesk(), job = jobCatalog[id]
    game.bonding.xp = 85
    game.stats.energy = job.energyCost + 10
    game.stats.hunger = 15
    game.coinProgress = 0.3
    const started = command(game, { type: 'startJob', id }).state
    expect(started.character.mode).toBe('Working')
    const part = advance(started, job.seconds / 2).state
    expect(part.bonding.activeJob?.remaining).toBe(job.seconds / 2)
    expect(part.stats.energy).toBeCloseTo(game.stats.energy - job.energyCost / 2)
    expect(part.stats.hunger).toBeCloseTo(game.stats.hunger - job.hungerCost / 2)
    expect(part.coins).toBe(game.coins)
    const done = advance(importSave(exportSave(part)), job.seconds / 2)
    const earned = Math.round(job.baseCoins * (1 + Math.min(0.25, comfortOf(game) / 400)))
    expect(done.jobReward).toBe(id)
    expect(done.message).toBe(job.line)
    expect(done.state.bonding).toMatchObject({ activeJob: null, jobsCompleted: 1, jobEarnings: earned, xp: 85 + job.xp })
    expect(done.state.coins).toBe(game.coins + earned)
    expect(done.state.coinProgress).toBe(game.coinProgress)
    expect(done.state.stats.energy).toBeCloseTo(game.stats.energy - job.energyCost)
    expect(done.state.stats.hunger).toBeCloseTo(game.stats.hunger - job.hungerCost)
    expect(done.state.foods.soda + done.state.foods.whale_cake - game.foods.soda - game.foods.whale_cake).toBe(job.bonusSnack ? 1 : 0)
    const reloaded = advance(importSave(exportSave(done.state)), 0.5)
    expect(reloaded.jobReward).toBeUndefined()
    expect(reloaded.state.coins).toBe(done.state.coins)
  })

  it('uses the current room comfort, capped at 25%, and adds the radio mood bonus at the finish', () => {
    expect(jobPayout(70, 0)).toBe(70)
    expect(jobPayout(70, 40)).toBe(77)
    expect(jobPayout(70, 230)).toBe(88)
    const game = atDesk()
    game.room = game.room.filter(item => ['bed', 'desk', 'computer', 'chair'].includes(item.id))
    game.stats.mood = 48
    const started = command(game, { type: 'startJob', id: 'jellyfish_radio' }).state
    const almost = advance(started, 27.9999).state
    const finished = advance(almost, 0.0001).state
    expect(finished.stats.mood - almost.stats.mood).toBeCloseTo(5, 4)
    expect(finished.bonding.jobEarnings).toBe(jobPayout(70, comfortOf(game)))
  })

  it.each([0.1, 0.9])('gives exactly one patisserie sample, chosen from cake and soda', roll => {
    vi.spyOn(Math, 'random').mockReturnValue(roll)
    const game = atDesk()
    game.bonding.xp = 85
    const finished = advance(command(game, { type: 'startJob', id: 'tide_patisserie' }).state, 32).state
    expect(finished.foods).toEqual({ ...game.foods, ...(roll < 0.5 ? { whale_cake: game.foods.whale_cake + 1 } : { soda: game.foods.soda + 1 }) })
  })

  it('interrupts ongoing jobs for a break, a pet, a snack or sleep, and safely handles a lost workstation', () => {
    const game = atDesk()
    const part = advance(command(game, { type: 'startJob', id: proofread }).state, 8).state
    const commands: Command[] = [
      { type: 'cancelJob' }, { type: 'pet' }, { type: 'feed', id: 'soda' },
      { type: 'interact', id: 'bed' }, { type: 'store', id: 'computer' }, { type: 'focus', minutes: 15 },
    ]
    for (const cmd of commands) {
      const interrupted = command(part, cmd)
      expect(interrupted.ok).toBe(true)
      expect(interrupted.state.bonding).toMatchObject({ activeJob: null, jobsCompleted: 0, jobEarnings: 0 })
      expect(interrupted.state.stats.energy).toBe(part.stats.energy)
      expect(interrupted.state.coins).toBe(game.coins)
    }
    const heading = command(createGame(), { type: 'startJob', id: proofread }).state
    const removed = command(heading, { type: 'store', id: 'chair' }).state
    expect(removed.bonding.activeJob).toBeNull()
    expect(removed.character.mode).toBe('Roaming')
    expect(jobUnavailable(command(part, { type: 'cancelJob' }).state, proofread)).toBeNull()
  })
})

import { describe, expect, it } from 'vitest'
import { GalleryStorage } from '../src/bridge/galleryStorage'
import { bondLevel, bondTitles, storyCgs, storyEligible, storyIds } from '../src/core/bondSystem'
import { makeSlot, readBackup } from '../src/core/memorySlots'
import { exportSave, importSave } from '../src/core/saveSystem'
import { advance, command, createGame } from '../src/core/simulation'

describe('bond growth and story memories', () => {
  it('awards bond for pets, snacks, player chat and completed focus at the five thresholds', () => {
    expect([0, 29, 30, 84, 85, 159, 160, 249, 250, 1000].map(bondLevel)).toEqual([1, 1, 2, 2, 3, 3, 4, 4, 5, 5])
    expect(bondTitles[bondLevel(160)]).toBe('听雨同眠')
    const game = createGame()
    const pet = command(game, { type: 'pet' }).state
    expect(pet.bonding.xp).toBe(3)
    const fed = command(pet, { type: 'feed', id: 'soda' }).state
    expect(fed.bonding.xp).toBe(8)
    expect(command(fed, { type: 'feed', id: 'soda' }).state.bonding.xp).toBe(8)
    const player = command(fed, { type: 'chat', moodDelta: 1 }).state
    expect(player.bonding.xp).toBe(12)
    const ambient = command(player, { type: 'chat', moodDelta: 1, earnBond: false }).state
    expect(ambient.bonding.xp).toBe(12)
    const focus = command(ambient, { type: 'focus', minutes: 15 }, 0).state
    expect(command(focus, { type: 'cancelFocus' }, 10).state.bonding.xp).toBe(12)
    const done = advance(focus, 0, 900_000).state
    expect(done.bonding.xp).toBe(27)
    expect(advance(done, 0, 900_000).state.bonding.xp).toBe(27)
    expect(game.bonding.xp).toBe(0)
  })

  it('requires both milestone conditions and all four read chapters for the finale', () => {
    const game = createGame(), bond = game.bonding
    expect(storyIds.map(id => storyEligible(id, game, 100))).toEqual([true, false, false, false, false])
    bond.xp = 250
    expect(storyIds.map(id => storyEligible(id, game, 84))).toEqual([true, false, false, false, false])
    bond.jobsCompleted = 1
    bond.jobEarnings = 150
    for (const [xp, count] of [[29, 1], [30, 2], [84, 2], [85, 3], [159, 3], [160, 4]] as const) {
      bond.xp = xp
      expect(storyIds.filter(id => storyEligible(id, game, 85))).toEqual(storyIds.slice(0, count))
    }
    bond.seenStories = storyIds.slice(0, 4)
    expect(storyEligible('ch05_starlight_promise', game, 85)).toBe(false)
    bond.xp = 250
    expect(storyEligible('ch05_starlight_promise', game, 85)).toBe(true)
  })

  it('reveals the chapter CG separately, grants a first-read branch and cocoa once, and permits replays', () => {
    const game = createGame(), id = 'ch02_desk_cocoa'
    expect(command(game, { type: 'finishStory', id, branch: 0 }).ok).toBe(false)
    game.bonding.xp = 30
    game.bonding.jobsCompleted = 1
    const revealed = command(game, { type: 'unlockStoryCg', id }).state
    expect(revealed.bonding.unlockedCgs).toEqual([storyCgs[id]])
    expect(revealed.bonding.seenStories).toEqual([])
    const other = command(revealed, { type: 'finishStory', id, branch: 1 }).state
    const first = command(revealed, { type: 'finishStory', id, branch: 0 }).state
    expect(first.bonding.seenStories).toEqual([id])
    expect(first.bonding.xp).toBeGreaterThan(revealed.bonding.xp)
    expect(first.stats.mood).toBeGreaterThan(revealed.stats.mood)
    expect(other.stats.mood).toBeGreaterThan(first.stats.mood)
    expect(first.foods.cocoa).toBe(revealed.foods.cocoa + 1)
    const replay = command(importSave(exportSave(first)), { type: 'finishStory', id, branch: 1 }).state
    expect(replay.bonding).toEqual(first.bonding)
    expect(replay.foods).toEqual(first.foods)
    expect(replay.stats).toEqual(first.stats)
    expect(replay.coins).toBe(game.coins)
    expect(game.bonding.unlockedCgs).toEqual([])
  })

  it('migrates a legacy slot in place and allows edited XP, separately earned CGs and read chapters', () => {
    const game = createGame()
    const { bonding, ...legacy } = game
    const { portraitMode, ...prefs } = legacy.prefs
    const restored = readBackup(JSON.stringify({ state: { ...legacy, prefs, coins: 482, inventory: { plant: 15 } } })).state
    expect(restored.bonding).toEqual(bonding)
    expect(restored.prefs.portraitMode).toBe(portraitMode)
    expect(restored).toMatchObject({ version: 1, coins: 482, inventory: { plant: 15 }, room: game.room, foods: game.foods })
    const imported = importSave(JSON.stringify({
      ...restored, bonding: { xp: 1200, seenStories: ['ch05_starlight_promise'], unlockedCgs: [storyCgs.ch04_rainy_quilt] },
    }))
    expect(imported.bonding).toMatchObject({ xp: 1200, jobsCompleted: 0, activeJob: null })
    expect(storyEligible('ch05_starlight_promise', imported, 0)).toBe(true)
    expect(storyEligible('ch04_rainy_quilt', imported, 0)).toBe(true)
    expect(makeSlot(1, imported, 0).bondLevel).toBe(5)
  })

  it('collects the union of completed stories and imported CGs across two independent memory slots', () => {
    const disk = new Map<string, string>()
    const storage = { getItem: (key: string) => disk.get(key) ?? null, setItem: (key: string, value: string) => { disk.set(key, value) } }
    const gallery = new GalleryStorage(storage)
    const first = command(createGame(), { type: 'finishStory', id: 'ch01_morning', branch: 0 }).state
    const second = readBackup(JSON.stringify({
      state: { ...createGame(), bonding: { unlockedCgs: [storyCgs.ch03_payday_parfait], seenStories: ['ch02_desk_cocoa'] } },
    })).state
    const slots = [makeSlot(1, first, 0), makeSlot(2, second, 0)]
    gallery.sync(slots.map(slot => slot.state.bonding))
    expect(new GalleryStorage(storage).sync()).toMatchObject({
      seenStories: ['ch01_morning', 'ch02_desk_cocoa'],
      unlockedCgs: [storyCgs.ch01_morning, storyCgs.ch02_desk_cocoa, storyCgs.ch03_payday_parfait],
    })
    expect(first.bonding.unlockedCgs).toEqual([storyCgs.ch01_morning])
    expect(second.bonding.unlockedCgs).toEqual([storyCgs.ch03_payday_parfait])
  })
})

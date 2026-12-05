import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { cabinStatus, cabinTools, executeCabinTool, type ToolContext } from '../src/core/ai/cabinTools'
import { validatePlacement } from '../src/core/gridSystem'
import { exportSave, importSave } from '../src/core/saveSystem'
import { advance, command, comfortOf, createGame, jobPayout } from '../src/core/simulation'
import type { Command, Placement } from '../src/core/types'
import { scores, soundManager } from '../src/engine/audio/soundManager'

vi.hoisted(() => vi.stubGlobal('localStorage', { getItem: () => null, setItem() {} }))
afterAll(() => vi.unstubAllGlobals())

function session(initial = createGame()) {
  let game = initial, nextId = 0
  const now = 1_000_000
  const dispatch = vi.fn((cmd: Command) => {
    const result = command(game, cmd, now)
    game = result.state
    return result.ok
  })
  const present = vi.fn<ToolContext['present']>()
  const ctx: ToolContext = {
    readGame: () => game, dispatch, present, music: soundManager, id: () => 'decoration-' + ++nextId, allowSnackPurchase: false,
  }
  return {
    ctx, dispatch, present, game: () => game,
    run: (name: string, args: unknown = {}) => executeCabinTool(name, args, ctx),
    tick(seconds: number) { game = advance(game, seconds, now + seconds * 1000).state },
  }
}

beforeEach(() => {
  soundManager.setScene('day')
  soundManager.setLocked(false)
  soundManager.setMuted(false)
})

describe('cabin tool definitions and feedback', () => {
  it('publishes the seven MCP schemas and rejects malformed calls before dispatch', () => {
    const s = session()
    expect(cabinTools.map(tool => tool.name)).toEqual([
      'get_cabin_status', 'set_cabin_ambience', 'control_cabin_music', 'have_snack', 'do_room_activity', 'manage_schedule', 'arrange_decor',
    ])
    for (const tool of cabinTools) {
      expect(tool.description).toBeTruthy()
      expect(tool.inputSchema).toMatchObject({ type: 'object', additionalProperties: false })
    }
    for (const [name, args] of [
      ['unknown', {}], ['get_cabin_status', []], ['do_room_activity', {}], ['set_cabin_ambience', { lamp: 'broken' }],
      ['control_cabin_music', { muted: 'false' }], ['manage_schedule', { kind: 'focus', focusMinutes: '15' }],
      ['have_snack', { food: '__proto__' }], ['have_snack', { allowSnackPurchase: true }],
    ] as const) {
      const result = s.run(name, args)
      expect(result.ok).toBe(false)
      expect(result.trace).toBeUndefined()
    }
    expect(s.dispatch).not.toHaveBeenCalled()
    expect(s.present).not.toHaveBeenCalled()
  })

  it('reads a detached snapshot of the real room, open slots, needs, inventory and current music', () => {
    const s = session(), game = s.game(), snapshot = cabinStatus(s.ctx)
    expect(s.run('get_cabin_status')).toEqual({ ok: true, summary: expect.any(String), data: snapshot })
    expect(snapshot).toMatchObject({ time: '周一 08:15', phase: 'day', lamp: 'auto', lampOn: false, lampPresent: true,
      music: { title: scores.day.title, muted: false }, stats: game.stats, coins: game.coins, comfort: comfortOf(game), bondLevel: 1,
      foods: game.foods, inventory: game.inventory, room: expect.arrayContaining([{ id: 'rug', kind: 'whale_rug' }]),
    })
    expect(snapshot.freeSlots.map(slot => [slot.parentId, slot.slot])).toEqual([['desk', 'left'], ['desk', 'right']])
    snapshot.foods.whale_cake = 88
    snapshot.stats.hunger = 0
    snapshot.freeSlots[0].accepts.length = 0
    expect(game.foods.whale_cake).toBe(1)
    expect(game.stats.hunger).toBe(72)
    expect(cabinStatus(s.ctx).freeSlots[0].accepts).toContain('plant')
    expect(s.dispatch).not.toHaveBeenCalled()
  })

  it('updates lamp and sky together, returns the final values, and omits a chip for unchanged settings', () => {
    const s = session()
    const result = s.run('set_cabin_ambience', { atmosphere: 'night', lamp: 'off' })
    expect(result).toMatchObject({ ok: true, trace: { tool: 'set_cabin_ambience', summary: expect.stringMatching(/关上.*深夜/) },
      data: { phase: 'night', lamp: 'off', lampOn: false } })
    expect(s.game().prefs).toMatchObject({ lamp: 'off', atmosphere: 'night' })
    expect(s.run('set_cabin_ambience', { atmosphere: 'night', lamp: 'off' }).trace).toBeUndefined()
    expect(s.dispatch).toHaveBeenCalledTimes(1)
    expect(s.run('set_cabin_ambience', { lamp: 'on' }).data?.lampOn).toBe(true)
    expect(s.run('set_cabin_ambience', { lamp: 'auto', atmosphere: 'day' }).data?.lampOn).toBe(false)
    expect(s.game().bonding.xp).toBe(0)
  })

  it('uses the music controller for the next track, scene lock, mute, unmute and return to automatic scoring', () => {
    const s = session()
    const result = s.run('control_cabin_music', { nextTrack: true })
    expect(result.trace?.tool).toBe('control_cabin_music')
    expect(result.data?.title).toBe(soundManager.getSnapshot().title)
    expect(result.data?.title).not.toBe(scores.day.title)
    expect(s.run('control_cabin_music', { lockScene: 'night', muted: true }).data)
      .toEqual({ title: scores.night.title, muted: true, locked: true })
    expect(s.run('control_cabin_music', { lockScene: 'night', muted: true }).trace).toBeUndefined()
    expect(s.run('control_cabin_music', { lockScene: 'title' }).data?.title).toBe(scores.morning.title)
    expect(s.run('control_cabin_music', { lockScene: 'auto', muted: false }).data)
      .toEqual({ title: scores.day.title, muted: false, locked: false })
    expect(s.dispatch).not.toHaveBeenCalled()
  })
})

describe('snacks and activities', () => {
  it('picks the most nourishing snack still in the bag before considering any purchase', () => {
    const game = createGame(), s = session(game)
    game.stats.hunger = 12; game.stats.mood = 30
    s.ctx.allowSnackPurchase = true
    expect(s.run('have_snack').data).toMatchObject({ food: 'whale_cake', hungerDelta: 35, moodDelta: 10, purchased: false })
    expect(s.run('have_snack').data).toMatchObject({ food: 'cocoa', hungerDelta: 25, moodDelta: 7, purchased: false })
    expect(s.game().coins).toBe(300)
  })

  it('selects a stocked snack by actual need, consumes it once, and returns clamped hunger and mood gains', () => {
    const game = createGame(), s = session(game)
    game.stats.hunger = 90; game.stats.mood = 98; game.foods.whale_cake = 0
    s.ctx.allowSnackPurchase = true
    const result = s.run('have_snack')
    expect(result).toMatchObject({ ok: true, trace: { tool: 'have_snack' },
      data: { food: 'dried_fish', purchased: false, stock: 2, stockDelta: -1, cost: 0, coinsDelta: 0,
        hunger: 100, hungerDelta: 10, mood: 100, moodDelta: 2 } })
    expect(s.game()).toMatchObject({ coins: 300, character: { mode: 'Eating' }, bonding: { xp: 5 } })
    expect(s.dispatch.mock.calls.map(([cmd]) => cmd)).toEqual([{ type: 'feed', id: 'dried_fish' }])
  })

  it('uses player intent and the model’s opt-out independently before buying and immediately feeding a single serving', () => {
    const game = createGame(), s = session(game)
    game.foods.whale_cake = 0
    expect(s.run('have_snack', { food: 'whale_cake', autoBuyIfEmpty: true }).ok).toBe(false)
    s.ctx.allowSnackPurchase = true
    expect(s.run('have_snack', { food: 'whale_cake', autoBuyIfEmpty: false }).ok).toBe(false)
    expect(s.dispatch).not.toHaveBeenCalled()
    const result = s.run('have_snack', { food: 'whale_cake' })
    expect(result).toMatchObject({ ok: true, data: { food: 'whale_cake', purchased: true, cost: 36, coinsDelta: -36, stockDelta: 0, stock: 0 } })
    expect(s.dispatch.mock.calls.map(([cmd]) => cmd)).toEqual([{ type: 'buyFood', id: 'whale_cake' }, { type: 'feed', id: 'whale_cake' }])
    expect(s.game()).toMatchObject({ coins: 264, character: { mode: 'Eating' }, bonding: { xp: 5 } })
  })

  it('chooses an affordable snack from an empty bag and leaves the focus running when the purchase cannot happen', () => {
    const game = createGame(), s = session(game)
    game.foods = { dried_fish: 0, whale_cake: 0, cocoa: 0, soda: 0 }; game.coins = 12
    s.ctx.allowSnackPurchase = true
    s.run('manage_schedule', { kind: 'focus', focusMinutes: 15 })
    const focus = s.game().focus
    expect(s.run('have_snack', { food: 'whale_cake' }).trace).toBeUndefined()
    expect(s.game().focus).toEqual(focus)
    const fed = s.run('have_snack')
    expect(fed.data).toMatchObject({ food: 'dried_fish', purchased: true, cost: 12, coins: 0 })
    expect(fed.summary).toContain('结束了陪伴专注')
    expect(s.game()).toMatchObject({ focus: null, character: { mode: 'Eating' } })
  })

  it('reports and retains a bought snack when the following feed is rejected, allowing retry without a second charge', () => {
    const game = createGame(), s = session(game)
    game.foods.cocoa = 0; s.ctx.allowSnackPurchase = true
    s.ctx.dispatch = cmd => cmd.type !== 'feed' && s.dispatch(cmd)
    const failed = s.run('have_snack', { food: 'cocoa' })
    expect(failed).toMatchObject({ ok: false, data: { purchased: true, stock: 1, coinsDelta: -24, hungerDelta: 0 } })
    expect(failed.summary).toContain('还在背包')
    expect(s.game().bonding.xp).toBe(0)
    s.ctx.dispatch = s.dispatch
    expect(s.run('have_snack', { food: 'cocoa' }).data).toMatchObject({ purchased: false, stock: 0, coins: 276 })
    expect(s.game().bonding.xp).toBe(5)
  })

  it('routes to a reachable bed, stays asleep on a repeat request, wakes and actually goes to the desk', () => {
    const s = session()
    s.run('manage_schedule', { kind: 'focus', focusMinutes: 15 })
    expect(s.run('do_room_activity', { activity: 'sleep' }).data).toMatchObject({ intent: 'sleep', targetId: 'bed' })
    expect(s.game().focus).toBeNull()
    s.tick(6)
    expect(s.game().character.mode).toBe('Sleeping')
    expect(s.run('do_room_activity', { activity: 'sleep' }).trace).toBeUndefined()
    expect(s.game().character.mode).toBe('Sleeping')
    expect(s.run('do_room_activity', { activity: 'wake_roam' }).data).toMatchObject({ mode: 'Roaming', intent: null })
    expect(s.run('do_room_activity', { activity: 'desk_work' }).data?.targetId).toBe('chair')
    s.tick(6)
    expect(s.game().character.mode).toBe('Working')
  })

  it('starts wandering when asked to stop focusing, and preflights the bed before interrupting a focus', () => {
    const game = createGame(), s = session(game)
    game.room = game.room.filter(item => item.kind !== 'whale_bed')
    s.run('manage_schedule', { kind: 'focus' })
    expect(s.run('do_room_activity', { activity: 'sleep' })).toMatchObject({ ok: false })
    expect(s.game().focus?.minutes).toBe(25)
    expect(s.run('do_room_activity', { activity: 'wake_roam' }).trace?.summary).toContain('散步')
    expect(s.game()).toMatchObject({ focus: null, character: { mode: 'Roaming' } })
  })

  it('presents both micro-gestures without abandoning a job or granting additional XP', () => {
    const s = session()
    s.run('manage_schedule', { kind: 'job', jobId: 'aquarium_proofread' })
    const before = s.game()
    for (const gesture of ['happy_celebrate', 'shy_nuzzle']) {
      const result = s.run('do_room_activity', { activity: gesture })
      expect(result.trace?.tool).toBe('do_room_activity')
      expect(s.present).toHaveBeenCalledWith({ kind: gesture })
    }
    expect(s.game()).toBe(before)
    expect(s.game().bonding).toMatchObject({ xp: 0, activeJob: { id: 'aquarium_proofread' } })
  })
})

describe('schedules, decorations and combined actions', () => {
  it.each([15, 25, 45] as const)('starts and cancels a real %i-minute focus without duplicate XP', minutes => {
    const s = session()
    const result = s.run('manage_schedule', { kind: 'focus', focusMinutes: minutes })
    expect(result).toMatchObject({ ok: true, trace: { tool: 'manage_schedule' }, data: { minutes, endsAt: 1_000_000 + minutes * 60_000 } })
    expect(s.game().character.intent).toBe('focus')
    expect(s.run('manage_schedule', { kind: 'focus' }).trace).toBeUndefined()
    expect(s.run('manage_schedule', { kind: 'focus', focusMinutes: minutes === 15 ? 45 : 15 }).ok).toBe(false)
    expect(s.run('manage_schedule', { kind: 'cancel' }).ok).toBe(true)
    expect(s.game()).toMatchObject({ focus: null, coins: 300, bonding: { xp: 0 } })
    expect(s.run('manage_schedule', { kind: 'cancel' }).trace).toBeUndefined()
  })

  it('chooses the highest-paying eligible job, respects energy/locks and pays only when the simulation finishes it', () => {
    const s = session()
    expect(s.run('manage_schedule', { kind: 'job', jobId: 'seabed_illust' }).ok).toBe(false)
    const result = s.run('manage_schedule', { kind: 'job' }), payday = jobPayout(70, comfortOf(s.game()))
    expect(result.data).toEqual({ jobId: 'jellyfish_radio', estimatedCoins: payday, coins: 300 })
    expect(s.game().bonding).toMatchObject({ activeJob: { id: 'jellyfish_radio' }, xp: 0 })
    expect(s.run('manage_schedule', { kind: 'job' }).trace).toBeUndefined()
    s.tick(35)
    expect(s.game().bonding).toMatchObject({ activeJob: null, jobsCompleted: 1, jobEarnings: payday, xp: 15 })
    expect(s.game().coins).toBe(300 + payday)

    s.game().stats.energy = 22
    expect(s.run('manage_schedule', { kind: 'job' }).data?.jobId).toBe('aquarium_proofread')
    s.run('manage_schedule', { kind: 'cancel' })
    s.game().stats.energy = 4
    expect(s.run('manage_schedule', { kind: 'job' }).ok).toBe(false)
    expect(s.game().bonding.activeJob).toBeNull()
  })

  it('finds compatible, vacant surface slots and falls back to available wall art when all desks are full', () => {
    const s = session(), before = s.game()
    const plant = s.run('arrange_decor', { kind: 'plant' })
    expect(plant).toMatchObject({ ok: true, data: { item: { id: 'decoration-1', kind: 'plant', parentId: 'desk', slot: 'left' },
      stock: 0, stockDelta: -1, coins: 300, coinsDelta: 0 } })
    expect(s.game().room).toContainEqual(plant.data?.item)
    expect(before.inventory.plant).toBe(1)
    expect(s.run('arrange_decor', { kind: 'whale_toy' }).data?.item).toMatchObject({ parentId: 'desk', slot: 'right' })
    s.game().inventory.plant = 1
    const full = s.game(), occupied = s.run('arrange_decor', { kind: 'plant' })
    expect(occupied.ok).toBe(false)
    expect(s.game()).toBe(full)
    const art = s.run('arrange_decor'), placement = art.data?.item as Placement
    expect(placement).toMatchObject({ kind: 'poster_whale', wall: 'left' })
    expect(validatePlacement(full, placement).ok).toBe(true)
    expect(s.game().inventory).toMatchObject({ plant: 1, poster_whale: 0 })
    expect(importSave(exportSave(s.game())).room).toEqual(s.game().room)
  })

  it('proposes a missing 70-coin rug without spending and places the rug on legal floor once available', () => {
    const s = session(), before = s.game()
    const result = s.run('arrange_decor', { kind: 'whale_rug' })
    expect(result).toMatchObject({ ok: false, proposal: { kind: 'whale_rug', name: '海浪圆地毯', price: 70 } })
    expect(result.trace).toBeUndefined()
    expect(s.run('arrange_decor', { kind: 'tapestry' }).proposal).toBeUndefined()
    expect(s.dispatch).not.toHaveBeenCalled()
    expect(s.game()).toBe(before)
    s.dispatch({ type: 'buyFurniture', kind: 'whale_rug' })
    const spot = s.run('arrange_decor', { kind: 'whale_rug' })
    expect(spot).toMatchObject({ ok: true, data: { item: { kind: 'whale_rug' }, stock: 0, coins: 230 } })
    expect(validatePlacement(before, spot.data?.item as Placement).ok).toBe(true)
    expect(s.game().room.filter(item => item.kind === 'whale_rug')).toHaveLength(2)
  })

  it('rejects a duplicate placement ID without moving furniture and reports no change on a refused command', () => {
    const s = session(), before = s.game()
    s.ctx.id = () => 'succulent'
    expect(s.run('arrange_decor', { kind: 'plant' }).trace).toBeUndefined()
    expect(s.game()).toBe(before)
    s.ctx.dispatch = () => false
    expect(s.run('set_cabin_ambience', { lamp: 'off' }).trace).toBeUndefined()
    expect(s.game().prefs.lamp).toBe('auto')
  })

  it('executes the night, tabletop plant and cake combination against the latest state and produces three real action chips', () => {
    const s = session()
    const results = [s.run('set_cabin_ambience', { atmosphere: 'night' }), s.run('arrange_decor', { kind: 'plant' }), s.run('have_snack', { food: 'whale_cake' })]
    expect(results.map(result => result.trace?.tool)).toEqual(['set_cabin_ambience', 'arrange_decor', 'have_snack'])
    expect(s.game()).toMatchObject({ prefs: { atmosphere: 'night' }, inventory: { plant: 0 }, foods: { whale_cake: 0 },
      character: { mode: 'Eating' }, coins: 300, bonding: { xp: 5 } })
    expect(s.game().room).toContainEqual(expect.objectContaining({ kind: 'plant', parentId: 'desk' }))
  })
})

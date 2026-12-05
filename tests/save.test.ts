import { describe, expect, it } from 'vitest'
import { exportSave, importSave } from '../src/core/saveSystem'
import { blockedCells, geometryCheck, interactionAnchors, safeStandingCell } from '../src/core/gridSystem'
import { cellKey } from '../src/core/pathfinding'
import { advance, command, createGame } from '../src/core/simulation'

describe('local save file', () => {
  it('round-trips the room, inventory, interpolated walk, clock and preferences', () => {
    const game = command(createGame(), { type: 'prefs', patch: { autoTalk: true, sound: false, speed: 3, atmosphere: 'dusk' } }).state
    const walking = advance(command(game, { type: 'interact', id: 'bed' }).state, 0.13).state
    const raw = exportSave(walking)
    expect(importSave(raw)).toEqual(JSON.parse(raw))
    expect(advance(importSave(raw), 4).state.character.mode).toBe('Sleeping')
  })

  it('recovers a focus after refresh, including a deadline that expired while closed', () => {
    const state = command(createGame(), { type: 'focus', minutes: 25 }, 10_000).state
    const saved = exportSave(advance(state, 6, 16_000).state)
    const expired = advance(importSave(saved), 0, 10_000 + 25 * 60_000)
    expect(expired.focusReward).toBe(true)
    expect(expired.state.coins).toBe(state.coins + 125)
    const reloaded = advance(importSave(exportSave(expired.state)), 0, 2_000_000)
    expect(reloaded.focusReward).toBeUndefined()
    expect(reloaded.state.coins).toBe(expired.state.coins)
  })

  it('rejects broken JSON and files missing the room structure', () => {
    for (const raw of ['{', 'null', '{"version":2}', '{"room":{}}']) expect(() => importSave(raw)).toThrow()
  })

  it('restores individual fields and keeps the most recent eight interactions', () => {
    const base = createGame()
    const recent = Array.from({ length: 12 }, (_, i) => '互动' + i)
    const restored = importSave(JSON.stringify({
      ...base, coins: -100, stats: { ...base.stats, mood: 101 }, coinProgress: 1.0000004, recent,
      prefs: { ...base.prefs, sound: 9, speed: 11, atmosphere: 'rain', portraitMode: 'future', autoTalk: true },
    }))
    expect(restored.coins).toBe(0)
    expect(restored.stats).toEqual({ ...base.stats, mood: 100 })
    expect(restored.prefs).toEqual({ ...base.prefs, autoTalk: true })
    expect(restored.coinProgress).toBe(1)
    expect(restored.recent).toEqual(recent.slice(-8))
    expect(restored.room).toEqual(base.room)
  })

  it('keeps compatible furniture and retrieves orphaned items while repairing a missing anchor', () => {
    const base = createGame()
    const orphan = base.room.map(p => p.id === 'lamp' ? { ...p, parentId: 'missing' } : p)
    const room = [...orphan.filter(item => item.kind !== 'window'), base.room[0]]
    const restored = importSave(JSON.stringify({ ...base, coins: 1845, room }))
    expect(restored.coins).toBe(1845)
    expect(restored.room).toEqual(expect.arrayContaining(base.room.filter(item => item.id !== 'lamp')))
    expect(restored.room.some(item => item.id === 'lamp')).toBe(false)
    expect(restored.inventory).toEqual({ ...base.inventory, amber_lamp: 1, whale_bed: 1 })
    expect(restored.room.every(item => geometryCheck(restored.room, item).ok)).toBe(true)
  })

  it('recovers a playable standing cell and drops stale paths, targets and focus state', () => {
    const base = createGame()
    for (const patch of [
      { character: { ...base.character, pos: { x: 0, z: 7 } } },
      { character: { ...base.character, path: [{ x: 11, z: 0 }] } },
      { character: { ...base.character, mode: 'Sleeping', targetId: 'chair' } },
      { focus: { minutes: 15, endsAt: 100 } },
    ]) {
      const restored = importSave(JSON.stringify({ ...base, ...patch }))
      expect(restored.character).toMatchObject({ mode: 'Roaming', path: [] })
      expect(restored.character.targetId).toBeUndefined()
      expect(restored.focus).toBeNull()
      expect(safeStandingCell(restored, restored.room)).toEqual(restored.character.pos)
    }
  })

  it('opens a sealed bed entrance and keeps the removed obstruction in inventory', () => {
    const base = createGame(), bed = base.room[0]!
    const chairs = interactionAnchors(bed).map((cell, i) => ({ ...cell, id: 'chair' + i, rot: 0, kind: 'cloud_chair' }))
    const restored = importSave(JSON.stringify({ ...base, room: [bed, ...chairs] }))
    expect(restored.inventory.cloud_chair).toBe(1)
    expect(restored.room.filter(item => item.kind === 'cloud_chair')).toHaveLength(chairs.length - 1)
    expect(blockedCells(restored.room).has(cellKey(restored.character.pos))).toBe(false)
    expect(safeStandingCell(restored, restored.room)).toEqual(restored.character.pos)
  })

  it('strips unknown fields, including credential-like data, during import', () => {
    const base = createGame()
    const restored = importSave(JSON.stringify({ ...base, apiKey: 'test-only', prefs: { ...base.prefs, apiKey: 'test-only' } }))
    expect(exportSave(restored)).not.toContain('test-only')
    expect(restored).toEqual(base)
  })
})

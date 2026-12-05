import { describe, expect, it } from 'vitest'
import { blockedCells, footprint, geometryCheck, gridCell, interactionAnchors, validatePlacement } from '../src/core/gridSystem'
import { cellKey, findPath } from '../src/core/pathfinding'
import { command, createGame } from '../src/core/simulation'
import type { Placement } from '../src/core/types'

describe('room grid and routes', () => {
  it('rotates a rectangular footprint and the bed approaches with it', () => {
    const bed = { id: 'bed', kind: 'whale_bed', x: 3, z: 3, rot: 1 } satisfies Placement
    expect(footprint(bed.kind, bed.rot)).toEqual([4, 2])
    const anchors = interactionAnchors(bed)
    expect(anchors).toContainEqual({ x: 7, z: 3 })
    expect(anchors).not.toContainEqual({ x: 2, z: 3 })
    expect(validatePlacement(createGame(), { ...bed, x: 9 })).toMatchObject({ ok: false })
  })

  it('finds a shortest four-way route to a free candidate and does not cut blocked corners', () => {
    const start = { x: 0, z: 0 }, far = { x: 4, z: 0 }, near = { x: 0, z: 2 }
    expect(findPath(start, [far, near], new Set([cellKey(far)]))).toEqual([{ x: 0, z: 1 }, near])
    expect(findPath(start, [start], new Set())).toEqual([])
    expect(findPath(start, [{ x: 1, z: 1 }], new Set([1, 12]))).toBeNull()
  })

  it('provides a coherent default layout and allows walkable rugs below solid furniture', () => {
    const game = createGame()
    for (const p of game.room) expect(geometryCheck(game.room, p)).toEqual({ ok: true })
    const rug = game.room.find(p => p.kind === 'whale_rug')!
    expect(blockedCells(game.room).has(cellKey(rug))).toBe(false)
    expect(validatePlacement(game, { ...rug, x: 2, z: 3 }).ok).toBe(true)
    const desk = game.room.find(p => p.id === 'desk')!
    expect(validatePlacement(game, { ...desk, x: 1, z: 3 }).ok).toBe(false)
  })

  it('permits wall art on opposite walls but rejects occupied and out-of-height positions', () => {
    const state = createGame()
    const poster = state.room.find(p => p.id === 'poster-ocean')!
    expect(validatePlacement(state, { ...poster, x: 9 }).ok).toBe(false)
    expect(validatePlacement(state, { ...poster, x: 9, wall: 'right' }).ok).toBe(true)
    expect(validatePlacement(state, { ...poster, z: 5 }).ok).toBe(false)
    expect(command(state, { type: 'store', id: 'window' }).ok).toBe(false)
  })

  it('checks surface compatibility and capacity, and safely returns the children to inventory', () => {
    const state = createGame()
    const plant = { id: 'plant-new', kind: 'plant', x: 0, z: 0, rot: 0, parentId: 'desk', slot: 'left' } satisfies Placement
    expect(validatePlacement(state, { ...plant, slot: 'center' }).ok).toBe(false)
    const placed = command(state, { type: 'place', item: plant })
    expect(placed.ok).toBe(true)
    expect(placed.state.inventory.plant).toBe(0)
    const moved = command(placed.state, { type: 'place', item: { ...state.room.find(p => p.id === 'desk')!, x: 4, z: 0, rot: 2 } })
    expect(moved.ok).toBe(true)
    expect(moved.state.room.find(p => p.id === 'plant-new')).toMatchObject({ parentId: 'desk', slot: 'left' })
    const removed = command(moved.state, { type: 'store', id: 'desk' }).state
    expect(removed.inventory).toMatchObject({ oak_desk: 1, computer: 1, plant: 1 })
    expect(removed.room.some(p => p.parentId === 'desk')).toBe(false)
  })

  it('rejects sealing the last bed-side approach and leaves the inventory intact', () => {
    const game = createGame()
    const bed = { id: 'bed', kind: 'whale_bed', x: 0, z: 0, rot: 0 } satisfies Placement
    const guards = [{ x: 2, z: 0 }, { x: 2, z: 1 }, { x: 2, z: 2 }, { x: 2, z: 3 }, { x: 0, z: 4 }]
    game.room = [bed, ...guards.map((p, i): Placement => ({ ...p, kind: 'cloud_chair', id: 'c' + i, rot: 0 }))]
    game.inventory.cloud_chair = 1
    const result = command(game, { type: 'place', item: { id: 'last', kind: 'cloud_chair', x: 1, z: 4, rot: 0 } })
    expect(result.ok).toBe(false)
    expect(result.message).toContain('床边')
    expect(result.state).toBe(game)
  })

  it('moves the character to the nearest reachable clear cell before occupying its standing tile', () => {
    const game = createGame()
    game.inventory.cloud_chair = 1
    const before = game.character.pos
    const result = command(game, { type: 'place', item: { ...before, id: 'extra-chair', kind: 'cloud_chair', rot: 0 } })
    expect(result.ok).toBe(true)
    const after = gridCell(result.state.character.pos)
    expect(Math.abs(after.x - before.x) + Math.abs(after.z - before.z)).toBe(1)
    expect(blockedCells(result.state.room).has(cellKey(after))).toBe(false)
  })
})

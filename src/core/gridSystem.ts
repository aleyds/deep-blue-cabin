import { furnitureCatalog } from '../data/furnitureCatalog'
import { cellKey, findPath, GRID_SIZE, insideGrid, neighbors } from './pathfinding'
import type { Cell, FurnitureKind, GameState, Placement, Rotation, Validation } from './types'

export const WALL_HEIGHT = 6
const fail = (reason: string): Validation => ({ ok: false, reason })
const pass: Validation = { ok: true }

export function footprint(kind: FurnitureKind, rot: Rotation): [number, number] {
  const [w, d] = furnitureCatalog[kind].size
  return rot % 2 === 1 ? [d, w] : [w, d]
}

export function gridCell(pos: Cell): Cell {
  return { x: Math.round(pos.x), z: Math.round(pos.z) }
}

export function occupiedCells(item: Placement): Cell[] {
  const [w, d] = footprint(item.kind, item.rot)
  const cells: Cell[] = []
  for (let z = item.z; z < item.z + d; z++)
    for (let x = item.x; x < item.x + w; x++) cells.push({ x, z })
  return cells
}

export function blockedCells(room: readonly Placement[]): Set<number> {
  const blocked = new Set<number>()
  for (const item of room) {
    const def = furnitureCatalog[item.kind]
    if (def.layer === 'floor' && !def.walkable)
      for (const cell of occupiedCells(item)) blocked.add(cellKey(cell))
  }
  return blocked
}

/** Transform a local cell offset, including offsets outside the footprint, around its center. */
export function rotatedCell(item: Placement, x: number, z: number): Cell {
  const [w, d] = furnitureCatalog[item.kind].size
  const offsets = [[x, z], [z, w - 1 - x], [w - 1 - x, d - 1 - z], [d - 1 - z, x]] as const
  const [dx, dz] = offsets[item.rot]
  return { x: item.x + dx, z: item.z + dz }
}

export function interactionAnchors(item: Placement): Cell[] {
  const [w, d] = furnitureCatalog[item.kind].size
  const points: Cell[] = []
  // The headboard side is deliberately excluded: the pillow cannot be entered from behind.
  for (let z = 0; z < d; z++) points.push(rotatedCell(item, -1, z), rotatedCell(item, w, z))
  for (let x = 0; x < w; x++) {
    points.push(rotatedCell(item, x, d))
    if (item.kind !== 'whale_bed') points.push(rotatedCell(item, x, -1))
  }
  return points.filter(insideGrid)
}

export function geometryCheck(room: readonly Placement[], item: Placement): Validation {
  if (!item || !Object.hasOwn(furnitureCatalog, item.kind)) return fail('未找到这种家具。')
  if (!item.id.trim() || !Number.isInteger(item.rot) || item.rot < 0 || item.rot > 3) return fail('家具朝向无效。')
  if (!Number.isInteger(item.x) || !Number.isInteger(item.z)) return fail('请把家具对齐网格。')
  const def = furnitureCatalog[item.kind]
  const others = room.filter(p => p.id !== item.id)
  if (def.layer === 'surface') {
    const parent = others.find(p => p.id === item.parentId)
    const slot = parent && furnitureCatalog[parent.kind].slots?.find(s => s.id === item.slot)
    if (item.wall || !slot?.accepts.includes(item.kind)) return fail('请选能放下这件摆件的桌面或壁架插槽。')
    if (others.some(p => p.parentId === item.parentId && p.slot === item.slot)) return fail('这个插槽已经放了摆件。')
    return pass
  }
  if (item.parentId !== undefined || item.slot !== undefined) return fail('这件家具需要独立摆放。')
  if (def.layer === 'wall' && item.wall !== 'left' && item.wall !== 'right') return fail('请选择一面墙。')
  if (def.layer === 'floor' && item.wall !== undefined) return fail('请把家具放在地面上。')
  const [w, d] = footprint(item.kind, item.rot)
  const height = def.layer === 'wall' ? WALL_HEIGHT : GRID_SIZE
  if (item.x < 0 || item.z < 0 || item.x + w > GRID_SIZE || item.z + d > height) return fail('家具超出了房间边界。')
  const collision = others.some(other => {
    const otherDef = furnitureCatalog[other.kind]
    if (otherDef.layer !== def.layer || other.wall !== item.wall) return false
    // A floor covering may sit under furniture, but two coverings may not share the same spot.
    if (def.layer === 'floor' && !!def.walkable !== !!otherDef.walkable) return false
    const [ow, od] = footprint(other.kind, other.rot)
    return item.x < other.x + ow && item.x + w > other.x && item.z < other.z + od && item.z + d > other.z
  })
  return collision ? fail('这里已经有家具了，换个位置试试。') : pass
}

export function replacePlacement(room: readonly Placement[], item: Placement): Placement[] {
  return room.some(p => p.id === item.id) ? room.map(p => p.id === item.id ? { ...item } : p) : [...room, { ...item }]
}

export function safeStandingCell(state: GameState, room: Placement[]): Cell | null {
  const start = gridCell(state.character.pos)
  const after = blockedCells(room)
  const bed = room.find(p => p.kind === 'whale_bed')
  if (!bed) return null
  const anchors = interactionAnchors(bed)
  function safe(cell: Cell): boolean {
    return !after.has(cellKey(cell)) && neighbors(cell).some(p => !after.has(cellKey(p))) && findPath(cell, anchors, after) !== null
  }
  if (!after.has(cellKey(start))) return safe(start) ? start : null

  // Search the pre-placement floor so an actor under a new footprint cannot teleport through an old wall.
  const before = blockedCells(state.room)
  const queue = [start]
  const visited = new Set([cellKey(start)])
  for (let i = 0; i < queue.length; i++) {
    for (const next of neighbors(queue[i]!)) {
      const key = cellKey(next)
      if (before.has(key) || visited.has(key)) continue
      if (safe(next)) return next
      visited.add(key)
      queue.push(next)
    }
  }
  return null
}

export function validatePlacement(state: GameState, item: Placement): Validation {
  const old = state.room.find(p => p.id === item.id)
  if (old && old.kind !== item.kind) return fail('无法用另一种家具替换这件家具。')
  if (old && furnitureCatalog[old.kind].locked) return fail('这扇窗已固定在墙上。')
  if (!old && furnitureCatalog[item.kind]?.locked) return fail('窗户由房间自带。')
  const check = geometryCheck(state.room, item)
  if (!check.ok || furnitureCatalog[item.kind].layer !== 'floor') return check
  return safeStandingCell(state, replacePlacement(state.room, item)) ? pass : fail('请给大肥鱼留条能走到床边的路。')
}

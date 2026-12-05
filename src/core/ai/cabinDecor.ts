import { furnitureCatalog } from '../../data/furnitureCatalog'
import { routeToInteraction } from '../characterFsm'
import { footprint, gridCell, occupiedCells, validatePlacement, WALL_HEIGHT } from '../gridSystem'
import { cellKey, GRID_SIZE } from '../pathfinding'
import type { FurnitureKind, GameState, Placement, Rotation } from '../types'

export function freeCabinSlots(game: GameState) {
  return game.room.flatMap(parent => (furnitureCatalog[parent.kind].slots ?? [])
    .filter(slot => !game.room.some(item => item.parentId === parent.id && item.slot === slot.id))
    .map(slot => ({ parentId: parent.id, slot: slot.id, accepts: [...slot.accepts] })))
}

export const smallDecor: FurnitureKind[] = [
  'plant', 'whale_toy', 'snack_tray', 'amber_lamp', 'whale_rug', 'poster_whale', 'poster_ocean', 'tapestry', 'shelf',
]

export function findDecorSpot(game: GameState, kind: FurnitureKind, id: string): Placement | undefined {
  const def = furnitureCatalog[kind]
  const base: Placement = { id, kind, x: 0, z: 0, rot: 0 }
  if (def.layer === 'surface') {
    const slot = freeCabinSlots(game).find(slot => slot.accepts.includes(kind))
    if (slot) return { ...base, parentId: slot.parentId, slot: slot.slot }
    return
  }
  if (def.layer === 'wall') {
    for (const wall of ['left', 'right'] as const) {
      for (let z = 0; z <= WALL_HEIGHT - def.size[1]; z++) {
        for (let x = 0; x <= GRID_SIZE - def.size[0]; x++) {
          const item = { ...base, x, z, wall }
          if (validatePlacement(game, item).ok) return item
        }
      }
    }
    return
  }

  // An automatic arrangement uses visibly empty floor and leaves the resident where she is standing.
  const occupied = new Set(game.room.filter(item => furnitureCatalog[item.kind].layer === 'floor')
    .flatMap(item => occupiedCells(item).map(cellKey)))
  if (!def.walkable) occupied.add(cellKey(gridCell(game.character.pos)))
  const rotations: Rotation[] = def.size[0] === def.size[1] ? [0] : [0, 1]
  for (const rot of rotations) {
    const [width, depth] = footprint(kind, rot)
    for (let z = 0; z <= GRID_SIZE - depth; z++) {
      for (let x = 0; x <= GRID_SIZE - width; x++) {
        const item = { ...base, rot, x, z }
        if (occupiedCells(item).some(cell => occupied.has(cellKey(cell))) || !validatePlacement(game, item).ok) continue
        if (!def.walkable && (game.focus || game.bonding.activeJob)) {
          const next = { ...game, room: [...game.room, item] }
          if (!routeToInteraction(next, game.focus ? 'focus' : 'work')) continue
        }
        return item
      }
    }
  }
}

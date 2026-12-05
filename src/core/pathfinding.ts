import PF from 'pathfinding'
import type { Cell } from './types'

export const GRID_SIZE = 12
export const CELL_SIZE = 0.5

export function insideGrid({ x, z }: Cell): boolean {
  return Number.isInteger(x) && Number.isInteger(z) && x >= 0 && z >= 0 && x < GRID_SIZE && z < GRID_SIZE
}

export function cellKey({ x, z }: Cell): number {
  return z * GRID_SIZE + x
}

export function neighbors({ x, z }: Cell): Cell[] {
  return [{ x, z: z + 1 }, { x: x + 1, z }, { x, z: z - 1 }, { x: x - 1, z }].filter(insideGrid)
}

const finder = new PF.AStarFinder({ diagonalMovement: PF.DiagonalMovement.Never, heuristic: PF.Heuristic.manhattan })

/** Shortest four-way route to any reachable target. The starting cell is already occupied by the walker. */
export function findPath(start: Cell, goals: readonly Cell[], blocked: ReadonlySet<number>): Cell[] | null {
  if (!insideGrid(start) || blocked.has(cellKey(start))) return null
  const distance = (p: Cell) => Math.abs(p.x - start.x) + Math.abs(p.z - start.z)
  const targets = goals.filter(cell => insideGrid(cell) && !blocked.has(cellKey(cell))).sort((a, b) => distance(a) - distance(b))
  if (!targets.length) return null
  const grid = new PF.Grid(GRID_SIZE, GRID_SIZE)
  for (const key of blocked) grid.setWalkableAt(key % GRID_SIZE, Math.floor(key / GRID_SIZE), false)
  let shortest: Cell[] | null = null
  for (const goal of targets) {
    if (shortest && distance(goal) >= shortest.length) break
    // AStarFinder annotates its input nodes; each candidate must have a fresh search grid.
    const path = finder.findPath(start.x, start.z, goal.x, goal.z, grid.clone())
    if (path.length && (!shortest || path.length - 1 < shortest.length)) {
      shortest = path.slice(1).map(([x, z]) => ({ x, z }))
    }
  }
  return shortest
}

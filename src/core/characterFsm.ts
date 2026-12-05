import { furnitureCatalog } from '../data/furnitureCatalog'
import { blockedCells, gridCell, interactionAnchors, rotatedCell } from './gridSystem'
import { cellKey, findPath, GRID_SIZE } from './pathfinding'
import { MINUTES_PER_DAY, minuteOfDay, sleepHours } from './timeSystem'
import type { Cell, Character, GameState, Placement } from './types'

type Intent = NonNullable<Character['intent']>

export function setRoaming(state: GameState, wait = 5): void {
  const actor = state.character
  actor.mode = 'Roaming'
  actor.targetId = undefined
  actor.intent = undefined
  actor.path = []
  actor.actionLeft = 0
  actor.roamIn = wait
}

export function usableChairs(room: Placement[], requested?: Placement): Placement[] {
  const desks = room.filter(p => p.kind === 'oak_desk' && room.some(c => c.kind === 'computer' && c.parentId === p.id)
    && (!requested || requested.kind !== 'oak_desk' || requested.id === p.id)
    && (!requested || requested.kind !== 'computer' || requested.parentId === p.id))
  const seats = room.filter(p => p.kind === 'cloud_chair' && (requested?.kind !== 'cloud_chair' || requested.id === p.id))
  return seats.filter(seat => desks.some(desk => {
    const [w, d] = furnitureCatalog.oak_desk.size
    const front = rotatedCell(desk, (w - 1) / 2, d)
    const center = rotatedCell(desk, (w - 1) / 2, (d - 1) / 2)
    const dx = seat.x - front.x, dz = seat.z - front.z
    // Allow a little room to pull the chair out, but it must still be in front of the keyboard.
    return dx * (front.x - center.x) + dz * (front.z - center.z) >= -0.05 && Math.hypot(dx, dz) <= 1.5
  }))
}

function arrive(state: GameState): void {
  const actor = state.character
  const target = state.room.find(p => p.id === actor.targetId)
  if (!actor.intent || !target) return
  actor.mode = actor.intent === 'sleep' ? 'Sleeping' : actor.intent === 'focus' ? 'Focusing' : 'Working'
  actor.actionLeft = actor.mode === 'Working' ? 120 : 0
  actor.facing = target.rot * Math.PI / 2
  actor.intent = undefined
}

function followRoute(actor: Character, start: Cell, route: Cell[]): void {
  // Finish crossing the current tile before turning after an interrupted walk.
  actor.path = Math.hypot(start.x - actor.pos.x, start.z - actor.pos.z) > 0.001 ? [start, ...route] : route
}

export function routeToInteraction(state: GameState, intent: Intent, requested?: Placement) {
  const targets = intent === 'sleep'
    ? state.room.filter(p => p.kind === 'whale_bed' && (!requested || p.id === requested.id))
    : usableChairs(state.room, requested)
  const blocked = blockedCells(state.room)
  const start = gridCell(state.character.pos)
  let best: { target: Placement; path: Cell[] } | undefined
  for (const target of targets) {
    const path = findPath(start, interactionAnchors(target), blocked)
    if (path !== null && (!best || path.length < best.path.length)) best = { target, path }
  }
  return best
}

export function approach(state: GameState, intent: Intent, requested?: Placement): boolean {
  const best = routeToInteraction(state, intent, requested)
  if (!best) return false
  const actor = state.character
  setRoaming(state)
  actor.intent = intent
  actor.targetId = best.target.id
  followRoute(actor, gridCell(actor.pos), best.path)
  if (!actor.path.length) arrive(state)
  return true
}

/** Return the seconds left after arrival, so a job starts at the instant the walker sits down. */
export function travel(state: GameState, seconds: number): number {
  const actor = state.character
  let remaining = seconds * 2.6
  while (actor.path.length && remaining > 0) {
    const next = actor.path[0]!
    const dx = next.x - actor.pos.x, dz = next.z - actor.pos.z
    const distance = Math.hypot(dx, dz)
    if (distance > 0.001) actor.facing = Math.atan2(dx, dz)
    if (distance > remaining + 1e-9) {
      actor.pos = { x: actor.pos.x + dx * remaining / distance, z: actor.pos.z + dz * remaining / distance }
      return 0
    }
    remaining = Math.max(0, remaining - distance)
    actor.pos = { ...next }
    actor.path.shift()
  }
  if (!actor.path.length) {
    if (actor.intent) arrive(state)
    else actor.roamIn = 3 + Math.random() * 7
  }
  return remaining / 2.6
}

function chooseWalk(state: GameState): void {
  const blocked = blockedCells(state.room)
  const start = gridCell(state.character.pos)
  // A random cyclic scan avoids repeated selection of an unreachable cell in a divided room.
  const offset = Math.floor(Math.random() * GRID_SIZE * GRID_SIZE)
  for (let i = 0; i < GRID_SIZE * GRID_SIZE; i++) {
    const key = (offset + i) % (GRID_SIZE * GRID_SIZE)
    if (key === cellKey(start) || blocked.has(key)) continue
    const route = findPath(start, [{ x: key % GRID_SIZE, z: Math.floor(key / GRID_SIZE) }], blocked)
    if (route && route.length) {
      followRoute(state.character, start, route)
      return
    }
  }
  state.character.roamIn = 8
}

export function progressCharacter(state: GameState, seconds: number): void {
  const actor = state.character
  if (actor.mode === 'Petting' || actor.mode === 'Eating') {
    actor.actionLeft -= seconds
    if (actor.actionLeft <= 0) setRoaming(state)
    return
  }
  if (actor.mode === 'Focusing') return
  if (actor.mode === 'Sleeping') {
    if (!sleepHours(state.minutes) && state.stats.energy >= 100) setRoaming(state, 8)
    return
  }
  // Hours before dawn belong to the preceding night's sleep cycle.
  const night = Math.floor((state.minutes - 6 * 60) / MINUTES_PER_DAY)
  if (!actor.intent && (state.stats.energy < 25 || (sleepHours(state.minutes) && night !== state.lastNight))) {
    if (approach(state, 'sleep') && sleepHours(state.minutes)) state.lastNight = night
  }
  if (actor.mode === 'Working') {
    actor.actionLeft -= seconds
    if (actor.actionLeft <= 0 || state.stats.hunger < 12) setRoaming(state)
    return
  }
  if (actor.mode !== 'Roaming') return
  if (actor.path.length) { travel(state, seconds); return }
  actor.roamIn = Math.max(0, actor.roamIn - seconds)
  if (actor.roamIn > 0) return
  const minute = minuteOfDay(state.minutes)
  if (minute >= 9 * 60 && minute < 17 * 60 && state.stats.energy > 65 && state.stats.hunger > 35
      && Math.random() < 0.22 && approach(state, 'work')) return
  chooseWalk(state)
}

/** Preserve an action across unrelated edits, replan it when its route or furniture changed. */
export function reconcileRoom(state: GameState, changedId?: string): void {
  const actor = state.character
  const active = actor.intent ?? ({ Sleeping: 'sleep', Working: 'work', Focusing: 'focus' } as const)[
    actor.mode as 'Sleeping' | 'Working' | 'Focusing']
  const target = state.room.find(p => p.id === actor.targetId)
  const blocked = blockedCells(state.room)
  const pathBlocked = actor.path.some(c => blocked.has(cellKey(c)))
  if (!active) {
    if (pathBlocked) setRoaming(state, 1)
    return
  }
  const lostChair = active !== 'sleep' && (!target || !usableChairs(state.room, target).length)
  if (!pathBlocked && !lostChair && target && changedId !== target.id) return
  if (!approach(state, active, lostChair ? undefined : target)) {
    if (active === 'focus') state.focus = null
    if (active === 'work') state.bonding.activeJob = null
    setRoaming(state)
  }
}

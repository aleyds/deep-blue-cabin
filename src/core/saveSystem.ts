import { accessoryCatalog } from '../data/accessoryCatalog'
import { defaultRoom } from '../data/defaultRoom'
import { furnitureCatalog } from '../data/furnitureCatalog'
import { jobCatalog } from '../data/jobCatalog'
import { storyCgs, storyIds } from './bondSystem'
import { setRoaming, usableChairs } from './characterFsm'
import { blockedCells, footprint, geometryCheck, gridCell, interactionAnchors, occupiedCells, safeStandingCell, WALL_HEIGHT } from './gridSystem'
import { normalizeDiary } from './memoryDiary'
import { cellKey, GRID_SIZE, insideGrid, neighbors } from './pathfinding'
import { createGame, defaultPreferences } from './simulation'
import type { AccessoryId, AccessorySlot, BondingState, Cell, Character, FoodId, FurnitureKind, GameState, JobId, Placement, Preferences } from './types'

type Obj = Record<string, unknown>
const kinds = Object.keys(furnitureCatalog) as FurnitureKind[]
const modes = ['Roaming', 'Sleeping', 'Working', 'Eating', 'Petting', 'Focusing'] as const

function object(value: unknown): Obj {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Obj : {}
}

function numeric(value: unknown, fallback = 0, min = 0, max = Number.MAX_SAFE_INTEGER): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback
}

function member<const T extends string | number>(value: unknown, allowed: readonly T[]): T | undefined {
  return allowed.includes(value as T) ? value as T : undefined
}

function knownList<T extends string>(value: unknown, allowed: readonly T[]): T[] {
  return Array.isArray(value) ? [...new Set(value.filter((item): item is T => allowed.includes(item)))] : []
}

function identifier(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined
}

function pack(inventory: GameState['inventory'], item: Placement): void {
  if (!furnitureCatalog[item.kind].locked) inventory[item.kind] = (inventory[item.kind] ?? 0) + 1
}

function parseRoom(value: unknown, inventory: GameState['inventory']): Placement[] {
  if (!Array.isArray(value)) throw new Error('存档缺少小屋的房间布局。')
  const starter = defaultRoom()
  const window = starter.find(item => item.kind === 'window')!
  const used = new Set<string>()
  function uniqueId(name: string): string {
    let id = name, suffix = 1
    while (used.has(id)) id = name + '-' + suffix++
    used.add(id)
    return id
  }

  const candidates: Placement[] = []
  for (const raw of value) {
    const p = object(raw), kind = member(p.kind, kinds)
    if (!kind) continue
    const id = uniqueId(identifier(p.id) ?? kind)
    if (kind === 'window') { candidates.push({ ...window, id }); continue }
    const layer = furnitureCatalog[kind].layer
    const rot = member(p.rot, [0, 1, 2, 3]) ?? 0
    const [w, d] = footprint(kind, rot)
    const item: Placement = {
      id, kind, rot,
      x: Math.round(numeric(p.x, 0, 0, GRID_SIZE - w)),
      z: Math.round(numeric(p.z, 0, 0, (layer === 'wall' ? WALL_HEIGHT : GRID_SIZE) - d)),
    }
    if (layer === 'wall') item.wall = member(p.wall, ['left', 'right']) ?? 'left'
    if (layer === 'surface') {
      item.parentId = identifier(p.parentId)
      item.slot = identifier(p.slot)
    }
    candidates.push(item)
  }
  for (const kind of ['window', 'whale_bed'] as const) {
    if (candidates.some(item => item.kind === kind)) continue
    const anchor = starter.find(item => item.kind === kind)!
    candidates.push({ ...anchor, id: uniqueId(anchor.id) })
  }

  // Place fixed anchors and hosts first, then return incompatible decor to the player's bag.
  const fixedWindow = candidates.find(item => item.kind === 'window')!
  const bed = candidates.find(item => item.kind === 'whale_bed')!
  const placed = [fixedWindow, bed]
  const others = candidates.filter(item => item.kind !== 'window' && item !== bed)
  const hosts = others.filter(item => furnitureCatalog[item.kind].layer !== 'surface')
  const decor = others.filter(item => furnitureCatalog[item.kind].layer === 'surface')
  for (const item of [...hosts, ...decor]) {
    if (geometryCheck(placed, item).ok) placed.push(item)
    else pack(inventory, item)
  }
  const kept = new Set(placed)
  return candidates.filter(item => kept.has(item))
}

export function parsePreferences(value: unknown): Preferences {
  const p = object(value), d = defaultPreferences
  const weather = member(p.weather, ['clear', 'rain', 'mist', 'starfall'])
  const roomTheme = member(p.roomTheme, ['classic', 'starlight', 'sakura_salt'])
  return {
    atmosphere: member(p.atmosphere, ['auto', 'day', 'dusk', 'night']) ?? d.atmosphere,
    speed: member(p.speed, [0, 1, 3]) ?? d.speed, lamp: member(p.lamp, ['auto', 'on', 'off']) ?? d.lamp,
    sound: typeof p.sound === 'boolean' ? p.sound : d.sound, plumbob: typeof p.plumbob === 'boolean' ? p.plumbob : d.plumbob,
    autoTalk: typeof p.autoTalk === 'boolean' ? p.autoTalk : d.autoTalk,
    portraitMode: member(p.portraitMode, ['mesh', 'layered']) ?? d.portraitMode,
    ...(weather ? { weather } : {}),
    ...(roomTheme ? { roomTheme } : {}),
  }
}

function parseBonding(value: unknown): BondingState {
  const b = object(value), active = object(b.activeJob)
  const id = member(active.id, Object.keys(jobCatalog) as JobId[])
  const total = id ? jobCatalog[id].seconds : 0
  return {
    xp: Math.trunc(numeric(b.xp)), jobsCompleted: Math.trunc(numeric(b.jobsCompleted)), jobEarnings: Math.trunc(numeric(b.jobEarnings)),
    activeJob: id ? { id, total, remaining: numeric(active.remaining, total, 0, total), ...(active.theatrical === true ? {theatrical:true,greatSuccess:active.greatSuccess === true} : {}) } : null,
    seenStories: knownList(b.seenStories, storyIds), unlockedCgs: knownList(b.unlockedCgs, Object.values(storyCgs)),
  }
}

function parseWardrobe(value: unknown): GameState['wardrobe'] {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  const wardrobe = object(value)
  const owned = knownList(wardrobe.owned, Object.keys(accessoryCatalog) as AccessoryId[])
  const slots = new Set<AccessorySlot>()
  const equipped = knownList(wardrobe.equipped, owned).filter(id => {
    const { slot } = accessoryCatalog[id]
    if (slots.has(slot)) return false
    slots.add(slot)
    return true
  })
  return { owned, equipped }
}

/** Even an old layout with every bed entrance sealed can be recovered by packing the obstructions. */
function restoreStandingCell(state: GameState): Cell {
  const current = safeStandingCell(state, state.room)
  if (current) return current
  const bed = state.room.find(item => item.kind === 'whale_bed')!
  const bedCells = new Set(occupiedCells(bed).map(cellKey))
  const anchors = interactionAnchors(bed)
  const blocked = blockedCells(state.room)
  const floor = state.room.filter(item => furnitureCatalog[item.kind].layer === 'floor' && !furnitureCatalog[item.kind].walkable)
  let best: { anchor: Cell; obstacles: Placement[] } | undefined
  for (const anchor of anchors) {
    for (const next of neighbors(anchor)) {
      if (bedCells.has(cellKey(next))) continue
      if (!blocked.has(cellKey(anchor)) && !blocked.has(cellKey(next))) return anchor
      const obstacles = floor.filter(item => occupiedCells(item).some(c => cellKey(c) === cellKey(anchor) || cellKey(c) === cellKey(next)))
      if (!best || obstacles.length < best.obstacles.length) best = { anchor, obstacles }
    }
  }
  // A 2×4 bed on the 12×12 floor always has a pair of in-bounds approach cells.
  const { anchor, obstacles } = best!
  const removed = new Set(obstacles.map(item => item.id))
  state.room = state.room.filter(item => {
    if (!removed.has(item.id) && !removed.has(item.parentId ?? '')) return true
    pack(state.inventory, item)
    return false
  })
  return anchor
}

function restoreCharacter(state: GameState, value: unknown): void {
  const p = object(value), savedPos = object(p.pos), defaults = state.character
  const actor: Character = {
    mode: member(p.mode, modes) ?? 'Roaming',
    pos: { x: numeric(savedPos.x, defaults.pos.x, 0, GRID_SIZE - 1), z: numeric(savedPos.z, defaults.pos.z, 0, GRID_SIZE - 1) },
    path: [], facing: numeric(p.facing, defaults.facing, -Math.PI * 2, Math.PI * 2),
    actionLeft: numeric(p.actionLeft), roamIn: numeric(p.roamIn, defaults.roamIn, -2),
  }
  const intent = member(p.intent, ['sleep', 'work', 'focus']), targetId = identifier(p.targetId)
  if (intent) actor.intent = intent
  if (targetId) actor.targetId = targetId
  state.character = actor
  let cursor = gridCell(actor.pos)
  const stand = restoreStandingCell(state), blocked = blockedCells(state.room)
  let invalidRoute = cellKey(stand) !== cellKey(cursor)
  if (Array.isArray(p.path)) {
    for (const entry of p.path) {
      const c = object(entry)
      if (typeof c.x !== 'number' || typeof c.z !== 'number') { invalidRoute = true; break }
      const next = { x: c.x, z: c.z }
      if (!insideGrid(next) || blocked.has(cellKey(next)) || Math.abs(next.x - cursor.x) + Math.abs(next.z - cursor.z) > 1) {
        invalidRoute = true
        break
      }
      actor.path.push(next)
      cursor = next
    }
  }
  const active = actor.intent ?? ({ Sleeping: 'sleep', Working: 'work', Focusing: 'focus' } as const)[actor.mode as 'Sleeping' | 'Working' | 'Focusing']
  const target = state.room.find(item => item.id === actor.targetId)
  if (active) {
    const usable = target && (active === 'sleep' ? target.kind === 'whale_bed' : target.kind === 'cloud_chair' && usableChairs(state.room, target).length > 0)
    if (!usable || !interactionAnchors(target).some(pos => cellKey(pos) === cellKey(cursor))) invalidRoute = true
  }
  if (invalidRoute || (actor.intent && (actor.mode !== 'Roaming' || !actor.path.length))
      || (actor.mode !== 'Roaming' && actor.path.length) || Boolean(state.focus) !== (active === 'focus')) {
    actor.pos = stand
    setRoaming(state)
    state.focus = null
    state.bonding.activeJob = null
  } else if (active !== 'work' && !state.bonding.activeJob?.theatrical) {
    state.bonding.activeJob = null
  }
}

export function exportSave(state: GameState): string {
  return JSON.stringify(state, null, 2)
}

export function importSave(raw: string): GameState {
  let parsed: unknown
  try { parsed = JSON.parse(raw) } catch { throw new Error('无法读取存档，请选择有效的 JSON 文件。') }
  const p = object(parsed), state = createGame()
  const inv = object(p.inventory), foods = object(p.foods), stats = object(p.stats)
  state.inventory = {}
  for (const kind of kinds) if (kind in inv) state.inventory[kind] = Math.trunc(numeric(inv[kind]))
  state.room = parseRoom(p.room, state.inventory)
  for (const id of Object.keys(state.foods) as FoodId[]) state.foods[id] = Math.trunc(numeric(foods[id]))
  for (const key of Object.keys(state.stats) as (keyof GameState['stats'])[]) state.stats[key] = numeric(stats[key], state.stats[key], 0, 100)
  state.minutes = numeric(p.minutes, state.minutes)
  state.coins = Math.trunc(numeric(p.coins, state.coins))
  state.prefs = parsePreferences(p.prefs)
  state.bonding = parseBonding(p.bonding)
  const diary = normalizeDiary(p.diary), wardrobe = parseWardrobe(p.wardrobe)
  if (diary) state.diary = diary
  if (wardrobe) state.wardrobe = wardrobe
  state.recent = Array.isArray(p.recent) ? p.recent.filter((note): note is string => typeof note === 'string').slice(-8) : []
  if (p.lastNight !== undefined) state.lastNight = Math.trunc(numeric(p.lastNight, -1, -1))
  if (p.coinProgress !== undefined) state.coinProgress = numeric(p.coinProgress, 0, 0, 1)
  const focus = object(p.focus)
  if (typeof focus.endsAt === 'number' && Number.isFinite(focus.endsAt)) {
    state.focus = { minutes: member(focus.minutes, [15, 25, 45]) ?? 25, endsAt: numeric(focus.endsAt) }
  }
  restoreCharacter(state, p.character)
  return state
}

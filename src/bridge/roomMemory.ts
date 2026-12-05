import { makeSlot, readBackup, slotIds, type StoryCursor, type MemorySlot, type SlotId } from '../core/memorySlots'
import { parsePreferences } from '../core/saveSystem'
import { createGame } from '../core/simulation'
import type { GameState, Preferences } from '../core/types'
import { MEMORY_PREFIX, SlotStorage, type SlotLease } from './slotStorage'

export const AUTO_KEY = MEMORY_PREFIX + 'autosave'
export const PREFS_KEY = MEMORY_PREFIX + 'preferences'
export function storageMessage(error: unknown): string {
  if (error instanceof Error && ['QuotaExceededError','NS_ERROR_DOM_QUOTA_REACHED'].includes(error.name))
    return '浏览器存储空间已满，请先导出当前记忆。'
  if (error instanceof Error && error.name === 'Error') return error.message
  return '浏览器未能保存这份记忆，请检查站点存储权限。'
}

export class RoomMemory {
  slots: (MemorySlot | null)[] = [null, null, null, null]
  activeSlot: SlotId | null = null
  autosave: MemorySlot | null = null
  private autoVersion = 0
  lease: SlotLease | null = null
  initialError = ''
  private tokens: (string | null)[] = [null, null, null, null]
  private repo: SlotStorage

  constructor(private storage: Pick<Storage,'getItem'|'setItem'|'removeItem'>) {
    this.repo = new SlotStorage(storage)
    try { this.repo.migrate() } catch (err) { this.initialError = storageMessage(err) }
    this.refresh()
    this.autoVersion = this.autosave?.updatedAt ?? 0
  }

  refresh(): boolean {
    const slots = slotIds.map(id => {
      try { this.tokens[id-1] = this.repo.token(id); return this.repo.read(id) }
      catch (err) { this.initialError = storageMessage(err); return null }
    })
    this.slots = slots
    try {
      const raw = this.storage.getItem(AUTO_KEY)
      if(raw){const data=readBackup(raw), meta=JSON.parse(raw); this.autosave=makeSlot(1,data.state,meta.updatedAt||0,data.thumbnail,data.story)}
      else this.autosave=null
    } catch(err){this.initialError=storageMessage(err)}
    const lostLease = this.lease !== null && this.lease.token !== this.tokens[this.lease.id-1]
    try { this.activeSlot = this.lease?.id ?? this.repo.recent(slots) } catch { this.activeSlot = null }
    return lostLease
  }

  blank(): GameState {
    const state = createGame()
    try {
      const raw = this.storage.getItem(PREFS_KEY)
      if (raw) state.prefs = parsePreferences(JSON.parse(raw))
    } catch { /* A legacy or unavailable preference record leaves the game defaults in place. */ }
    return state
  }

  latest(): MemorySlot | null { return [this.autosave,...this.slots].filter((slot): slot is MemorySlot => !!slot).sort((a,b)=>b.updatedAt-a.updatedAt)[0] ?? null }
  preview(): GameState { return this.latest()?.state ?? this.blank() }
  identity(id: SlotId): string | null { return this.tokens[id-1] ?? null }

  private remember(slot: MemorySlot): void {
    this.slots = this.slots.map((old,i) => i === slot.slotId-1 ? slot : old)
  }

  enter(id: SlotId, action: 'create' | 'load' | 'import', imported?: ReturnType<typeof readBackup>): GameState {
    const seen = this.tokens[id-1] ?? null
    if (seen && !this.slots[id-1]) throw new Error('该槽位内容暂时无法读取，原存档已保留。')
    if (action === 'load' && !seen) throw new Error('这个槽位还是空的。')
    const opened = action === 'load' ? this.repo.open(id,seen!)
      : this.repo.install(id,imported?.state ?? this.blank(),imported?.thumbnail,seen,Date.now(),imported?.story)
    this.activeSlot = id
    this.lease = opened.lease
    this.tokens[id-1] = opened.lease.token
    this.remember(opened.slot)
    return opened.slot.state
  }

  startNew(id: SlotId): GameState {
    this.activeSlot=id; this.lease=null; this.autoVersion=this.autosave?.updatedAt ?? 0
    return this.blank()
  }
  openAuto(): GameState {
    this.refresh()
    if(!this.autosave)throw new Error('还没有自动记忆。')
    this.lease=null; this.activeSlot=1; this.autoVersion=this.autosave.updatedAt
    return this.autosave.state
  }
  saveAuto(state: GameState, thumbnail?: string, playerAction = false, story?: StoryCursor): void {
    const raw = this.storage.getItem(AUTO_KEY), latest = raw ? JSON.parse(raw).updatedAt : 0
    if(!playerAction && latest !== this.autoVersion)return
    let slot=makeSlot(1,state,Math.max(Date.now(),latest+1),thumbnail ?? this.autosave?.thumbnail,story)
    try {this.storage.setItem(AUTO_KEY,JSON.stringify(slot))} catch(error) {
      if(!slot.thumbnail)throw error
      slot=makeSlot(1,state,slot.updatedAt,undefined,story); this.storage.setItem(AUTO_KEY,JSON.stringify(slot))
    }
    this.autosave=slot; this.autoVersion=slot.updatedAt
  }
  saveManual(id: SlotId, state: GameState, thumbnail?: string, story?: StoryCursor): void {
    const saved=this.repo.install(id,state,thumbnail,this.tokens[id-1],Date.now(),story)
    this.tokens[id-1]=saved.lease.token; this.activeSlot=id; this.lease=saved.lease; this.remember(saved.slot)
  }
  save(state: GameState, thumbnail?: string, playerAction = false): void {
    if (!this.lease) return
    if (this.lease.token !== this.repo.token(this.lease.id)) return
    const slot = this.repo.save(this.lease,state,thumbnail ?? this.slots[this.lease.id-1]?.thumbnail,playerAction)
    this.remember(slot)
  }

  titlePreference(patch: Partial<Preferences>, independent = false): GameState {
    if(independent){
      const state={...this.preview(),prefs:{...this.preview().prefs,...patch}}
      this.storage.setItem(PREFS_KEY,JSON.stringify(state.prefs)); return state
    }
    if (!this.activeSlot) {
      const state = this.blank()
      state.prefs = { ...state.prefs, ...patch }
      this.storage.setItem(PREFS_KEY, JSON.stringify(state.prefs))
      return state
    }
    const id = this.activeSlot
    // Read the latest values before patching. An older title page must not restore its cached game state.
    const current = this.repo.read(id)
    if (!current) throw new Error('这份记忆已在其他页面更改。')
    const next = { ...current.state, prefs: { ...current.state.prefs, ...patch } }
    const token = this.repo.token(id)
    if (!token) return this.blank()
    const slot = this.repo.save({id, token, savedAt:current.updatedAt}, next, current.thumbnail, true)
    this.tokens[id-1] = token
    this.remember(slot)
    return next
  }

  remove(id: SlotId): void {
    const expected = this.tokens[id-1]
    if (!expected) throw new Error('这个槽位还是空的。')
    this.repo.remove(id,expected)
    if (this.lease?.id === id) this.lease = null
    this.refresh()
  }

  backup(id: SlotId, current?: GameState, thumbnail?: string, story?: StoryCursor): string {
    const slot = this.repo.read(id)
    if (current) return JSON.stringify(makeSlot(id,current,Date.now(),thumbnail ?? slot?.thumbnail,story),null,2)
    if (!slot) throw new Error('这个槽位还是空的。')
    return JSON.stringify(slot,null,2)
  }
}

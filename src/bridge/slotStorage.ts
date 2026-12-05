import { makeSlot, readBackup, safeThumbnail, slotIds, type StoryCursor, type MemorySlot, type SlotId } from '../core/memorySlots'
import { importSave } from '../core/saveSystem'
import type { GameState } from '../core/types'

export const LEGACY_SAVE = 'deep-blue-cabin.save.v1'
export const MEMORY_PREFIX = 'deep-blue-cabin.memory.'
const ACTIVE = MEMORY_PREFIX + 'active', MIGRATED = MEMORY_PREFIX + 'migrated-v1'
const indexKey = (id: SlotId) => MEMORY_PREFIX + 'slot.' + id
const dataKey = (id: SlotId, token: string) => indexKey(id) + '.' + token
const changed = () => new Error('这份记忆刚刚有了更新，请重新选择槽位。')

export interface SlotLease { id: SlotId; token: string; savedAt: number }
export const localId = () => crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint32Array(4)), n => n.toString(16).padStart(8, '0')).join('')
type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export class SlotStorage {
  constructor(private storage: StorageLike) {}

  token(id: SlotId): string | null { return this.storage.getItem(indexKey(id)) }

  read(id: SlotId): MemorySlot | null {
    const token = this.token(id)
    if (!token) return null
    const raw = this.storage.getItem(dataKey(id, token))
    if (!raw) throw new Error('无法读取记忆槽 ' + id + '，内容已保留。')
    const meta = JSON.parse(raw)
    const { state, thumbnail, story } = readBackup(raw)
    return makeSlot(id, state, Number.isFinite(meta.updatedAt) ? meta.updatedAt : 0, thumbnail, story)
  }

  recent(slots: readonly (MemorySlot | null)[]): SlotId | null {
    const selected = Number(this.storage.getItem(ACTIVE))
    const newest = slots.filter((s): s is MemorySlot => s !== null).sort((a, b) => b.updatedAt - a.updatedAt)[0]
    return slots.find(slot => slot?.slotId === selected)?.slotId ?? newest?.slotId ?? null
  }

  migrate(): void {
    if (this.storage.getItem(MIGRATED)) return
    const old = this.storage.getItem(LEGACY_SAVE)
    if (!old) return
    if (!this.token(1)) this.install(1, importSave(old), undefined, null)
    // Keep the original backup. A still-open V1 tab cannot revive a subsequently deleted Slot 1.
    this.storage.setItem(MIGRATED, '1')
  }

  private write(lease: SlotLease, state: GameState, time: number, thumbnail?: string, story?: StoryCursor): MemorySlot {
    let slot = makeSlot(lease.id, state, time, safeThumbnail(thumbnail), story)
    const write = () => this.storage.setItem(dataKey(lease.id, lease.token), JSON.stringify(slot))
    try { write() } catch (error) {
      if (!slot.thumbnail) throw error
      slot = makeSlot(lease.id, state, time, undefined, story)
      write()
    }
    return slot
  }

  install(id: SlotId, state: GameState, thumbnail: string | undefined, expected: string | null, time = Date.now(), story?: StoryCursor): { lease: SlotLease; slot: MemorySlot } {
    if (this.token(id) !== expected) throw changed()
    const lease = { id, token: localId(), savedAt: time }
    const slot = this.write(lease, state, time, thumbnail, story)
    try {
      if (this.token(id) !== expected) throw changed()
      this.storage.setItem(indexKey(id), lease.token)
    } catch (error) {
      this.storage.removeItem(dataKey(id, lease.token))
      throw error
    }
    if (expected) this.storage.removeItem(dataKey(id, expected))
    try { this.storage.setItem(ACTIVE, String(id)) } catch { /* recent() can recover the latest occupied slot. */ }
    return { lease, slot }
  }

  open(id: SlotId, expected: string): { lease: SlotLease; slot: MemorySlot } {
    const slot = this.read(id)
    const token = this.token(id)
    if (!slot || !token || token !== expected) throw changed()
    this.storage.setItem(ACTIVE, String(id))
    return { lease: { id, token, savedAt: slot.updatedAt }, slot }
  }

  save(lease: SlotLease, state: GameState, thumbnail?: string, playerAction = false, story?: StoryCursor): MemorySlot {
    if (this.token(lease.id) !== lease.token) throw changed()
    const latest = this.read(lease.id)
    if (!latest) throw changed()
    // A stale passive autosave or pagehide should leave the other tab's progress intact.
    if (!playerAction && latest.updatedAt !== lease.savedAt) return latest
    const slot = this.write(lease, state, Math.max(Date.now(), latest.updatedAt + 1), thumbnail, story)
    if (this.token(lease.id) !== lease.token) {
      this.storage.removeItem(dataKey(lease.id, lease.token))
      throw changed()
    }
    lease.savedAt = slot.updatedAt
    return slot
  }

  remove(id: SlotId, expected: string): void {
    if (this.token(id) !== expected) throw changed()
    this.storage.removeItem(indexKey(id))
    this.storage.removeItem(dataKey(id, expected))
    if (this.storage.getItem(ACTIVE) === String(id)) {
      const next = this.recent(slotIds.map(slot => this.read(slot)))
      if (next) this.storage.setItem(ACTIVE, String(next))
      else this.storage.removeItem(ACTIVE)
    }
  }
}

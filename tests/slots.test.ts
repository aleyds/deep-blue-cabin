import { afterEach, describe, expect, it, vi } from 'vitest'
import { readBackup, safeThumbnail, slotIds } from '../src/core/memorySlots'
import { createGame } from '../src/core/simulation'
import { RoomMemory } from '../src/bridge/roomMemory'
import { LEGACY_SAVE, SlotStorage } from '../src/bridge/slotStorage'

class StorageStub {
  items = new Map<string,string>()
  failWhen: ((key: string, value: string) => boolean) | null = null
  getItem(key: string) { return this.items.get(key) ?? null }
  setItem(key: string, value: string) {
    if (this.failWhen?.(key,value)) throw new DOMException('Storage full','QuotaExceededError')
    this.items.set(key,value)
  }
  removeItem(key: string) { this.items.delete(key) }
}

const webp = 'data:image/webp;base64,UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEAAUAmJaQAA3AA/vuUAAA='
const aiKey = 'deep-blue-cabin.ai.v1'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.doUnmock('../src/core/ai/aiClient')
  vi.resetModules()
})

describe('memory slots', () => {
  it('starts empty, allows default preferences, and does not fabricate a first save', () => {
    const storage = new StorageStub()
    const memory = new RoomMemory(storage)
    expect(memory.slots).toEqual([null,null,null,null])
    expect(memory.activeSlot).toBeNull()
    expect(storage.items.size).toBe(0)
    memory.titlePreference({ sound: false, plumbob: false })
    const reloaded = new RoomMemory(storage)
    expect(reloaded.activeSlot).toBeNull()
    expect(reloaded.enter(4,'create').prefs).toMatchObject({ sound:false, plumbob:false })
    expect(reloaded.slots.slice(0,3)).toEqual([null,null,null])
  })

  it('migrates a valid legacy file only once and preserves AI settings and the original', () => {
    const storage = new StorageStub(), original = createGame()
    original.coins = 487; original.minutes = 1489
    storage.setItem(LEGACY_SAVE,JSON.stringify(original))
    storage.setItem(aiKey,'independent')
    const memory = new RoomMemory(storage)
    expect(memory.activeSlot).toBe(1)
    expect(memory.slots[0]).toMatchObject({ coins:487,minutes:1489,dayCount:2,state:original })
    expect(memory.slots[0]?.comfort).toBeGreaterThan(0)
    memory.remove(1)
    storage.setItem(LEGACY_SAVE, JSON.stringify({ ...original,coins:99 }))
    expect(new RoomMemory(storage).slots).toEqual([null,null,null,null])
    expect(storage.getItem(aiKey)).toBe('independent')
    expect(storage.getItem(LEGACY_SAVE)).not.toBeNull()
  })

  it('fails cleanly on invalid imports and preserves an unreadable legacy backup', () => {
    const storage = new StorageStub()
    storage.setItem(LEGACY_SAVE,'{broken')
    const memory = new RoomMemory(storage)
    expect(memory.slots[0]).toBeNull()
    expect(memory.initialError).not.toBe('')
    expect(storage.getItem(LEGACY_SAVE)).toBe('{broken')
    expect(() => readBackup('{"state":{"version":9}}')).toThrow()
    expect(() => readBackup('a'.repeat(1_000_001))).toThrow()
    expect(readBackup(JSON.stringify({...createGame(), optionalLegacyData:'x'.repeat(1_000_001)})).state.coins).toBe(300)
    expect(safeThumbnail('https://example.com/private-image')).toBeUndefined()
  })

  it('keeps four independent games and regenerates metadata from verified state on import', () => {
    const storage = new StorageStub(), memory = new RoomMemory(storage)
    for (const id of slotIds) {
      const state = memory.enter(id,'create')
      memory.save({ ...state,coins:id*111,minutes:2*1440+id },webp)
    }
    const current = new RoomMemory(storage)
    expect(current.activeSlot).toBe(4)
    expect(current.slots.map(s=>s?.coins)).toEqual([111,222,333,444])
    const file = JSON.parse(current.backup(2))
    expect(file.thumbnail).toBe(webp)
    Object.assign(file,{ coins:9999,dayCount:33,slotId:1,apiKey:'secret' })
    const copied = current.enter(3,'import',readBackup(JSON.stringify(file)))
    expect(copied.coins).toBe(222)
    expect(current.slots[2]).toMatchObject({ coins:222,dayCount:3,slotId:3,thumbnail:webp })
    expect(current.backup(3)).not.toContain('secret')
    current.remove(3)
    expect(current.activeSlot).not.toBe(3)
    expect(current.slots[1]?.coins).toBe(222)
  })

  it('allows two rooms to stay open and protects newer active input against stale autosaves', () => {
    const storage = new StorageStub(), old = new RoomMemory(storage)
    const original = old.enter(1,'create')
    const newer = new RoomMemory(storage)
    const newerGame = newer.enter(1,'load')
    newer.save({ ...newerGame,coins:944 }, undefined, true)
    old.save({ ...original,coins:3 })
    expect(old.refresh()).toBe(false)
    expect(old.preview().coins).toBe(944)
    old.save({...original, coins:733}, undefined, true)
    expect(new RoomMemory(storage).preview().coins).toBe(733)
    const other = new RoomMemory(storage)
    other.remove(1)
    newer.save(newerGame)
    expect(new RoomMemory(storage).activeSlot).toBeNull()
    expect(JSON.parse(newer.backup(1,newerGame)).state.coins).toBe(newerGame.coins)
  })

  it('saves progress without a thumbnail under quota and preserves data if even state cannot fit', () => {
    const storage = new StorageStub(), repo = new SlotStorage(storage)
    const { lease } = repo.install(1,createGame(),undefined,null)
    storage.failWhen = (_,v)=>v.includes('data:image/webp')
    const state = { ...createGame(),coins:705 }
    expect(repo.save(lease,state,webp).thumbnail).toBeUndefined()
    expect(repo.read(1)?.coins).toBe(705)
    storage.failWhen = () => true
    expect(() => repo.save(lease,{ ...state,coins:100 })).toThrow()
    expect(repo.read(1)?.coins).toBe(705)
    expect(() => repo.install(1,createGame(),undefined,lease.token)).toThrow()
    expect(repo.token(1)).toBe(lease.token)
  })
})

function simulatedBrowser(storage: StorageStub) {
  vi.stubGlobal('localStorage',storage)
  vi.stubGlobal('window',Object.assign(new EventTarget(),{ setInterval }))
  vi.stubGlobal('document',Object.assign(new EventTarget(),{ hidden:false }))
}

describe('title and room boundary', () => {
  it('prewarms without ticking, generating chatter, or creating an empty slot', async () => {
    vi.useFakeTimers()
    const storage = new StorageStub()
    simulatedBrowser(storage)
    const store = await import('../src/bridge/gameStore')
    store.port.ready()
    const stop = store.startClock()
    const before = store.read().game
    vi.advanceTimersByTime(245000)
    expect(store.read().screen).toBe('title')
    expect(store.read().game).toBe(before)
    expect(store.read().chat).toHaveLength(0)
    expect(storage.items.size).toBe(0)
    expect(store.createSlot(2)).toBe(true)
    vi.advanceTimersByTime(1200)
    expect(store.read().game.minutes).toBeGreaterThan(before.minutes)
    store.setThumbnailProvider(()=>webp)
    store.returnToTitle()
    expect(store.read().slots.every(slot=>slot===null)).toBe(true)
    expect(store.read().autosave?.thumbnail).toBe(webp)
    const saved = store.read().autosave?.minutes
    vi.advanceTimersByTime(200000)
    expect(store.read().autosave?.minutes).toBe(saved)
    stop()
  })

  it('retains the real deadline at title and pays only when the corresponding room resumes', async () => {
    vi.useFakeTimers()
    simulatedBrowser(new StorageStub())
    const store = await import('../src/bridge/gameStore')
    const stop = store.startClock()
    store.createSlot(1); store.port.ready()
    store.dispatch({type:'focus',minutes:15})
    const before = store.read().game.coins
    store.returnToTitle()
    const expires = store.read().game.focus?.endsAt
    vi.advanceTimersByTime(901000)
    expect(store.read().game.focus?.endsAt).toBe(expires)
    expect(store.read().game.coins).toBe(before)
    store.continueLatest()
    vi.advanceTimersByTime(180)
    expect(store.read().game.focus).toBeNull()
    expect(store.read().game.coins).toBe(before+75)
    stop()
  })

  it('ignores an in-flight AI answer after leaving or switching to another memory', async () => {
    const storage = new StorageStub()
    simulatedBrowser(storage)
    let answer!: (v: unknown)=>void
    vi.doMock('../src/core/ai/aiClient',async (original) => ({
      ...await original<typeof import('../src/core/ai/aiClient')>(),
      getReply: () => new Promise(resolve=>{ answer=resolve }),
    }))
    const store = await import('../src/bridge/gameStore')
    store.createSlot(1); store.sendChat('陪我聊聊')
    expect(store.read().thinking).toBe(true)
    store.returnToTitle(); store.createSlot(2)
    const state = store.read().game
    answer({ online:true,payload:{reply:'旧消息',moodDelta:10,emotion:'happy'} })
    await Promise.resolve()
    expect(store.read().game).toBe(state)
    expect(store.read().chat).toHaveLength(0)
    expect(store.read().activeSlot).toBe(2)
  })
})

import { afterEach, describe, expect, it, vi } from 'vitest'
import { AUTO_KEY, RoomMemory } from '../src/bridge/roomMemory'
import { LEGACY_SAVE } from '../src/bridge/slotStorage'
import { makeSlot, readBackup, slotIds, storyLine, type StoryCursor } from '../src/core/memorySlots'
import { createGame } from '../src/core/simulation'
import { storyChapters } from '../src/data/storyChapters'

class StorageStub {
  items=new Map<string,string>()
  getItem(key:string){return this.items.get(key)??null}
  setItem(key:string,value:string){this.items.set(key,value)}
  removeItem(key:string){this.items.delete(key)}
}
const manualEntries=(storage:StorageStub)=>[...storage.items].filter(([key])=>key!==AUTO_KEY)
afterEach(()=>{vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.resetModules()})

describe('V3.1 independent memories',()=>{
  it('starts a new game without creating or overwriting a manual slot',()=>{
    const storage=new StorageStub(), memory=new RoomMemory(storage)
    memory.startNew(1)
    memory.saveAuto(createGame(),undefined,true)
    expect(memory.slots).toEqual([null,null,null,null])
    expect([...storage.items.keys()]).toEqual([AUTO_KEY])
    memory.saveManual(1,{...createGame(),coins:451})
    const manual=manualEntries(storage)
    memory.startNew(1)
    memory.saveAuto(createGame(),undefined,true)
    expect(manualEntries(storage)).toEqual(manual)
    expect(new RoomMemory(storage).slots[0]?.coins).toBe(451)
  })

  it('never changes any manual slot through periodic, player-action, or pagehide-style AUTO writes',()=>{
    const storage=new StorageStub(), memory=new RoomMemory(storage)
    for(const id of slotIds)memory.saveManual(id,{...createGame(),coins:id*100})
    const original=manualEntries(storage)
    memory.saveAuto({...createGame(),coins:715})
    memory.saveAuto({...createGame(),coins:716},undefined,true)
    memory.saveAuto({...createGame(),coins:717})
    const reloaded=new RoomMemory(storage)
    expect(manualEntries(storage)).toEqual(original)
    expect(reloaded.slots.map(s=>s?.coins)).toEqual([100,200,300,400])
    expect(reloaded.autosave?.coins).toBe(717)
  })

  it('retains a legacy manual memory unchanged while saving a new AUTO',()=>{
    const storage=new StorageStub(), legacy={...createGame(),coins:819}
    storage.setItem(LEGACY_SAVE,JSON.stringify(legacy))
    const memory=new RoomMemory(storage), migrated=manualEntries(storage)
    memory.saveAuto({...createGame(),coins:99},undefined,true)
    const reloaded=new RoomMemory(storage)
    expect(manualEntries(storage)).toEqual(migrated)
    expect(reloaded.slots[0]?.state).toEqual(legacy)
    expect(storage.getItem(LEGACY_SAVE)).toBe(JSON.stringify(legacy))
  })

  it('chooses the newest timestamp across AUTO and all four manual memories',()=>{
    const now=vi.spyOn(Date,'now')
    const storage=new StorageStub(), memory=new RoomMemory(storage)
    now.mockReturnValue(1000); memory.saveManual(4,{...createGame(),coins:4})
    now.mockReturnValue(1100); memory.saveAuto({...createGame(),coins:50},undefined,true)
    expect(new RoomMemory(storage).latest()?.coins).toBe(50)
    expect(memory.openAuto().coins).toBe(50)
    now.mockReturnValue(1200); memory.saveManual(2,{...createGame(),coins:2})
    const reloaded=new RoomMemory(storage)
    expect(reloaded.latest()?.slotId).toBe(2)
    expect(reloaded.preview().coins).toBe(2)
  })

  it('protects newer active AUTO input from a stale background page save',()=>{
    const storage=new StorageStub(), old=new RoomMemory(storage)
    old.saveAuto({...createGame(),coins:1},undefined,true)
    const newer=new RoomMemory(storage)
    newer.saveAuto({...createGame(),coins:88},undefined,true)
    old.saveAuto({...createGame(),coins:2})
    expect(new RoomMemory(storage).autosave?.coins).toBe(88)
  })
})

describe('V3.1 dialogue snapshots',()=>{
  const chapter=storyChapters.ch01_morning
  const branch:StoryCursor={id:chapter.id,index:chapter.opening.length-1,typed:chapter.opening.at(-1)!.text.length,answer:null}

  it('preserves the complete pre-choice cursor in AUTO and every manual slot with a recognizable line summary',()=>{
    const storage=new StorageStub(), memory=new RoomMemory(storage)
    memory.saveAuto(createGame(),undefined,true,branch)
    for(const id of slotIds)memory.saveManual(id,createGame(),undefined,branch)
    const reloaded=new RoomMemory(storage)
    for(const slot of [reloaded.autosave,...reloaded.slots]){
      expect(slot?.story).toEqual(branch)
      expect(slot?.summary).toContain('序章')
      expect(slot?.summary).toContain(chapter.opening.at(-1)!.text)
    }
    expect(readBackup(memory.backup(3)).story).toEqual(branch)
  })

  it.each([0,1] as const)('keeps the selected %i reply and partially typed text through JSON import',answer=>{
    const cursor:StoryCursor={id:chapter.id,index:chapter.opening.length,typed:5,answer}
    const memory=makeSlot(2,createGame(),100,undefined,cursor)
    const restored=readBackup(JSON.stringify(memory))
    expect(restored.story).toEqual(cursor)
    expect(storyLine(restored.story!).text).toBe(chapter.answers[answer].reply.text)
    expect(memory.summary).toContain(chapter.answers[answer].reply.text)
  })

  it('returns to the original pre-choice snapshot after a later selection is saved to AUTO',()=>{
    const storage=new StorageStub(), memory=new RoomMemory(storage)
    memory.saveManual(1,createGame(),undefined,branch)
    const selected:StoryCursor={...branch,index:chapter.opening.length,typed:6,answer:1}
    memory.saveAuto({...createGame(),coins:500},undefined,true,selected)
    const restored=memory.enter(1,'load')
    expect(restored.coins).toBe(300)
    expect(memory.slots[0]?.story).toEqual(branch)
    expect(memory.autosave?.story).toEqual(selected)
  })

  it('keeps old plain game JSON readable without inventing story state',()=>{
    const game=createGame(), loaded=readBackup(JSON.stringify(game))
    expect(loaded.state).toEqual(game)
    expect(loaded.story).toBeUndefined()
    expect(makeSlot(1,loaded.state,1).summary).toContain('日常小屋')
  })

  it('ignores invalid chapter names from an imported story cursor',()=>{
    for(const id of ['unknown','constructor','toString','__proto__']){
      const raw=JSON.stringify({state:createGame(),story:{...branch,id}})
      expect(()=>readBackup(raw)).not.toThrow()
      expect(readBackup(raw).story).toBeUndefined()
    }
  })
})

describe('V3.1 story save/load boundary',()=>{
  function browser(){
    const storage=new StorageStub()
    vi.stubGlobal('localStorage',storage)
    vi.stubGlobal('window',Object.assign(new EventTarget(),{setInterval}))
    vi.stubGlobal('document',Object.assign(new EventTarget(),{hidden:false}))
    return storage
  }

  it.each(['mid-line','choices'] as const)('opens the shared memory panel at %s and reloads the precise cursor inside the story',async phase=>{
    const storage=browser(), store=await import('../src/bridge/gameStore')
    store.createSlot(1); store.port.ready(); store.openStory('ch01_morning')
    const chapter=storyChapters.ch01_morning
    const progress:StoryCursor={id:chapter.id,index:phase==='choices'?chapter.opening.length-1:1,
      typed:phase==='choices'?chapter.opening.at(-1)!.text.length:7,answer:null}
    store.updateStoryProgress(progress,phase==='choices')
    store.openMemory('save')
    expect(store.read().memoryMode).toBe('save')
    expect(store.read().story?.progress).toEqual(progress)
    expect(store.saveManual(3)).toBe(true)
    store.closeMemory()
    const later:StoryCursor={id:chapter.id,index:chapter.opening.length,typed:6,answer:1}
    store.updateStoryProgress(later,false)
    store.openMemory('load')
    expect(store.read().memoryMode).toBe('load')
    expect(store.loadSlot(3)).toBe(true)
    expect(store.read()).toMatchObject({screen:'room',memoryMode:null,story:{id:chapter.id,source:'room',progress}})
    expect(store.read().slots[2]?.story).toEqual(progress)
    expect(new RoomMemory(storage).slots[2]?.story).toEqual(progress)
  })
})

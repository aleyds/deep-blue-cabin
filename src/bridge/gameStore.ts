import { advance, command, comfortOf } from '../core/simulation'
import { bondLevel, storyCgs, storyEligible, storyIds } from '../core/bondSystem'
import { GALLERY_KEY, GalleryStorage, type GlobalGalleryState } from './galleryStorage'
import { readBackup, type StoryCursor, type MemorySlot, type SlotId } from '../core/memorySlots'
import { extractMemoryFromUtterance, mergeDiary } from '../core/memoryDiary'
import { RoomMemory, storageMessage } from './roomMemory'
import { localId, MEMORY_PREFIX } from './slotStorage'
import { allowsSnackPurchase, bubbleExcerpt, defaultAi, getReply, type AiSettings, type CabinChatPort, type Line, type Reply } from '../core/ai/aiClient'
import { cabinStatus, executeCabinTool, type ToolContext, type ToolTrace } from '../core/ai/cabinTools'
import { soundManager } from '../engine/audio/soundManager'
import { furnitureCatalog } from '../data/furnitureCatalog'
import { localLine } from '../data/dialogueBank'
import { phaseOf } from '../core/timeSystem'
import type { CgId, Command, FoodId, FurnitureKind, GameState, JobId, Placement, StoryId, WeatherKind } from '../core/types'
import { composeCompanionCue, inferTextLive2DCue, type Live2DCue } from '../ui/story/live2d/emotionDirector'
import type { FollowPreset, FollowZoomDirection, PresentationEvent, RoomSceneHandle, ScenePort, SceneView } from './scenePort'

export type Panel = 'build' | 'shop' | 'bag' | 'work' | 'bond' | 'focus' | 'chat' | 'settings' | null
export type BagTab = 'food' | 'furniture' | 'accessory'
export interface WorkResult { coins:number; xp:number; levelBefore:number; levelAfter:number; snack?:FoodId }
export interface Snapshot extends SceneView {
  autosave: MemorySlot | null
  memoryMode: 'save' | 'load' | null
  work: {id:JobId; greatSuccess:boolean; result?:WorkResult} | null
  screen: 'title' | 'room'
  activeSlot: SlotId | null
  slots: (MemorySlot | null)[]
  panel: Panel
  bagTab?: BagTab
  loaded: boolean
  toast: string
  chat: Line[]
  pendingActions: ToolTrace[]
  ai: AiSettings
  online: boolean | null
  suggestion: Reply['suggestedAction'] | null
  avatarCue: Live2DCue | null
  avatarCueText: string
  avatarCueStartedAt: number
  avatarCueUntil: number
  focusSeconds: number
  gallery: GlobalGalleryState
}
const AI = 'deep-blue-cabin.ai.v1'
const weatherLines: Record<WeatherKind, string> = {
  clear: '窗外放晴啦，晒一会儿太阳吧。',
  rain: '雨丝轻轻的，泡杯茶一起听雨吧。',
  mist: '海雾飘过来了，海面像盖了层薄纱。',
  starfall: '有流星划过！我们一起许个愿吧。',
}
const furnitureCues: Partial<Record<FurnitureKind, Live2DCue>> = {
  tea_table: { emotion: 'happy', gesture: 'nod' },
  snack_tray: { emotion: 'happy', gesture: 'nod' },
  plant: { emotion: 'happy', gesture: 'nod' },
  whale_toy: { emotion: 'happy', gesture: 'tilt' },
  window: { emotion: 'normal', gesture: 'tilt', gaze: 'up' },
  wardrobe: { emotion: 'normal', gesture: 'tilt' },
}
const browserStorage: Pick<Storage,'getItem'|'setItem'|'removeItem'> = {
  getItem: key => localStorage.getItem(key),
  setItem: (key, value) => localStorage.setItem(key, value),
  removeItem: key => localStorage.removeItem(key),
}
const memory = new RoomMemory(browserStorage)
const gallery = new GalleryStorage(browserStorage)
const slotCollections = () => [memory.autosave,...memory.slots].flatMap(slot => slot ? [slot.state.bonding] : [])
function readAi(): AiSettings {
  try {
    const item = JSON.parse(localStorage.getItem(AI) || '{}')
    return {
      baseUrl: typeof item.baseUrl === 'string' ? item.baseUrl : defaultAi.baseUrl,
      key: typeof item.key === 'string' ? item.key : '',
      model: typeof item.model === 'string' ? item.model : defaultAi.model,
      proxy: typeof item.proxy === 'boolean' ? item.proxy : true,
    }
  } catch {
    return { ...defaultAi }
  }
}
let game = memory.preview()
let view: Snapshot = {
  game,
  screen: 'title',
  autosave: memory.autosave, memoryMode:null, work:null,
  roomRevision: 0,
  activeSlot: memory.activeSlot,
  slots: memory.slots,
  build: false,
  camera: 'wide',
  selection: null,
  bubble: null,
  presentationEvent: null,
  thinking: false,
  panel: null,
  loaded: false,
  toast: memory.initialError,
  chat: [],
  pendingActions: [],
  ai: readAi(),
  online: null,
  suggestion: null,
  avatarCue: null,
  avatarCueText: '',
  avatarCueStartedAt: 0,
  avatarCueUntil: 0,
  focusSeconds: 0,
  gallery: gallery.sync(slotCollections()),
  story: null,
}
const listeners = new Set<() => void>()
let bubbleId = 0,
  bubbleUntil = 0,
  toastUntil = memory.initialError ? Date.now()+5000 : 0,
  revision = 0,
  talkSince = Date.now(),
  lastSave = 0
let presentationId = 0
let prologueAt = 0
let announceMorning = false
let resumeTime = 0
let availableStories = new Set<StoryId>()
const storyQueue: StoryId[] = []
let showNextAt = 0
function present(event: { kind: 'feed'; food: FoodId } | { kind: 'sleepPet' | 'focusComplete' | 'jobComplete' | 'happyCelebrate' | 'shyNuzzle' }) {
  const presentationEvent: PresentationEvent = { ...event, id: ++presentationId }
  view = { ...view, presentationEvent }
}
let nextMusing = Date.now() + 55000
let thumbnailProvider: (() => string | undefined) | null = null
let interactionSound: ((kind: 'pet' | 'click' | 'reward') => void) | null = null
let sceneHandle: RoomSceneHandle | null = null
let lastThumbnail = 0
export function setThumbnailProvider(provider: typeof thumbnailProvider) { thumbnailProvider = provider }
export function setInteractionSound(callback: typeof interactionSound) { interactionSound = callback }
export function setSceneHandle(handle: RoomSceneHandle | null) { sceneHandle = handle }
function post(patch: Partial<Snapshot> = {}) {
  view = { ...view, ...patch, game, gallery: gallery.state, activeSlot: memory.activeSlot, slots: memory.slots, autosave:memory.autosave,
    focusSeconds: game.focus ? Math.max(0, Math.ceil((game.focus.endsAt - Date.now()) / 1000)) : 0 }
  listeners.forEach((fn) => fn())
}
export const subscribe = (fn: () => void) => {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}
export const read = () => view
function eligibleStories() {
  const comfort = comfortOf(game)
  return new Set(storyIds.filter(id => storyEligible(id, game, comfort)))
}
function checkMilestones(delay = 0) {
  const eligible = eligibleStories()
  for (const id of eligible) {
    if (id !== 'ch01_morning' && !availableStories.has(id) && !game.bonding.seenStories.includes(id) && !storyQueue.includes(id)) storyQueue.push(id)
  }
  availableStories = eligible
  if (storyQueue.length && delay) showNextAt = Date.now() + delay
}
export function openStory(id: StoryId) {
  if (view.story || view.work || view.memoryMode) return
  const cg = storyCgs[id], inRoom = view.screen === 'room'
  if (inRoom ? !storyEligible(id, game, comfortOf(game)) : !gallery.state.unlockedCgs.includes(cg)) return
  const index = storyQueue.indexOf(id)
  if (index >= 0) storyQueue.splice(index, 1)
  if (id === 'ch01_morning') prologueAt = 0
  const freshCg = !gallery.state.unlockedCgs.includes(cg) || (inRoom && id === 'ch01_morning' && announceMorning)
  if (id === 'ch01_morning') announceMorning = false
  post({ story: { id, source: inRoom ? 'room' : 'gallery', freshCg } })
}
function applyStoryProgress(cmd: Extract<Command, {type:'unlockStoryCg'|'finishStory'}>) {
  const result = command(game, cmd, Date.now())
  game = result.state
  gallery.sync([game.bonding])
  store(false, true)
  if (result.focusReward) { present({kind:'focusComplete'}); void reply('focus') }
}
export function revealStoryCg() {
  if (view.story?.source !== 'room' || game.bonding.unlockedCgs.includes(storyCgs[view.story.id])) return
  applyStoryProgress({type:'unlockStoryCg', id:view.story.id})
  post()
}
export function beginStoryExit() {
  if (view.story && !view.story.closing) post({story:{...view.story, closing:true}})
}
export function finishStory(choice: 0 | 1 | null) {
  const story = view.story
  if (!story) return
  if (story.source === 'room' && !game.bonding.seenStories.includes(story.id)) {
    applyStoryProgress({type:'finishStory', id:story.id, branch:choice ?? undefined})
    checkMilestones()
  }
  resumeTime = performance.now()
  post({story:null})
}
export function setTitleWallpaper(id: CgId | null) {
  if (id !== null && !gallery.state.unlockedCgs.includes(id)) return
  gallery.sync([], id)
  post()
}
function capture(): string | undefined {
  try { return view.loaded ? thumbnailProvider?.() : undefined } catch { return undefined }
}
function storageFailure(error: unknown) {
  memory.refresh()
  notice(storageMessage(error))
}
function store(withThumbnail = false, playerAction = false): boolean {
  if (view.screen !== 'room') return true
  try {
    const image = withThumbnail ? capture() : undefined
    memory.saveAuto(game, image, playerAction, view.story?.source === 'room' ? view.story.progress : undefined)
    if (image) lastThumbnail = Date.now()
    view = { ...view, slots: memory.slots, autosave:memory.autosave }
    return true
  } catch (error) { storageFailure(error); return false }
}
export function openMemory(mode: 'save' | 'load') { post({memoryMode:mode}) }
export function closeMemory() { resumeTime=performance.now(); post({memoryMode:null}) }
export function updateStoryProgress(progress: StoryCursor, choosing: boolean) {
  if(view.story?.source !== 'room')return
  const previous=view.story.progress
  view={...view,story:{...view.story,progress}}
  if(choosing && (previous?.index !== progress.index || previous.typed !== progress.typed || previous.answer !== progress.answer))store(false,true)
}
export function saveManual(id: SlotId): boolean {
  try {
    memory.saveManual(id,game,capture(),view.story?.source==='room'?view.story.progress:undefined)
    post(); return true
  } catch(error){storageFailure(error);return false}
}
export function loadAutoSlot(): boolean {
  if(view.screen==='room' && !store(true))return false
  try {const state=memory.openAuto(); const progress=memory.autosave?.story; replace(state,'room',progress); return true}
  catch(error){storageFailure(error);return false}
}
export function continueLatest(): boolean {
  const latest=memory.latest()
  return latest === memory.autosave ? loadAutoSlot() : latest ? loadSlot(latest.slotId) : false
}
export function completeWork(boostGreatSuccess = false) {
  const work=view.work
  if(!work || work.result)return
  const before=game
  const result=command(game,{type:'completeJob',boostGreatSuccess})
  if(!result.ok)return
  game=result.state
  const snack=(Object.keys(game.foods) as FoodId[]).find(id=>game.foods[id]>before.foods[id])
  const reward: WorkResult = {
    coins: game.coins - before.coins, xp: game.bonding.xp - before.bonding.xp,
    levelBefore: bondLevel(before.bonding.xp), levelAfter: bondLevel(game.bonding.xp), snack,
  }
  post({work:{...work,greatSuccess:work.greatSuccess||boostGreatSuccess,result:reward}})
  store(false,true); interactionSound?.('reward'); checkMilestones(600)
}
export function closeWork() {
  if(!view.work?.result)return
  post({work:null,panel:null}); present({kind:'happyCelebrate'}); post()
  resumeTime=performance.now(); checkMilestones(600)
}
export function notice(text: string) {
  toastUntil = Date.now() + 3200
  post({ toast: text })
}
function speak(text: string, cue?: Live2DCue) {
  const now = Date.now()
  bubbleUntil = now + 4900
  const fallbackEmo = game.character.mode === 'Sleeping' ? 'sleepy' : game.character.mode === 'Petting' ? 'shy' : 'normal'
  const resolvedCue = cue ?? inferTextLive2DCue(text, fallbackEmo)
  post({
    bubble: { id: ++bubbleId, text: bubbleExcerpt(text) },
    avatarCue: resolvedCue,
    avatarCueText: text,
    avatarCueStartedAt: now,
    avatarCueUntil: now + 8500,
  })
}
export function dispatch(cmd: Command) {
  if (view.story || view.memoryMode || view.work) return false
  if (view.screen === 'title') {
    if (cmd.type !== 'prefs') return false
    try { game = memory.titlePreference(cmd.patch, true); post(); return true }
    catch (error) { storageFailure(error); return false }
  }
  const wasSleeping = game.character.mode === 'Sleeping'
  const previousWeather = game.prefs.weather ?? 'clear'
  const result = command(game, cmd.type === 'startJob' ? {...cmd,theatrical:true} : cmd, Date.now())
  if (result.focusReward) {
    game = result.state
    present({kind:'focusComplete'})
    post()
    store()
    void reply('focus')
  }
  if (!result.ok) {
    if(['interact','feed','sleepUntilMorning'].includes(cmd.type))speak(result.message || '这里暂时不行。')
    else notice(result.message || '这里暂时不行。')
    return false
  }
  game = result.state
  if(cmd.type === 'startJob') view={...view,panel:null,work:{id:cmd.id,greatSuccess:game.bonding.activeJob?.greatSuccess ?? false}}
  if(cmd.type === 'feed') present({kind:'feed',food:cmd.id})
  else if(cmd.type === 'pet' && wasSleeping && game.character.mode === 'Sleeping') present({kind:'sleepPet'})
  if (cmd.type === 'place' || cmd.type === 'store') view = { ...view, selection: null }
  const furniture = cmd.type === 'interact' ? game.room.find(item => item.id === cmd.id)?.kind : undefined
  if (furniture === 'wardrobe') view = { ...view, panel: 'bag', bagTab: 'accessory', build: false, selection: null }
  const actionCue: Live2DCue | undefined =
    cmd.type === 'pet' || cmd.type === 'toggleAccessory'
      ? { emotion: 'shy', gesture: 'shy_look_away', gaze: 'shy_away', blush: 0.95 }
      : cmd.type === 'feed' || cmd.type === 'buyAccessory'
        ? { emotion: 'happy', gesture: 'cheer', joy: 0.95 }
        : furniture && furnitureCues[furniture]
  const weather = game.prefs.weather ?? 'clear'
  if (cmd.type === 'prefs' && weather !== previousWeather) {
    speak(weatherLines[weather])
  } else if (result.message && ['interact', 'pet', 'feed', 'focus', 'roam', 'sleepUntilMorning'].includes(cmd.type)) {
    speak(result.message, actionCue)
  } else {
    if (actionCue) {
      const now = Date.now()
      view = { ...view, avatarCue: actionCue, avatarCueText: '', avatarCueStartedAt: now, avatarCueUntil: now + 6500 }
    }
    if (result.message && cmd.type !== 'chat') notice(result.message)
  }
  if (cmd.type === 'pet' || cmd.type === 'feed') interactionSound?.('pet')
  store(false, true)
  post()
  if (cmd.type !== 'unlockStoryCg' && cmd.type !== 'finishStory') checkMilestones()
  return true
}
export function openPanel(panel: Panel) {
  const next = view.panel === panel ? null : panel
  if (next === 'build' && game.bonding.activeJob) dispatch({type:'cancelJob'})
  post({ panel: next, bagTab: undefined, build: next === 'build', selection: null, camera: next === 'build' ? 'wide' : view.camera })
}
export function setBagTab(bagTab: BagTab) { post({ bagTab }) }
export function closePanel() {
  post({ panel: null, build: false, selection: null })
}
export function toggleCamera() {
  post({ camera: view.camera === 'wide' ? 'close' : 'wide', build: false, selection: null, panel: null })
}
export function toggleThirdPerson() {
  post({ camera: view.camera === 'follow' ? 'wide' : 'follow', build: false, selection: null, panel: null })
}
export function setFollowPreset(preset: FollowPreset) { sceneHandle?.setFollowPreset?.(preset) }
export function nudgeFollowZoom(direction: FollowZoomDirection) { sceneHandle?.nudgeFollowZoom?.(direction) }
export function faceCharacterFront() { sceneHandle?.faceCharacterFront?.() }
export function select(item: Placement | null) {
  post({ selection: item })
}
export function selectStock(kind: FurnitureKind) {
  const def = furnitureCatalog[kind]
  const draft: Placement = { id: localId(), kind, x: 5, z: 5, rot: 0 }
  if (def.layer === 'wall') {
    draft.wall = 'right'
    draft.z = 3
  }
  if (def.layer === 'surface') {
    const parent = game.room.find((p) =>
      furnitureCatalog[p.kind].slots?.some(
        (s) => s.accepts.includes(kind) && !game.room.some((o) => o.parentId === p.id && o.slot === s.id),
      ),
    )
    if (parent) {
      draft.parentId = parent.id
      draft.slot = furnitureCatalog[parent.kind].slots?.find(
        (s) => s.accepts.includes(kind) && !game.room.some((o) => o.parentId === parent.id && o.slot === s.id),
      )?.id
    }
  }
  select(draft)
}
export function setAi(config: AiSettings) {
  const clean = { ...config, baseUrl: config.baseUrl.trim(), model: config.model.trim(), key: config.key.trim() }
  try {
    localStorage.setItem(AI, JSON.stringify(clean))
  } catch {
    notice('当前浏览器无法保存连接设置')
  }
  post({ ai: clean })
}
export function saveText(id?: SlotId) {
  if(view.screen==='room')return memory.backup(id ?? memory.activeSlot ?? 1,game,undefined,view.story?.progress)
  const slot=id ? memory.slots[id-1] : memory.latest()
  if(!slot)throw new Error('还没有可以导出的记忆。')
  return JSON.stringify(slot,null,2)
}
function replace(newGame: GameState, screen: Snapshot['screen'], progress?: StoryCursor) {
  revision++
  prologueAt = showNextAt = 0
  announceMorning = false
  storyQueue.length = 0
  queuedReward = false
  game = newGame
  availableStories = eligibleStories()
  gallery.sync([game.bonding])
  view = { ...view, screen, roomRevision: revision, panel: null, bagTab: undefined, memoryMode:null, work: newGame.bonding.activeJob?.theatrical ? {id:newGame.bonding.activeJob.id,greatSuccess:!!newGame.bonding.activeJob.greatSuccess} : null, story: progress && screen==='room' ? {id:progress.id,source:'room',freshCg:false,progress} : null, thinking: false, chat: [], pendingActions:[], online: null, suggestion: null,
    avatarCue: null, avatarCueText: '', avatarCueStartedAt: 0, avatarCueUntil: 0,
    toast: '', bubble: null, presentationEvent:null, camera: 'wide', build: false, selection: null }
  talkSince = Date.now()
  lastSave = talkSince
  lastThumbnail = 0
  nextMusing = talkSince + 55000
  post()
}
function enter(id: SlotId, kind: 'create' | 'load' | 'import', data?: ReturnType<typeof readBackup>): boolean {
  if (view.screen === 'room' && !store(true)) return false
  try {
    let state = kind==='create' ? memory.startNew(id) : memory.enter(id,kind,data)
    const screen = kind === 'import' ? view.screen : 'room'
    const firstMorning = screen === 'room' && !gallery.state.unlockedCgs.includes(storyCgs.ch01_morning)
    if (screen === 'title') memory.lease = null
    else if (!state.bonding.unlockedCgs.includes(storyCgs.ch01_morning)) {
      state = command(state, {type:'unlockStoryCg',id:'ch01_morning'}).state
      memory.saveAuto(state, undefined, true, kind==='load'?memory.slots[id-1]?.story:data?.story)
    }
    replace(state,screen,kind==='load'?memory.slots[id-1]?.story:data?.story)
    announceMorning = firstMorning
    if(kind==='create')store(false,true)
    if (kind === 'create' && screen === 'room') prologueAt = Date.now() + 2500
    return true
  } catch (error) { storageFailure(error); return false }
}
export function createSlot(id: SlotId) { return enter(id,'create') }
export function loadSlot(id: SlotId) { return enter(id,'load') }
export function slotIdentity(id: SlotId) { return memory.identity(id) }
export function returnToTitle(): void {
  if (view.screen === 'title' || !store(true)) return
  memory.lease = null
  memory.refresh()
  replace(memory.preview(),'title')
}
export function deleteSlot(id: SlotId): boolean {
  const playing = view.screen === 'room' && id === memory.activeSlot
  try {
    memory.remove(id)
    if (playing || view.screen === 'title') replace(memory.preview(),'title')
    else post()
    return true
  } catch (error) { storageFailure(error); return false }
}
export function restore(text: string, id = memory.activeSlot): boolean {
  if (!id) throw new Error('请选择一个记忆槽。')
  const ok = enter(id,'import',readBackup(text))
  if (ok) notice('小屋存档已导入')
  return ok
}
export function resetGame() {
  if (memory.activeSlot) createSlot(memory.activeSlot)
}
let queuedReward = false
function toolContext(allowSnackPurchase: boolean): ToolContext {
  return {
    readGame: () => game, dispatch, id: localId, music: soundManager, allowSnackPurchase,
    present(event) {
      if (game.character.mode === 'Roaming' && game.character.path.length && !game.character.intent) dispatch({type:'roam'})
      present({ kind: event.kind === 'happy_celebrate' ? 'happyCelebrate' : 'shyNuzzle' })
      post()
    },
  }
}

export function acceptFurnitureProposal(line: Line, kind: FurnitureKind) {
  if (view.screen !== 'room' || view.story || !view.chat.includes(line)) return
  const offer = line.proposals?.find(item => item.kind === kind)
  if (!offer) return
  const actions = [...(line.actions ?? [])]
  if (!game.inventory[kind]) {
    if (!dispatch({type:'buyFurniture',kind})) return
    actions.push({tool:'arrange_decor', summary:'已买下' + furnitureCatalog[kind].name})
  }
  const placed = executeCabinTool('arrange_decor',{kind},toolContext(false))
  if (placed.trace) actions.push(placed.trace)
  else notice(placed.summary)
  post({ chat: view.chat.map(item => item === line ? { ...item, actions, proposals:item.proposals?.filter(p => p.kind !== kind) } : item) })
}

async function reply(purpose: 'chat' | 'focus' | 'ambient') {
  if (view.screen !== 'room') return
  if (view.thinking) {
    if (purpose === 'focus') queuedReward = true
    return
  }
  const epoch = revision
  const isCurrent = () => epoch === revision && view.screen === 'room' && !view.story
  const playerLine = purpose === 'chat' ? view.chat.at(-1) : undefined
  const ctx = toolContext(playerLine?.role === 'user' && allowsSnackPurchase(playerLine.text))
  const cabin: CabinChatPort = {
    snapshot: () => cabinStatus(ctx), isCurrent,
    execute(name, args) {
      if (!isCurrent()) return {ok:false,summary:'这次聊天所在的小屋已切换。'}
      const result = executeCabinTool(name,args,ctx)
      if (result.trace) post({pendingActions:[...view.pendingActions,result.trace]})
      return result
    },
  }
  post({ thinking: true, pendingActions: [] })
  talkSince = Date.now()
  const result = await getReply(view.ai, game, view.chat, purpose, purpose === 'chat' ? cabin : undefined)
  if (epoch !== revision) return
  const { payload } = result
  const cue = composeCompanionCue({
    aiEmotion: payload.emotion,
    live2d: payload.live2d,
    text: payload.reply,
    toolNames: payload.actions?.map(a => a.tool),
    isFocusReward: purpose === 'focus',
  })
  const applied = command(game, { type: 'chat', moodDelta: payload.moodDelta, earnBond: purpose === 'chat' }, Date.now())
  game = applied.state
  if (payload.memory) game = { ...game, diary: mergeDiary(game.diary, { addFacts: [payload.memory] }) }
  if (applied.focusReward) {present({kind:'focusComplete'});queuedReward = true}
  post({
    thinking: false, pendingActions: [],
    online: result.online,
    chat: [...view.chat, { role: 'assistant', text: payload.reply, emotion: payload.emotion, live2d: cue, actions:payload.actions, proposals:payload.proposals }].slice(-40) as Line[],
    suggestion: payload.actions?.length || payload.proposals?.length ? null : payload.suggestedAction ?? null,
  })
  speak(payload.reply, cue)
  store(false, purpose === 'chat')
  checkMilestones()
  if (queuedReward) {
    queuedReward = false
    void reply('focus')
  }
}
export function sendChat(text: string) {
  const value = text.trim().slice(0, 700)
  if (view.screen !== 'room' || view.story || view.memoryMode || !value || view.thinking) return
  const { playerName, facts } = extractMemoryFromUtterance(value)
  if (playerName || facts.length) {
    game = { ...game, diary: mergeDiary(game.diary, { playerName, addFacts: facts }) }
    store(false, true)
  }
  post({ chat: [...view.chat, { role: 'user', text: value }].slice(-40) as Line[], suggestion: null })
  void reply('chat')
}
export function followSuggestion() {
  const action = view.suggestion
  post({ suggestion: null })
  if (action === 'eat') {
    openPanel('bag')
    return
  }
  if (action === 'roam') dispatch({ type: 'roam' })
  if (action === 'work' || action === 'sleep') {
    const obj = game.room.find((p) => p.kind === (action === 'sleep' ? 'whale_bed' : 'oak_desk'))
    if (obj) dispatch({ type: 'interact', id: obj.id })
    else notice('请先摆放对应家具')
  }
}
export const port: ScenePort = { read: () => ({ ...view, game }), dispatch, select, notify: notice, ready: () => post({ loaded: true }) }
export function startClock() {
  let last = performance.now(),
    stop = false
  const tick = () => {
    const t = performance.now(),
      now = Date.now(),
      delta = Math.min(2, Math.max(0, (t - Math.max(last, resumeTime)) / 1000))
    last = t
    if (view.screen === 'title' || view.story || view.work || view.memoryMode) {
      if (view.toast && now > toastUntil) post({toast:''})
      return
    }
    if (view.loaded && prologueAt && now >= prologueAt) { openStory('ch01_morning'); return }
    if (!view.build && !view.thinking && storyQueue.length && now >= showNextAt) {
      const id = storyQueue.shift()!
      if (!game.bonding.seenStories.includes(id)) openStory(id)
      if (view.story) return
    }
    const result = advance(game, view.loaded ? delta : 0, now)
    game = result.state
    if (result.focusReward) {
      present({kind:'focusComplete'})
      store()
      void reply('focus')
      checkMilestones()
    }
    if (result.jobReward) {
      present({kind:'jobComplete'})
      interactionSound?.('reward')
      store(false, !document.hidden)
      checkMilestones(1500)
    }
    if (result.message && !result.focusReward) speak(result.message)
    if (view.bubble && now > bubbleUntil) view = { ...view, bubble: null }
    if (view.toast && now > toastUntil) view = { ...view, toast: '' }
    if (game.prefs.autoTalk && view.loaded && !document.hidden && !view.thinking && now - talkSince >= 180000) void reply('ambient')
    else if (
      now >= nextMusing &&
      view.loaded &&
      !document.hidden &&
      !view.panel &&
      !view.thinking &&
      !view.bubble &&
      game.prefs.speed &&
      game.character.mode === 'Roaming'
    ) {
      nextMusing = now + 65000 + Math.random() * 55000
      speak(localLine('Roaming', phaseOf(game)))
    }
    if (now - lastSave > 7000) {
      store(now - lastThumbnail >= 30000)
      lastSave = now
    }
    if (!stop) post()
  }
  const timer = window.setInterval(tick, 180)
  const leave = () => { store(true) }
  const hidden = () => { if (document.hidden) leave() }
  const changed = (event: StorageEvent) => {
    if (event.key === GALLERY_KEY) { gallery.sync(slotCollections()); post(); return }
    if (event.key && !event.key.startsWith(MEMORY_PREFIX)) return
    const wasDetached = memory.lease && memory.identity(memory.lease.id) !== memory.lease.token
    const changedSlot = memory.refresh()
    gallery.sync(slotCollections())
    if (changedSlot && !wasDetached && view.screen === 'room') notice('此槽位已在另一页替换。当前小屋仍可游玩，并可导出进度。')
    else if (view.screen === 'title') { game = memory.preview(); post() }
    else post()
  }
  window.addEventListener('pagehide', leave)
  window.addEventListener('storage', changed)
  document.addEventListener('visibilitychange', hidden)
  return () => {
    stop = true
    clearInterval(timer)
    window.removeEventListener('pagehide', leave)
    window.removeEventListener('storage', changed)
    document.removeEventListener('visibilitychange', hidden)
    leave()
  }
}

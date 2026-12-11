import { accessoryCatalog } from '../data/accessoryCatalog'
import { defaultRoom } from '../data/defaultRoom'
import { foodCatalog } from '../data/foodCatalog'
import { furnitureCatalog } from '../data/furnitureCatalog'
import { jobCatalog, type JobDef } from '../data/jobCatalog'
import { storyChapters } from '../data/storyChapters'
import { bondLevel, storyCgs, storyEligible } from './bondSystem'
import { approach, progressCharacter, reconcileRoom, routeToInteraction, setRoaming, travel } from './characterFsm'
import { gridCell, replacePlacement, safeStandingCell, validatePlacement } from './gridSystem'
import { mergeDiary } from './memoryDiary'
import { MINUTES_PER_DAY, clockText, phaseOf, sleepHours, timeOfDay, minuteOfDay } from './timeSystem'
import type { Command, DiaryEntry, GameState, JobId, Mode, Outcome, Preferences } from './types'

export const defaultPreferences: Preferences = {
  atmosphere: 'auto', speed: 1, sound: true, plumbob: true, autoTalk: false, lamp: 'auto', portraitMode: 'mesh',
}

export function createGame(): GameState {
  return {
    version: 1, minutes: 8 * 60 + 15, coins: 300, room: defaultRoom(),
    stats: { energy: 84, hunger: 72, social: 76, mood: 85 },
    foods: { dried_fish: 3, whale_cake: 1, soda: 1, cocoa: 1 },
    inventory: { plant: 1, poster_whale: 1, whale_toy: 1 },
    character: { mode: 'Roaming', pos: { x: 6, z: 7 }, path: [], facing: 0.46, actionLeft: 0, roamIn: 12 },
    prefs: { ...defaultPreferences },
    bonding: { xp: 0, jobsCompleted: 0, jobEarnings: 0, activeJob: null, seenStories: [], unlockedCgs: [] },
    focus: null, recent: [],
  }
}

export function comfortOf(state: GameState): number {
  return [...new Set(state.room.map(item => item.kind))].reduce((sum, kind) => sum + furnitureCatalog[kind].comfort, 0)
}

export function comfortMultiplier(comfort: number): number {
  return 1 + Math.min(1, comfort / 200)
}

export function jobPayout(baseCoins: number, comfort: number): number {
  return Math.round(baseCoins * (1 + Math.min(0.25, comfort / 400)))
}

const missingWorkstation = '需要一套能走到的书桌、电脑和椅子。'

export const fullBellyMessage = '小肚子已经圆滚滚装不下啦，留着待会儿饿了再吃吧～'
export function sleepUnavailable(state: GameState): string | null {
  return !sleepHours(state.minutes) && state.stats.energy >= 90 ? '我已经睡得饱饱的啦，现在精神超足，不用睡午觉咯～' : null
}
export function deskUnavailable(state: GameState): string | null {
  return state.stats.energy < 18 || state.stats.hunger < 15 ? '现在又困又饿没力气敲键盘啦…先吃点零食或休息一下好不好～' : null
}
function jobRequirement(state: GameState, job: JobDef): string | null {
  if (timeOfDay(state.minutes) === 'night') return '已经很晚啦，委托店都打烊休息咯～今晚先钻进被窝睡一觉，明早 06:00 再元气满满去兼职吧！'
  if (state.bonding.activeJob) return '手上的委托还在进行。'
  if (state.focus) return '等这轮专注结束，就能一起接委托啦。'
  if (bondLevel(state.bonding.xp) < job.level) return '达到羁绊 Lv.' + job.level + ' 后解锁。'
  if (state.stats.energy < job.energyCost + 10 || state.stats.hunger < 15)
    return '现在有点累或饿啦，先吃点零食或休息一下再接委托吧～'
  return null
}

export function jobUnavailable(state: GameState, id: JobId, theatrical = false): string | null {
  return jobRequirement(state, jobCatalog[id]) ?? (theatrical || routeToInteraction(state, 'work') ? null : missingWorkstation)
}

export function moodLabel(state: GameState): string {
  const { energy, hunger, mood, social } = state.stats
  if (state.character.mode === 'Focusing') return '专注中'
  if (energy < 30 || state.character.mode === 'Sleeping') return '困倦'
  if (hunger < 30) return '馋嘴'
  if (mood >= 75 && social >= 45) return '开心'
  return '平静'
}

const clamp = (value: number): number => Math.max(0, Math.min(100, value))

function tickingCopy(game: GameState): GameState {
  const { activeJob } = game.bonding
  return {
    ...game, stats: { ...game.stats }, character: { ...game.character, path: [...game.character.path] },
    bonding: { ...game.bonding, activeJob: activeJob && { ...activeJob } },
  }
}

function remember(state: GameState, note: string): Outcome {
  state.recent = [...state.recent.slice(-7), note]
  return { ok: true, state, message: note }
}

function diaryTimestamp(minutes: number): Pick<DiaryEntry, 'day' | 'time'> {
  return { day: Math.floor(minutes / MINUTES_PER_DAY) + 1, time: clockText(minutes) }
}

function recordDiaryEvent(state: GameState, text: string, emotion: DiaryEntry['emotion']) {
  state.diary = mergeDiary(state.diary, { addEntry: { ...diaryTimestamp(state.minutes), text, emotion, source: 'event' } })
}

export function command(game: GameState, cmd: Command, now = Date.now()): Outcome {
  if (game.focus && now >= game.focus.endsAt) {
    const completed = advance(game, 0, now)
    if (cmd.type === 'cancelFocus') return completed
    const next = command(completed.state, cmd, now)
    return { ...next, focusReward: true, message: [completed.message, next.message].filter(Boolean).join(' ') }
  }
  const state = tickingCopy(game)
  const actor = state.character, stats = state.stats
  const reject = (message: string): Outcome => ({ ok: false, state: game, message })
  const done = (message?: string): Outcome => ({ ok: true, state, message })

  switch (cmd.type) {
    case 'startJob': {
      const job = jobCatalog[cmd.id]
      const reason = jobRequirement(state, job)
      if (reason) return reject(reason)
      if (!cmd.theatrical && !approach(state, 'work')) return reject(missingWorkstation)
      if (cmd.theatrical) setRoaming(state)
      state.bonding.activeJob = { id: job.id, total: job.seconds, remaining: job.seconds,
        ...(cmd.theatrical ? { theatrical:true, greatSuccess:cmd.greatSuccess ?? Math.random()<.25 } : {}) }
      return remember(state, '接下了「' + job.name + '」。')
    }
    case 'completeJob': {
      const active = state.bonding.activeJob
      if (!active?.theatrical) return reject('委托已经结算啦。')
      const job = jobCatalog[active.id]
      const greatSuccess = active.greatSuccess || cmd.boostGreatSuccess
      const earned = Math.round(jobPayout(job.baseCoins, comfortOf(state)) * (greatSuccess ? 1.25 : 1))
      stats.energy = clamp(stats.energy - job.energyCost); stats.hunger = clamp(stats.hunger - job.hungerCost)
      stats.mood = clamp(stats.mood + job.mood)
      state.minutes += job.seconds * 1.5
      state.coins += earned; state.bonding.jobEarnings += earned; state.bonding.jobsCompleted++; state.bonding.xp += job.xp
      if (job.bonusSnack) {
        const snack = Math.random()<.5 ? 'whale_cake' : 'soda'
        state.foods = {...state.foods, [snack]:state.foods[snack]+1}
      }
      state.bonding.activeJob = null; setRoaming(state)
      if (greatSuccess) recordDiaryEvent(state, `「${job.name}」大成功，想把这一颗海盐星星带回家和你分享。`, 'happy')
      return {...remember(state,job.line),jobReward:job.id}
    }
    case 'sleepUntilMorning': {
      const minute = minuteOfDay(state.minutes)
      if (actor.mode !== 'Sleeping' || !(minute >= 1260 || minute < 330)) return reject('夜晚钻进被窝后，就能睡到天亮啦。')
      state.minutes = Math.floor(state.minutes / MINUTES_PER_DAY) * MINUTES_PER_DAY + (minute >= 1260 ? MINUTES_PER_DAY : 0) + 420
      stats.energy = 100; stats.hunger = clamp(stats.hunger-10); stats.mood = clamp(stats.mood+4)
      setRoaming(state,8)
      return remember(state,'早安！尾巴充满电，新的一天开始啦～')
    }
    case 'cancelJob':
      if (!state.bonding.activeJob) return done()
      state.bonding.activeJob = null
      setRoaming(state)
      return remember(state, '放下手里的委托，休息一会儿吧。')
    case 'unlockStoryCg':
    case 'finishStory': {
      if (!storyEligible(cmd.id, state, comfortOf(state))) return reject('这段回忆还在前方等着我们。')
      const bond = state.bonding, cg = storyCgs[cmd.id]
      if (!bond.unlockedCgs.includes(cg)) bond.unlockedCgs = [...bond.unlockedCgs, cg]
      if (cmd.type === 'unlockStoryCg' || bond.seenStories.includes(cmd.id)) return done()
      bond.seenStories = [...bond.seenStories, cmd.id]
      if (cmd.branch !== undefined) {
        bond.xp += cmd.branch === 0 ? 3 : 2
        stats.mood = clamp(stats.mood + (cmd.branch === 0 ? 2 : 3))
      }
      if (cmd.id === 'ch02_desk_cocoa') state.foods = { ...state.foods, cocoa: state.foods.cocoa + 1 }
      recordDiaryEvent(state, `和你读完了《${storyChapters[cmd.id].title}》，我悄悄把这一页夹进了小屋日记。`, 'happy')
      return done()
    }
    case 'prefs':
      state.prefs = { ...state.prefs, ...cmd.patch }
      return done()
    case 'buyFood': {
      const food = foodCatalog[cmd.id]
      if (state.coins < food.price) return reject('金币还不够，去书桌工作一会儿吧。')
      state.coins -= food.price
      state.foods = { ...state.foods, [cmd.id]: state.foods[cmd.id] + 1 }
      return done(food.name + '已放进背包。')
    }
    case 'buyFurniture': {
      const def = furnitureCatalog[cmd.kind]
      if (def.locked) return reject('这件家具已固定在房间里。')
      if (state.coins < def.price) return reject('金币还不够，去书桌工作一会儿吧。')
      state.coins -= def.price
      state.inventory = { ...state.inventory, [cmd.kind]: (state.inventory[cmd.kind] ?? 0) + 1 }
      return done(def.name + '已放进背包。')
    }
    case 'buyAccessory': {
      const accessory = accessoryCatalog[cmd.id]
      const wardrobe = state.wardrobe ?? { owned: [], equipped: [] }
      if (wardrobe.owned.includes(cmd.id)) return reject('背包里已经有这件配饰啦。')
      if (state.coins < accessory.price) return reject('金币还不够，去书桌工作一会儿吧。')
      state.coins -= accessory.price
      state.wardrobe = { ...wardrobe, owned: [...wardrobe.owned, cmd.id] }
      return done(accessory.name + '已放进背包。')
    }
    case 'toggleAccessory': {
      const wardrobe = state.wardrobe
      if (!wardrobe?.owned.includes(cmd.id)) return reject('背包里还没有这件配饰。')
      const accessory = accessoryCatalog[cmd.id]
      const wearing = wardrobe.equipped.includes(cmd.id)
      const equipped = wearing
        ? wardrobe.equipped.filter(id => id !== cmd.id)
        : [...wardrobe.equipped.filter(id => accessoryCatalog[id].slot !== accessory.slot), cmd.id]
      state.wardrobe = { ...wardrobe, equipped }
      return done(wearing ? '卸下了' + accessory.name + '。' : '戴上了' + accessory.name + '。')
    }
    case 'place': {
      const { item } = cmd
      const existing = state.room.some(p => p.id === item.id)
      if (!existing && !(state.inventory[item.kind] ?? 0)) return reject('背包里还没有这件家具。')
      const check = validatePlacement(state, item)
      if (!check.ok) return reject(check.reason!)
      const room = replacePlacement(state.room, item)
      const previousCell = gridCell(actor.pos)
      const safe = furnitureCatalog[item.kind].layer === 'floor' ? safeStandingCell(state, room) : previousCell
      if (!safe) return reject('请给大肥鱼留条能走到床边的路。')
      const displaced = previousCell.x !== safe.x || previousCell.z !== safe.z
      if (displaced) {
        actor.pos = safe
        if (!actor.intent && actor.mode === 'Roaming') setRoaming(state, 1)
      }
      state.room = room
      if (!existing) state.inventory = { ...state.inventory, [item.kind]: state.inventory[item.kind]! - 1 }
      reconcileRoom(state, displaced ? actor.targetId ?? item.id : item.id)
      return done('家具摆好啦。')
    }
    case 'store': {
      const item = state.room.find(p => p.id === cmd.id)
      if (!item) return reject('这件家具已经收起来了。')
      if (furnitureCatalog[item.kind].locked) return reject('这扇窗已固定在墙上。')
      if (item.kind === 'whale_bed' && !state.room.some(p => p.kind === 'whale_bed' && p.id !== item.id))
        return reject('房间里需要留一张能走到的床。')
      const removed = state.room.filter(p => p.id === cmd.id || p.parentId === cmd.id)
      const room = state.room.filter(p => !removed.includes(p))
      if (item.kind === 'whale_bed' && !safeStandingCell(state, room)) return reject('另一张床也需要留出入口。')
      state.room = room
      state.inventory = { ...state.inventory }
      for (const p of removed) state.inventory[p.kind] = (state.inventory[p.kind] ?? 0) + 1
      reconcileRoom(state, item.id)
      return done(removed.length > 1 ? '家具和上面的摆件都已放回背包。' : '家具已放回背包。')
    }
    case 'pet':
      state.bonding.activeJob = null
      state.bonding.xp += 3
      if (actor.mode === 'Sleeping') {
        stats.mood = clamp(stats.mood + 2)
        return remember(state, '唔……尾巴再睡五分钟。')
      }
      stats.social = clamp(stats.social + 12)
      stats.mood = clamp(stats.mood + 5)
      if (!state.focus) { setRoaming(state); actor.mode = 'Petting'; actor.actionLeft = 2.8 }
      return remember(state, '大肥鱼开心地晃了晃尾巴。')
    case 'feed': {
      const food = foodCatalog[cmd.id]
      if (stats.hunger >= 96) return reject(fullBellyMessage)
      if (state.foods[cmd.id] <= 0) return reject('这种零食已经吃完啦。')
      state.bonding.activeJob = null
      state.bonding.xp += 5
      state.foods = { ...state.foods, [cmd.id]: state.foods[cmd.id] - 1 }
      stats.hunger = clamp(stats.hunger + food.hunger)
      stats.mood = clamp(stats.mood + food.mood)
      if (!state.focus) { setRoaming(state); actor.mode = 'Eating'; actor.actionLeft = 3.5 }
      return remember(state, '吃到了' + food.name + '，好喜欢。')
    }
    case 'chat': {
      if (cmd.earnBond !== false) state.bonding.xp += 4
      const delta = Number.isFinite(cmd.moodDelta) ? Math.max(-5, Math.min(15, cmd.moodDelta)) : 0
      stats.mood = clamp(stats.mood + delta)
      stats.social = clamp(stats.social + 5 + delta * 0.5)
      return remember(state, '和大肥鱼聊了一会儿天。')
    }
    case 'updateDiary':
      state.diary = mergeDiary(state.diary, {
        playerName: cmd.playerName,
        addFacts: cmd.addFact === undefined ? undefined : [cmd.addFact],
        removeFact: cmd.removeFact,
        addEntry: cmd.addEntry === undefined ? undefined : { ...diaryTimestamp(state.minutes), text: cmd.addEntry, source: 'manual' },
        removeEntryId: cmd.removeEntryId,
      })
      return done()
    case 'focus':
      if (state.focus) return reject('这一轮专注还在进行。')
      if (!approach(state, 'focus')) return reject('需要一套能走到的书桌、电脑和椅子。')
      state.bonding.activeJob = null
      state.focus = { minutes: cmd.minutes, endsAt: now + cmd.minutes * 60_000 }
      return remember(state, '一起专注 ' + cmd.minutes + ' 分钟吧。')
    case 'cancelFocus':
      if (!state.focus) return reject('现在没有进行中的番茄钟。')
      state.focus = null
      setRoaming(state)
      return done('这轮专注已结束。')
    case 'roam':
      if (state.focus) return reject('可以先结束这轮番茄专注。')
      state.bonding.activeJob = null
      setRoaming(state, 1)
      return done('大肥鱼伸了个懒腰。')
    case 'interact': {
      const item = state.room.find(p => p.id === cmd.id)
      if (!item) return reject('没有找到这件家具。')
      if (item.kind === 'amber_lamp') {
        const on = state.prefs.lamp === 'on' || (state.prefs.lamp === 'auto' && phaseOf(state) !== 'day')
        state.prefs = { ...state.prefs, lamp: on ? 'off' : 'on' }
        return done(on ? '关上了床头灯。' : '点亮了床头灯。')
      }
      if (state.focus) return reject('这轮专注正在进行。')
      if (item.kind === 'whale_bed') {
        if (actor.mode === 'Sleeping' && actor.targetId === item.id) { setRoaming(state); return done('大肥鱼起床啦。') }
        const sleepReason = sleepUnavailable(state)
        if (sleepReason) return reject(sleepReason)
        if (!approach(state, 'sleep', item)) return reject('到床边的路被挡住了。')
        state.bonding.activeJob = null
        if (sleepHours(state.minutes)) state.lastNight = Math.floor((state.minutes - 360) / MINUTES_PER_DAY)
        return remember(state, '大肥鱼准备钻进鲸鱼被窝。')
      }
      if (['oak_desk', 'cloud_chair', 'computer'].includes(item.kind)) {
        if (state.bonding.activeJob) return done('正在做「' + jobCatalog[state.bonding.activeJob.id].name + '」。')
        const deskReason = deskUnavailable(state)
        if (deskReason) return reject(deskReason)
        if (!approach(state, 'work', item)) return reject('请把椅子摆在有电脑的书桌前，留出能走到的位置。')
        return remember(state, '大肥鱼准备坐下敲键盘。')
      }
      switch (item.kind) {
        case 'tea_table':
        case 'snack_tray':
          stats.mood = clamp(stats.mood + 4)
          stats.social = clamp(stats.social + 3)
          return remember(state, '海盐花茶泡好啦，来陪我歇一小会儿吧。')
        case 'plant':
          stats.mood = clamp(stats.mood + 3)
          state.bonding.xp += 2
          return remember(state, '给小小的海盐多肉浇点水，陪它慢慢长大。')
        case 'whale_toy':
          stats.mood = clamp(stats.mood + 3)
          stats.social = clamp(stats.social + 3)
          return remember(state, '晴蓝小鲸被捏得鼓鼓的，像要吐泡泡啦！')
        case 'window':
          stats.mood = clamp(stats.mood + 2)
          return done({
            day: '趴在窗边吹吹海风，今天的天空好亮呀。',
            dusk: '夕阳把海面染成蜜糖色了，陪我看一会儿吧。',
            night: '夜风凉凉的，海上的星星还醒着呢。',
          }[phaseOf(state)])
        case 'wardrobe':
          return done('打开衣柜看看，今天想戴哪件配饰呀？')
        default:
          return done(furnitureCatalog[item.kind].name)
      }
    }
  }
}

function updateNeeds(state: GameState, seconds: number, comfort: number, mode: Mode, job?: JobDef): void {
  const { stats } = state
  const multiplier = comfortMultiplier(comfort)
  state.minutes += seconds
  stats.hunger = clamp(stats.hunger - seconds * (job ? job.hungerCost / job.seconds : 0.065))
  stats.social = clamp(stats.social - seconds * 0.036)
  if (job) stats.energy = clamp(stats.energy - seconds * job.energyCost / job.seconds)
  else if (mode === 'Sleeping') stats.energy = clamp(stats.energy + seconds * 0.83 * multiplier)
  else stats.energy = clamp(stats.energy - seconds * (mode === 'Working' || mode === 'Focusing' ? 0.18 : 0.047))
  if (mode === 'Working' && !job) {
    const progress = (state.coinProgress ?? 0) + seconds * 0.55 * multiplier
    const earned = Math.floor(progress)
    state.coins += earned
    state.coinProgress = progress - earned
  }
  const aim = 0.31 * stats.energy + 0.27 * stats.hunger + 0.30 * stats.social + 0.12 * Math.min(100, comfort)
  stats.mood = clamp(stats.mood + (aim - stats.mood) * (1 - Math.exp(-seconds / 330))
    + (mode === 'Working' ? seconds * 0.035 : 0))
}

function simulate(state: GameState, seconds: number, comfort: number): JobId | undefined {
  const active = state.bonding.activeJob
  let completed: JobId | undefined
  if (active?.theatrical) return
  if (active) {
    if (state.character.intent === 'work') {
      const atDesk = travel(state, seconds)
      updateNeeds(state, seconds - atDesk, comfort, 'Roaming')
      seconds = atDesk
    }
    if (!seconds) return
    const job = jobCatalog[active.id]
    const worked = Math.min(seconds, active.remaining)
    updateNeeds(state, worked, comfort, 'Working', job)
    active.remaining -= worked
    if (active.remaining > 1e-8) return

    const earned = jobPayout(job.baseCoins, comfort)
    state.coins += earned
    state.bonding.jobEarnings += earned
    state.bonding.jobsCompleted += 1
    state.bonding.xp += job.xp
    state.stats.mood = clamp(state.stats.mood + job.mood)
    if (job.bonusSnack) {
      const snack = Math.random() < 0.5 ? 'whale_cake' : 'soda'
      state.foods = { ...state.foods, [snack]: state.foods[snack] + 1 }
    }
    state.bonding.activeJob = null
    setRoaming(state)
    completed = job.id
    seconds -= worked
  }
  if (seconds > 0) {
    updateNeeds(state, seconds, comfort, state.character.mode)
    progressCharacter(state, seconds)
  }
  return completed
}

export function advance(game: GameState, elapsedSeconds: number, now = Date.now()): Outcome {
  const seconds = Number.isFinite(elapsedSeconds) ? Math.max(0, elapsedSeconds) * game.prefs.speed : 0
  const finished = game.focus !== null && now >= game.focus.endsAt
  if (!seconds && !finished) return { state: game, ok: true }
  const state = tickingCopy(game)
  let jobReward: JobId | undefined
  if (seconds) {
    // Small steps keep movement, sleep transitions and economy independent of the UI tick rate.
    const steps = Math.min(360, Math.ceil(seconds))
    const comfort = comfortOf(state)
    for (let i = 0; i < steps; i++) jobReward = simulate(state, seconds / steps, comfort) ?? jobReward
  }
  if (jobReward) return { ...remember(state, jobCatalog[jobReward].line), jobReward }
  if (finished && state.focus) {
    const { minutes } = state.focus
    const reward = minutes * 5
    state.coins += reward
    state.focus = null
    state.stats.mood = clamp(state.stats.mood + 8)
    state.stats.social = clamp(state.stats.social + 6)
    state.bonding.xp += 15
    setRoaming(state, 7)
    recordDiaryEvent(state, `一起安安静静专注了 ${minutes} 分钟，留给你的那杯热可可还暖着呢。`, 'happy')
    return { ...remember(state, '专注完成，收下 ' + reward + ' 枚金币吧！'), focusReward: true }
  }
  if (game.character.mode === 'Sleeping' && state.character.mode === 'Roaming') return remember(state, '小憩醒来啦，尾巴充满电咯！')
  return { state, ok: true }
}

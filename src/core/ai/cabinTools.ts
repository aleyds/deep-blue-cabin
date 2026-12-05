import { foodCatalog } from '../../data/foodCatalog'
import { furnitureCatalog } from '../../data/furnitureCatalog'
import { jobCatalog } from '../../data/jobCatalog'
import { bondLevel } from '../bondSystem'
import { routeToInteraction } from '../characterFsm'
import { comfortOf, jobPayout, jobUnavailable, sleepUnavailable, deskUnavailable, fullBellyMessage } from '../simulation'
import { clockLabel, phaseOf } from '../timeSystem'
import type { Command, FoodDef, FoodId, FurnitureKind, GameState, JobId } from '../types'
import { findDecorSpot, freeCabinSlots, smallDecor } from './cabinDecor'

export interface ToolTrace { tool: string; summary: string }
export interface FurnitureProposal { kind: FurnitureKind; name: string; price: number }
export interface ToolResult {
  ok: boolean
  summary: string
  data?: Record<string, unknown>
  trace?: ToolTrace
  proposal?: FurnitureProposal
}

interface MusicState { title: string; muted: boolean; locked: boolean }
export interface ToolContext {
  readGame(): GameState
  /** The normal game dispatcher also presents a successful feed and awards its bond XP once. */
  dispatch(cmd: Command): boolean
  music: {
    getSnapshot(): MusicState
    setMuted(muted: boolean): void
    setLocked(locked: boolean): void
    setTrack(track: 'morning' | 'day' | 'dusk' | 'night' | 'build'): void
    nextTrack(): void
  }
  present(event: { kind: 'happy_celebrate' | 'shy_nuzzle' }): void
  id(): string
  allowSnackPurchase: boolean
}

function musicState(ctx: Pick<ToolContext, 'music'>): MusicState {
  const { title, muted, locked } = ctx.music.getSnapshot()
  return { title, muted, locked }
}

function lightState(game: GameState) {
  const { lamp, atmosphere } = game.prefs
  const phase = phaseOf(game)
  const lampPresent = game.room.some(item => item.kind === 'amber_lamp')
  return { atmosphere, phase, lamp, lampPresent, lampOn: lampPresent && (lamp === 'on' || (lamp === 'auto' && phase !== 'day')) }
}

export function cabinStatus(ctx: Pick<ToolContext, 'readGame' | 'music'>) {
  const game = ctx.readGame()
  return {
    time: clockLabel(game.minutes), ...lightState(game), music: musicState(ctx),
    stats: { ...game.stats }, coins: game.coins, comfort: comfortOf(game), bondLevel: bondLevel(game.bonding.xp),
    foods: { ...game.foods }, inventory: Object.fromEntries(Object.entries(game.inventory).filter(([, count]) => count > 0)),
    room: game.room.map(({ id, kind, parentId, slot }) => parentId ? { id, kind, parentId, slot } : { id, kind }),
    freeSlots: freeCabinSlots(game), mode: game.character.mode, intent: game.character.intent ?? null,
    focusMinutes: game.focus?.minutes ?? null, jobId: game.bonding.activeJob?.id ?? null,
  }
}

type Field = { type: 'string'; enum: readonly string[] } | { type: 'integer'; enum: readonly number[] } | { type: 'boolean' }
type Fields = Record<string, Field>
type Values<P extends Fields> = { [K in keyof P]: P[K] extends { enum: readonly (infer V)[] } ? V : boolean }
type Execution = ToolResult & { changed?: boolean }
const choices = <const T extends string[]>(...values: T) => ({ type: 'string' as const, enum: values })
const action = (summary: string, data?: ToolResult['data']): Execution => ({ ok: true, changed: true, summary, data })
const fail = (summary: string, data?: ToolResult['data']): ToolResult => ({ ok: false, summary, data })

function tool<const P extends Fields, R extends Extract<keyof P, string>>(
  name: string, description: string, properties: P, required: R[],
  run: (args: Partial<Values<P>> & Pick<Values<P>, R>, ctx: ToolContext) => Execution,
) {
  const inputSchema = { type: 'object' as const, properties, required, additionalProperties: false }
  function execute(args: unknown, ctx: ToolContext): ToolResult {
    if (!args || typeof args !== 'object' || Array.isArray(args)) return fail('工具参数需要是一个对象。')
    for (const key of required) if (!Object.hasOwn(args, key)) return fail('缺少工具参数「' + key + '」。')
    for (const [key, value] of Object.entries(args)) {
      if (!Object.hasOwn(properties, key)) return fail('无法识别工具参数「' + key + '」。')
      const field = properties[key]
      if (field.type === 'boolean' ? typeof value !== 'boolean' : !field.enum.some(option => option === value)) {
        return fail('工具参数「' + key + '」的值无效。')
      }
    }
    const { changed, ...result } = run(args as Partial<Values<P>> & Pick<Values<P>, R>, ctx)
    if (changed) result.trace = { tool: name, summary: result.summary }
    return result
  }
  return { name, description, inputSchema, execute }
}

const status = tool('get_cabin_status', '查看当前时间、灯光、音乐、四维需求、金币、羁绊、背包、摆放与空位。', {}, [],
  (_, ctx) => ({ ok: true, summary: '看过小屋的近况了。', data: cabinStatus(ctx) }))

const ambience = tool('set_cabin_ambience', '开关琥珀台灯，或切换小屋的昼夜氛围。', {
  lamp: choices('on', 'off', 'auto'), atmosphere: choices('auto', 'day', 'dusk', 'night'),
}, [], (args, ctx) => {
  const before = lightState(ctx.readGame())
  const lamp = args.lamp ?? before.lamp, atmosphere = args.atmosphere ?? before.atmosphere
  if (lamp === before.lamp && atmosphere === before.atmosphere) return { ok: true, summary: '现在就是这个灯光和氛围。', data: before }
  if (!ctx.dispatch({ type: 'prefs', patch: { lamp, atmosphere } })) return fail('这次没能调整小屋的灯光。')
  const after = lightState(ctx.readGame()), notes: string[] = []
  if (before.lamp !== after.lamp) {
    const lampText = { on: '已点亮琥珀床头灯', off: '已关上琥珀床头灯', auto: '床头灯开始跟随昼夜' }
    notes.push(after.lampPresent ? lampText[after.lamp] : '已设置台灯偏好，等摆好灯就会生效')
  }
  if (before.atmosphere !== after.atmosphere) {
    notes.push({ day: '窗外切至晴日', dusk: '窗外切至黄昏', night: '窗外切至深夜星海', auto: '窗外开始跟随小屋时间' }[after.atmosphere])
  }
  return action(notes.join('，'), after)
})

const music = tool('control_cabin_music', '控制静音、切下一首、锁定指定场景音乐，或恢复跟随场景。', {
  muted: { type: 'boolean' }, nextTrack: { type: 'boolean' }, lockScene: choices('auto', 'title', 'day', 'dusk', 'night', 'build'),
}, [], (args, ctx) => {
  const before = musicState(ctx)
  if (args.nextTrack) ctx.music.nextTrack()
  if (args.lockScene === 'auto') ctx.music.setLocked(false)
  else if (args.lockScene) {
    ctx.music.setLocked(true)
    ctx.music.setTrack(args.lockScene === 'title' ? 'morning' : args.lockScene)
  }
  if (args.muted !== undefined && before.muted !== args.muted) ctx.music.setMuted(args.muted)
  const after = musicState(ctx), data = { ...after }, notes: string[] = []
  if (after.title !== before.title || after.locked !== before.locked) {
    notes.push(after.locked ? '已锁定《' + after.title + '》' : args.lockScene === 'auto' ? '音乐恢复跟随场景' : '已换上《' + after.title + '》')
  }
  if (after.muted !== before.muted) notes.push(after.muted ? '小屋已静音' : '已恢复小屋声音')
  return notes.length ? action(notes.join('，'), data) : { ok: true, summary: '当前曲目是《' + after.title + '》。', data }
})

function selectSnack(game: GameState, allowBuy: boolean): FoodDef | undefined {
  const benefit = (food: FoodDef) => Math.min(100 - game.stats.hunger, food.hunger) + Math.min(100 - game.stats.mood, food.mood)
  const snacks = Object.values(foodCatalog).sort((a, b) => benefit(b) - benefit(a) || a.price - b.price)
  return snacks.find(food => game.foods[food.id] > 0) ?? (allowBuy ? snacks.find(food => food.price <= 36 && game.coins >= food.price) : undefined)
}

function interruptFocus(ctx: ToolContext): boolean {
  return !ctx.readGame().focus || ctx.dispatch({ type: 'cancelFocus' })
}

function scheduleChange(before: GameState, after: GameState) {
  if (before.focus && !after.focus) return '结束了陪伴专注，'
  if (before.bonding.activeJob && !after.bonding.activeJob) return '放下了手上的兼职，'
  return ''
}

const snack = tool('have_snack', '拿背包里的零食吃，可省略品种。玩家明确让买或吃时，可以补买一份 36 金币以内的点心。', {
  food: choices(...Object.keys(foodCatalog) as FoodId[]), autoBuyIfEmpty: { type: 'boolean' },
}, [], (args, ctx) => {
  const before = ctx.readGame(), allowBuy = ctx.allowSnackPurchase && args.autoBuyIfEmpty !== false
  if (before.stats.hunger >= 96) return fail(fullBellyMessage)
  const food = args.food ? foodCatalog[args.food] : selectSnack(before, allowBuy)
  if (!food) return fail(allowBuy ? '背包里没有零食，金币也不够买一份。' : '背包里的零食已经吃完啦。')
  const purchase = before.foods[food.id] <= 0
  if (purchase) {
    if (!allowBuy || food.price > 36) return fail('背包里没有' + food.name + '。')
    if (before.coins < food.price) return fail('金币还不够买' + food.name + '。')
    if (!ctx.dispatch({ type: 'buyFood', id: food.id })) return fail('这次没能买到' + food.name + '。')
  }
  const fed = interruptFocus(ctx) && ctx.dispatch({ type: 'feed', id: food.id })
  const after = ctx.readGame()
  const data = {
    food: food.id, purchased: purchase, cost: purchase ? food.price : 0, coins: after.coins, stock: after.foods[food.id],
    coinsDelta: after.coins - before.coins, stockDelta: after.foods[food.id] - before.foods[food.id],
    hunger: after.stats.hunger, mood: after.stats.mood,
    hungerDelta: after.stats.hunger - before.stats.hunger, moodDelta: after.stats.mood - before.stats.mood,
  }
  const change = scheduleChange(before, after)
  if (!fed) return fail(change + (purchase ? '买好的' + food.name + '还在背包里。' : '这次没能吃到' + food.name + '。'), data)
  return action(change + (purchase ? '花 ' + food.price + ' 金币买了并吃掉' : '捧起并吃掉') + food.name, data)
})

const activity = tool('do_room_activity', '让大肥鱼去床边入睡、起床散步、到书桌工作，或立刻开心摇尾、撒娇。', {
  activity: choices('sleep', 'wake_roam', 'desk_work', 'happy_celebrate', 'shy_nuzzle'),
}, ['activity'], ({ activity }, ctx) => {
  const game = ctx.readGame(), actor = game.character
  if (activity === 'happy_celebrate' || activity === 'shy_nuzzle') {
    ctx.present({ kind: activity })
    return action(activity === 'happy_celebrate' ? '开心地摇了摇尾巴' : '蹭过来撒了个娇', { activity })
  }
  let cmd: Command, summary: string
  if (activity === 'wake_roam') {
    if (actor.mode === 'Roaming' && !actor.intent && !game.focus && !game.bonding.activeJob) return { ok: true, summary: '已经在小屋里散步了。' }
    cmd = { type: 'roam' }; summary = '伸了个懒腰，在小屋里散步'
  } else {
    const sleeping = activity === 'sleep', intent = sleeping ? 'sleep' : 'work'
    if (actor.intent === intent || actor.mode === (sleeping ? 'Sleeping' : 'Working')) {
      return { ok: true, summary: sleeping ? '已经在准备休息或睡下了。' : '已经在书桌边工作或正走过去。' }
    }
    if (!sleeping && game.focus) return { ok: true, summary: '正在书桌旁陪你专注。' }
    const reason = sleeping ? sleepUnavailable(game) : deskUnavailable(game)
    if(reason) return fail(reason)
    const route = routeToInteraction(game, intent)
    if (!route) return fail(sleeping ? '现在没有能走到的床。' : '需要一套能走到的书桌、电脑和椅子。')
    cmd = { type: 'interact', id: route.target.id }
    summary = sleeping ? '去鲸梦单人床钻被窝' : '去书桌坐下敲键盘'
  }
  if (!interruptFocus(ctx)) return fail('这次没能结束手上的专注。')
  const ok = ctx.dispatch(cmd), after = ctx.readGame(), change = scheduleChange(game, after)
  if (!ok) return fail(change + '这次没能换个活动。')
  return action(change + summary, { activity, mode: after.character.mode, intent: after.character.intent ?? null, targetId: after.character.targetId ?? null })
})

const schedule = tool('manage_schedule', '开启 15、25 或 45 分钟陪伴番茄钟，接取已解锁且体力足够的兼职，或结束当前日程。', {
  kind: choices('focus', 'job', 'cancel'), focusMinutes: { type: 'integer', enum: [15, 25, 45] }, jobId: choices(...Object.keys(jobCatalog) as JobId[]),
}, ['kind'], ({ kind, focusMinutes, jobId }, ctx) => {
  const game = ctx.readGame()
  if (kind === 'cancel') {
    if (!game.focus && !game.bonding.activeJob) return { ok: true, summary: '手上没有正在进行的日程。' }
    const cmd: Command = game.focus ? { type: 'cancelFocus' } : { type: 'cancelJob' }
    if (!ctx.dispatch(cmd)) return fail('这次没能结束手上的日程。')
    const after = ctx.readGame()
    return action(game.focus ? '结束了这轮陪伴专注' : '结束了手上的兼职', {
      focusMinutes: after.focus?.minutes ?? null, jobId: after.bonding.activeJob?.id ?? null,
    })
  }
  if (kind === 'focus') {
    if (game.focus) return { ok: focusMinutes === undefined || focusMinutes === game.focus.minutes,
      summary: '已经有一轮 ' + game.focus.minutes + ' 分钟的专注在进行。', data: { ...game.focus } }
    const minutes = focusMinutes ?? 25
    if (!ctx.dispatch({ type: 'focus', minutes })) return fail('需要一套能走到的书桌、电脑和椅子才能专注。')
    const after = ctx.readGame()
    return action(scheduleChange(game, after) + '开启 ' + minutes + ' 分钟陪伴专注', { ...after.focus })
  }
  const active = game.bonding.activeJob
  if (active) return { ok: !jobId || jobId === active.id, summary: '手上的「' + jobCatalog[active.id].name + '」还在进行。', data: { jobId: active.id } }
  const job = jobId ? jobCatalog[jobId] : Object.values(jobCatalog)
    .sort((a, b) => b.baseCoins - a.baseCoins).find(candidate => !jobUnavailable(game, candidate.id, true))
  if (!job) return fail(jobUnavailable(game, 'aquarium_proofread', true) ?? '目前没有合适的兼职。')
  const reason = jobUnavailable(game, job.id, true)
  if (reason) return fail(reason)
  if (!ctx.dispatch({ type: 'startJob', id: job.id })) return fail('这次没能接下「' + job.name + '」。')
  return action('接下了「' + job.name + '」', { jobId: job.id, estimatedCoins: jobPayout(job.baseCoins, comfortOf(game)), coins: ctx.readGame().coins })
})

const decor = tool('arrange_decor', '把背包里指定的家具或任意小摆件放到合法空位。缺货的大额家具可以提出购买建议。', {
  kind: choices(...Object.keys(furnitureCatalog) as FurnitureKind[]),
}, [], ({ kind }, ctx) => {
  const game = ctx.readGame()
  if (kind && !(game.inventory[kind] ?? 0)) {
    const { name, price, locked } = furnitureCatalog[kind]
    if (!locked && price > 50) return { ok: false, summary: '背包里没有' + name + '，要花 ' + price + ' 金币买一件吗？', proposal: { kind, name, price } }
    return fail('背包里没有可摆放的' + name + '。')
  }
  const candidates = kind ? [kind] : smallDecor.filter(item => (game.inventory[item] ?? 0) > 0)
  if (!candidates.length) return fail('背包里没有闲置的小摆件。')
  const id = ctx.id()
  if (game.room.some(item => item.id === id)) return fail('这件摆件还没有领到独立编号。')
  for (const candidate of candidates) {
    const item = findDecorSpot(game, candidate, id)
    if (!item) continue
    if (!ctx.dispatch({ type: 'place', item })) return fail('这个位置没有摆成功。')
    const parent = game.room.find(p => p.id === item.parentId)
    const location = parent ? furnitureCatalog[parent.kind].name + '上' : item.wall ? (item.wall === 'left' ? '左墙上' : '右墙上') : '地板上'
    const after = ctx.readGame(), stock = after.inventory[candidate] ?? 0
    return action('在' + location + '摆好了' + furnitureCatalog[candidate].name, {
      item: { ...item }, stock, stockDelta: stock - (game.inventory[candidate] ?? 0),
      coins: after.coins, coinsDelta: after.coins - game.coins, comfort: comfortOf(after),
    })
  }
  return fail('找不到能摆下' + (kind ? furnitureCatalog[kind].name : '这些摆件') + '的空位。')
})

export const cabinTools = [status, ambience, music, snack, activity, schedule, decor] as const

export function executeCabinTool(name: string, args: unknown, ctx: ToolContext): ToolResult {
  const registered = cabinTools.find(tool => tool.name === name)
  return registered ? registered.execute(args, ctx) : fail('小屋里没有这项工具。')
}

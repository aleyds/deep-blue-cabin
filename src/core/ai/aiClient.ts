import type { GameState } from '../types'
import { phaseOf, clockLabel } from '../timeSystem'
import { comfortOf } from '../simulation'
import { formatDiaryContext, normalizeMemoryFact } from '../memoryDiary'
import { localLine } from '../../data/dialogueBank'
import { cabinTools, type ToolTrace, type FurnitureProposal, type ToolResult } from './cabinTools'
import { allowsSnackPurchase, cabinIntents } from './cabinIntent'
import {
  mapAiEmotionToPortrait,
  sanitizeLive2DCue,
  type Live2DCue,
} from '../../ui/story/live2d/emotionDirector'
export { allowsSnackPurchase } from './cabinIntent'

export interface AiSettings {
  baseUrl: string
  key: string
  model: string
  proxy: boolean
}
export const defaultAi: AiSettings = { baseUrl: 'https://api.deepseek.com/v1', key: '', model: 'deepseek-chat', proxy: true }
export type Emotion = 'normal' | 'happy' | 'laugh' | 'shy' | 'surprised' | 'sleepy' | 'thinking' | 'hungry'
interface ChatActions {
  actions?: ToolTrace[]
  proposals?: FurnitureProposal[]
}
export interface Reply extends ChatActions {
  reply: string
  moodDelta: number
  emotion: Emotion
  suggestedAction?: 'roam' | 'sleep' | 'work' | 'eat'
  live2d?: Live2DCue
  memory?: string
}
export interface Line extends ChatActions {
  role: 'user' | 'assistant'
  text: string
  emotion?: Emotion
  live2d?: Live2DCue
}
export interface CabinChatPort {
  snapshot(): unknown
  execute(name: string, args: unknown): ToolResult
  isCurrent(): boolean
}
const emotions = new Set<Emotion>(['normal', 'happy', 'laugh', 'shy', 'surprised', 'sleepy', 'thinking', 'hungry'])
const actions = new Set(['roam', 'sleep', 'work', 'eat'])
const chatText = (text: string) => Array.from(text.trim()).slice(0, 300).join('')
export function bubbleExcerpt(text: string): string {
  const chars = Array.from(text.trim())
  return chars.length > 58 ? chars.slice(0, 57).join('') + '…' : chars.join('')
}
function replyObject(text: string) {
  const start = text.indexOf('{'), end = text.lastIndexOf('}')
  if (start < 0 || end < start) return null
  try {
    return JSON.parse(text.slice(start, end + 1))
  } catch { return null }
}
export function parseReply(text: string): Reply {
  const cleaned = text.trim().replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/gi, '').trim()
  if (!cleaned) throw new Error('空回复')
  const obj = replyObject(cleaned)
  if (typeof obj?.reply === 'string' && obj.reply.trim()) {
    const emotion: Emotion = emotions.has(obj.emotion) ? obj.emotion : 'happy'
    const rawCue = obj.live2d ?? obj.expression
    const live2d = rawCue !== undefined ? sanitizeLive2DCue(rawCue, mapAiEmotionToPortrait(emotion)) : undefined
    const memory = Object.hasOwn(obj, 'memory') ? normalizeMemoryFact(obj.memory, 36) : undefined
    return {
      reply: chatText(obj.reply),
      moodDelta: typeof obj.moodDelta === 'number' && Number.isFinite(obj.moodDelta) ? Math.min(15, Math.max(-5, obj.moodDelta)) : 3,
      emotion,
      ...(actions.has(obj.suggestedAction) ? { suggestedAction: obj.suggestedAction } : {}),
      ...(live2d ? { live2d } : {}),
      ...(memory ? { memory } : {}),
    }
  }
  return { reply: chatText(cleaned), moodDelta: 3, emotion: 'happy' }
}
export function contextFor(state: GameState) {
  return {
    时间: clockLabel(state.minutes),
    氛围: phaseOf(state),
    需求: state.stats,
    舒适度: comfortOf(state),
    状态: state.character.mode,
    近况: state.recent.slice(-5),
    ...(state.prefs.weather && state.prefs.weather !== 'clear' ? { weather: state.prefs.weather } : {}),
  }
}
function endpoint(base: string) {
  const url = new URL(base.trim())
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.hash || url.search) throw new Error('地址格式有误')
  return url.href.replace(/\/+$/, '')
}
interface FunctionCall {
  id: string
  type: 'function'
  function: { name: string; arguments: string }
}
interface ProviderMessage {
  role: 'system' | 'user' | 'assistant' | 'tool'
  content: string | null
  tool_calls?: FunctionCall[]
  tool_call_id?: string
  reasoning_content?: string
}
const definitions = cabinTools.map(({ name, description, inputSchema }) => ({ type: 'function', function: { name, description, parameters: inputSchema } }))
const maxCalls = 4
const maxRounds = 2

class ProviderError extends Error {
  constructor(readonly status: number) { super('服务返回 ' + status) }
}
function requestBudget(toolChat: boolean) {
  const ms = toolChat ? 30000 : 25000
  return { toolChat, signal: AbortSignal.timeout(ms), deadline: performance.now() + ms }
}
type Budget = ReturnType<typeof requestBudget>
function available(budget: Budget) {
  return !budget.signal.aborted && performance.now() < budget.deadline
}
async function completion(config: AiSettings, messages: ProviderMessage[], budget: Budget, tools = false): Promise<ProviderMessage> {
  if (!config.key.trim() || !config.model.trim()) throw new Error('请填写密钥和模型名称')
  if (!available(budget)) throw new Error('连接超时')
  const base = endpoint(config.baseUrl)
  const headers: Record<string, string> = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + config.key.trim() }
  if (config.proxy) {
    headers['X-AI-Base-URL'] = base
    if (budget.toolChat) headers['X-Cabin-Chat-Budget-Ms'] = String(Math.max(1, Math.ceil(budget.deadline - performance.now())))
  }
  const res = await fetch(config.proxy ? '/api/ai-proxy' : base + '/chat/completions', {
    method: 'POST',
    headers,
    body: JSON.stringify({ model: config.model.trim(), messages, max_tokens: 1100, stream: false, ...(tools && { tools: definitions }) }),
    signal: budget.signal,
    referrerPolicy: 'no-referrer',
    credentials: 'omit',
  })
  if (!res.ok) throw new ProviderError(res.status)
  const data = await res.json()
  const raw = data?.choices?.[0]?.message
  const content = typeof raw?.content === 'string' ? raw.content : null
  const tool_calls: FunctionCall[] = []
  if (Array.isArray(raw?.tool_calls)) {
    for (const call of raw.tool_calls) {
      if (call?.type === 'function' && typeof call.id === 'string' && call.id && typeof call.function?.name === 'string' && typeof call.function?.arguments === 'string') {
        tool_calls.push({ id: call.id, type: 'function', function: { name: call.function.name, arguments: call.function.arguments } })
      }
    }
  }
  if (!available(budget) || (!content?.trim() && !tool_calls.length)) throw new Error('未收到有效回复')
  return { role: 'assistant', content, ...(tool_calls.length && { tool_calls }), ...(typeof raw.reasoning_content === 'string' && { reasoning_content: raw.reasoning_content }) }
}
export async function testConnection(config: AiSettings) {
  const answer = await completion(config, [{ role: 'user', content: '回复：连接成功' }], requestBudget(false))
  if (!answer.content?.trim()) throw new Error('未收到有效回复')
}

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

class TurnTools {
  readonly results: ToolResult[] = []
  private byId = new Map<string, ToolResult>()
  private byAction = new Map<string, ToolResult>()
  constructor(readonly port: CabinChatPort, private mayBuySnack: boolean, private budget: Budget) {}

  current() { return available(this.budget) && this.port.isCurrent() }
  check() { if (!this.current()) throw new Error('当前对话已结束') }

  run(name: unknown, input: unknown, id?: string): ToolResult {
    this.check()
    const previous = id && this.byId.get(id)
    if (previous) return previous
    let args = input
    if (typeof args === 'string') {
      try { args = JSON.parse(args) } catch { args = null }
    }
    let result: ToolResult
    if (typeof name !== 'string' || !cabinTools.some((tool) => tool.name === name)) result = { ok: false, summary: '小屋没有这个工具' }
    else if (!object(args)) result = { ok: false, summary: '工具参数需要是 JSON 对象' }
    else {
      const parameters = name === 'have_snack'
        ? { ...args, autoBuyIfEmpty: this.mayBuySnack && (args.autoBuyIfEmpty ?? true) }
        : args
      const signature = name + JSON.stringify(Object.entries(parameters).sort(([a], [b]) => a.localeCompare(b)))
      const cached = this.byAction.get(signature)
      if (cached) {
        if (id) this.byId.set(id, cached)
        return cached
      }
      try { result = this.port.execute(name, parameters) }
      catch { result = { ok: false, summary: '小屋这次没能完成这个动作。' } }
      // Reads must reflect mutations that happened earlier in the same conversation.
      if (name !== 'get_cabin_status') this.byAction.set(signature, result)
    }
    if (id) this.byId.set(id, result)
    this.results.push(result)
    return result
  }
  attach(payload: Reply): Reply {
    const actions = this.results.flatMap((result) => result.trace ? [result.trace] : [])
    const proposals = this.results.flatMap((result) => result.proposal ? [result.proposal] : [])
    return { ...payload, ...(actions.length > 0 && { actions }), ...(proposals.length > 0 && { proposals }) }
  }
}

const instruction = '你是大肥鱼，温柔俏皮的蓝鲸女仆。用自然中文回应玩家，按话题长短写完整的句子，最多300字。返回 JSON 对象，字段 reply、moodDelta(-5至15)、emotion(normal/happy/laugh/shy/surprised/sleepy/thinking/hungry)、可选 suggestedAction(roam/sleep/work/eat)，并可附带 live2d 演出指令控制实时立绘与头像：{emotion(normal/happy/laugh/shy/surprised/sleepy), gesture(none/tilt/nod/shake/cheer/shy_look_away/drowsy_nod/ear_perk), gaze(center/left/right/up/down/shy_away), blush(0..1), eyeStarry(0..1), tear(0..1), joy(0..1), beats:[{at(0..1), emotion, gesture, gaze}]}（句中情绪转折时使用 beats）。'
  + '若玩家提到自己的称呼、喜好或重要约定，可在 JSON 中附带 memory（不超过36字的短句）记入长期记忆。'
const toolInstruction = '可以用小屋工具回应玩家最新一句。依次完成其要求，每轮最多4个调用，最多两轮。按照实际工具结果说话，只在玩家当句明确让你买或吃时才允许零食空库存补购。'

function describeResults(results: ToolResult[]) {
  const lines = results.map(({ summary, data }) => {
    if (typeof data?.time === 'string' && typeof data.coins === 'number') {
      return '现在是' + data.time + '，床头灯' + (data.lampOn ? '亮着' : '关着') + '，我们有' + data.coins + '枚金币'
    }
    return summary.replace(/[。！!]+$/, '')
  })
  return chatText(lines.filter(Boolean).join('。') + '。')
}

async function jsonToolChat(config: AiSettings, messages: ProviderMessage[], turn: TurnTools, budget: Budget) {
  turn.check()
  const guide = '\n仅返回单个 JSON 对象。除 reply 等字段外，可附带 toolCalls: [{name, arguments}]，arguments 为参数对象。可用工具 ' + JSON.stringify(definitions.map((tool) => tool.function))
  const done = turn.results.length ? '\n这些操作已经处理，请直接使用其结果：' + JSON.stringify(turn.results) : ''
  const fallback: ProviderMessage = { role: 'system', content: messages[0].content + guide + done }
  const answer = await completion(config, [fallback, ...messages.slice(1)], budget)
  turn.check()
  const json = replyObject(answer.content ?? '')
  if (Array.isArray(json?.toolCalls)) {
    for (const call of json.toolCalls.slice(0, maxCalls)) turn.run(call?.name, call?.arguments)
  }
  const reply = parseReply(answer.content ?? '')
  if (turn.results.length && (typeof json?.reply !== 'string' || !json.reply.trim() || turn.results.some((r) => !r.ok))) reply.reply = describeResults(turn.results)
  return reply
}
async function toolChat(config: AiSettings, messages: ProviderMessage[], turn: TurnTools, budget: Budget): Promise<Reply> {
  const conversation = [...messages]
  for (let round = 0; ; round++) {
    turn.check()
    const canCall = round < maxRounds
    let answer: ProviderMessage
    try { answer = await completion(config, conversation, budget, canCall) }
    catch (error) {
      if (canCall && error instanceof ProviderError && [400, 422, 501].includes(error.status)) return jsonToolChat(config, messages, turn, budget)
      throw error
    }
    turn.check()
    if (!canCall || !answer.tool_calls?.length) return parseReply(answer.content ?? '')
    conversation.push(answer)
    for (const [index, call] of answer.tool_calls.entries()) {
      const result = index < maxCalls ? turn.run(call.function.name, call.function.arguments, call.id) : { ok: false, summary: '本轮最多执行四个工具' }
      conversation.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(result) })
    }
  }
}

export async function getReply(
  config: AiSettings,
  state: GameState,
  history: Line[],
  purpose: 'chat' | 'focus' | 'ambient' = 'chat',
  cabin?: CabinChatPort,
): Promise<{ payload: Reply; online: boolean }> {
  const last = history.at(-1)
  const player = purpose === 'chat' && last?.role === 'user' ? last.text.trim() : ''
  const budget = requestBudget(Boolean(player && cabin))
  const turn = player && cabin ? new TurnTools(cabin, allowsSnackPurchase(player), budget) : undefined
  const recent: ProviderMessage[] = history.slice(-8).map((line) => ({ role: line.role, content: line.text.slice(0, 700) }))
  if (purpose !== 'chat')
    recent.push({ role: 'user', content: purpose === 'focus' ? '刚刚完成了番茄专注，请夸夸我。' : '分享一句此刻的小屋心情。' })
  try {
    if (!config.key.trim()) throw new Error('本地陪伴')
    turn?.check()
    const diary = formatDiaryContext(state.diary)
    const context = instruction + '小屋当前情况 ' + JSON.stringify(contextFor(state)) + (diary ? ' 长期记忆 ' + JSON.stringify(diary) : '')
    const messages: ProviderMessage[] = [{ role: 'system', content: turn ? context + '\n' + toolInstruction + '\n' + JSON.stringify(turn.port.snapshot()) : context }, ...recent]
    const payload = turn
      ? turn.attach(await toolChat(config, messages, turn, budget))
      : parseReply((await completion(config, messages, budget)).content ?? '')
    return { payload, online: true }
  } catch {
    // Once a provider tool has run, keep its outcomes even if the summary request fails.
    if (turn?.current() && !turn.results.length) {
      for (const call of cabinIntents(player).slice(0, maxCalls * maxRounds)) {
        if (!turn.current()) break
        turn.run(call.name, call.arguments)
      }
    }
    let reply = localLine(state.character.mode, phaseOf(state))
    if (turn?.results.length) reply = describeResults(turn.results)
    else if (purpose === 'focus') reply = '这一段专注我都陪着你呢。给你一枚深海小星星，现在伸个懒腰吧！'
    else if (/累|困|晚安|睡/.test(player)) reply = '把今天的事情轻轻放在床头吧。窗边的月光和我，都在这儿陪你。'
    else if (/你好|在吗|早安|早上/.test(player)) reply = '在呀，我刚把窗帘系好了。你来的时候，小屋就热闹了一点。'
    else if (/难过|伤心|烦|不开心/.test(player)) reply = '我挪过来一点，把尾巴借你靠一会儿。慢慢说，我听着呢。'
    let emotion: Emotion = state.character.mode === 'Sleeping' ? 'sleepy' : state.stats.hunger < 30 ? 'hungry' : 'happy'
    if (purpose === 'focus') emotion = 'laugh'
    else if (/累|困|晚安|睡/.test(player) || /晚安|睡|困/.test(reply)) emotion = 'sleepy'
    else if (/难过|伤心|烦|不开心|喜欢|抱|摸|害羞/.test(player) || /蹭|挨着|害羞|唔/.test(reply)) emotion = 'shy'
    else if (/哇|惊喜|真的吗|[？！!?]{2,}/.test(player + reply)) emotion = 'surprised'
    else if (/哈哈|嘿嘿|太棒/.test(reply)) emotion = 'laugh'
    const payload = { reply, moodDelta: 4, emotion }
    return { payload: turn?.attach(payload) ?? payload, online: false }
  }
}

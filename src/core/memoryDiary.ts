import type { CabinDiary, DiaryEntry, PortraitEmotion } from './types'

const nameLimit = 20
const factLimit = 48
const entryTextLimit = 120
const maxFacts = 12
const maxEntries = 16
const emotions: readonly PortraitEmotion[] = ['normal', 'happy', 'laugh', 'shy', 'surprised', 'sleepy']

const credentialLabel = /(?:authorization|(?:api|access|refresh|secret)[ _-]?(?:key|token)|password|token|密钥|口令|密码|令牌)\s*["'”’]?\s*(?:[:：=]|是|is\s+)\s*\S/iu
const credentialToken = /\b(?:Bearer\s+\S+|(?:sk-|ghp_|github_pat_|xox[baprs]-)[a-z\d_-]{4,})/iu

function hasCredential(text: string): boolean {
  return credentialLabel.test(text) || credentialToken.test(text)
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function diaryText(value: unknown, limit: number): string | undefined {
  if (typeof value !== 'string') return undefined
  const text = value.trim()
  if (!text || hasCredential(text)) return undefined
  return Array.from(text).slice(0, limit).join('').trimEnd()
}

export function normalizeMemoryFact(value: unknown, limit = factLimit): string | undefined {
  return diaryText(value, limit)
}

function normalizeFacts(values: unknown[]): string[] {
  const facts = values.map(value => normalizeMemoryFact(value)).filter((value): value is string => value !== undefined)
  return [...new Set(facts)].slice(-maxFacts)
}

function normalizeEntry(value: unknown): Omit<DiaryEntry, 'id'> | undefined {
  if (!record(value)) return undefined
  const { day, source } = value
  const time = typeof value.time === 'string' ? value.time.trim() : ''
  const text = diaryText(value.text, entryTextLimit)
  if (typeof day !== 'number' || !Number.isSafeInteger(day) || day < 0 || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time) || !text) return undefined
  if (source !== 'chat' && source !== 'event' && source !== 'manual') return undefined
  const emotion = emotions.find(emotion => emotion === value.emotion)
  return { day, time, text, source, ...(emotion ? { emotion } : {}) }
}

export function normalizeDiary(value: unknown): CabinDiary | undefined {
  if (!record(value)) return undefined
  const playerName = diaryText(value.playerName, nameLimit)
  if (!playerName && !Array.isArray(value.facts) && !Array.isArray(value.entries)) return undefined
  const facts = Array.isArray(value.facts) ? normalizeFacts(value.facts) : []
  const entries: DiaryEntry[] = []
  const seenIds = new Set<string>()
  if (Array.isArray(value.entries)) {
    for (let index = value.entries.length - 1; index >= 0 && entries.length < maxEntries; index--) {
      const raw: unknown = value.entries[index]
      if (!record(raw) || typeof raw.id !== 'string') continue
      const id = raw.id.trim()
      if (!id || seenIds.has(id) || hasCredential(id)) continue
      const entry = normalizeEntry(raw)
      if (!entry) continue
      seenIds.add(id)
      entries.push({ id, ...entry })
    }
  }
  return { ...(playerName ? { playerName } : {}), facts, entries: entries.reverse() }
}

export function extractMemoryFromUtterance(text: string): { playerName?: string; facts: string[] } {
  let playerName: string | undefined
  const facts: string[] = []
  const clauses = text.match(/[^\r\n，,。；;！？!?]+[？?]?/gu) ?? []
  for (const raw of clauses) {
    const clause = raw.trim()
    if (/[？?吗么]$/u.test(clause)) continue
    const introduction = clause.match(/^(?:以后|请|你可以|你就|就)*(叫我|喊我|我叫|我的名字是|我是)\s*(.+)$/u)
    if (introduction) {
      const [, form, name] = introduction
      const candidate = name.trim().replace(/吧$/u, '').trim().replace(/^[“‘"'「『]+|[”’"'」』]+$/gu, '')
      const descriptive = form === '我是' && /^(?:来|在|想|为了|因为|不是|谁|你|今天|第一次|喜欢)/u.test(candidate)
      if (!descriptive && /^[\p{L}\p{N}][\p{L}\p{N}\p{M} ·._-]*$/u.test(candidate)) {
        playerName = diaryText(candidate, nameLimit) ?? playerName
      }
    }
    if (/^(?:我(?:最爱|(?:最|不)?喜欢|平时|习惯|和你约定)|我们(?:约定|说好)|以后(?:我们|我和你))\s*\S/u.test(clause)) {
      const fact = normalizeMemoryFact(clause)
      if (fact) facts.push(fact)
    }
  }
  return { ...(playerName ? { playerName } : {}), facts: normalizeFacts(facts) }
}

export function mergeDiary(diary: CabinDiary | undefined, patch: {
  playerName?: string
  addFacts?: string[]
  removeFact?: string
  addEntry?: Omit<DiaryEntry, 'id'>
  removeEntryId?: string
}): CabinDiary {
  const current = normalizeDiary(diary) ?? { facts: [], entries: [] }
  const playerName = patch.playerName?.trim() === '' ? undefined : diaryText(patch.playerName, nameLimit) ?? current.playerName
  const removedFact = normalizeMemoryFact(patch.removeFact)
  const facts = normalizeFacts([...current.facts.filter(fact => fact !== removedFact), ...(patch.addFacts ?? [])])
  const entries = current.entries.filter(entry => entry.id !== patch.removeEntryId?.trim())
  const entry = normalizeEntry(patch.addEntry)
  if (entry) {
    const prefix = `diary-${entry.day}-${entry.time.replace(':', '')}-`
    let suffix = entries.length + 1
    while (entries.some(item => item.id === prefix + suffix)) suffix++
    entries.push({ id: prefix + suffix, ...entry })
  }
  return { ...(playerName ? { playerName } : {}), facts, entries: entries.slice(-maxEntries) }
}

export function formatDiaryContext(diary?: CabinDiary): Omit<CabinDiary, 'entries'> | undefined {
  const clean = normalizeDiary(diary)
  if (!clean || (!clean.playerName && !clean.facts.length)) return undefined
  return { ...(clean.playerName ? { playerName: clean.playerName } : {}), facts: clean.facts }
}

import { importSave } from './saveSystem'
import { bondLevel } from './bondSystem'
import { comfortOf, moodLabel } from './simulation'
import { MINUTES_PER_DAY } from './timeSystem'
import { storyChapters } from '../data/storyChapters'
import type { StoryId, Atmosphere, GameState } from './types'

export const slotIds = [1, 2, 3, 4] as const
export type SlotId = typeof slotIds[number]
export interface StoryCursor { id: StoryId; index: number; typed: number; answer: 0 | 1 | null }
export interface MemorySlot {
  story?: StoryCursor
  summary: string
  slotId: SlotId
  updatedAt: number
  dayCount: number
  minutes: number
  atmosphere: Atmosphere
  moodText: string
  coins: number
  comfort: number
  bondLevel: number
  thumbnail?: string
  state: GameState
}

export function makeSlot(slotId: SlotId, state: GameState, updatedAt: number, thumbnail?: string, story?: StoryCursor): MemorySlot {
  return {
    slotId, updatedAt, ...(story ? {story} : {}), summary: story ? storyChapters[story.id].label + ' · ' + storyLine(story).text : '日常小屋 · 心情' + moodLabel(state), dayCount: Math.floor(state.minutes / MINUTES_PER_DAY) + 1,
    minutes: state.minutes, atmosphere: state.prefs.atmosphere, moodText: moodLabel(state),
    coins: state.coins, comfort: comfortOf(state), bondLevel: bondLevel(state.bonding.xp), ...(thumbnail ? { thumbnail } : {}), state,
  }
}

export function storyLine(cursor: StoryCursor) {
  const chapter = storyChapters[cursor.id]
  const lines = cursor.answer === null ? chapter.opening : [...chapter.opening,chapter.answers[cursor.answer].reply,...chapter.ending]
  return lines[cursor.index]!
}
function readStory(value: unknown): StoryCursor | undefined {
  if(!value || typeof value !== 'object')return
  const c = value as Record<string,unknown>
  if(typeof c.id !== 'string' || !Object.hasOwn(storyChapters,c.id))return
  const answer = c.answer === 0 || c.answer === 1 ? c.answer : null
  const chapter = storyChapters[c.id as StoryId]
  const count = chapter.opening.length + (answer === null ? 0 : 1+chapter.ending.length)
  const index = typeof c.index === 'number' && Number.isFinite(c.index) ? Math.max(0,Math.min(count-1,Math.trunc(c.index))) : 0
  const cursor: StoryCursor = {id:c.id as StoryId,index,answer,typed:0}
  cursor.typed = typeof c.typed === 'number' && Number.isFinite(c.typed) ? Math.max(0,Math.min(storyLine(cursor).text.length,Math.trunc(c.typed))) : 0
  return cursor
}
export function safeThumbnail(value: unknown): string | undefined {
  return typeof value === 'string' && value.length <= 140_000 && /^data:image\/webp;base64,UklGR[A-Za-z0-9+/]+=*$/.test(value)
    ? value : undefined
}

export function readBackup(raw: string): { state: GameState; thumbnail?: string; story?: StoryCursor } {
  let data: unknown
  try { data = JSON.parse(raw) } catch { throw new Error('请选择有效的 JSON 存档文件。') }
  if (data && typeof data === 'object' && 'state' in data) {
    const thumb = 'thumbnail' in data ? safeThumbnail(data.thumbnail) : undefined
    const story = readStory('story' in data ? data.story : undefined)
    return { state: importSave(JSON.stringify(data.state)), ...(thumb ? { thumbnail: thumb } : {}), ...(story ? {story} : {}) }
  }
  return { state: importSave(raw) }
}

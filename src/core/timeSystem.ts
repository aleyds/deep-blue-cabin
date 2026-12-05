import type { GameState, Phase } from './types'

export const MINUTES_PER_DAY = 24 * 60

export function minuteOfDay(totalMinutes: number): number {
  return Math.floor(totalMinutes) % MINUTES_PER_DAY
}

export function timeOfDay(totalMinutes: number): Phase {
  const minute = minuteOfDay(totalMinutes)
  if (minute >= 6 * 60 && minute < 17 * 60) return 'day'
  if (minute >= 17 * 60 && minute < 21 * 60) return 'dusk'
  return 'night'
}

export function sleepHours(totalMinutes: number): boolean {
  const minute = minuteOfDay(totalMinutes)
  return minute >= 22 * 60 || minute < 6 * 60
}

export function clockText(totalMinutes: number): string {
  const minute = minuteOfDay(totalMinutes)
  return [Math.floor(minute / 60), minute % 60].map(value => String(value).padStart(2, '0')).join(':')
}

export function weekdayText(totalMinutes: number): string {
  return ['周一', '周二', '周三', '周四', '周五', '周六', '周日'][Math.floor(totalMinutes / MINUTES_PER_DAY) % 7]!
}

export function phaseOf(game: GameState): Phase {
  return game.prefs.atmosphere === 'auto' ? timeOfDay(game.minutes) : game.prefs.atmosphere
}

export function clockLabel(minutes: number): string {
  return weekdayText(minutes) + ' ' + clockText(minutes)
}

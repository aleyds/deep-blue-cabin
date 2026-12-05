import type { CgId, GameState, StoryId } from './types'

export const bondThresholds = [0, 30, 85, 160, 250] as const
export const bondTitles = ['', '初识微风', '暖灯室友', '海盐挚友', '听雨同眠', '深蓝羁绊'] as const
export function bondLevel(xp: number): number {
  return Math.max(1, bondThresholds.filter(threshold => xp >= threshold).length)
}

export const storyCgs: Record<StoryId, CgId> = {
  ch01_morning: 'cg_01_morning_sunlight',
  ch02_desk_cocoa: 'cg_02_desk_cocoa',
  ch03_payday_parfait: 'cg_03_payday_parfait',
  ch04_rainy_quilt: 'cg_04_rainy_quilt',
  ch05_starlight_promise: 'cg_05_starlight_promise',
}
export const storyIds = Object.keys(storyCgs) as StoryId[]
export const storyConditions: Record<StoryId, string> = {
  ch01_morning: '首次进入深蓝小屋',
  ch02_desk_cocoa: '完成 1 次兼职，并达到羁绊 Lv.2',
  ch03_payday_parfait: '累计兼职赚取 150 金币，并达到羁绊 Lv.3',
  ch04_rainy_quilt: '小屋舒适度达到 85，并达到羁绊 Lv.4',
  ch05_starlight_promise: '读完前四章，并达到羁绊 Lv.5',
}

export function storyEligible(id: StoryId, game: GameState, comfort: number): boolean {
  const bond = game.bonding
  if (bond.seenStories.includes(id) || bond.unlockedCgs.includes(storyCgs[id])) return true
  switch (id) {
    case 'ch01_morning': return true
    case 'ch02_desk_cocoa': return bond.jobsCompleted >= 1 && bond.xp >= bondThresholds[1]
    case 'ch03_payday_parfait': return bond.jobEarnings >= 150 && bond.xp >= bondThresholds[2]
    case 'ch04_rainy_quilt': return comfort >= 85 && bond.xp >= bondThresholds[3]
    case 'ch05_starlight_promise': return bond.xp >= bondThresholds[4] && storyIds.slice(0, 4).every(chapter => bond.seenStories.includes(chapter))
  }
}

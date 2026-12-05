import type { FoodDef, FoodId } from '../core/types'

export const foodCatalog: Record<FoodId, FoodDef> = {
  dried_fish: { id: 'dried_fish', name: '深海小鱼干', price: 12, hunger: 18, mood: 4 },
  whale_cake: { id: 'whale_cake', name: '蓝莓鲸鱼蛋糕', price: 36, hunger: 35, mood: 10 },
  soda: { id: 'soda', name: '星海波子汽水', price: 16, hunger: 12, mood: 9 },
  cocoa: { id: 'cocoa', name: '暖心热可可', price: 24, hunger: 25, mood: 7 },
}

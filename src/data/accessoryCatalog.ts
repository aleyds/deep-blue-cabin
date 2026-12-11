import type { AccessoryId, AccessorySlot } from '../core/types'

interface AccessoryDef {
  id: AccessoryId
  name: string
  slot: AccessorySlot
  price: number
}

export const accessoryCatalog: Record<AccessoryId, AccessoryDef> = {
  star_hairclip: { id: 'star_hairclip', name: '星海发夹', slot: 'hairpin', price: 45 },
  pearl_pin: { id: 'pearl_pin', name: '贝壳珍珠夹', slot: 'hairpin', price: 55 },
  round_glasses: { id: 'round_glasses', name: '学院圆框镜', slot: 'eyewear', price: 80 },
  whale_headphones: { id: 'whale_headphones', name: '鲸潮耳机', slot: 'headwear', price: 110 },
  cozy_scarf: { id: 'cozy_scarf', name: '海盐暖围巾', slot: 'neckwear', price: 90 },
}

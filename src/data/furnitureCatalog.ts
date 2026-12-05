import type { FurnitureDef, FurnitureKind } from '../core/types'

export const furnitureCatalog: Record<FurnitureKind, FurnitureDef> = {
  whale_bed: { kind: 'whale_bed', name: '鲸梦单人床', layer: 'floor', size: [2, 4], comfort: 26, price: 380 },
  oak_desk: {
    kind: 'oak_desk', name: '浅橡木书桌', layer: 'floor', size: [3, 2], comfort: 12, price: 240,
    slots: [
      { id: 'center', x: 0, y: 0.71, z: -0.018, accepts: ['computer'] },
      { id: 'left', x: -0.46, y: 0.71, z: -0.10, accepts: ['plant', 'whale_toy', 'amber_lamp'] },
      { id: 'right', x: 0.46, y: 0.71, z: -0.10, accepts: ['plant', 'whale_toy', 'amber_lamp'] },
    ],
  },
  cloud_chair: { kind: 'cloud_chair', name: '云朵矮背椅', layer: 'floor', size: [1, 1], comfort: 8, price: 100 },
  oak_nightstand: {
    kind: 'oak_nightstand', name: '暖木床头柜', layer: 'floor', size: [1, 1], comfort: 6, price: 90,
    slots: [{ id: 'top', x: 0, y: 0.521, z: 0, accepts: ['amber_lamp', 'plant', 'whale_toy'] }],
  },
  amber_lamp: { kind: 'amber_lamp', name: '琥珀床头灯', layer: 'surface', size: [1, 1], comfort: 7, price: 65 },
  wardrobe: { kind: 'wardrobe', name: '海洋双门衣柜', layer: 'floor', size: [2, 2], comfort: 10, price: 180 },
  computer: { kind: 'computer', name: '鲸语电脑', layer: 'surface', size: [1, 1], comfort: 8, price: 140 },
  whale_rug: { kind: 'whale_rug', name: '海浪圆地毯', layer: 'floor', size: [3, 3], comfort: 9, price: 70, walkable: true },
  poster_ocean: { kind: 'poster_ocean', name: '深海插画', layer: 'wall', size: [2, 2], comfort: 3, price: 30 },
  poster_whale: { kind: 'poster_whale', name: '鲸游海报', layer: 'wall', size: [2, 2], comfort: 3, price: 30 },
  tapestry: { kind: 'tapestry', name: '深蓝鲸鱼挂毯', layer: 'wall', size: [2, 3], comfort: 6, price: 50 },
  shelf: {
    kind: 'shelf', name: '暖木壁架', layer: 'wall', size: [3, 1], comfort: 6, price: 65,
    slots: [
      { id: 'left', x: -0.38, y: 0.07, z: 0, accepts: ['plant', 'whale_toy'] },
      { id: 'right', x: 0.4, y: 0.07, z: 0, accepts: ['plant', 'whale_toy'] },
    ],
  },
  tea_table: {
    kind: 'tea_table', name: '午后茶几', layer: 'floor', size: [2, 2], comfort: 6, price: 90,
    slots: [{ id: 'top', x: 0, y: 0.39, z: 0, accepts: ['snack_tray', 'plant', 'whale_toy'] }],
  },
  snack_tray: { kind: 'snack_tray', name: '茶歇托盘', layer: 'surface', size: [1, 1], comfort: 4, price: 35 },
  plant: { kind: 'plant', name: '小小海盐多肉', layer: 'surface', size: [1, 1], comfort: 5, price: 28 },
  whale_toy: { kind: 'whale_toy', name: '晴蓝鲸鱼摆件', layer: 'surface', size: [1, 1], comfort: 5, price: 35 },
  window: { kind: 'window', name: '星海双开窗', layer: 'wall', size: [3, 3], comfort: 5, price: 0, locked: true },
}

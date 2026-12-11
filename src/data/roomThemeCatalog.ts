import type { RoomThemeId } from '../core/types'

interface WallColors {
  paint: string
  panel: string
  panelShade: string
}

interface RoomThemeDef {
  id: RoomThemeId
  name: string
  description: string
  preview: readonly [string, string]
  left: WallColors
  right: WallColors
  floorWood: 'honey' | 'light'
  floorTint: string
  baseboardTint: string
  panelTrim: string
  crownTrim: string
}

export const roomThemeCatalog: Record<RoomThemeId, RoomThemeDef> = {
  classic: {
    id: 'classic',
    name: '暖橡木奶油',
    description: '奶油墙漆与原色橡木',
    preview: ['#f1dfc5', '#d0a076'],
    left: { paint: '#f1dfc5', panel: '#d7c6ac', panelShade: '#c8b79e' },
    right: { paint: '#e7e7d8', panel: '#c9d0c3', panelShade: '#b8c2b5' },
    floorWood: 'honey',
    floorTint: '#ffffff',
    baseboardTint: '#ffffff',
    panelTrim: '#bfa88a',
    crownTrim: '#c0a586',
  },
  starlight: {
    id: 'starlight',
    name: '深海星夜蓝',
    description: '雾海蓝墙、灰蓝护墙板与胡桃木色地板',
    preview: ['#748dab', '#a68b79'],
    left: { paint: '#748dab', panel: '#b4c3d3', panelShade: '#9cacc0' },
    right: { paint: '#8ca6c0', panel: '#c0cdd9', panelShade: '#a6b6c9' },
    floorWood: 'honey',
    floorTint: '#c6c2d0',
    baseboardTint: '#cbd7ec',
    panelTrim: '#9faebd',
    crownTrim: '#929cab',
  },
  sakura_salt: {
    id: 'sakura_salt',
    name: '晴空贝壳粉',
    description: '贝壳粉墙、米白护墙板与浅枫木色地板',
    preview: ['#efd0ca', '#ead1a5'],
    left: { paint: '#efd0ca', panel: '#eee3d6', panelShade: '#dccbbe' },
    right: { paint: '#f4dfd8', panel: '#f2e8dd', panelShade: '#e2d4c7' },
    floorWood: 'light',
    floorTint: '#fff8f1',
    baseboardTint: '#fff3e8',
    panelTrim: '#d9b8a5',
    crownTrim: '#d9b39c',
  },
}

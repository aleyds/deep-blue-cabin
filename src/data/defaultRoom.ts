import type { Placement } from '../core/types'

export function defaultRoom(): Placement[] {
  return [
    { id: 'bed', kind: 'whale_bed', x: 1, z: 3, rot: 1 },
    { id: 'desk', kind: 'oak_desk', x: 0, z: 7, rot: 1 },
    { id: 'chair', kind: 'cloud_chair', x: 2, z: 8, rot: 3 },
    { id: 'nightstand', kind: 'oak_nightstand', x: 0, z: 5, rot: 1 },
    { id: 'lamp', kind: 'amber_lamp', x: 0, z: 0, rot: 0, parentId: 'nightstand', slot: 'top' },
    { id: 'wardrobe', kind: 'wardrobe', x: 9, z: 0, rot: 0 },
    { id: 'computer', kind: 'computer', x: 0, z: 0, rot: 0, parentId: 'desk', slot: 'center' },
    { id: 'rug', kind: 'whale_rug', x: 5, z: 6, rot: 0 },
    { id: 'poster-ocean', kind: 'poster_ocean', x: 7, z: 3, wall: 'left', rot: 0 },
    { id: 'poster-whale', kind: 'poster_whale', x: 9, z: 3, wall: 'left', rot: 0 },
    { id: 'tapestry', kind: 'tapestry', x: 1, z: 2, wall: 'right', rot: 0 },
    { id: 'shelf', kind: 'shelf', x: 2, z: 3, wall: 'left', rot: 0 },
    { id: 'window', kind: 'window', x: 5, z: 2, wall: 'right', rot: 0 },
    { id: 'tea', kind: 'tea_table', x: 9, z: 7, rot: 0 },
    { id: 'tray', kind: 'snack_tray', x: 0, z: 0, rot: 0, parentId: 'tea', slot: 'top' },
    { id: 'succulent', kind: 'plant', x: 0, z: 0, rot: 0, parentId: 'shelf', slot: 'left' },
    { id: 'toy', kind: 'whale_toy', x: 0, z: 0, rot: 0, parentId: 'shelf', slot: 'right' },
  ]
}

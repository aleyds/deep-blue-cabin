import * as THREE from 'three'
import { footprint, validatePlacement } from '../../core/gridSystem'
import type { GameState, Placement } from '../../core/types'
import { furnitureCatalog } from '../../data/furnitureCatalog'
import type { RoomWorld } from '../scene/roomBuilder'

export function placementPoint(item: Placement, world: RoomWorld, out: THREE.Vector3): THREE.Vector3 {
  const layer = furnitureCatalog[item.kind].layer
  const [w, d] = footprint(item.kind, item.rot)
  if (layer === 'surface') {
    const parent = item.parentId && world.get(item.parentId)
    if (parent) {
      const def = furnitureCatalog[parent.userData.kind as Placement['kind']]
      const slot = def?.slots?.find(s => s.id === item.slot)
      if (slot) return parent.localToWorld(out.set(slot.x, slot.y + .018, slot.z))
    }
  }
  if (layer === 'wall') return item.wall === 'left' ? out.set(.045, (item.z + d / 2) * .5, (item.x + w / 2) * .5) : out.set((item.x + w / 2) * .5, (item.z + d / 2) * .5, .045)
  return out.set((item.x + w / 2) * .5, .028, (item.z + d / 2) * .5)
}

export class PlacementPreview {
  private group = new THREE.Group()
  private selection = new THREE.Group()
  private fill = new THREE.MeshBasicMaterial({ color: 0x77cc9c, transparent: true, opacity: .28, depthWrite: false, side: THREE.DoubleSide })
  private edge = new THREE.LineBasicMaterial({ color: 0x61dbaa, transparent: true, opacity: .93, depthWrite: false })
  private floor = new THREE.GridHelper(6, 12, 0xe8d8b6, 0x997b53)
  private area = new THREE.PlaneGeometry(1, 1)
  private outline = new THREE.EdgesGeometry(this.area)
  private sockets = new THREE.Group()
  private dot = new THREE.RingGeometry(.062, .094, 28)
  private available = new THREE.MeshBasicMaterial({ color: 0x68edba, transparent: true, opacity: .95, depthTest: false, depthWrite: false, side: THREE.DoubleSide })
  private occupied = new THREE.MeshBasicMaterial({ color: 0xf1a0a8, transparent: true, opacity: .76, depthTest: false, depthWrite: false, side: THREE.DoubleSide })
  private point = new THREE.Vector3()
  private last = ''
  private lastLayout?: Placement[]
  private lastValid = false

  constructor(scene: THREE.Scene) {
    this.floor.position.set(3, .016, 3); this.floor.material.transparent = true; this.floor.material.opacity = .39; this.floor.material.depthWrite = false
    const mesh = new THREE.Mesh(this.area, this.fill), lines = new THREE.LineSegments(this.outline, this.edge)
    mesh.renderOrder = 3; lines.renderOrder = 4
    this.selection.add(mesh, lines); this.group.add(this.floor, this.selection, this.sockets); scene.add(this.group)
  }

  show(on: boolean): void { this.group.visible = on }

  private showSlots(game: GameState, item: Placement, world: RoomWorld): void {
    this.sockets.clear()
    if (furnitureCatalog[item.kind].layer !== 'surface') return
    for (const base of game.room) {
      const obj = world.get(base.id)
      if (!obj) continue
      for (const slot of furnitureCatalog[base.kind].slots ?? []) {
        if (!slot.accepts.includes(item.kind)) continue
        const busy = game.room.some(other => other.id !== item.id && other.parentId === base.id && other.slot === slot.id)
        const marker = new THREE.Mesh(this.dot, busy ? this.occupied : this.available)
        marker.position.set(slot.x, slot.y + .041, slot.z); obj.localToWorld(marker.position)
        marker.renderOrder = 11; marker.rotation.x = -Math.PI / 2; this.sockets.add(marker)
      }
    }
  }

  update(game: GameState, item: Placement | null, build: boolean, world: RoomWorld): void {
    this.group.visible = build
    this.selection.visible = !!item
    this.sockets.visible = !!item && furnitureCatalog[item.kind].layer === 'surface'
    if (!build || !item) return
    const key = [item.id, item.kind, item.x, item.z, item.rot, item.wall, item.parentId, item.slot, Math.round(game.character.pos.x), Math.round(game.character.pos.z)].join('|')
    if (key !== this.last || this.lastLayout !== game.room) {
      this.last = key; this.lastLayout = game.room; this.lastValid = validatePlacement(game, item).ok; this.showSlots(game,item,world)
    }
    const layer = furnitureCatalog[item.kind].layer
    if (layer === 'surface' && !item.parentId) { this.selection.visible = false; return }
    this.fill.color.setHex(this.lastValid ? 0x64d9a0 : 0xf36d70); this.edge.color.setHex(this.lastValid ? 0x3fa884 : 0xfe5958)
    this.selection.position.copy(placementPoint(item, world, this.point))
    const [w, d] = footprint(item.kind, item.rot)
    if (layer === 'wall') this.selection.rotation.set(0, item.wall === 'left' ? Math.PI / 2 : 0, 0)
    else this.selection.rotation.set(-Math.PI / 2, 0, 0)
    this.selection.scale.set(layer === 'surface' ? .37 : w * .5 - .025, layer === 'surface' ? .31 : d * .5 - .025, 1)
  }

  dispose(): void {
    this.dot.dispose(); this.available.dispose(); this.occupied.dispose()
    this.group.removeFromParent(); this.area.dispose(); this.outline.dispose(); this.fill.dispose(); this.edge.dispose(); this.floor.geometry.dispose(); this.floor.material.dispose()
  }
}

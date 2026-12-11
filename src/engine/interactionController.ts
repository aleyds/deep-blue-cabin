import * as THREE from 'three'
import type { ScenePort } from '../bridge/scenePort'
import { publishBuildAnchor } from '../bridge/scenePort'
import { footprint } from '../core/gridSystem'
import type { Placement, Rotation } from '../core/types'
import { furnitureCatalog } from '../data/furnitureCatalog'
import type { CharacterController } from './character/characterController'
import { PlacementPreview, placementPoint } from './interaction/placementPreview'
import type { RoomWorld } from './scene/roomBuilder'

type PointerPosition = { clientX: number; clientY: number }
const same = (a: Placement, b: Placement) => a.id === b.id && a.x === b.x && a.z === b.z && a.rot === b.rot && a.wall === b.wall && a.slot === b.slot && a.parentId === b.parentId

function targetId(node: THREE.Object3D): string | null {
  let id = null
  for (let o: THREE.Object3D | null = node; o; o = o.parent) {
    if (!o.visible) return null
    if (o.userData.character) id = 'character'
    else if (!id && o.userData.placementId) id = String(o.userData.placementId)
    if (o.userData.nonInteractive) return null
  }
  return id
}

export class InteractionController {
  private ray = new THREE.Raycaster()
  private uv = new THREE.Vector2()
  private position = new THREE.Vector3()
  private normal = new THREE.Vector3()
  private plane = new THREE.Plane()
  private down: { x: number; y: number; id: number; moved: boolean; picked: boolean } | null = null
  private buttons = new Set<number>()
  private preview: PlacementPreview
  private hover = new THREE.Mesh(new THREE.RingGeometry(.15, .17, 36), new THREE.MeshBasicMaterial({ color: 0xffde99, transparent: true, opacity: .85, depthWrite: false, side: THREE.DoubleSide }))
  private hoverId: string | null = null
  private abort = new AbortController()

  constructor(private canvas: HTMLCanvasElement, private getCamera: () => THREE.Camera, private world: RoomWorld, private actor: CharacterController, private port: ScenePort, scene: THREE.Scene) {
    this.preview = new PlacementPreview(scene)
    this.hover.visible = false; this.hover.rotation.x = -Math.PI / 2; this.hover.renderOrder = 4; scene.add(this.hover)
    const options = { signal: this.abort.signal }
    canvas.addEventListener('pointerdown', this.start, options); canvas.addEventListener('pointermove', this.move, options)
    canvas.addEventListener('pointerup', this.end, options); canvas.addEventListener('pointercancel', this.cancel, options)
    canvas.addEventListener('pointerleave', () => { this.hoverId = null; this.canvas.style.cursor = '' }, options)
    window.addEventListener('keydown', this.key, options)
  }

  private cast(event: PointerPosition): void {
    const bounds = this.canvas.getBoundingClientRect()
    this.uv.set((event.clientX - bounds.left) / bounds.width * 2 - 1, -(event.clientY - bounds.top) / bounds.height * 2 + 1)
    this.ray.setFromCamera(this.uv, this.getCamera())
  }

  private hit(event: PointerPosition): string | null {
    this.cast(event)
    const roots: THREE.Object3D[] = [...this.actor.hitRoots]
    for (const obj of this.world.objects.values()) if (!obj.parent?.userData.placementId) roots.push(obj)
    for (const hit of this.ray.intersectObjects(roots, true)) {
      const id = targetId(hit.object)
      if (id) return id
    }
    return null
  }

  private atPlane(x: number, y: number, z: number): THREE.Vector3 | null {
    this.plane.set(this.normal.set(x, y, z), 0)
    return this.ray.ray.intersectPlane(this.plane, new THREE.Vector3())
  }

  private propose(item: Placement, event: PointerPosition): Placement | null {
    this.cast(event)
    const layer = furnitureCatalog[item.kind].layer
    const [w, d] = footprint(item.kind, item.rot)
    if (layer === 'floor') {
      const p = this.atPlane(0, 1, 0)
      return p ? { ...item, x: Math.round(p.x * 2 - w / 2), z: Math.round(p.z * 2 - d / 2) } : null
    }
    if (layer === 'wall') {
      const left = this.atPlane(1, 0, 0), right = this.atPlane(0, 0, 1)
      const matches = [{ p: left, wall: 'left' as const }, { p: right, wall: 'right' as const }].filter(({p}) => p && p.x >= -.04 && p.z >= -.04 && p.x < 6.12 && p.z < 6.12 && p.y >= -.08 && p.y <= 3.12)
      matches.sort((a,b) => this.ray.ray.origin.distanceToSquared(a.p!) - this.ray.ray.origin.distanceToSquared(b.p!))
      const best = matches[0]
      return best ? { ...item, wall: best.wall, x: Math.round((best.wall === 'left' ? best.p!.z : best.p!.x) * 2 - w / 2), z: Math.round(best.p!.y * 2 - d / 2) } : null
    }
    const layouts = this.port.read().game.room
    let distance = Infinity, best: Placement | null = null
    for (const parent of layouts) {
      const root = this.world.get(parent.id)
      if (!root) continue
      for (const slot of furnitureCatalog[parent.kind].slots ?? []) {
        if (!slot.accepts.includes(item.kind)) continue
        this.position.set(slot.x, slot.y + .04, slot.z); root.localToWorld(this.position)
        const point = this.toClient(this.position), dist = Math.hypot(point.x - event.clientX, point.y - event.clientY)
        if (dist < Math.min(distance, 60)) { distance = dist; best = { ...item, x: 0, z: 0, parentId: parent.id, slot: slot.id } }
      }
    }
    return best
  }

  private start = (e: PointerEvent): void => {
    if (e.button !== 0) return
    this.buttons.add(e.pointerId)
    if (this.buttons.size > 1) { this.down = null; return }
    const view = this.port.read()
    this.down = { x: e.clientX, y: e.clientY, id: e.pointerId, moved: false, picked: false }
    if (!view.build) return
    this.canvas.setPointerCapture(e.pointerId)
    if (!view.selection) {
      const id = this.hit(e), item = view.game.room.find(p => p.id === id)
      if (item && furnitureCatalog[item.kind].locked) { this.port.notify('这扇窗已固定在墙上。'); return }
      if (item) { this.port.select({ ...item }); this.down.picked = true }
    }
  }

  private move = (e: PointerEvent): void => {
    if (this.buttons.size > 1) return
    const view = this.port.read()
    if (this.down && (Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y) > 5)) this.down.moved = true
    if (view.build && view.selection && this.down?.moved) {
      const proposal = this.propose(view.selection, e)
      if (proposal && !same(proposal, view.selection)) this.port.select(proposal)
      this.canvas.style.cursor = 'crosshair'; return
    }
    if (!this.down) {
      this.hoverId = this.hit(e)
      this.canvas.style.cursor = this.hoverId ? view.build ? 'grab' : 'pointer' : view.build ? 'crosshair' : 'grab'
    }
  }

  private end = (e: PointerEvent): void => {
    this.buttons.delete(e.pointerId)
    const down = this.down; this.down = null
    if (!down || down.id !== e.pointerId) return
    if (this.canvas.hasPointerCapture(e.pointerId)) this.canvas.releasePointerCapture(e.pointerId)
    const view = this.port.read()
    if (view.build) {
      if (!view.selection || (down.picked && !down.moved)) return
      const proposal = this.propose(view.selection, e)
      if (!proposal) {
        const layer = furnitureCatalog[view.selection.kind].layer
        if (layer === 'surface') this.port.select({ ...view.selection, parentId: undefined, slot: undefined })
        else if (layer === 'wall') this.port.select({ ...view.selection, wall: undefined })
        return
      }
      if (!same(view.selection, proposal)) this.port.select(proposal)
      return
    }
    if (down.moved) return
    const hit = this.hit(e)
    if (hit === 'character') this.port.dispatch({ type: 'pet' })
    else if (hit) this.port.dispatch({ type: 'interact', id: hit })
  }

  private cancel = (e: PointerEvent): void => { this.buttons.delete(e.pointerId); this.down = null }
  private key = (e: KeyboardEvent): void => {
    const { selection, build } = this.port.read()
    if (!build || !selection || e.altKey || e.ctrlKey || e.metaKey || (e.target instanceof HTMLElement && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)))) return
    if (e.key.toLowerCase() === 'r') { e.preventDefault(); this.port.select({ ...selection, rot: ((selection.rot + 1) % 4) as Rotation }) }
    if (e.key === 'Escape') this.port.select(null)
  }

  private toClient(pos: THREE.Vector3): { x: number; y: number } {
    const q = pos.clone().project(this.getCamera()), r = this.canvas.getBoundingClientRect()
    return { x: r.left + (q.x + 1) * r.width * .5, y: r.top + (1 - q.y) * r.height * .5 }
  }

  /** Read-only projection for accessibility/QA; all interactions still go through pointer events. */
  project(id: string): { x: number; y: number } | null {
    const node = id === 'character' ? this.actor.root.visible ? this.actor.root : this.actor.sleep.head : this.world.get(id)
    if (!node) return null
    const box = new THREE.Box3().setFromObject(node), center = box.getCenter(new THREE.Vector3())
    if (id === 'character') center.copy(this.actor.focus)
    const first = this.toClient(center)
    if (this.hit({ clientX: first.x, clientY: first.y }) === id) return first
    for (const y of [.6, .75, .35, .9, .14]) for (const x of [.3, .67, .15, .85]) for (const z of [.32, .72]) {
      const point = this.toClient(new THREE.Vector3(THREE.MathUtils.lerp(box.min.x, box.max.x, x), THREE.MathUtils.lerp(box.min.y, box.max.y, y), THREE.MathUtils.lerp(box.min.z, box.max.z, z)))
      if (this.hit({ clientX: point.x, clientY: point.y }) === id) return point
    }
    return first
  }

  projectWorld(x: number, y: number, z: number) { return this.toClient(new THREE.Vector3(x, y, z)) }
  projectPlacement(item: Placement) { return this.toClient(placementPoint(item, this.world, new THREE.Vector3())) }

  update(): void {
    const { game, build, selection } = this.port.read()
    this.preview.update(game, selection, build, this.world)
    if (build && selection) {
      const layer = furnitureCatalog[selection.kind].layer
      const base = placementPoint(selection, this.world, this.position)
      if (layer === 'floor') base.y += selection.kind === 'wardrobe' ? 1.3 : selection.kind === 'whale_rug' ? .08 : .63
      if (layer === 'wall') base.y += .26
      if (layer === 'surface') base.y += .22
      const pixel = this.toClient(base)
      publishBuildAnchor({ id: selection.id, x: Math.round(pixel.x), y: Math.round(pixel.y) })
    } else publishBuildAnchor(null)
    const id = this.hoverId, item = game.room.find(p => p.id === id)
    this.hover.visible = !!id && !build && (!!item || id === 'character')
    if (!this.hover.visible) return
    if (id === 'character') {
      this.hover.visible = this.actor.root.visible
      this.hover.position.copy(this.actor.root.position).y += .025; this.hover.scale.setScalar(1.54); this.hover.rotation.set(-Math.PI/2, 0, 0)
    } else if (item) {
      const layer = furnitureCatalog[item.kind].layer
      this.hover.position.copy(placementPoint(item, this.world, this.position)); this.hover.position.y += .007
      const [w, d] = footprint(item.kind, item.rot)
      this.hover.scale.set(layer === 'surface' ? 1.05 : w * 1.52, layer === 'surface' ? 1.05 : d * 1.52, 1)
      this.hover.rotation.set(layer === 'wall' ? 0 : -Math.PI/2, layer === 'wall' && item.wall === 'left' ? Math.PI/2 : 0, 0)
    }
  }

  setOverlayVisible(visible: boolean): void { this.preview.show(visible); if (!visible) this.hover.visible = false }
  dispose(): void { publishBuildAnchor(null); this.abort.abort(); this.preview.dispose(); this.hover.removeFromParent(); this.hover.geometry.dispose(); this.hover.material.dispose() }
}

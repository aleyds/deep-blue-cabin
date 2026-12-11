import * as THREE from 'three'
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js'
import type { RoomSceneHandle, ScenePort, SceneView } from '../bridge/scenePort'
import { phaseOf } from '../core/timeSystem'
import type { Placement } from '../core/types'
import { loadCharacter, loadFurnitureGLB } from './assets/modelRegistry'
import { CharacterController } from './character/characterController'
import { CameraRig } from './interaction/cameraRig'
import { InteractionController } from './interactionController'
import { RoomWorld } from './scene/roomBuilder'
import { captureRoom } from './roomThumbnail'
import { replacePlacement } from '../core/gridSystem'

interface DebugProjection {
  project(id: string): { x: number; y: number } | null
  projectWorld(x: number, y: number, z: number): { x: number; y: number }
  projectPlacement(item: Placement): { x: number; y: number }
  roomCorners(): { surface: string | null; point: number[] | null; rgba: number[] }[]
  inspect(): CharacterController['presentation'] & { mode: string; clip: string; position: number[]; standVisible: boolean; sleepVisible: boolean; sleepTriangles: number; objects: string[]; camera: number[]; cameraType: 'perspective' | 'orthographic'; cameraDistance: number; zoom: number; orbitEnabled: boolean; crystalOpacity: number; overheadVisible: boolean; heldModel: string | null; heldBone: string | null; faceMap?: string; pillowMap?: string }
}
declare global { interface Window { __cabinScene?: DebugProjection } }

export async function mountScene(container: HTMLElement, port: ScenePort): Promise<RoomSceneHandle> {
  const scene = new THREE.Scene()
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75))
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.08
  const canvas = renderer.domElement
  canvas.setAttribute('aria-label', '深蓝小屋三维互动场景'); canvas.dataset.ready = 'false'
  Object.assign(canvas.style, { display: 'block', width: '100%', height: '100%', touchAction: 'none', position: 'absolute', inset: '0' })
  container.appendChild(canvas)
  const labels = new CSS2DRenderer()
  labels.domElement.setAttribute('aria-live', 'off')
  Object.assign(labels.domElement.style, { pointerEvents: 'none', position: 'absolute', inset: '0', overflow: 'hidden' })
  container.appendChild(labels.domElement)
  const camera = new CameraRig(canvas)
  const world = new RoomWorld(scene)
  let actor: CharacterController | undefined, interaction: InteractionController | undefined
  let running = true, active = true, handle = 0, debug: DebugProjection | undefined
  const resize = (): void => {
    const width = Math.max(1, container.clientWidth), height = Math.max(1, container.clientHeight)
    renderer.setSize(width, height, false); labels.setSize(width, height); camera.resize(width, height)
  }
  resize()
  const observer = new ResizeObserver(resize); observer.observe(container)
  const dispose = (): void => {
    if (!running) return
    running = false; cancelAnimationFrame(handle); observer.disconnect()
    interaction?.dispose(); actor?.dispose(); world.dispose(); camera.dispose()
    renderer.dispose(); canvas.remove(); labels.domElement.remove()
    if (debug && window.__cabinScene === debug) delete window.__cabinScene
  }
  try {
    world.sync(port.read().game)
    const [model, quilt] = await Promise.all([loadCharacter(), loadFurnitureGLB('sleeping_quilt'), world.ready()])
    actor = new CharacterController(scene, model, quilt)
    interaction = new InteractionController(canvas, () => camera.activeCamera, world, actor, port, scene)
    const character = actor, input = interaction
    let prior = performance.now(), elapsed = 0
    let roomRevision = port.read().roomRevision
    const updateCharacter = (view: SceneView, dt: number) => {
      if (roomRevision !== view.roomRevision) {
        roomRevision = view.roomRevision
        character.resetPresentation()
        character.effects.reset(elapsed)
      }
      character.update(dt, elapsed, view, world)
    }
    let previousRoom: Placement[] | undefined, previousDraft: Placement | null = null, draftRoom: Placement[] = []
    const stage = (view: SceneView) => {
      if (!view.build || !view.selection) return view.game
      if (previousRoom !== view.game.room || previousDraft !== view.selection) {
        previousRoom = view.game.room; previousDraft = view.selection
        draftRoom = replacePlacement(previousRoom, previousDraft)
      }
      return { ...view.game, room: draftRoom }
    }
    if (import.meta.env.DEV) {
      const mesh = character.root.getObjectByProperty('isSkinnedMesh', true) as THREE.SkinnedMesh
      const pillow = character.sleep.head.getObjectByProperty('isMesh', true) as THREE.Mesh
      const hand = character.root.getObjectByName('HeldSnack')
      debug = {
        project: id => input.project(id), projectWorld: (x, y, z) => input.projectWorld(x, y, z), projectPlacement: item => input.projectPlacement(item),
        roomCorners() {
          // Sample the same rendered frame before the browser clears its WebGL drawing buffer.
          const activeCamera = camera.activeCamera
          renderer.render(scene, activeCamera)
          const gl = renderer.getContext(), width = gl.drawingBufferWidth, height = gl.drawingBufferHeight
          const ray = new THREE.Raycaster()
          const roots = scene.children.filter(o => o.name === 'CutawayCabin' || o.name === 'CabinContents')
          return [[0, height-1], [width-1, height-1], [0, 0], [width-1, 0]].map(([x, y]) => {
            const rgba = new Uint8Array(4)
            gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, rgba)
            ray.setFromCamera(new THREE.Vector2((x + .5) * 2 / width - 1, (y + .5) * 2 / height - 1), activeCamera)
            const hit = ray.intersectObjects(roots, true).find(({object}) => {
              if (object.name === 'DioramaGroundShadow') return false
              for (let node: THREE.Object3D | null = object; node; node = node.parent) if (!node.visible) return false
              return true
            })
            let surface = null
            for (let node: THREE.Object3D | null = hit?.object ?? null; node; node = node.parent) {
              if (node.userData.placementId || node.name === 'CutawayCabin') { surface = String(node.userData.placementId ?? node.name); break }
            }
            return { surface, point: hit?.point.toArray() ?? null, rgba: Array.from(rgba) }
          })
        },
        inspect() {
          let sleepTriangles = 0
          character.sleep.head.traverse(o => { if (o instanceof THREE.Mesh) sleepTriangles += (o.geometry.index?.count ?? 0) / 3 })
          return {
            ...character.presentation, mode: port.read().game.character.mode, clip: character.clip,
            position: character.root.position.toArray(), standVisible: character.root.visible, sleepVisible: character.sleep.visible, sleepTriangles,
            objects: [...world.objects.keys()], camera: camera.activeCamera.position.toArray(),
            cameraType: camera.isFollowActive ? 'perspective' : 'orthographic', cameraDistance: Number(camera.followDistance.toFixed(3)),
            zoom: camera.isFollowActive ? camera.followCamera.zoom : camera.camera.zoom,
            orbitEnabled: camera.isFollowActive ? camera.followControls.enabled : camera.controls.enabled,
            crystalOpacity: character.effects.crystalOpacity, overheadVisible: character.effects.group.visible,
            heldModel: hand?.visible ? hand.children.find(child => child.visible)?.name ?? null : null,
            heldBone: hand?.parent?.name ?? null, faceMap: (mesh.material as THREE.MeshStandardMaterial).map?.name,
            pillowMap: (pillow.material as THREE.MeshStandardMaterial).map?.name,
          }
        },
      }
      window.__cabinScene = debug
    }
    const render = (stamp: number): void => {
      if (!running || !active) return
      const dt = THREE.MathUtils.clamp((stamp - prior) / 1000, 0, .55)
      prior = stamp; elapsed += dt
      const view = port.read(), game = view.game, phase = phaseOf(game)
      world.update(dt, elapsed, phase, stage(view)); updateCharacter(view, dt)
      // Keep the orthographic shot through the story overlay's exit animation.
      const cameraMode = view.story?.closing && view.camera === 'follow' ? 'wide' : view.camera
      camera.update(dt, character.focus, cameraMode, view.build, Boolean(view.story && !view.story.closing), character.root.rotation.y)
      if (view.story) input.setOverlayVisible(false)
      else input.update()
      if (camera.isFollowActive) {
        const { width, height } = labels.getSize()
        character.effects.frameFollowBubble(camera.activeCamera, width, height)
      }
      renderer.render(scene, camera.activeCamera); labels.render(scene, camera.activeCamera)
      if (canvas.dataset.state !== game.character.mode) canvas.dataset.state = game.character.mode
      if (canvas.dataset.phase !== phase) canvas.dataset.phase = phase
      const mode = view.story ? 'story' : view.build ? 'build' : view.camera
      if (canvas.dataset.mode !== mode) canvas.dataset.mode = mode
      if (canvas.dataset.animation !== character.clip) canvas.dataset.animation = character.clip
      handle = requestAnimationFrame(render)
    }
    render(performance.now()); canvas.dataset.ready = 'true'; port.ready()
    const setActive = (enabled: boolean): void => {
      if (!running || enabled === active) return
      active = enabled; canvas.dataset.active = String(enabled)
      if (!enabled) { cancelAnimationFrame(handle); camera.finishStoryFraming(); return }
      resize(); prior = performance.now(); render(prior)
    }
    canvas.dataset.active = 'true'
    return {
      dispose, setActive,
      enterRoom() { if (!running) return; camera.enterRoom(); setActive(true) },
      setFollowPreset(preset) { if (running) camera.setFollowPreset(preset) },
      nudgeFollowZoom(direction) { if (running) camera.nudgeFollowDistance(direction === 'in' ? .78 : 1.28) },
      faceCharacterFront() { if (running) camera.faceCharacterFront(character.focus, character.root.rotation.y) },
      captureThumbnail() {
        if (!running) return undefined
        const view = port.read(), game = view.game, phase = phaseOf(game)
        try {
          world.update(0, elapsed, phase, game); updateCharacter(view, 0); input.setOverlayVisible(false)
          return captureRoom(renderer, scene, phase)
        } finally {
          world.update(0, elapsed, phase, stage(view)); input.update()
          if (active) renderer.render(scene, camera.activeCamera)
        }
      },
    }
  } catch (error) { dispose(); throw error }
}

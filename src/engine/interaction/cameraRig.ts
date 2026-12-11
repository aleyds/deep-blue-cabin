import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { clampFollowCameraPosition, clampFollowDistance, computeFollowEntryPosition, FOLLOW_DISTANCE } from './followCameraMath'

type CameraMode = 'wide' | 'close' | 'follow'
type FollowPreset = 'closeup' | 'medium' | 'room'

class FollowOrbitControls extends OrbitControls {
  private readonly orbitPosition: THREE.Vector3

  constructor(camera: THREE.PerspectiveCamera, canvas: HTMLCanvasElement, orbitPosition: THREE.Vector3) {
    super(camera, canvas)
    this.orbitPosition = orbitPosition
  }

  override update(dt?: number | null): boolean {
    // OrbitControls also calls update during construction and on every drag or wheel event.
    if (!this.orbitPosition) return super.update(dt)
    this.object.position.copy(this.orbitPosition)
    const changed = super.update(dt)
    // Keep the requested orbit intact when the visible camera is pulled in by a wall.
    this.orbitPosition.copy(this.object.position)
    this.object.position.copy(clampFollowCameraPosition(this.orbitPosition, this.target))
    this.object.lookAt(this.target)
    this.object.updateMatrixWorld()
    return changed
  }
}

export class CameraRig {
  readonly camera = new THREE.OrthographicCamera(-5, 5, 4, -4, .08, 65)
  readonly controls: OrbitControls
  readonly followCamera = new THREE.PerspectiveCamera(42, 16 / 9, .06, 48)
  readonly followControls: OrbitControls
  private center = new THREE.Vector3(3, 1.35, 3)
  private destination = new THREE.Vector3()
  private wideSpherical = new THREE.Spherical(12, THREE.MathUtils.degToRad(54.736), Math.PI * .25)
  private closeSpherical = new THREE.Spherical(12, THREE.MathUtils.degToRad(64), Math.PI * .16)
  private spherical = new THREE.Spherical()
  private offset = new THREE.Vector3()
  private close = false
  private transition = 0
  private viewHeight = 8
  private wideZoom = 1
  private entry = 0
  private readonly storyTarget = new THREE.Vector3(2.55, 1.05, 2.65)
  private readonly storyOrbit = new THREE.Spherical(12, THREE.MathUtils.degToRad(62), Math.PI * .23)
  private readonly playerOrbit = new THREE.Spherical()
  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  private playerZoom = 1
  private framingStory = false
  private storyProgress = 0
  private readonly followOrbitPosition = new THREE.Vector3()
  private readonly followOffset = new THREE.Vector3()
  private readonly followOrbit = new THREE.Spherical()
  private followInitialized = false
  private followDistanceTarget?: number
  private followFrontTarget?: THREE.Spherical

  constructor(canvas: HTMLCanvasElement) {
    this.camera.position.copy(this.center).add(this.offset.setFromSpherical(this.wideSpherical))
    this.controls = new OrbitControls(this.camera, canvas)
    this.controls.target.copy(this.center)
    this.controls.enableDamping = true; this.controls.dampingFactor = .10
    this.controls.enablePan = false; this.controls.rotateSpeed = .57; this.controls.zoomSpeed = .64
    this.controls.minAzimuthAngle = THREE.MathUtils.degToRad(20); this.controls.maxAzimuthAngle = THREE.MathUtils.degToRad(70)
    this.controls.minPolarAngle = THREE.MathUtils.degToRad(45); this.controls.maxPolarAngle = THREE.MathUtils.degToRad(65)
    this.controls.minZoom = .85; this.controls.maxZoom = 1.65
    this.controls.update()

    this.followControls = new FollowOrbitControls(this.followCamera, canvas, this.followOrbitPosition)
    this.followControls.enabled = false
    this.followControls.enableDamping = true; this.followControls.dampingFactor = .09
    this.followControls.enablePan = false; this.followControls.rotateSpeed = .68; this.followControls.zoomSpeed = .85
    this.followControls.minDistance = FOLLOW_DISTANCE.min; this.followControls.maxDistance = FOLLOW_DISTANCE.max
    this.followControls.minPolarAngle = THREE.MathUtils.degToRad(30); this.followControls.maxPolarAngle = THREE.MathUtils.degToRad(86)
    this.followControls.addEventListener('start', this.cancelFollowTransition)
  }

  get activeCamera(): THREE.Camera { return this.isFollowActive ? this.followCamera : this.camera }
  get isFollowActive(): boolean { return this.followControls.enabled }
  get followDistance(): number { return this.followCamera.position.distanceTo(this.followControls.target) }

  resize(width: number, height: number): void {
    const aspect = width / height
    this.viewHeight = Math.max(8.65, 9.32 / aspect)
    this.camera.top = this.viewHeight * .5; this.camera.bottom = -this.camera.top
    this.camera.right = this.camera.top * aspect; this.camera.left = -this.camera.right
    this.camera.updateProjectionMatrix()
    this.followCamera.aspect = aspect
    this.followCamera.updateProjectionMatrix()
  }

  enterRoom(): void {
    this.followInitialized = false
    this.followControls.enabled = false
    this.framingStory = false; this.storyProgress = 0
    this.close = false; this.transition = 0; this.entry = .70; this.wideZoom = 1
    this.controls.target.copy(this.center)
    this.camera.position.copy(this.center).add(this.offset.setFromSpherical(this.wideSpherical))
    this.camera.zoom = 1.12; this.camera.updateProjectionMatrix(); this.controls.update()
  }

  /** OrbitControls keeps its player's target throughout the temporary shot. */
  private frameStory(dt: number, entering: boolean): boolean {
    if (!this.framingStory) {
      if (!entering) return false
      this.framingStory = true
      this.playerOrbit.setFromVector3(this.offset.subVectors(this.camera.position, this.controls.target))
      this.playerZoom = this.camera.zoom
      dt = 0
    }
    this.controls.enabled = false
    this.storyProgress = this.reducedMotion.matches ? Number(entering)
      : THREE.MathUtils.clamp(this.storyProgress + (entering ? dt / .58 : -dt / .26), 0, 1)
    const blend = THREE.MathUtils.smootherstep(this.storyProgress, 0, 1)
    // The 6m cutaway tapers at its corners. Cap both axes, including on ultrawide screens.
    const zoom = Math.max(2.25, this.viewHeight / 3.55, (this.camera.right - this.camera.left) / 5.60)
    this.destination.lerpVectors(this.controls.target, this.storyTarget, blend)
    this.spherical.set(
      THREE.MathUtils.lerp(this.playerOrbit.radius, this.storyOrbit.radius, blend),
      THREE.MathUtils.lerp(this.playerOrbit.phi, this.storyOrbit.phi, blend),
      THREE.MathUtils.lerp(this.playerOrbit.theta, this.storyOrbit.theta, blend),
    )
    this.camera.position.copy(this.destination).add(this.offset.setFromSpherical(this.spherical))
    this.camera.lookAt(this.destination)
    this.camera.zoom = THREE.MathUtils.lerp(this.playerZoom, zoom, blend)
    this.camera.updateProjectionMatrix()
    if (!entering && this.storyProgress === 0) this.framingStory = false
    return this.framingStory
  }

  finishStoryFraming(): void { this.frameStory(.26, false) }

  setFollowPreset(preset: FollowPreset): void {
    if (this.isFollowActive) this.followDistanceTarget = FOLLOW_DISTANCE[preset]
  }

  nudgeFollowDistance(factor: number): void {
    if (!this.isFollowActive) return
    const distance = this.followDistanceTarget ?? this.followOrbitPosition.distanceTo(this.followControls.target)
    this.followDistanceTarget = clampFollowDistance(distance * factor)
  }

  faceCharacterFront(follow: THREE.Vector3, facing: number): void {
    if (!this.isFollowActive) return
    const distance = this.followDistanceTarget ?? this.followOrbitPosition.distanceTo(this.followControls.target)
    this.followFrontTarget = this.characterFrontOrbit(follow, facing, distance)
  }

  private readonly cancelFollowTransition = (): void => {
    this.followDistanceTarget = undefined
    this.followFrontTarget = undefined
  }

  private characterFrontOrbit(follow: THREE.Vector3, facing: number, distance: number): THREE.Spherical {
    const position = computeFollowEntryPosition(follow, facing, distance)
    const orbit = new THREE.Spherical().setFromVector3(this.followOffset.copy(position).sub(follow))
    orbit.phi = THREE.MathUtils.clamp(orbit.phi, this.followControls.minPolarAngle, this.followControls.maxPolarAngle)
    return orbit
  }

  private enterFollow(follow: THREE.Vector3, facing: number): void {
    const orbit = this.characterFrontOrbit(follow, facing, FOLLOW_DISTANCE.medium)
    orbit.radius = FOLLOW_DISTANCE.room
    this.followControls.target.copy(follow)
    this.followOrbitPosition.copy(follow).add(this.followOffset.setFromSpherical(orbit))
    this.followFrontTarget = undefined
    this.followDistanceTarget = FOLLOW_DISTANCE.medium
    this.followInitialized = true
  }

  private updateFollow(dt: number, follow: THREE.Vector3): void {
    const controls = this.followControls
    const smoothing = this.reducedMotion.matches ? 1 : 1 - Math.exp(-dt * 9)
    this.followOffset.subVectors(follow, controls.target).multiplyScalar(smoothing)
    controls.target.add(this.followOffset)
    this.followOrbitPosition.add(this.followOffset)

    const distance = this.followDistanceTarget
    const front = this.followFrontTarget
    if (distance !== undefined || front) {
      const orbit = this.followOrbit.setFromVector3(this.followOffset.subVectors(this.followOrbitPosition, controls.target))
      if (distance !== undefined) {
        orbit.radius = THREE.MathUtils.lerp(orbit.radius, distance, smoothing)
        if (Math.abs(orbit.radius - distance) < .001) {
          orbit.radius = distance
          this.followDistanceTarget = undefined
        }
      }
      if (front) {
        const thetaDelta = front.theta - orbit.theta
        const turn = Math.atan2(Math.sin(thetaDelta), Math.cos(thetaDelta))
        const settled = Math.hypot(turn, front.phi - orbit.phi) < .0001
        orbit.theta += turn * (settled ? 1 : smoothing)
        orbit.phi = settled ? front.phi : THREE.MathUtils.lerp(orbit.phi, front.phi, smoothing)
        if (settled) this.followFrontTarget = undefined
      }
      this.followOrbitPosition.copy(controls.target).add(this.followOffset.setFromSpherical(orbit))
    }
    controls.update()
  }

  update(dt: number, follow: THREE.Vector3, mode: CameraMode, build: boolean, story: boolean, characterFacing = 0): void {
    if (mode !== 'follow') this.followInitialized = false
    if (mode !== 'follow' || build || story) this.followControls.enabled = false
    if (this.frameStory(dt, story)) return
    if (mode === 'follow' && !build) {
      this.controls.enabled = false
      if (!this.followInitialized) this.enterFollow(follow, characterFacing)
      this.followControls.enabled = true
      this.updateFollow(dt, follow)
      return
    }
    const close = mode === 'close' && !build
    if (this.entry > 0) {
      if (close || build) this.entry = 0
      else {
        this.entry = Math.max(0, this.entry - dt)
        this.camera.zoom = 1 + .12 * (this.entry / .70) ** 2
        this.camera.updateProjectionMatrix(); this.controls.enabled = false; this.controls.update(); return
      }
    }
    if (build && (this.close || this.transition > 0)) {
      this.close = false; this.transition = 0
      this.controls.target.copy(this.center); this.camera.position.copy(this.center).add(this.offset.setFromSpherical(this.wideSpherical))
      this.camera.zoom = this.wideZoom; this.camera.updateProjectionMatrix()
    }
    if (close !== this.close) {
      if (close) {
        this.wideZoom = this.camera.zoom
        this.wideSpherical.setFromVector3(this.offset.subVectors(this.camera.position, this.controls.target))
        this.closeSpherical.theta = this.wideSpherical.theta
      }
      this.close = close; this.transition = 1.0
    }
    this.controls.enabled = !build && this.transition <= 0
    this.controls.maxPolarAngle = THREE.MathUtils.degToRad(close ? 80 : 65)
    this.controls.maxZoom = close ? this.viewHeight / 1.05 : Math.max(1.65, this.transition > 0 ? this.camera.zoom : 1.65)
    this.controls.minZoom = close ? Math.min(1, this.viewHeight / 4.8) : .85
    const smoothing = 1 - Math.exp(-dt * 5.8)
    if (this.transition > 0 || close) {
      this.destination.copy(close ? follow : this.center)
      this.offset.subVectors(this.camera.position, this.controls.target)
      this.controls.target.lerp(this.destination, smoothing)
      if (this.transition > 0) {
        const end = close ? this.closeSpherical : this.wideSpherical
        this.spherical.setFromVector3(this.offset)
        this.spherical.theta = THREE.MathUtils.lerp(this.spherical.theta, end.theta, smoothing)
        this.spherical.phi = THREE.MathUtils.lerp(this.spherical.phi, end.phi, smoothing)
        this.offset.setFromSpherical(this.spherical)
        this.camera.zoom = THREE.MathUtils.lerp(this.camera.zoom, close ? this.viewHeight / 3.25 : this.wideZoom, smoothing)
        this.camera.updateProjectionMatrix(); this.transition = Math.max(0, this.transition - dt)
      }
      this.camera.position.copy(this.controls.target).add(this.offset)
    }
    this.controls.update()
  }

  dispose(): void {
    this.controls.dispose()
    this.followControls.removeEventListener('start', this.cancelFollowTransition)
    this.followControls.dispose()
  }
}

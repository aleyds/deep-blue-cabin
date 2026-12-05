import * as THREE from 'three'
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js'
import type { SceneView } from '../../bridge/scenePort'
import type { RoomWorld } from '../scene/roomBuilder'
import { CharacterEffects } from './characterEffects'
import { SleepingPose } from './sleepingPose'
import { FaceExpressions } from './faceExpressions'
import { PoseTimeline, type Presentation } from './poseTimeline'
import { StandingPose } from './standingPose'

export class CharacterController {
  readonly root: THREE.Group
  readonly sleep: SleepingPose
  readonly effects = new CharacterEffects()
  readonly focus = new THREE.Vector3()
  readonly hitRoots: THREE.Object3D[]
  private mixer: THREE.AnimationMixer
  private clips = new Map<string, THREE.AnimationAction>()
  private current?: THREE.AnimationAction
  private target = new THREE.Vector3()
  private anchor = new THREE.Vector3()
  private motionTime = 0
  private positioned = false
  private faces: FaceExpressions
  private pose: StandingPose
  private timeline = new PoseTimeline()

  constructor(scene: THREE.Scene, gltf: GLTF, covers: THREE.Group) {
    this.root = gltf.scene
    this.root.userData.character = true
    this.root.traverse(o => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true } })
    this.mixer = new THREE.AnimationMixer(this.root)
    for (const clip of gltf.animations) this.clips.set(clip.name, this.mixer.clipAction(clip))
    this.sleep = new SleepingPose(this.root, covers)
    this.faces = new FaceExpressions(this.root, this.sleep.head)
    this.pose = new StandingPose(this.root)
    this.hitRoots = [this.root, this.sleep.head, this.effects.group]
    scene.add(this.root, this.effects.group)
  }

  update(dt: number, elapsed: number, view: SceneView, world: RoomWorld): void {
    const game = view.game, actor = game.character
    const modelDt = dt * game.prefs.speed
    const gestureDt = game.prefs.speed === 0 ? 0 : dt
    this.motionTime += modelDt
    this.timeline.update(gestureDt, game, view.presentationEvent, dt)
    this.pose.restore()
    const sleeping = actor.mode === 'Sleeping'
    const sitting = actor.mode === 'Working' || actor.mode === 'Focusing'
    const target = actor.targetId ? world.get(actor.targetId) : undefined
    const moving = actor.mode === 'Roaming' && actor.path.length > 0
    const actionName = sitting ? 'Sit' : actor.mode === 'Petting' ? 'Wave' : moving ? 'Walk' : 'Idle'
    const action = this.clips.get(actionName)
    if (action && action !== this.current) {
      action.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).play()
      if (this.current) this.current.crossFadeTo(action, .22, false)
      this.current = action
    }
    this.mixer.update(modelDt)
    this.target.set((actor.pos.x + .5) * .5, 0, (actor.pos.z + .5) * .5)
    this.sleep.setBed(sleeping ? target : undefined, this.target)
    this.sleep.update(this.motionTime, this.timeline.dreamAge, !view.story)
    this.root.visible = !view.story && (!sleeping || !target)
    const facing = actor.facing
    if (sitting && target) {
      // The Sit clip's hips are 0.30m above its origin; the cushion top is 0.341m.
      this.target.set(0, .125, .045); target.localToWorld(this.target)
    }
    const blend = this.positioned ? 1 - Math.exp(-dt * (sitting ? 12 : 19)) : 1
    this.root.position.lerp(this.target, blend)
    this.root.rotation.y += Math.atan2(Math.sin(facing - this.root.rotation.y), Math.cos(facing - this.root.rotation.y)) * (this.positioned ? 1 - Math.exp(-dt * 12) : 1)
    this.positioned = true
    this.faces.setStanding(this.timeline.state.expression)
    this.faces.setSleeping(this.timeline.state.sleepExpression)
    this.pose.update(this.timeline, this.motionTime)
    if (sleeping && target) {
      this.sleep.head.getWorldPosition(this.focus)
      this.anchor.copy(this.focus).addScaledVector(THREE.Object3D.DEFAULT_UP, .25)
    } else {
      this.focus.copy(this.root.position).y += .70
      this.anchor.copy(this.root.position).y += 1.43
    }
    this.effects.update(game, this.anchor, view.bubble, view.thinking, dt, elapsed, view.build || Boolean(view.story), view.presentationEvent)
  }

  get clip(): string { return this.current?.getClip().name ?? '' }
  get presentation(): Readonly<Presentation> { return this.timeline.state }
  resetPresentation(): void {
    this.pose.restore()
    this.pose.held.show(null)
    this.sleep.setBed(undefined)
    this.mixer.stopAllAction(); this.current=undefined
    this.motionTime=0; this.positioned=false
    this.timeline=new PoseTimeline()
  }

  dispose(): void {
    this.mixer.stopAllAction(); this.mixer.uncacheRoot(this.root)
    this.pose.dispose(); this.faces.dispose(); this.sleep.dispose(); this.effects.dispose(); this.root.removeFromParent()
  }
}

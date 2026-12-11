import { MultiPendulumChain } from './bezierWarp'
import type { Live2DParams, PhysicsOutputs, PhysicsTuningConfig } from './types'
import { createDefaultPhysicsTuning } from './types'

/**
 * 11 coupled Physics3 pendulum chains + 2D under-damped bust spring,
 * driven by true angular velocities (vx, vy, vz, vbx, vby, vbz, vgx, vgy, vEyeOpen)
 * on a 1/60s fixed-timestep accumulator for refresh-rate invariance across 30-165Hz.
 */
export class DafeiyuPhysicsRig {
  private readonly hairFront = new MultiPendulumChain([
    { length: 0.8, reaction: 0.95, damping: 6.4, stiffness: 52, scale: 1.0, maxAngle: 1.2 },
  ])

  private readonly hairSide = new MultiPendulumChain([
    { length: 0.95, reaction: 1.0, damping: 5.5, stiffness: 46, scale: 0.85, maxAngle: 1.2 },
    { length: 1.25, reaction: 1.15, damping: 4.4, stiffness: 36, scale: 1.15, maxAngle: 1.3 },
  ])

  private readonly hairBack = new MultiPendulumChain([
    { length: 1.15, reaction: 0.92, damping: 5.0, stiffness: 38, scale: 0.85, maxAngle: 1.2 },
    { length: 1.45, reaction: 1.1, damping: 4.0, stiffness: 30, scale: 1.15, maxAngle: 1.3 },
  ])

  private readonly ahoge = new MultiPendulumChain([
    { length: 0.65, reaction: 1.45, damping: 3.6, stiffness: 68, scale: 1.15, maxAngle: 1.35 },
  ])

  private readonly whaleEar = new MultiPendulumChain([
    { length: 0.6, reaction: 1.25, damping: 5.4, stiffness: 88, scale: 1.0, maxAngle: 1.1 },
  ])

  private readonly eyeJellyX = new MultiPendulumChain([
    { length: 0.55, reaction: 1.35, damping: 4.2, stiffness: 95, scale: 1.0, maxAngle: 1.0 },
  ])

  private readonly eyeJellyY = new MultiPendulumChain([
    { length: 0.55, reaction: 1.45, damping: 4.0, stiffness: 98, scale: 1.0, maxAngle: 1.0 },
  ])

  private readonly lashWiggle = new MultiPendulumChain([
    { length: 0.45, reaction: 1.5, damping: 5.8, stiffness: 120, scale: 1.0, maxAngle: 0.9 },
  ])

  private readonly skirt = new MultiPendulumChain([
    { length: 1.45, reaction: 0.95, damping: 4.3, stiffness: 32, scale: 1.05, maxAngle: 1.2 },
  ])

  private readonly ribbon = new MultiPendulumChain([
    { length: 1.1, reaction: 1.15, damping: 3.8, stiffness: 34, scale: 0.85, maxAngle: 1.2 },
    { length: 1.4, reaction: 1.35, damping: 3.1, stiffness: 26, scale: 1.2, maxAngle: 1.3 },
  ])

  private readonly whaleTail = new MultiPendulumChain([
    { length: 1.05, reaction: 0.9, damping: 3.4, stiffness: 28, scale: 0.85, maxAngle: 1.25 },
    { length: 1.35, reaction: 1.15, damping: 2.8, stiffness: 22, scale: 1.05, maxAngle: 1.25 },
    { length: 1.65, reaction: 1.35, damping: 2.3, stiffness: 17, scale: 1.2, maxAngle: 1.25 },
  ])

  private readonly accessory = new MultiPendulumChain([
    { length: 1.0, reaction: 0.9, damping: 4.4, stiffness: 44, scale: 0.9, maxAngle: 0.95 },
  ])

  // Under-damped 2D bust spring
  private bustX = 0
  private bustVX = 0
  private bustY = 0
  private bustVY = 0

  private initialized = false
  private fixedInitialized = false
  private prevFixedAngleX = 0
  private prevFixedAngleY = 0
  private prevFixedAngleZ = 0
  private prevFixedBodyX = 0
  private prevFixedBodyY = 0
  private prevFixedBodyZ = 0
  private prevFixedGazeX = 0
  private prevFixedGazeY = 0
  private prevFixedEyeOpen = 1
  private prevFixedBreath = 0.5

  private breezePhase1 = 0
  private breezePhase2 = 0.8
  private tailPhase = 0
  private earPhase = 0.4
  private accumulator = 0
  private prevParams: Live2DParams | null = null
  private prevOutput: PhysicsOutputs = DafeiyuPhysicsRig.zeroOutputs()
  private currOutput: PhysicsOutputs = DafeiyuPhysicsRig.zeroOutputs()
  private readonly scratch2 = new Float32Array(4)

  private static readonly FIXED_DT = 1 / 60
  private static readonly TWO_PI = Math.PI * 2
  private static readonly DEFAULT_TUNING = createDefaultPhysicsTuning()

  private static zeroOutputs(): PhysicsOutputs {
    return {
      hairFront: 0,
      hairSideMid: 0,
      hairSideTip: 0,
      hairBackMid: 0,
      hairBackTip: 0,
      ahoge: 0,
      whaleEar: 0,
      whaleTail: 0,
      skirtSway: 0,
      ribbonSway: 0,
      eyeJellyX: 0,
      eyeJellyY: 0,
      lashWiggle: 0,
      accessorySway: 0,
      bustX: 0,
      bustY: 0,
    }
  }

  private static lerpParams(a: Live2DParams, b: Live2DParams, t: number): Live2DParams {
    if (t <= 0) return a
    if (t >= 1) return b
    const mix = (x: number, y: number) => x + (y - x) * t
    return {
      angleX: mix(a.angleX, b.angleX),
      angleY: mix(a.angleY, b.angleY),
      angleZ: mix(a.angleZ, b.angleZ),
      bodyAngleX: mix(a.bodyAngleX, b.bodyAngleX),
      bodyAngleY: mix(a.bodyAngleY, b.bodyAngleY),
      bodyAngleZ: mix(a.bodyAngleZ, b.bodyAngleZ),
      armL: mix(a.armL, b.armL),
      armR: mix(a.armR, b.armR),
      eyeBallX: mix(a.eyeBallX, b.eyeBallX),
      eyeBallY: mix(a.eyeBallY, b.eyeBallY),
      eyeLOpen: mix(a.eyeLOpen, b.eyeLOpen),
      eyeROpen: mix(a.eyeROpen, b.eyeROpen),
      eyeLSmile: mix(a.eyeLSmile, b.eyeLSmile),
      eyeRSmile: mix(a.eyeRSmile, b.eyeRSmile),
      eyeStarry: mix(a.eyeStarry, b.eyeStarry),
      tear: mix(a.tear, b.tear),
      browLY: mix(a.browLY, b.browLY),
      browRY: mix(a.browRY, b.browRY),
      browLAngle: mix(a.browLAngle, b.browLAngle),
      browRAngle: mix(a.browRAngle, b.browRAngle),
      browLForm: mix(a.browLForm, b.browLForm),
      browRForm: mix(a.browRForm, b.browRForm),
      mouthOpenY: mix(a.mouthOpenY, b.mouthOpenY),
      mouthForm: mix(a.mouthForm, b.mouthForm),
      mouthFunnel: mix(a.mouthFunnel, b.mouthFunnel),
      mouthPucker: mix(a.mouthPucker, b.mouthPucker),
      mouthX: mix(a.mouthX, b.mouthX),
      sleepyMouth: mix(a.sleepyMouth, b.sleepyMouth),
      shyMouth: mix(a.shyMouth, b.shyMouth),
      cheekPuff: mix(a.cheekPuff, b.cheekPuff),
      blush: mix(a.blush, b.blush),
      breath: mix(a.breath, b.breath),
      joy: mix(a.joy, b.joy),
      syllablePop: mix(a.syllablePop, b.syllablePop),
      poseOffsetX: mix(a.poseOffsetX, b.poseOffsetX),
      poseOffsetY: mix(a.poseOffsetY, b.poseOffsetY),
    }
  }

  reset(): void {
    this.hairFront.reset()
    this.hairSide.reset()
    this.hairBack.reset()
    this.ahoge.reset()
    this.whaleEar.reset()
    this.eyeJellyX.reset()
    this.eyeJellyY.reset()
    this.lashWiggle.reset()
    this.skirt.reset()
    this.ribbon.reset()
    this.whaleTail.reset()
    this.accessory.reset()
    this.bustX = 0
    this.bustVX = 0
    this.bustY = 0
    this.bustVY = 0
    this.initialized = false
    this.fixedInitialized = false
    this.breezePhase1 = 0
    this.breezePhase2 = 0.8
    this.tailPhase = 0
    this.earPhase = 0.4
    this.accumulator = 0
    this.prevParams = null
    this.prevOutput = DafeiyuPhysicsRig.zeroOutputs()
    this.currOutput = DafeiyuPhysicsRig.zeroOutputs()
  }

  private stepFixed(dt: number, params: Live2DParams, tuning: PhysicsTuningConfig): PhysicsOutputs {
    if (!tuning.enabled) {
      this.bustX = this.bustVX = this.bustY = this.bustVY = 0
      return DafeiyuPhysicsRig.zeroOutputs()
    }

    const avgEyeOpen = 0.5 * (params.eyeLOpen + params.eyeROpen)
    if (!this.fixedInitialized) {
      this.fixedInitialized = true
      this.prevFixedAngleX = params.angleX
      this.prevFixedAngleY = params.angleY
      this.prevFixedAngleZ = params.angleZ
      this.prevFixedBodyX = params.bodyAngleX
      this.prevFixedBodyY = params.bodyAngleY
      this.prevFixedBodyZ = params.bodyAngleZ
      this.prevFixedGazeX = params.eyeBallX
      this.prevFixedGazeY = params.eyeBallY
      this.prevFixedEyeOpen = avgEyeOpen
      this.prevFixedBreath = params.breath
    }

    // Angular & linear velocities for authentic inertial swing impulses
    const vx = (params.angleX - this.prevFixedAngleX) / dt
    const vy = (params.angleY - this.prevFixedAngleY) / dt
    const vz = (params.angleZ - this.prevFixedAngleZ) / dt
    const vbx = (params.bodyAngleX - this.prevFixedBodyX) / dt
    const vby = (params.bodyAngleY - this.prevFixedBodyY) / dt
    const vbz = (params.bodyAngleZ - this.prevFixedBodyZ) / dt
    const vgx = (params.eyeBallX - this.prevFixedGazeX) / dt
    const vgy = (params.eyeBallY - this.prevFixedGazeY) / dt
    const vEyeOpen = (avgEyeOpen - this.prevFixedEyeOpen) / dt
    const vBreath = (params.breath - this.prevFixedBreath) / dt

    this.prevFixedAngleX = params.angleX
    this.prevFixedAngleY = params.angleY
    this.prevFixedAngleZ = params.angleZ
    this.prevFixedBodyX = params.bodyAngleX
    this.prevFixedBodyY = params.bodyAngleY
    this.prevFixedBodyZ = params.bodyAngleZ
    this.prevFixedGazeX = params.eyeBallX
    this.prevFixedGazeY = params.eyeBallY
    this.prevFixedEyeOpen = avgEyeOpen
    this.prevFixedBreath = params.breath

    // Continuous phase accumulators (FM phase continuous across joy/emotion transitions)
    const joyFreq = 1.35 + params.joy * 0.85
    const earFreq = 1.65 + params.joy * 0.75
    this.breezePhase1 = (this.breezePhase1 + dt * 1.45) % DafeiyuPhysicsRig.TWO_PI
    this.breezePhase2 = (this.breezePhase2 + dt * 2.7) % DafeiyuPhysicsRig.TWO_PI
    this.tailPhase = (this.tailPhase + dt * joyFreq) % DafeiyuPhysicsRig.TWO_PI
    this.earPhase = (this.earPhase + dt * earFreq) % DafeiyuPhysicsRig.TWO_PI

    // Subtle studio breeze (calm at rest; inertial impulse bursts on flick/head turn)
    const breeze1 = Math.sin(this.breezePhase1) * 0.042 + Math.sin(this.breezePhase2) * 0.014
    const breeze2 = Math.sin(this.breezePhase1 * 0.82 + 0.8) * 0.05

    const kMult = tuning.hairStiffness
    const dMult = tuning.hairDamping
    const clothMult = tuning.skirtIntensity
    const jellyMult = tuning.eyeJellyIntensity
    const earMult = tuning.earBounce

    const headGravityTilt = (-params.angleZ / 30) * 0.72 + (-params.bodyAngleZ / 15) * 0.35
    const hairImpulse = (-vx * 0.017 - vz * 0.025 - vbz * 0.032) * 16

    this.hairFront.stepInto(dt, headGravityTilt * 0.68 + breeze1 * 0.75, hairImpulse * 0.85, kMult, dMult, this.scratch2)
    const hairFront = this.scratch2[0]

    this.hairSide.stepInto(dt, headGravityTilt + breeze1, hairImpulse * 1.15, kMult, dMult, this.scratch2)
    const hairSideMid = this.scratch2[0]
    const hairSideTip = this.scratch2[1]

    this.hairBack.stepInto(dt, headGravityTilt * 0.92 - (params.angleX / 30) * 0.25 + breeze2, hairImpulse * 0.95, kMult, dMult, this.scratch2)
    const hairBackMid = this.scratch2[0]
    const hairBackTip = this.scratch2[1]

    const happyPerk = ((params.eyeLSmile + params.eyeRSmile) * 0.5) * 0.16
    const ahogeImpulse = (-vx * 0.024 - vz * 0.038 + vy * 0.022) * 18 + params.syllablePop * 4.5
    this.ahoge.stepInto(dt, headGravityTilt * 0.85 + breeze1 * 1.6 + happyPerk, ahogeImpulse, kMult, dMult, this.scratch2)
    const ahoge = this.scratch2[0]

    const earImpulse = (-vy * 0.036 + Math.abs(vz) * 0.014) * 20 * earMult
    const earTarget = ((params.breath - 0.5) * 0.12 + Math.sin(this.earPhase) * (0.04 + params.joy * 0.14)) * earMult
    this.whaleEar.stepInto(dt, earTarget, earImpulse, kMult, dMult, this.scratch2)
    const whaleEar = this.scratch2[0]

    // Eye Jelly 2D Liquid Wobble driven by gaze velocity, head flicks & blink bounce
    const jellyImpulseX = (-vgx * 0.95 - vx * 0.016 - vz * 0.018) * 18 * jellyMult
    const jellyImpulseY = (-vgy * 0.95 + vy * 0.018 + vEyeOpen * 0.55) * 18 * jellyMult
    this.eyeJellyX.stepInto(dt, 0, jellyImpulseX, 1.0, 0.85, this.scratch2)
    const eyeJellyX = this.scratch2[0]
    this.eyeJellyY.stepInto(dt, 0, jellyImpulseY, 1.0, 0.85, this.scratch2)
    const eyeJellyY = this.scratch2[0]

    const lashImpulse = (vEyeOpen * 0.72 - vz * 0.018) * 16 * jellyMult
    this.lashWiggle.stepInto(dt, 0, lashImpulse, 1.0, 1.0, this.scratch2)
    const lashWiggle = this.scratch2[0]

    // Pleated skirt & bows
    const bodyGravityTilt = (-params.bodyAngleZ / 12) * 0.85 + (-params.bodyAngleX / 15) * 0.25
    const clothImpulse = (-vbx * 0.042 - vbz * 0.055 - vx * 0.008) * 18 * clothMult
    this.skirt.stepInto(dt, (bodyGravityTilt + breeze2 * 0.65) * clothMult, clothImpulse, kMult * 0.9, dMult, this.scratch2)
    const skirtSway = this.scratch2[0]

    this.ribbon.stepInto(dt, (bodyGravityTilt * 1.15 + breeze1 * 1.25) * clothMult, clothImpulse * 1.32, kMult * 0.85, dMult * 0.92, this.scratch2)
    const ribbonSway = this.scratch2[1]

    // Aquatic 3-stage Whale Tail S-wave pendulum
    const aquaticWave =
      Math.sin(this.tailPhase) * (0.10 + params.joy * 0.24) +
      (params.breath - 0.5) * 0.10
    const tailGravityTarget =
      ((-params.bodyAngleZ / 12) * 0.72 + (-params.bodyAngleX / 15) * 0.45) * clothMult +
      aquaticWave * (0.65 + 0.35 * clothMult)
    const tailImpulse = (-vbx * 0.048 - vbz * 0.052) * 16 * clothMult
    this.whaleTail.stepInto(dt, tailGravityTarget, tailImpulse, kMult * 0.78, dMult * 0.82, this.scratch2)
    const whaleTail = Math.max(-1.2, Math.min(1.2, this.scratch2[2]))

    // Chest bow & accessories
    this.accessory.stepInto(dt, (params.bodyAngleZ / 12) * 0.55 + breeze1 * 0.5, clothImpulse * 0.65, kMult, dMult, this.scratch2)
    const accessorySway = this.scratch2[0]

    // Under-damped 2D bust spring
    const bustAmt = Math.max(0, tuning.bustIntensity)
    let bustXOut = 0
    let bustYOut = 0
    if (bustAmt > 0.001) {
      const kY = 148
      const kX = 116
      const c = 5.4
      const fy = Math.max(-kY * 1.3, Math.min(kY * 1.3, vby * 2.5 + vBreath * 11 + vy * 0.28))
      const fx = Math.max(-kX * 1.3, Math.min(kX * 1.3, -vbx * 1.4 - vbz * 1.7 - vx * 0.22))
      const targetX = (params.bodyAngleZ / 12) * 0.20
      const decay = Math.exp(-c * dt)
      this.bustVY = (this.bustVY + (fy + (0 - this.bustY) * kY) * dt) * decay
      this.bustY += this.bustVY * dt
      this.bustVX = (this.bustVX + (fx + (targetX - this.bustX) * kX) * dt) * decay
      this.bustX += this.bustVX * dt
      this.bustY = Math.max(-1.4, Math.min(1.4, this.bustY))
      this.bustX = Math.max(-1.4, Math.min(1.4, this.bustX))
      const yArc = this.bustY - 0.12 * this.bustX * this.bustX
      bustXOut = Math.tanh(this.bustX * bustAmt)
      bustYOut = Math.tanh(yArc * bustAmt)
    } else {
      this.bustX = this.bustVX = this.bustY = this.bustVY = 0
    }

    return {
      hairFront,
      hairSideMid,
      hairSideTip,
      hairBackMid,
      hairBackTip,
      ahoge,
      whaleEar,
      whaleTail,
      skirtSway,
      ribbonSway,
      eyeJellyX,
      eyeJellyY,
      lashWiggle,
      accessorySway,
      bustX: bustXOut,
      bustY: bustYOut,
    }
  }

  step(
    dtRaw: number,
    clockSec: number,
    params: Live2DParams,
    tuning: PhysicsTuningConfig = DafeiyuPhysicsRig.DEFAULT_TUNING,
  ): PhysicsOutputs {
    const dt = Math.min(0.05, Math.max(0.001, dtRaw))
    if (!this.initialized) {
      this.initialized = true
      const joyFreq = 1.35 + params.joy * 0.85
      const earFreq = 1.65 + params.joy * 0.75
      this.breezePhase1 = (clockSec * 1.45) % DafeiyuPhysicsRig.TWO_PI
      this.breezePhase2 = (clockSec * 2.7 + 0.8) % DafeiyuPhysicsRig.TWO_PI
      this.tailPhase = (clockSec * joyFreq) % DafeiyuPhysicsRig.TWO_PI
      this.earPhase = (clockSec * earFreq + 0.4) % DafeiyuPhysicsRig.TWO_PI
      this.prevParams = { ...params }
    }

    // Fixed-timestep accumulator (1/60s substeps) with exact input interpolation across substeps
    // guarantees refresh-rate invariant sway across 30/60/120/165Hz
    const fixedDt = DafeiyuPhysicsRig.FIXED_DT
    const accStart = this.accumulator
    const prev = this.prevParams ?? params
    this.accumulator += dt
    let steps = 0
    while (this.accumulator + 1e-7 >= fixedDt && steps < 4) {
      steps++
      const frac = Math.max(0, Math.min(1, (steps * fixedDt - accStart) / dt))
      const subParams = DafeiyuPhysicsRig.lerpParams(prev, params, frac)
      this.prevOutput = this.currOutput
      this.currOutput = this.stepFixed(fixedDt, subParams, tuning)
      this.accumulator = Math.max(0, this.accumulator - fixedDt)
    }
    if (this.accumulator > fixedDt) {
      this.accumulator = fixedDt
    }
    this.prevParams = { ...params }

    const alpha = Math.max(0, Math.min(1, this.accumulator / fixedDt))
    const a = this.prevOutput
    const b = this.currOutput
    return {
      hairFront: a.hairFront + (b.hairFront - a.hairFront) * alpha,
      hairSideMid: a.hairSideMid + (b.hairSideMid - a.hairSideMid) * alpha,
      hairSideTip: a.hairSideTip + (b.hairSideTip - a.hairSideTip) * alpha,
      hairBackMid: a.hairBackMid + (b.hairBackMid - a.hairBackMid) * alpha,
      hairBackTip: a.hairBackTip + (b.hairBackTip - a.hairBackTip) * alpha,
      ahoge: a.ahoge + (b.ahoge - a.ahoge) * alpha,
      whaleEar: a.whaleEar + (b.whaleEar - a.whaleEar) * alpha,
      whaleTail: a.whaleTail + (b.whaleTail - a.whaleTail) * alpha,
      skirtSway: a.skirtSway + (b.skirtSway - a.skirtSway) * alpha,
      ribbonSway: a.ribbonSway + (b.ribbonSway - a.ribbonSway) * alpha,
      eyeJellyX: a.eyeJellyX + (b.eyeJellyX - a.eyeJellyX) * alpha,
      eyeJellyY: a.eyeJellyY + (b.eyeJellyY - a.eyeJellyY) * alpha,
      lashWiggle: a.lashWiggle + (b.lashWiggle - a.lashWiggle) * alpha,
      accessorySway: a.accessorySway + (b.accessorySway - a.accessorySway) * alpha,
      bustX: a.bustX + (b.bustX - a.bustX) * alpha,
      bustY: a.bustY + (b.bustY - a.bustY) * alpha,
    }
  }
}

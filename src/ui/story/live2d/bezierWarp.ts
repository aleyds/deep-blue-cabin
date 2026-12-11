export interface Vec2 {
  x: number
  y: number
}

/**
 * Evaluate cubic Bernstein polynomial B_i^3(t) for i in 0..3.
 */
export function bernstein3(i: number, t: number): number {
  const u = 1 - t
  switch (i) {
    case 0:
      return u * u * u
    case 1:
      return 3 * u * u * t
    case 2:
      return 3 * u * t * t
    case 3:
      return t * t * t
    default:
      return 0
  }
}

/**
 * 1D Cubic Bézier path evaluator for brows, upper lashes, and lips.
 */
export function evalBezier1D(p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, t: number): Vec2 {
  const b0 = bernstein3(0, t)
  const b1 = bernstein3(1, t)
  const b2 = bernstein3(2, t)
  const b3 = bernstein3(3, t)
  return {
    x: b0 * p0.x + b1 * p1.x + b2 * p2.x + b3 * p3.x,
    y: b0 * p0.y + b1 * p1.y + b2 * p2.y + b3 * p3.y,
  }
}

/**
 * Scalar zero-allocation 1D Cubic Bézier path evaluator along u in [0, 1].
 */
export function evalBezierPath1D(
  u: number,
  p0: number,
  p1: number,
  p2: number,
  p3: number,
): number {
  const s = 1 - u
  const s2 = s * s
  const u2 = u * u
  return s2 * s * p0 + 3 * s2 * u * p1 + 3 * s * u2 * p2 + u2 * u * p3
}

/**
 * 4x4 Cubic Bézier Surface FFD evaluator over a 16-control-point row-major lattice.
 * Returns the displacement offset at normalized surface coordinates (u, v) in [0, 1].
 */
export function evalBezierSurface4x4(controlOffsets: readonly Vec2[], u: number, v: number): Vec2 {
  let dx = 0
  let dy = 0
  const bu0 = bernstein3(0, u)
  const bu1 = bernstein3(1, u)
  const bu2 = bernstein3(2, u)
  const bu3 = bernstein3(3, u)
  const bu = [bu0, bu1, bu2, bu3]
  for (let row = 0; row < 4; row++) {
    const bv = bernstein3(row, v)
    const rowBase = row * 4
    for (let col = 0; col < 4; col++) {
      const w = bu[col] * bv
      const cp = controlOffsets[rowBase + col]
      dx += cp.x * w
      dy += cp.y * w
    }
  }
  return { x: dx, y: dy }
}

/**
 * Zero-GC variant evaluating separate row-major 4x4 delta arrays into `out = [dx, dy]`.
 */
export function evalCubicWarpDeltaInto(
  u: number,
  v: number,
  gridDx: Float32Array | readonly number[],
  gridDy: Float32Array | readonly number[],
  out: Float32Array,
): void {
  const su = 1 - u
  const su2 = su * su
  const u2 = u * u
  const bu0 = su2 * su
  const bu1 = 3 * su2 * u
  const bu2 = 3 * su * u2
  const bu3 = u2 * u

  const sv = 1 - v
  const sv2 = sv * sv
  const v2 = v * v
  const bv0 = sv2 * sv
  const bv1 = 3 * sv2 * v
  const bv2 = 3 * sv * v2
  const bv3 = v2 * v

  out[0] =
    bv0 * (bu0 * gridDx[0] + bu1 * gridDx[1] + bu2 * gridDx[2] + bu3 * gridDx[3]) +
    bv1 * (bu0 * gridDx[4] + bu1 * gridDx[5] + bu2 * gridDx[6] + bu3 * gridDx[7]) +
    bv2 * (bu0 * gridDx[8] + bu1 * gridDx[9] + bu2 * gridDx[10] + bu3 * gridDx[11]) +
    bv3 * (bu0 * gridDx[12] + bu1 * gridDx[13] + bu2 * gridDx[14] + bu3 * gridDx[15])

  out[1] =
    bv0 * (bu0 * gridDy[0] + bu1 * gridDy[1] + bu2 * gridDy[2] + bu3 * gridDy[3]) +
    bv1 * (bu0 * gridDy[4] + bu1 * gridDy[5] + bu2 * gridDy[6] + bu3 * gridDy[7]) +
    bv2 * (bu0 * gridDy[8] + bu1 * gridDy[9] + bu2 * gridDy[10] + bu3 * gridDy[11]) +
    bv3 * (bu0 * gridDy[12] + bu1 * gridDy[13] + bu2 * gridDy[14] + bu3 * gridDy[15])
}

export interface PendulumLinkConfig {
  length: number
  reaction: number
  damping: number
  stiffness: number
  scale: number
  maxAngle?: number
}

interface PendulumState {
  angle: number
  velocity: number
  prevAngle: number
}

/**
 * Coupled multi-link damped spring-pendulum chain for Physics3 hair, ears, tail, skirt, and eye jelly.
 * Models a restoring force toward target gravity angle `(parentAngle - st.angle) * k` plus
 * cascading parent acceleration impulses with exponential velocity damping.
 */
export class MultiPendulumChain {
  private readonly configs: readonly PendulumLinkConfig[]
  private readonly states: PendulumState[]
  private lastInput = 0
  private lastInputVel = 0

  constructor(configs: readonly PendulumLinkConfig[]) {
    this.configs = configs
    this.states = configs.map(() => ({ angle: 0, velocity: 0, prevAngle: 0 }))
  }

  reset(): void {
    this.lastInput = 0
    this.lastInputVel = 0
    for (const state of this.states) {
      state.angle = 0
      state.velocity = 0
      state.prevAngle = 0
    }
  }

  /**
   * Zero-GC Physics3 step supporting explicit `(targetAngle, rootImpulse, stiffnessMult, dampingMult)`.
   * If `rootImpulse` is omitted, derives angular velocity/acceleration from changes in `targetAngle`.
   */
  stepInto(
    dtRaw: number,
    targetAngle: number,
    rootImpulse?: number,
    stiffnessMult = 1,
    dampingMult = 1,
    out?: Float32Array | number[],
  ): void {
    const dt = Math.min(0.05, Math.max(0.001, dtRaw))
    let derivedImpulse = 0
    if (rootImpulse === undefined) {
      const inputVel = (targetAngle - this.lastInput) / dt
      const inputAcc = (inputVel - this.lastInputVel) / dt
      this.lastInput = targetAngle
      this.lastInputVel = inputVel
      derivedImpulse = Math.max(-45, Math.min(45, -inputAcc * 0.06 - inputVel * 0.35))
    }

    let parentAccel = rootImpulse ?? derivedImpulse
    let parentAngle = targetAngle

    for (let i = 0; i < this.configs.length; i++) {
      const cfg = this.configs[i]
      const st = this.states[i]
      const limit = cfg.maxAngle ?? 1.35
      st.prevAngle = st.angle

      const k = (cfg.stiffness * stiffnessMult) / Math.max(0.35, cfg.length)
      const c = cfg.damping * dampingMult
      const force = (parentAngle - st.angle) * k + parentAccel * cfg.reaction

      st.velocity += force * dt
      st.velocity *= Math.exp(-c * dt)
      st.angle += st.velocity * dt

      if (st.angle > limit) {
        st.angle = limit
        if (st.velocity > 0) st.velocity *= -0.2
      } else if (st.angle < -limit) {
        st.angle = -limit
        if (st.velocity < 0) st.velocity *= -0.2
      }

      const segVel = (st.angle - st.prevAngle) / dt
      parentAccel = parentAccel * 0.45 + segVel * 0.95
      parentAngle = st.angle * 0.85 + targetAngle * 0.15

      if (out) {
        out[i] = Math.max(-1.25, Math.min(1.25, st.angle * cfg.scale))
      }
    }
  }

  step(
    dtRaw: number,
    input: number,
    impulse?: number,
    stiffnessMult = 1,
    dampingMult = 1,
  ): number[] {
    const out = new Array<number>(this.configs.length)
    this.stepInto(dtRaw, input, impulse, stiffnessMult, dampingMult, out)
    return out
  }
}

/**
 * One-Euro Adaptive Low-Pass Filter (Casiez et al., CHI 2012).
 * Eliminates micro-jitter at rest while keeping fast head turns and expressions responsive.
 */
export class OneEuroFilter {
  private xPrev: number | null = null
  private dxPrev = 0
  private minCutoff: number
  private beta: number
  private dCutoff: number

  constructor(minCutoff = 1.6, beta = 0.06, dCutoff = 1.0) {
    this.minCutoff = minCutoff
    this.beta = beta
    this.dCutoff = dCutoff
  }

  private alpha(cutoff: number, dt: number): number {
    const tau = 1 / (2 * Math.PI * Math.max(0.05, cutoff))
    return 1 / (1 + tau / Math.max(0.001, dt))
  }

  setParams(minCutoff: number, beta: number): void {
    this.minCutoff = minCutoff
    this.beta = beta
  }

  reset(): void {
    this.xPrev = null
    this.dxPrev = 0
  }

  filter(x: number, dt: number): number {
    if (this.xPrev === null) {
      this.xPrev = x
      return x
    }
    const safeDt = Math.max(0.001, dt)
    const dx = (x - this.xPrev) / safeDt
    const ad = this.alpha(this.dCutoff, safeDt)
    const dxHat = ad * dx + (1 - ad) * this.dxPrev
    const cutoff = this.minCutoff + this.beta * Math.abs(dxHat)
    const a = this.alpha(cutoff, safeDt)
    const xHat = a * x + (1 - a) * this.xPrev
    this.xPrev = xHat
    this.dxPrev = dxHat
    return xHat
  }
}

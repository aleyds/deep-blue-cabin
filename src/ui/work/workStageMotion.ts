export const WORK_STAGE_GRID = [28, 16] as const
export const WORK_STAGE_SIZE = [1672, 941] as const
export const ACTION_PERIOD = 1.53
export const ACTION_TRANSITION = .035
export const BACKGROUND_NOISE_THRESHOLD = 12

const smoothstep = (start: number, end: number, value: number) => {
  const t = Math.max(0, Math.min(1, (value - start) / (end - start)))
  return t * t * (3 - 2 * t)
}

/**
 * Crisp cel-animation A ↔ B pose state (0 or 1, with ultra-short 35ms edge so poses NEVER ghost at 50% opacity).
 * Across 4.6s, completes 3 relaxed Volcano-Princess-style work beats and settles cleanly on Frame B (1).
 */
export function actionMixAt(seconds: number, settled = false): number {
  if (settled) return 1
  const time = ((seconds % ACTION_PERIOD) + ACTION_PERIOD) % ACTION_PERIOD
  const rise = ACTION_PERIOD * .52
  const fall = ACTION_PERIOD - ACTION_TRANSITION
  if (time < rise) return 0
  if (time < rise + ACTION_TRANSITION) return smoothstep(rise, rise + ACTION_TRANSITION, time)
  if (time < fall) return 1
  return 1 - smoothstep(fall, ACTION_PERIOD, time)
}

/**
 * Discrete cel frame selector used by the shader & fallback so two limbs/heads never blend semi-transparently.
 */
export function celActionFrameAt(seconds: number, settled = false): 0 | 1 {
  return actionMixAt(seconds, settled) >= 0.5 ? 1 : 0
}

/**
 * Cute chibi "beat pop" impulse around each A↔B pose switch:
 * produces a tiny bouncy down-up cushion right at the exact frame flip so discrete cel switches feel alive and organic.
 */
export function beatBounceAt(seconds: number, settled = false): number {
  if (settled) return 0
  const time = ((seconds % ACTION_PERIOD) + ACTION_PERIOD) % ACTION_PERIOD
  const riseMid = ACTION_PERIOD * .52 + ACTION_TRANSITION * 0.5
  const fallMid = ACTION_PERIOD - ACTION_TRANSITION * 0.5
  const distRise = Math.abs(time - riseMid)
  const distFall = Math.min(Math.abs(time - fallMid), time + (ACTION_PERIOD - fallMid))
  const d = Math.min(distRise, distFall)
  const window = 0.11
  if (d >= window) return 0
  const x = d / window
  return Math.cos(x * Math.PI * 0.5) ** 2
}

/** Smooth single radial mask centered on Dafeiyu, strictly 0 across outer shelves, window frames, and borders. */
export function localMotionMask(u: number, v: number): number {
  const body = 1 - smoothstep(.35, 1.0, Math.hypot((u - .54) / .20, (v - .47) / .33))
  return body
}

/** Subtle breathing + chibi beat cushion inside the soft character core; zero rectangular seam boxes. */
export function localOffsetAt(u: number, v: number, seconds: number, settled = false): { x: number; y: number } {
  const mask = localMotionMask(u, v)
  if (mask <= 0) return { x: 0, y: 0 }
  const pop = beatBounceAt(seconds, settled)
  return {
    x: 0.9 * Math.sin(seconds * 1.6) * mask,
    y: (-1.8 * Math.sin(seconds * 2.4) + 3.4 * pop) * mask,
  }
}

const frames = new Map<string, Promise<HTMLImageElement>>()
export function loadWorkFrame(url: string): Promise<HTMLImageElement> {
  const previous = frames.get(url)
  if (previous) return previous
  const image = new Image()
  image.decoding = 'async'; image.src = url
  const ready = image.decode().then(() => image).catch(error => { frames.delete(url); throw error })
  frames.set(url, ready)
  return ready
}

export function stabilizeFramePixels(a: Uint8ClampedArray, b: Uint8ClampedArray) {
  const image = b.slice(), mask = new Uint8ClampedArray(b.length)
  for (let i = 0; i < b.length; i += 4) {
    const changed = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) > BACKGROUND_NOISE_THRESHOLD
    if (!changed) {
      image[i] = a[i]; image[i + 1] = a[i + 1]; image[i + 2] = a[i + 2]; image[i + 3] = a[i + 3]
    }
    mask[i] = mask[i + 1] = mask[i + 2] = 255; mask[i + 3] = changed ? 255 : 0
  }
  return { image, mask }
}

interface WorkFramePair { a: HTMLImageElement; b: HTMLImageElement }
const pairs = new Map<string, Promise<WorkFramePair>>()
export function loadWorkFramePair(frameA: string, frameB: string): Promise<WorkFramePair> {
  const key = frameA + '\n' + frameB, previous = pairs.get(key)
  if (previous) return previous
  const ready = Promise.all([frameA, frameB].map(loadWorkFrame)).then(([a, b]) => ({ a, b }))
    .catch(error => { pairs.delete(key); throw error })
  pairs.set(key, ready)
  return ready
}

export const workVertexShader = `
varying vec2 workUV;
uniform float clock, motionStrength, beatPop;
uniform vec2 imageSize, uvSpan;
void main() {
  // Subtle 2.5% overscan breathing drift keeps borders 100% covered with zero tearing seams
  float zoom = 0.975 - 0.012 * sin(clock * 1.15) * motionStrength;
  vec2 sourceUV = (uv - 0.5) * uvSpan * zoom + 0.5;
  vec2 p = vec2(sourceUV.x, 1.0 - sourceUV.y);
  float body = 1.0 - smoothstep(0.35, 1.0, length((p - vec2(0.54, 0.47)) / vec2(0.20, 0.33)));
  vec2 d = vec2(0.9 * sin(clock * 1.6), -1.8 * sin(clock * 2.4) + 3.4 * beatPop) * body * motionStrength;
  workUV = sourceUV - d / imageSize;
  gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0);
}`

export const workFragmentShader = `
varying vec2 workUV;
uniform sampler2D frameA, frameB;
uniform float celFrame;
void main() {
  // Strictly crisp cel frame selection (0 or 1): zero double-head or four-arm alpha ghosting!
  gl_FragColor = celFrame > 0.5 ? texture2D(frameB, workUV) : texture2D(frameA, workUV);
  #include <colorspace_fragment>
}`

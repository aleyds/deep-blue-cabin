export type FaceExpression = 'open' | 'sleep' | 'happy' | 'focus' | 'tired'
export type PaintedFace = Exclude<FaceExpression, 'open'>
export type Eyelid = Exclude<PaintedFace, 'focus'>
type Pixel = Uint8ClampedArray

function smooth(low: number, high: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - low) / (high - low)))
  return t * t * (3 - 2 * t)
}

function mix(data: Pixel, offset: number, r: number, g: number, b: number, alpha: number): void {
  data[offset] += (r - data[offset]) * alpha
  data[offset + 1] += (g - data[offset + 1]) * alpha
  data[offset + 2] += (b - data[offset + 2]) * alpha
}

// The two original eye sockets are slightly asymmetric in the scanned head.
// This soft footprint includes their original upper lashes and feathers into the cheek.
function eyeMask(x: number, y: number): number {
  const a = Math.abs(x)
  const outer = x > 0 ? .154 : .143
  const across = smooth(.022, .044, a) * (1 - smooth(outer - .012, outer, a))
  return across * smooth(.679, .697, y) * (1 - smooth(.778, .791, y))
}

function lidEdge(mode: Eyelid, t: number): number {
  if (mode === 'tired') return .7285 - .003 * t - .0015 * t * t
  if (mode === 'happy') return .721 + .0195 * (1 - t * t) + .0018 * t
  return .714 + .010 * t * t + .002 * t
}

function stroke(distance: number, halfWidth: number): number {
  return 1 - smooth(Math.max(0, halfWidth - .00065), halfWidth + .00065, Math.abs(distance))
}

// x/y are metres in the original binding pose on both the atlas and the raised lid.
export function paintLid(data: Pixel, i: number, mode: Eyelid, x: number, y: number, decal: boolean): void {
  const t = (Math.abs(x) - .076) / .039
  const yLash = lidEdge(mode, Math.max(-1, Math.min(1, t)))
  let alpha = eyeMask(x, y)
  if (mode === 'tired') alpha *= smooth(yLash - .002, yLash + .001, y)
  if (decal) data[i + 3] = Math.round(255 * alpha)
  if (!alpha) return
  // Match the natural light on the bridge of the nose and warmer outer corners.
  const outer = smooth(.058, .15, Math.abs(x))
  const warm = smooth(.727, .792, y)
  const cover = decal ? 1 : alpha
  mix(data, i, 255 - outer * 6 - warm * 3, 236 - outer * 24 - warm * 17, 232 - outer * 19 - warm * 15, cover)
  const along = Math.max(0, 1 - t * t)
  const shade = Math.exp(-Math.pow((y - yLash - .006) / .013, 2)) * .25 * along
  mix(data, i, 241, 196, 195, shade * cover)

  if (Math.abs(t) <= 1) {
    const width = (.0012 + .0029 * Math.pow(along, .55)) * (.94 + .13 * t)
    const line = stroke(y - yLash, width) * smooth(0, .085, 1 - Math.abs(t))
    mix(data, i, 36, 52, 90, line * cover)
  }
  // A tapered flick at the outside of each lid.
  const flick = (t - .80) / .37
  if (flick > 0 && flick < 1) {
    const y0 = lidEdge(mode, .80)
    const dy = mode === 'happy' ? .0027 : .008
    const line = stroke(y - y0 - dy * flick, .0022 * (1 - flick) + .0003) * (1 - smooth(.79, 1, flick))
    mix(data, i, 36, 52, 90, line * cover)
  }
}

function paintClosedMouth(data: Pixel, i: number, mode: Exclude<PaintedFace, 'happy'>, x: number, y: number): void {
  const mx = x - .002
  const r = Math.pow(mx / .041, 2) + Math.pow((y - .6615) / .0305, 2)
  const mouth = 1 - smooth(.87, 1.60, r)
  if (!mouth) return
  mix(data, i, 255, 233, 229, mouth)
  const t = mx / (mode === 'focus' ? .014 : .016)
  if (Math.abs(t) >= 1) return
  const along = 1 - t * t
  const yLip = .652 + (mode === 'tired' ? .0027 : mode === 'sleep' ? -.0022 : -.0008) * along
  const line = stroke(y - yLip, .0007 + .0010 * along) * smooth(0, .16, 1 - Math.abs(t))
  mix(data, i, mode === 'focus' ? 226 : 229, mode === 'focus' ? 149 : 152, mode === 'focus' ? 152 : 155, mouth * line)
}

/** The RGB guard protects both fringe and original iris pixels. The fitted
 * eyelids occlude the latter while still allowing the fringe to pass in front. */
export function paintFaceTexel(data: Pixel, i: number, mode: PaintedFace, x: number, y: number): void {
  if (data[i + 2] > data[i] + 10) return
  if (mode !== 'focus' && y >= .679 && y <= .791) paintLid(data, i, mode, x, y, false)
  if (mode === 'happy') {
    const cheek = Math.pow((Math.abs(x) - .092) / .033, 2) + Math.pow((y - .687) / .012, 2)
    if (cheek < 4) mix(data, i, 247, 168, 176, .48 * Math.exp(-cheek))
  } else {
    paintClosedMouth(data, i, mode, x, y)
  }
}

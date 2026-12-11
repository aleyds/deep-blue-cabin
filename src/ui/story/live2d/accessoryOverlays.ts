import type { AccessoryId } from '../../../core/types'
import type { RigBounds, RigDefinition, RigPoint } from './types'

interface AccessoryOverlay {
  canvas: HTMLCanvasElement
  bounds: RigBounds
}

const ink = '#202d50'
const warmInk = '#483247'

function shade(ctx: CanvasRenderingContext2D, y0: number, y1: number, ...colors: string[]) {
  const fill = ctx.createLinearGradient(0, y0, 0, y1)
  colors.forEach((color, i) => fill.addColorStop(i / (colors.length - 1), color))
  return fill
}

function stroke(ctx: CanvasRenderingContext2D, path: Path2D, color: string | CanvasGradient, width: number) {
  ctx.lineWidth = width
  ctx.strokeStyle = color
  ctx.stroke(path)
}

function paint(ctx: CanvasRenderingContext2D, path: Path2D, fill: string | CanvasGradient, width = 5, outline = ink) {
  ctx.fillStyle = fill
  ctx.fill(path)
  if (width > 0) stroke(ctx, path, outline, width)
}

function oval(x: number, y: number, rx: number, ry = rx) {
  const path = new Path2D()
  path.ellipse(x, y, rx, ry, 0, 0, 2 * Math.PI)
  return path
}

function star(x: number, y: number, outer: number, inner: number) {
  const path = new Path2D()
  for (let i = 0; i < 10; i++) {
    const angle = i * Math.PI / 5 - Math.PI / 2
    const radius = i % 2 ? inner : outer
    const px = x + Math.cos(angle) * radius
    const py = y + Math.sin(angle) * radius
    if (i === 0) path.moveTo(px, py)
    else path.lineTo(px, py)
  }
  path.closePath()
  return path
}

function pinBase(ctx: CanvasRenderingContext2D, pearl = false) {
  const clasp = new Path2D('M -31 -9 H 35 Q 45 -9 45 0 Q 45 9 35 9 H -31 Q -40 9 -40 0 Q -40 -9 -31 -9 Z')
  const fill = pearl ? shade(ctx, -9, 9, '#edffff', '#76a8bb') : shade(ctx, -9, 9, '#ffdfa1', '#ba6947')
  paint(ctx, clasp, fill, 5, pearl ? ink : warmInk)
  stroke(ctx, new Path2D('M 12 -5 H 35 Q 39 -5 40 -2'), pearl ? '#edffff' : '#ffefbd', 2.6)
}

function drawStarClip(ctx: CanvasRenderingContext2D) {
  pinBase(ctx)
  paint(ctx, star(-12, -1, 29, 14), shade(ctx, -28, 24, '#fff4ba', '#ffc66d', '#e88761'), 5.5, warmInk)
  paint(ctx, new Path2D('M -12 -1 L -3 -10 L 15 -9 L 1 2 L 5 21 Z'), '#e88f56', 0)
  stroke(ctx, new Path2D('M -14 -21 L -18 -9 L -33 -7'), '#fffbe1', 3.4)
  paint(ctx, oval(-19, -8, 2.7), '#ffffff', 0)
  paint(ctx, star(30, 0, 10, 4.4), '#e5fbff', 3, warmInk)
}

function drawPearlPin(ctx: CanvasRenderingContext2D) {
  pinBase(ctx, true)
  const shell = new Path2D('M -18 19 Q -48 -5 -38 -14 Q -34 -19 -26 -14 Q -31 -29 -21 -29 Q -15 -32 -10 -24 Q -4 -34 3 -29 Q 9 -26 7 -18 Q 20 -24 24 -15 Q 27 -9 17 -1 Q 26 1 22 8 Q 17 17 -12 23 Z')
  paint(ctx, shell, shade(ctx, -30, 23, '#fff4f3', '#d5e9ff', '#8fa8df'))
  stroke(ctx, new Path2D('M -17 14 L -34 -10 M -14 13 L -21 -24 M -9 11 L -1 -24 M -6 15 L 18 -13'), '#8898bf', 2.7)
  stroke(ctx, new Path2D('M -33 -14 Q -36 -16 -37 -10 M -20 -26 Q -17 -27 -15 -22 M -2 -26 Q 1 -27 4 -23'), '#fffdfb', 2.8)
  paint(ctx, oval(-9, 11, 12), shade(ctx, 0, 23, '#fffdf5', '#f4eaff', '#9ac8e9'), 3, ink)
  paint(ctx, oval(-12, 7, 4, 2.7), '#ffffff', 0)
  paint(ctx, oval(32, 0, 6), '#d9fdff', 2.7, ink)
}

function drawGlasses(ctx: CanvasRenderingContext2D, separation: number) {
  const lensRadius = 61
  const bridge = separation - lensRadius
  const outer = separation + lensRadius
  const arms = new Path2D(
    `M ${-outer - 12} -21 Q ${-outer - 3} -18 ${-outer + 3} -10 M ${outer - 3} -10 Q ${outer + 3} -18 ${outer + 12} -21`,
  )
  const noseBridge = new Path2D(`M ${-bridge - 1} 2 Q 0 -19 ${bridge + 1} 2`)
  for (const path of [arms, noseBridge]) {
    stroke(ctx, path, warmInk, 9.5)
    stroke(ctx, path, '#d09a6f', 4.5)
  }
  for (const x of [-separation, separation]) {
    const lens = oval(x, 0, lensRadius, 54)
    paint(ctx, lens, shade(ctx, -54, 54, '#edf9ff32', '#d2fbff00', '#a6d9ff1f'), 8.5, warmInk)
    stroke(ctx, lens, shade(ctx, -54, 54, '#fbe3ae', '#ab785e', '#d1a980'), 3.3)
    const glint = new Path2D()
    glint.ellipse(x, 0, 54, 47, 0, -2.42, -1.93)
    stroke(ctx, glint, '#fff9e0bc', 2.8)
    paint(ctx, oval(x + Math.sign(x) * 54, -16, 3.5), '#fff1bd', 0)
  }
}

function drawHeadphones(ctx: CanvasRenderingContext2D) {
  const band = new Path2D('M -218 -66 C -224 -188 -145 -261 -53 -280 C 75 -313 210 -233 218 -71')
  stroke(ctx, band, ink, 28)
  stroke(ctx, band, shade(ctx, -296, -70, '#a5e0f6', '#538bc0', '#405384'), 19)
  stroke(ctx, new Path2D('M -143 -239 C -84 -282 -5 -308 65 -271'), '#d8f6ff', 3.5)
  for (const side of [-1, 1]) {
    ctx.save()
    ctx.translate(217 * side, -48)
    ctx.rotate(side * -0.14)
    paint(ctx, oval(0, 0, 34, 47), shade(ctx, -47, 47, '#6e92b9', '#35496f', '#243557'), 6.5)
    paint(ctx, oval(side * 9, -1, 29, 43), shade(ctx, -44, 42, '#b7edf9', '#548dc9', '#4265a6'), 5.5)
    paint(ctx, oval(side * 10, -1, 22, 33), shade(ctx, -34, 32, '#5278ac', '#334c83', '#35416d'), 2.5)
    const edgeGlint = new Path2D()
    edgeGlint.ellipse(side * 9, -1, 24, 38, 0, -2.58, -1.37)
    stroke(ctx, edgeGlint, '#e4fbff', 3)
    ctx.translate(side * 10, -1)
    // A tiny whale on the enamel cup, painted in profile.
    const whale = new Path2D('M -15 3 C -15 -8 -4 -11 3 -7 Q 9 -4 10 0 Q 12 -7 19 -7 Q 19 0 10 5 Q 6 12 -6 10 Q -13 9 -15 3 Z')
    paint(ctx, whale, shade(ctx, -7, 10, '#e9feff', '#9bdcf4'), 0)
    paint(ctx, oval(-8, 0, 1.6), '#2e4577', 0)
    stroke(ctx, new Path2D('M -5 -12 Q -8 -16 -10 -15 M -4 -12 Q -3 -16 0 -16'), '#ddf8ff', 1.8)
    ctx.restore()
  }
}

function drawScarf(ctx: CanvasRenderingContext2D) {
  const tail = new Path2D('M -23 25 Q 0 24 17 29 Q 20 45 21 55 L 38 98 Q 19 111 -7 106 L -20 75 Q -27 52 -23 25 Z')
  paint(ctx, tail, shade(ctx, 25, 109, '#4b7895', '#78b9c9', '#c6eaf1'), 5.2)
  stroke(ctx, new Path2D('M -14 66 Q 6 68 24 59 M -11 76 Q 9 78 28 69 M -3 96 Q 14 98 33 89'), '#e5faffbd', 3.3)
  stroke(ctx, new Path2D('M -1 101 L 0 106 M 8 100 L 10 106 M 17 99 L 19 104 M 27 96 L 29 102'), '#6e9fb4', 2.2)
  const wrap = new Path2D('M -73 1 C -55 -10 -42 3 -17 5 C 11 10 33 3 56 -9 Q 69 -17 75 -4 Q 87 13 78 27 C 73 41 42 48 16 46 C -11 45 -24 49 -48 44 Q -78 39 -80 23 Q -84 10 -73 1 Z')
  paint(ctx, wrap, shade(ctx, -12, 47, '#d5f2ee', '#9ed6df', '#4e85a9'), 5.5)
  stroke(ctx, new Path2D('M -72 13 C -54 8 -46 16 -24 20 C 8 25 42 17 69 5 M -70 24 C -47 30 -43 36 -25 35 C 14 34 54 32 72 18'), '#dff6f3', 3.5)
  stroke(ctx, new Path2D('M -55 36 C -32 44 -10 34 5 34 Q 28 38 51 31'), '#4c7b9d', 2.7)
  paint(ctx, oval(48, 3, 6.2), '#e8effc', 2.5)
  paint(ctx, oval(46.5, 1.5, 1.7), '#ffffff', 0)
}

function eyeCenter(rig: RigDefinition | undefined, side: 'R' | 'L', fallback: RigPoint): RigPoint {
  const guide = rig?.eyeGuides?.[side]
  const sclera = rig?.parts.find(part => part.id === `eye_${side}_sclera`)?.bounds
  return {
    x: guide ? (guide.xStart + guide.xEnd) / 2 : fallback.x,
    y: sclera ? sclera.y + sclera.h * 0.49 : fallback.y,
  }
}

interface OverlayLayout {
  anchor: RigPoint
  angle: number
  frame: RigBounds
  draw(ctx: CanvasRenderingContext2D): void
}

function layout(id: AccessoryId, rig?: RigDefinition): OverlayLayout {
  // Guides give screen-left R=(376, 418) and screen-right L=(548, 385).
  const right = eyeCenter(rig, 'R', { x: 376, y: 418 })
  const left = eyeCenter(rig, 'L', { x: 548, y: 385 })
  const angle = Math.atan2(left.y - right.y, left.x - right.x)
  if (id === 'round_glasses') {
    const separation = Math.hypot(left.x - right.x, left.y - right.y) / 2
    const halfWidth = separation + 81
    return {
      anchor: { x: (left.x + right.x) / 2, y: (left.y + right.y) / 2 },
      angle, frame: { x: -halfWidth, y: -63, w: halfWidth * 2, h: 126 },
      draw: ctx => drawGlasses(ctx, separation),
    }
  }
  if (id === 'whale_headphones') {
    const crown = rig?.parts.find(part => part.id === 'maid_headdress')?.bounds ?? { x: 188, y: 46, w: 552, h: 270 }
    return {
      anchor: { x: crown.x + crown.w / 2, y: crown.y + crown.h * 1.32 },
      angle, frame: { x: -274, y: -308, w: 548, h: 319 }, draw: drawHeadphones,
    }
  }
  if (id === 'cozy_scarf') {
    return {
      anchor: rig ? { x: rig.neckPivot.x * rig.canvasWidth, y: rig.neckPivot.y * rig.canvasHeight } : { x: 480, y: 514 },
      angle: 0, frame: { x: -89, y: -18, w: 177, h: 133 }, draw: drawScarf,
    }
  }
  const fringe = rig?.parts.find(part => part.id === 'hair_bangs')?.bounds ?? { x: 199, y: 82, w: 513, h: 413 }
  return {
    anchor: { x: fringe.x + fringe.w * 0.24, y: fringe.y + fringe.h * 0.48 },
    angle, frame: { x: -48, y: -38, w: 98, h: 72 },
    draw: id === 'star_hairclip' ? drawStarClip : drawPearlPin,
  }
}

/** Rasterizes a tight 2× canvas in the same master coordinates as the rig textures. */
export function createAccessoryOverlay(id: AccessoryId, rig?: RigDefinition): AccessoryOverlay | null {
  const { anchor, angle, frame, draw } = layout(id, rig)
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  const corners = [
    [frame.x, frame.y], [frame.x + frame.w, frame.y],
    [frame.x, frame.y + frame.h], [frame.x + frame.w, frame.y + frame.h],
  ].map(([x, y]) => ({ x: anchor.x + x * c - y * s, y: anchor.y + x * s + y * c }))
  const x = Math.floor(Math.min(...corners.map(point => point.x)))
  const y = Math.floor(Math.min(...corners.map(point => point.y)))
  const w = Math.ceil(Math.max(...corners.map(point => point.x))) - x
  const h = Math.ceil(Math.max(...corners.map(point => point.y))) - y
  const canvas = document.createElement('canvas')
  canvas.width = w * 2
  canvas.height = h * 2
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.scale(2, 2)
  ctx.translate(anchor.x - x, anchor.y - y)
  ctx.rotate(angle)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  draw(ctx)
  return { canvas, bounds: { x, y, w, h } }
}

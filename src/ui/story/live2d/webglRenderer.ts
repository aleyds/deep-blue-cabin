import type { AccessoryId } from '../../../core/types'
import { createAccessoryOverlay } from './accessoryOverlays'
import { evalBezier1D, evalBezierPath1D, evalCubicWarpDeltaInto, type Vec2 } from './bezierWarp'
import type { Live2DParams, PhysicsOutputs, RenderViewOptions, RigDefinition, RigPartDef } from './types'

const VERT_SRC = `#version 300 es
precision highp float;
in vec2 a_pos;
in vec2 a_uv;
uniform vec2 u_aspect;
uniform float u_zoom;
uniform vec2 u_pan;
out vec2 v_uv;
void main() {
  v_uv = a_uv;
  gl_Position = vec4(a_pos * u_aspect * u_zoom + u_pan, 0.0, 1.0);
}
`

const FRAG_SRC = `#version 300 es
precision highp float;
uniform sampler2D u_tex;
uniform float u_alpha;
uniform float u_sparkleBoost;
uniform int u_mode;
in vec2 v_uv;
out vec4 outColor;
void main() {
  if (u_mode == 4) {
    outColor = vec4(0.32, 0.78, 1.0, 0.44);
    return;
  }
  vec4 tex = texture(u_tex, v_uv);
  if (u_mode == 1) {
    if (tex.a <= 0.08) discard;
    outColor = vec4(0.0);
    return;
  }
  if (u_mode == 3) {
    // Dynamic cool-indigo bangs forehead shadow clipped onto face_base stencil
    float a = tex.a * u_alpha;
    if (a <= 0.004) discard;
    vec3 shadowTint = vec3(0.16, 0.24, 0.44);
    outColor = vec4(shadowTint * a, a);
    return;
  }
  float a = tex.a * u_alpha;
  if (a <= 0.003) discard;
  vec3 rgb = tex.rgb;
  if (u_sparkleBoost > 0.001) {
    // Textures are uploaded premultiplied; boost brightness gently without exceeding premultiplied alpha
    rgb = min(vec3(tex.a), rgb * (1.0 + u_sparkleBoost * 0.34));
  }
  outColor = vec4(rgb * u_alpha, a);
}
`

const accessoryLayers: { id: AccessoryId; depth: number }[] = [
  { id: 'whale_headphones', depth: 0.48 },
  { id: 'cozy_scarf', depth: 1.06 },
  { id: 'round_glasses', depth: 0.86 },
  { id: 'star_hairclip', depth: 0.90 },
  { id: 'pearl_pin', depth: 0.90 },
]

interface RuntimePart {
  def: RigPartDef
  accessory?: typeof accessoryLayers[number]
  texture: WebGLTexture
  cols: number
  rows: number
  vertexCount: number
  indexCount: number
  wireIndexCount: number
  /** Base positions in master pixel coordinates [x0, y0, x1, y1, ...] */
  basePos: Float32Array
  /** Normalized local coordinates [u0, v0, ...] inside part bounds */
  localUV: Float32Array
  /** Scratch interleaved vertex buffer [ndcX, ndcY, u, v, ...] */
  vertexData: Float32Array
  vbo: WebGLBuffer
  ibo: WebGLBuffer
  wireIbo: WebGLBuffer
  vao: WebGLVertexArrayObject
  wireVao: WebGLVertexArrayObject
}

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const shader = gl.createShader(type)
  if (!shader) throw new Error('WebGL2 shader creation failed')
  gl.shaderSource(shader, src)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const msg = gl.getShaderInfoLog(shader) || 'Shader compile error'
    gl.deleteShader(shader)
    throw new Error(msg)
  }
  return shader
}

function createProgram(gl: WebGL2RenderingContext): WebGLProgram {
  const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC)
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC)
  const program = gl.createProgram()
  if (!program) throw new Error('WebGL2 program creation failed')
  gl.attachShader(program, vs)
  gl.attachShader(program, fs)
  gl.linkProgram(program)
  gl.deleteShader(vs)
  gl.deleteShader(fs)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const msg = gl.getProgramInfoLog(program) || 'Program link error'
    gl.deleteProgram(program)
    throw new Error(msg)
  }
  return program
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const span = edge1 - edge0
  if (Math.abs(span) < 1e-6) return x < edge0 ? 0 : 1
  const t = clamp((x - edge0) / span, 0, 1)
  return t * t * (3 - 2 * t)
}

/**
 * Evaluate vertical pixel offset along a brow from inner (0) to outer (1).
 * Negative browAngle (shy/sleepy) lifts inner brow (negative Y) and lowers outer brow (positive Y) -> soft `/ \`.
 * Positive browAngle (happy/laugh) arches outer brow cheerfully higher; browForm arches/furrows center.
 */
export function evalBrowCurveY(browY: number, browAng: number, innerToOuter: number, browForm = 0): number {
  const arch = evalBezierPath1D(innerToOuter, -0.3, 1.0, 1.0, -0.3) * browForm * 3.8
  return evalBezier1D(
    { x: 0, y: -browY * 9.5 + browAng * 5.2 },
    { x: 0, y: -browY * 10.5 + browAng * 1.5 },
    { x: 0, y: -browY * 9.0 - browAng * 2.5 },
    { x: 0, y: -browY * 7.5 - browAng * 5.5 },
    innerToOuter,
  ).y - arch
}

/**
 * Pure opacity evaluation for each Live2D rig part with crisp non-overlapping state switches:
 * - Closed and open mouths use the dominant opacity during the transition.
 * - Open-mouth modes are mutually exclusive: rounded pout, small talk, or wide smile.
 */
export function computePartOpacity(id: string, params: Live2DParams): number {
  if (id === 'face_blush') return clamp(params.blush, 0, 1)

  if (id === 'eye_L_closed_calm' || id === 'eye_R_closed_calm') {
    const isL = id.startsWith('eye_L_')
    const open = isL ? params.eyeLOpen : params.eyeROpen
    const smile = isL ? params.eyeLSmile : params.eyeRSmile
    return smoothstep(0.24, 0.06, open) * (1 - smoothstep(0.28, 0.62, smile))
  }
  if (id === 'eye_L_closed_happy' || id === 'eye_R_closed_happy') {
    const isL = id.startsWith('eye_L_')
    const open = isL ? params.eyeLOpen : params.eyeROpen
    const smile = isL ? params.eyeLSmile : params.eyeRSmile
    return smoothstep(0.30, 0.06, open) * smoothstep(0.28, 0.62, smile)
  }

  if (id === 'eye_L_tear' || id === 'eye_R_tear') {
    const isL = id.startsWith('eye_L_')
    const open = isL ? params.eyeLOpen : params.eyeROpen
    return clamp(params.tear, 0, 1) * smoothstep(0.18, 0.42, open)
  }

  if (id === 'eye_L_crease' || id === 'eye_R_crease') {
    const isL = id.startsWith('eye_L_')
    const open = isL ? params.eyeLOpen : params.eyeROpen
    const drowsy = clamp(1 - open, 0, 1)
    return (0.28 + drowsy * 0.62) * smoothstep(0.06, 0.22, open)
  }

  if (id.startsWith('eye_L_') || id.startsWith('eye_R_')) {
    const isL = id.startsWith('eye_L_')
    const open = isL ? params.eyeLOpen : params.eyeROpen
    const openVis = smoothstep(0.06, 0.22, open)
    if (id.endsWith('_starry')) return openVis * clamp(params.eyeStarry, 0, 1)
    if (id.endsWith('_highlight_main')) return openVis * (1 - params.eyeStarry * 0.45)
    if (id.endsWith('_highlight_sub')) return openVis * (1 - params.eyeStarry * 0.85)
    return openVis
  }

  if (id.startsWith('mouth_')) {
    const open = clamp(params.mouthOpenY, 0, 1)
    const closedVis = smoothstep(0.10, 0.05, open)
    const openVis = smoothstep(0.08, 0.14, open)
    // The ramps overlap briefly. Draw only the stronger silhouette to avoid ghosting.
    const showClosed = closedVis >= openVis

    const sleepyW = clamp(params.sleepyMouth, 0, 1)
    const shyW = clamp(params.shyMouth, 0, 1)
    const normW = Math.max(0, 1 - sleepyW - shyW)
    const closedAlpha = showClosed ? closedVis / Math.max(1, normW + sleepyW + shyW) : 0

    if (id === 'mouth_closed') return closedAlpha * normW
    if (id === 'mouth_sleepy') return closedAlpha * sleepyW
    if (id === 'mouth_shy') return closedAlpha * shyW
    if (showClosed) return 0

    const isPout =
      params.mouthForm < -0.45 ||
      params.mouthPucker > 0.42 ||
      params.mouthFunnel > 0.48
    if (id === 'mouth_pout') return isPout ? openVis : 0
    if (isPout) return 0

    const useSmileMouth = params.mouthForm >= 0.50 && open >= 0.45
    if (id === 'mouth_talk') return useSmileMouth ? 0 : openVis
    if (!useSmileMouth) return 0
    if (id === 'mouth_teeth') return openVis * clamp(1 - params.mouthFunnel * 0.5, 0.2, 1)
    return openVis
  }

  return 1
}

const VIEWPORT_SCALE = 0.97
const SLEEPY_KEY_OPEN = 0.46

function evalQuad3(c: readonly [number, number, number], u: number): number {
  const t = clamp(u, 0, 1)
  const om = 1 - t
  return c[0] * om * (1 - 2 * t) + 4 * c[1] * t * om + c[2] * t * (2 * t - 1)
}

function rotateAround(x: number, y: number, px: number, py: number, rad: number): Vec2 {
  const c = Math.cos(rad)
  const s = Math.sin(rad)
  const dx = x - px
  const dy = y - py
  return { x: px + dx * c - dy * s, y: py + dx * s + dy * c }
}

/**
 * Pure zero-SDK WebGL2 2.5D Live2D renderer implementing the complete `nb3-live2d-studio` spec:
 * - Bottom-anchored Body -> Neck -> Head Forward Kinematics (zero floating skirt hem, zero head-neck detachment)
 * - 4x4 Cubic Bézier Surface FFD & 1D Bézier path deformation
 * - Hardware Stencil masking (eye sclera, mouth cavity, body inner neck shadow, face bangs shadow, bangs over-pass)
 * - Full positive/negative 2.5D parallax depth gradient (-0.45 back hair .. +0.94 nose) & asymmetric eye foreshortening
 * - Zero diagonal eye shear (no linear AngleX * AngleY tiltShearY)
 * - Line-thickness-preserving sleepy upper lashes + sclera clamp + eyelid crease + shy tears
 * - Mipmapped textures, viewport zoom/pan, wireframe debug overlay, and pointer hit-testing
 */
export class Live2DWebGLRenderer {
  private readonly gl: WebGL2RenderingContext
  private readonly program: WebGLProgram
  private readonly uTex: WebGLUniformLocation
  private readonly uAlpha: WebGLUniformLocation
  private readonly uSparkleBoost: WebGLUniformLocation
  private readonly uMode: WebGLUniformLocation
  private readonly uAspect: WebGLUniformLocation
  private readonly uZoom: WebGLUniformLocation
  private readonly uPan: WebGLUniformLocation
  private readonly canvas: HTMLCanvasElement
  private readonly rig: RigDefinition
  private readonly parts: RuntimePart[]
  private readonly partById = new Map<string, RuntimePart>()
  private readonly W: number
  private readonly H: number
  private readonly bodyPx: Vec2
  private readonly neckPx: Vec2
  private readonly headPx: Vec2
  private readonly mouthUpperLipY: number
  private readonly eyeLAnchorY: number
  private readonly eyeRAnchorY: number
  private readonly eyeLBounds: { x: number; w: number; topY: number; h: number }
  private readonly eyeRBounds: { x: number; w: number; topY: number; h: number }
  private readonly skirtBounds: { x: number; y: number; w: number; h: number }
  private readonly hairBackBounds: { topY: number; h: number }
  private readonly hairSideLBounds: { topY: number; h: number; rootX: number; rootY: number }
  private readonly hairSideRBounds: { topY: number; h: number; rootX: number; rootY: number }
  private readonly tailSpine: { rootX: number; rootY: number; dirX: number; dirY: number; perpX: number; perpY: number; maxProj: number }
  private readonly hitPixel = new Uint8Array(4)
  private lastAspectX = 1
  private lastAspectY = 1
  private lastZoom = 1
  private lastPanX = 0
  private lastPanY = 0
  private disposed = false

  // Preallocated row-major 4x4 FFD grids (Zero-GC)
  private readonly faceWarpDx = new Float32Array(16)
  private readonly faceWarpDy = new Float32Array(16)
  private readonly backHairWarpDx = new Float32Array(16)
  private readonly backHairWarpDy = new Float32Array(16)
  private readonly skirtWarpDx = new Float32Array(16)
  private readonly skirtWarpDy = new Float32Array(16)
  private readonly warpOut = new Float32Array(2)

  constructor(
    canvas: HTMLCanvasElement,
    rig: RigDefinition,
    images: Map<string, HTMLImageElement>,
  ) {
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      antialias: true,
      stencil: true,
      depth: false,
      premultipliedAlpha: true,
      preserveDrawingBuffer: true,
    })
    if (!gl) throw new Error('WebGL2 unavailable')
    this.canvas = canvas
    this.gl = gl
    this.rig = rig
    this.W = rig.canvasWidth
    this.H = rig.canvasHeight
    this.bodyPx = { x: rig.bodyPivot.x * this.W, y: rig.bodyPivot.y * this.H }
    this.neckPx = { x: rig.neckPivot.x * this.W, y: rig.neckPivot.y * this.H }
    this.headPx = { x: rig.headPivot.x * this.W, y: rig.headPivot.y * this.H }

    this.program = createProgram(gl)
    this.uTex = gl.getUniformLocation(this.program, 'u_tex')!
    this.uAlpha = gl.getUniformLocation(this.program, 'u_alpha')!
    this.uSparkleBoost = gl.getUniformLocation(this.program, 'u_sparkleBoost')!
    this.uMode = gl.getUniformLocation(this.program, 'u_mode')!
    this.uAspect = gl.getUniformLocation(this.program, 'u_aspect')!
    this.uZoom = gl.getUniformLocation(this.program, 'u_zoom')!
    this.uPan = gl.getUniformLocation(this.program, 'u_pan')!

    const aPos = gl.getAttribLocation(this.program, 'a_pos')
    const aUv = gl.getAttribLocation(this.program, 'a_uv')

    const parts = rig.parts.map(def => {
      const img = images.get(def.id)
      if (!img) throw new Error(`Missing image for Live2D part: ${def.id}`)
      const part = this.buildRuntimePart(def, img, aPos, aUv)
      this.partById.set(def.id, part)
      return part
    })
    // Place purchased layers over the fringe and maid headband, under the free ahoge.
    const accessoryZ = Math.max(
      this.partById.get('hair_bangs')?.def.zIndex ?? 0,
      this.partById.get('maid_headdress')?.def.zIndex ?? 0,
    )
    accessoryLayers.forEach((accessory, index) => {
      const overlay = createAccessoryOverlay(accessory.id, rig)
      if (!overlay) return
      const def: RigPartDef = {
        id: accessory.id,
        group: 'accessory',
        src: '',
        zIndex: accessoryZ + (index + 1) / (accessoryLayers.length + 1),
        bounds: overlay.bounds,
        pivot: accessory.id === 'cozy_scarf' ? rig.neckPivot : rig.headPivot,
        meshCols: 4,
        meshRows: 4,
      }
      const part = this.buildRuntimePart(def, overlay.canvas, aPos, aUv)
      part.accessory = accessory
      parts.push(part)
    })
    this.parts = parts.sort((a, b) => a.def.zIndex - b.def.zIndex)

    const mouthCavity = this.partById.get('mouth_cavity') ?? this.partById.get('mouth_lip_open')
    this.mouthUpperLipY = mouthCavity ? mouthCavity.def.pivot.y * this.H : this.H * 0.4552

    const eyeLSclera = this.partById.get('eye_L_sclera')
    const eyeRSclera = this.partById.get('eye_R_sclera')
    this.eyeLAnchorY = eyeLSclera ? eyeLSclera.def.bounds.y + eyeLSclera.def.bounds.h - 11 : this.H * 0.42
    this.eyeRAnchorY = eyeRSclera ? eyeRSclera.def.bounds.y + eyeRSclera.def.bounds.h - 11 : this.H * 0.45

    const lashL = this.partById.get('eye_L_lashes_upper')
    const lashR = this.partById.get('eye_R_lashes_upper')
    this.eyeLBounds = lashL
      ? { x: lashL.def.bounds.x, w: lashL.def.bounds.w, topY: lashL.def.bounds.y, h: lashL.def.bounds.h }
      : { x: 489, w: 114, topY: 329, h: 72 }
    this.eyeRBounds = lashR
      ? { x: lashR.def.bounds.x, w: lashR.def.bounds.w, topY: lashR.def.bounds.y, h: lashR.def.bounds.h }
      : { x: 315, w: 111, topY: 368, h: 74 }

    const skirt = this.partById.get('skirt_pleated')
    this.skirtBounds = skirt
      ? { x: skirt.def.bounds.x, y: skirt.def.bounds.y, w: Math.max(1, skirt.def.bounds.w), h: Math.max(1, skirt.def.bounds.h) }
      : { x: 139, y: 641, w: 684, h: 319 }

    const bh = this.partById.get('back_hair')
    this.hairBackBounds = bh
      ? { topY: bh.def.bounds.y, h: Math.max(1, bh.def.bounds.h) }
      : { topY: 71, h: 871 }

    const hsL = this.partById.get('hair_side_L')
    const hsR = this.partById.get('hair_side_R')
    this.hairSideLBounds = hsL
      ? { topY: hsL.def.bounds.y, h: Math.max(1, hsL.def.bounds.h), rootX: hsL.def.pivot.x * this.W, rootY: hsL.def.pivot.y * this.H }
      : { topY: 419, h: 189, rootX: 0.63 * this.W, rootY: 0.40 * this.H }
    this.hairSideRBounds = hsR
      ? { topY: hsR.def.bounds.y, h: Math.max(1, hsR.def.bounds.h), rootX: hsR.def.pivot.x * this.W, rootY: hsR.def.pivot.y * this.H }
      : { topY: 441, h: 180, rootX: 0.33 * this.W, rootY: 0.41 * this.H }

    const tail = this.partById.get('whale_tail')
    if (tail) {
      const rX = tail.def.pivot.x * this.W
      const rY = tail.def.pivot.y * this.H
      const b = tail.def.bounds
      const tipX = b.x + b.w * 0.86
      const tipY = b.y + b.h * 0.14
      const spX = tipX - rX
      const spY = tipY - rY
      const spLen = Math.max(1, Math.hypot(spX, spY))
      this.tailSpine = {
        rootX: rX,
        rootY: rY,
        dirX: spX / spLen,
        dirY: spY / spLen,
        perpX: -(spY / spLen),
        perpY: spX / spLen,
        maxProj: spLen,
      }
    } else {
      this.tailSpine = { rootX: this.W * 0.64, rootY: this.H * 0.88, dirX: 0.5, dirY: -0.86, perpX: 0.86, perpY: 0.5, maxProj: 240 }
    }

    gl.disable(gl.DEPTH_TEST)
    gl.disable(gl.CULL_FACE)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    gl.clearColor(0, 0, 0, 0)
  }

  private buildRuntimePart(
    def: RigPartDef,
    img: TexImageSource,
    aPos: number,
    aUv: number,
  ): RuntimePart {
    const { gl } = this
    const cols = Math.max(1, def.meshCols)
    const rows = Math.max(1, def.meshRows)
    const vertexCount = (cols + 1) * (rows + 1)
    const basePos = new Float32Array(vertexCount * 2)
    const localUV = new Float32Array(vertexCount * 2)
    const vertexData = new Float32Array(vertexCount * 4)

    let vi = 0
    for (let r = 0; r <= rows; r++) {
      const v = r / rows
      const py = def.bounds.y + v * def.bounds.h
      for (let c = 0; c <= cols; c++) {
        const u = c / cols
        const px = def.bounds.x + u * def.bounds.w
        basePos[vi * 2] = px
        basePos[vi * 2 + 1] = py
        localUV[vi * 2] = u
        localUV[vi * 2 + 1] = v
        vertexData[vi * 4 + 2] = u
        vertexData[vi * 4 + 3] = v
        vi++
      }
    }

    const indices = new Uint16Array(cols * rows * 6)
    const wireIndices = new Uint16Array(cols * rows * 10)
    let ii = 0
    let wi = 0
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i0 = r * (cols + 1) + c
        const i1 = i0 + 1
        const i2 = i0 + (cols + 1)
        const i3 = i2 + 1
        indices[ii++] = i0
        indices[ii++] = i1
        indices[ii++] = i2
        indices[ii++] = i1
        indices[ii++] = i3
        indices[ii++] = i2

        wireIndices[wi++] = i0
        wireIndices[wi++] = i1
        wireIndices[wi++] = i1
        wireIndices[wi++] = i3
        wireIndices[wi++] = i3
        wireIndices[wi++] = i2
        wireIndices[wi++] = i2
        wireIndices[wi++] = i0
        wireIndices[wi++] = i0
        wireIndices[wi++] = i3
      }
    }

    const texture = gl.createTexture()!
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img)
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.bindTexture(gl.TEXTURE_2D, null)

    gl.bindVertexArray(null)
    const vbo = gl.createBuffer()!
    const ibo = gl.createBuffer()!
    const wireIbo = gl.createBuffer()!
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo)
    gl.bufferData(gl.ARRAY_BUFFER, vertexData, gl.DYNAMIC_DRAW)
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo)
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW)
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, wireIbo)
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, wireIndices, gl.STATIC_DRAW)

    const vao = gl.createVertexArray()!
    gl.bindVertexArray(vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo)
    gl.enableVertexAttribArray(aPos)
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 16, 0)
    gl.enableVertexAttribArray(aUv)
    gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 16, 8)
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo)

    const wireVao = gl.createVertexArray()!
    gl.bindVertexArray(wireVao)
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo)
    gl.enableVertexAttribArray(aPos)
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 16, 0)
    gl.enableVertexAttribArray(aUv)
    gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 16, 8)
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, wireIbo)
    gl.bindVertexArray(null)

    return {
      def,
      texture,
      cols,
      rows,
      vertexCount,
      indexCount: indices.length,
      wireIndexCount: wireIndices.length,
      basePos,
      localUV,
      vertexData,
      vbo,
      ibo,
      wireIbo,
      vao,
      wireVao,
    }
  }

  /**
   * Bottom-anchored torso deformation shared by body_inner, skirt_pleated, apron_main, and neck base.
   * Keeps the bottom hem firmly grounded (uw = 0 at bodyPivotY) while torso & chest expand smoothly.
   */
  private evalBodyPoint(x: number, y: number, params: Live2DParams, depthParallax = 1.0): Vec2 {
    const uw = smoothstep(this.bodyPx.y, this.headPx.y, y)
    const bodyYawNorm = params.bodyAngleX / 15
    const bodyPitchNorm = params.bodyAngleY / 10
    const bodyRoll = ((params.bodyAngleZ * Math.PI) / 180) * (0.25 + 0.75 * uw)

    const breathLift = -params.breath * 3.8 * smoothstep(this.H * 0.90, this.H * 0.56, y)
    const breathExpand = (x - this.bodyPx.x) * (0.014 * params.breath) * smoothstep(this.H * 0.88, this.H * 0.56, y)

    let nx = x + breathExpand + bodyYawNorm * 16 * uw * depthParallax + params.poseOffsetX * 0.45 * uw
    const ny = y + breathLift - bodyPitchNorm * 8.5 * uw * depthParallax + params.poseOffsetY * 0.85 * uw
    nx = this.bodyPx.x + (nx - this.bodyPx.x) * (1 - Math.abs(bodyYawNorm) * 0.05 * uw)
    return rotateAround(nx, ny, this.bodyPx.x, this.bodyPx.y, bodyRoll)
  }

  /** Local soft-body chest spring deformation shared seamlessly across body_inner & collar layers. */
  private applyBustField(x: number, y: number, physics: PhysicsOutputs): Vec2 {
    const bust = this.rig.bust
    if (!bust || bust.amount <= 0) return { x, y }
    if (Math.abs(physics.bustX) + Math.abs(physics.bustY) < 1e-4) return { x, y }

    const rx = bust.radius.x * this.W
    const ry = bust.radius.y * this.H
    const invRx = 1 / Math.max(1, rx)
    const invRy = 1 / Math.max(1, ry)
    const dxAmp = physics.bustX * rx * 0.16 * bust.amount
    const dyAmp = physics.bustY * ry * 0.22 * bust.amount
    const squash = physics.bustY * 0.08 * bust.amount

    let sdx = 0
    let sdy = 0
    let wsum = 0
    const centers = [bust.left, bust.right]
    for (let s = 0; s < 2; s++) {
      const cx = centers[s].x * this.W
      const cy = centers[s].y * this.H
      const lx = (x - cx) * invRx
      const ly = (y - cy) * invRy
      const d2 = lx * lx + ly * ly
      if (d2 >= 1) continue
      const f = 1 - d2
      const w = f * f
      const hang = 0.35 + 0.65 * smoothstep(-1.0, 0.6, ly)
      const wh = w * hang
      sdx += dxAmp * wh - lx * rx * squash * 0.5 * wh
      sdy += dyAmp * wh + ly * ry * squash * wh
      wsum += w
    }
    if (wsum > 1) {
      sdx /= wsum
      sdy /= wsum
    }
    return { x: x + sdx, y: y + sdy }
  }

  /**
   * 3-tier smooth neck bend from neckPivot up to headPivot (0% -> 45% -> 100%).
   */
  private applyNeckDeform(pt: Vec2, baseY: number, liveNeck: Vec2, params: Live2DParams): Vec2 {
    if (baseY >= this.neckPx.y) return pt
    const t = smoothstep(this.neckPx.y, this.headPx.y, baseY)
    const blend = t < 0.5 ? 0.9 * t : 0.45 + 1.1 * (t - 0.5)
    const roll = ((params.angleZ * 0.55) * blend * Math.PI) / 180
    const shifted = rotateAround(pt.x, pt.y, liveNeck.x, liveNeck.y, roll)
    shifted.x += params.angleX * 0.52 * blend
    shifted.y -= params.angleY * 0.34 * blend
    return shifted
  }

  /**
   * True 2.5D head-space perspective transform anchored strictly to liveHeadPivot.
   * Supports positive/negative parallax depth stratification (-0.45 .. +0.94)
   * with zero linear diagonal eye shear.
   */
  private applyHeadTransform(
    x: number,
    y: number,
    liveHead: Vec2,
    params: Live2DParams,
    parallaxX = 1.0,
    parallaxY = 1.0,
    perspScale = 0.055,
  ): Vec2 {
    const axNorm = params.angleX / 30
    const ayNorm = params.angleY / 30
    const yawRad = (params.angleX * Math.PI) / 180
    const pitchRad = (params.angleY * Math.PI) / 180
    const rollRad = ((params.bodyAngleZ * 0.72 + params.angleZ) * Math.PI) / 180

    let rx = x - this.headPx.x + Math.sin(yawRad) * 28 * parallaxX
    let ry = y - this.headPx.y - Math.sin(pitchRad) * 20 * parallaxY

    const shrinkX = 1 - Math.abs(axNorm) * perspScale
    const rxNorm = rx / 180
    const symCurveY = -(rxNorm * rxNorm) * ayNorm * 2.4 * Math.abs(parallaxX)
    rx *= shrinkX
    ry += symCurveY

    const c = Math.cos(rollRad)
    const s = Math.sin(rollRad)
    return {
      x: liveHead.x + rx * c - ry * s,
      y: liveHead.y + rx * s + ry * c,
    }
  }

  /** Line-preserving vertical center curve along the curved upper eyelash arch for normalized u in [0, 1]. */
  private evalUpperLashMidY(bounds: { topY: number; h: number }, u: number): number {
    const cu = clamp(u, 0, 1)
    return bounds.topY + bounds.h * (0.58 - 0.25 * Math.sin(Math.PI * cu))
  }

  private prepareLattices(params: Live2DParams, physics: PhysicsOutputs): void {
    const axNorm = params.angleX / 30
    this.faceWarpDx.fill(0)
    this.faceWarpDy.fill(0)
    const puffX = params.cheekPuff * 9.5
    const jawDrop = params.mouthOpenY * 5.2
    const turnCheek = axNorm * 7.5
    // Row 2: cheek puff + asymmetric 2.5D yaw cheek push
    this.faceWarpDx[8] = -puffX + turnCheek * 0.65
    this.faceWarpDx[9] = -puffX * 0.3 + turnCheek
    this.faceWarpDx[10] = puffX * 0.3 + turnCheek
    this.faceWarpDx[11] = puffX + turnCheek * 0.65
    this.faceWarpDy[8] = params.cheekPuff * 2.5
    this.faceWarpDy[11] = params.cheekPuff * 2.5
    // Row 3: chin / jaw drop
    this.faceWarpDx[12] = -puffX * 0.4 + turnCheek * 0.22
    this.faceWarpDx[13] = turnCheek * 0.18
    this.faceWarpDx[14] = turnCheek * 0.18
    this.faceWarpDx[15] = puffX * 0.4 + turnCheek * 0.22
    this.faceWarpDy[13] = jawDrop
    this.faceWarpDy[14] = jawDrop

    // 4x4 S-wave lattice for flowing back_hair
    this.backHairWarpDx.fill(0)
    this.backHairWarpDy.fill(0)
    const s1 = physics.hairBackMid * 18
    const s2 = physics.hairBackTip * 34
    const breathSpread = params.breath * 4.5
    for (let c = 0; c < 4; c++) {
      const side = (c - 1.5) / 1.5
      this.backHairWarpDx[4 + c] = s1 * 0.45
      this.backHairWarpDx[8 + c] = s1 * 0.92 + side * breathSpread * 0.5
      this.backHairWarpDx[12 + c] = s2 + side * breathSpread
      this.backHairWarpDy[8 + c] = -Math.abs(s1) * 0.14
      this.backHairWarpDy[12 + c] = -Math.abs(s2) * 0.18
    }

    // Unified 4x4 cloth field shared by skirt_pleated, apron_main, and skirt_bow_R/L
    this.skirtWarpDx.fill(0)
    this.skirtWarpDy.fill(0)
    const sway1 = physics.skirtSway * 15
    const sway2 = physics.skirtSway * 30
    const flare = Math.abs(physics.skirtSway) * 12 + params.breath * 3.5
    for (let c = 0; c < 4; c++) {
      const side = (c - 1.5) / 1.5
      this.skirtWarpDx[4 + c] = sway1 * 0.42 + side * flare * 0.25
      this.skirtWarpDx[8 + c] = sway1 * 0.90 + side * flare * 0.65
      this.skirtWarpDx[12 + c] = sway2 + side * flare
      this.skirtWarpDy[8 + c] = -Math.abs(sway1) * 0.12 - side * physics.skirtSway * 3.0
      this.skirtWarpDy[12 + c] = -Math.abs(sway2) * 0.16 - side * physics.skirtSway * 5.2
    }
  }

  private partOpacity(id: string, params: Live2DParams): number {
    return computePartOpacity(id, params)
  }

  private partSparkleBoost(id: string, params: Live2DParams): number {
    const smileAvg = 0.5 * (params.eyeLSmile + params.eyeRSmile)
    if (id.endsWith('_highlight_main') || id.endsWith('_highlight_sub') || id.endsWith('_starry')) {
      return 0.55 + smileAvg * 0.35 + params.eyeStarry * 0.45
    }
    if (id.endsWith('_tear')) {
      return 0.65 + clamp(params.tear, 0, 1) * 0.35
    }
    return 0
  }

  private deformPartVertices(
    part: RuntimePart,
    liveNeck: Vec2,
    liveHead: Vec2,
    params: Live2DParams,
    physics: PhysicsOutputs,
    clockSec: number,
    shadowOffset?: Vec2,
  ): void {
    const { def, accessory, basePos, localUV, vertexData, vertexCount } = part
    const id = def.id
    const pivotX = def.pivot.x * this.W
    const pivotY = def.pivot.y * this.H
    const invW = 2 / this.W
    const invH = 2 / this.H
    const axNorm = params.angleX / 30

    for (let i = 0; i < vertexCount; i++) {
      let x = basePos[i * 2]
      let y = basePos[i * 2 + 1]
      const u = localUV[i * 2]
      const v = localUV[i * 2 + 1]
      let pt: Vec2

      if (accessory) {
        pt = id === 'cozy_scarf'
          ? this.evalBodyPoint(x, y, params, accessory.depth)
          : this.applyHeadTransform(x, y, liveHead, params, accessory.depth, accessory.depth, 0.05)
      } else if (id === 'back_hair') {
        evalCubicWarpDeltaInto(u, v, this.backHairWarpDx, this.backHairWarpDy, this.warpOut)
        const basePt = this.applyHeadTransform(x + this.warpOut[0], y + this.warpOut[1], liveHead, params, -0.45, -0.32, 0.04)
        const lowerBlend = smoothstep(0.45, 0.92, v)
        const bodyPt = this.evalBodyPoint(x + this.warpOut[0], y + this.warpOut[1], params, 0.85)
        pt = {
          x: basePt.x * (1 - lowerBlend * 0.40) + bodyPt.x * (lowerBlend * 0.40),
          y: basePt.y * (1 - lowerBlend * 0.40) + bodyPt.y * (lowerBlend * 0.40),
        }
      } else if (id === 'hair_back_R' || id === 'hair_back_L') {
        const isL = id === 'hair_back_L'
        const gv = clamp((y - this.hairBackBounds.topY) / this.hairBackBounds.h, 0, 1)
        const midW = Math.sin(gv * Math.PI * 0.88)
        const tipW = Math.pow(gv, 1.55)
        const phaseScale = isL ? 1.09 : 0.91
        const sway1 = physics.hairBackMid * 18 * phaseScale
        const sway2 = physics.hairBackTip * 36 * phaseScale
        const sideSpread = ((x - this.headPx.x) / 240) * params.breath * 4.8 * tipW
        const sx = x + sway1 * midW + sway2 * tipW + sideSpread
        const sy = y - Math.abs(sway2) * 0.14 * tipW
        const basePt = this.applyHeadTransform(sx, sy, liveHead, params, -0.45, -0.32, 0.04)
        const lowerBlend = smoothstep(0.45, 0.95, gv)
        const bodyPt = this.evalBodyPoint(sx, sy, params, 0.85)
        pt = {
          x: basePt.x * (1 - lowerBlend * 0.36) + bodyPt.x * (lowerBlend * 0.36),
          y: basePt.y * (1 - lowerBlend * 0.36) + bodyPt.y * (lowerBlend * 0.36),
        }
      } else if (id === 'whale_tail') {
        // Continuous 3-stage S-wave + aquatic traveling wave along the tail spine
        const sp = this.tailSpine
        const proj = (x - sp.rootX) * sp.dirX + (y - sp.rootY) * sp.dirY
        const s = clamp(proj / sp.maxProj, 0, 1)
        const wave1 = Math.sin(s * Math.PI * 1.15)
        const sTip = Math.pow(s, 1.55)
        const travelingWave = Math.abs(physics.whaleTail) > 0.002
          ? Math.sin(s * Math.PI * 1.75 - clockSec * 2.1) * (2.6 + Math.abs(physics.whaleTail) * 5.2) * s
          : 0
        const bxNorm = params.bodyAngleX / 15
        const dispPerp = (physics.whaleTail * 20 + bxNorm * 7.5) * wave1 + (physics.whaleTail * 36 - bxNorm * 9.0) * sTip + travelingWave
        const dispSpine = -Math.abs(physics.whaleTail) * 6.0 * sTip + (params.breath - 0.5) * 3.2 * s
        const wx = x + sp.perpX * dispPerp + sp.dirX * dispSpine
        const wy = y + sp.perpY * dispPerp + sp.dirY * dispSpine
        const rotBase = physics.whaleTail * 0.13 - ((params.bodyAngleZ * Math.PI) / 180) * 0.25
        const swung = rotateAround(wx, wy, sp.rootX, sp.rootY, rotBase * Math.min(1, s * 1.35))
        pt = this.evalBodyPoint(swung.x, swung.y, params, 0.92)
      } else if (id === 'body_inner' || id === 'body_dress') {
        const busted = this.applyBustField(x, y, physics)
        const bodyPt = this.evalBodyPoint(busted.x, busted.y, params, 1.0)
        pt = this.applyNeckDeform(bodyPt, y, liveNeck, params)
      } else if (id === 'neck_shadow') {
        const bodyPt = this.evalBodyPoint(
          x + params.angleX * 0.45,
          y - params.angleY * 0.35,
          params,
          1.0,
        )
        pt = this.applyNeckDeform(bodyPt, y, liveNeck, params)
      } else if (id === 'skirt_pleated' || id === 'apron_main' || id === 'skirt_bow_R' || id === 'skirt_bow_L') {
        const su = clamp((x - this.skirtBounds.x) / this.skirtBounds.w, 0, 1)
        const sv = clamp((y - this.skirtBounds.y) / this.skirtBounds.h, 0, 1)
        evalCubicWarpDeltaInto(su, sv, this.skirtWarpDx, this.skirtWarpDy, this.warpOut)
        let sx = x + this.warpOut[0]
        let sy = y + this.warpOut[1]
        if (id === 'skirt_bow_R' || id === 'skirt_bow_L') {
          const tipPow = v * Math.sqrt(v)
          sx += physics.ribbonSway * 10 * tipPow
          sy -= Math.abs(physics.ribbonSway) * 2.5 * tipPow
          const rot = rotateAround(sx, sy, pivotX, pivotY, physics.ribbonSway * 0.08 * tipPow)
          sx = rot.x
          sy = rot.y
        }
        pt = this.evalBodyPoint(sx, sy, params, id === 'apron_main' ? 1.08 : 1.05)
      } else if (id === 'chest_bow') {
        const sway = rotateAround(x, y, pivotX, pivotY, physics.accessorySway * 0.065 * v)
        const busted = this.applyBustField(sway.x, sway.y, physics)
        pt = this.evalBodyPoint(busted.x, busted.y, params, 1.05)
      } else if (id === 'arm_L' || id === 'arm_R') {
        const isL = id === 'arm_L'
        const sign = isL ? 1 : -1
        const armParam = isL ? params.armL : params.armR
        const cheerLift = -params.joy * 3.0
        const breathSwing = (params.breath - 0.5) * 0.032 * -sign
        const rot = sign * (physics.accessorySway * 0.05 + params.joy * 0.03) + breathSwing + armParam * 0.18 * -sign
        const moved = rotateAround(x, y + cheerLift, pivotX, pivotY, rot)
        pt = this.evalBodyPoint(moved.x, moved.y, params, 1.0)
      } else if (id === 'maid_headdress') {
        const edgeFlex = Math.pow(Math.abs(u - 0.5) * 2, 1.4)
        const hx = x
        const hy = y + physics.whaleEar * 1.8 * edgeFlex - params.breath * 1.0 * (1 - v)
        pt = this.applyHeadTransform(hx, hy, liveHead, params, 0.36, 0.66, 0.048)
      } else if (id === 'whale_ear_L' || id === 'whale_ear_R') {
        const sign = id === 'whale_ear_L' ? 1 : -1
        const flap = sign * (physics.whaleEar * 0.14 + params.joy * 0.06)
        const swung = rotateAround(x, y, pivotX, pivotY, flap)
        const scaledX = pivotX + (swung.x - pivotX) * (1 + axNorm * sign * 0.11)
        pt = this.applyHeadTransform(scaledX, swung.y, liveHead, params, -0.16, 0.12, 0.05)
      } else if (id === 'face_base') {
        evalCubicWarpDeltaInto(u, v, this.faceWarpDx, this.faceWarpDy, this.warpOut)
        const chinLock = 1 - Math.pow(Math.max(0, (v - 0.58) / 0.42), 1.5) * 0.68
        pt = this.applyHeadTransform(x + this.warpOut[0], y + this.warpOut[1], liveHead, params, 0.42 * chinLock, 0.36 * chinLock, 0.055)
      } else if (id === 'face_blush') {
        evalCubicWarpDeltaInto(u, v, this.faceWarpDx, this.faceWarpDy, this.warpOut)
        const bx = x + this.warpOut[0] + (u - 0.5) * params.cheekPuff * 4.2
        const by = y + this.warpOut[1]
        pt = this.applyHeadTransform(bx, by, liveHead, params, 0.58, 0.52, 0.052)
      } else if (id === 'nose') {
        pt = this.applyHeadTransform(x, y, liveHead, params, 0.94, 0.82, 0.04)
      } else if (id.startsWith('eye_L_') || id.startsWith('eye_R_')) {
        const isL = id.startsWith('eye_L_')
        const open = isL ? params.eyeLOpen : params.eyeROpen
        const smile = isL ? params.eyeLSmile : params.eyeRSmile
        const sideSign = isL ? 1 : -1
        const eyeAnchorY = isL ? this.eyeLAnchorY : this.eyeRAnchorY
        const eyeBounds = isL ? this.eyeLBounds : this.eyeRBounds
        const openScale = clamp(open, 0.06, 1.15)
        const drowsyDrop = Math.max(0, 1 - Math.min(1, openScale)) * 1.4
        const farForeshorten = 1 - Math.max(0, -axNorm * sideSign) * 0.11

        const guide = isL ? this.rig.eyeGuides?.L : this.rig.eyeGuides?.R
        const gu = guide
          ? clamp((x - guide.xStart) / Math.max(1, guide.xEnd - guide.xStart), 0, 1)
          : clamp((x - eyeBounds.x) / eyeBounds.w, 0, 1)
        const yOpen = guide ? evalQuad3(guide.upperOpen, gu) : this.evalUpperLashMidY(eyeBounds, gu)
        const yHalf = guide ? evalQuad3(guide.upperHalf, gu) : eyeAnchorY + (yOpen - eyeAnchorY) * SLEEPY_KEY_OPEN
        const yClosed = guide ? evalQuad3(guide.upperClosed, gu) : eyeAnchorY
        const yBot = guide ? evalQuad3(guide.lowerOpen, gu) : eyeAnchorY + 12

        let lidMidY = openScale >= SLEEPY_KEY_OPEN
          ? yHalf + (yOpen - yHalf) * ((openScale - SLEEPY_KEY_OPEN) / (1 - SLEEPY_KEY_OPEN))
          : yClosed + (yHalf - yClosed) * clamp(openScale / SLEEPY_KEY_OPEN, 0, 1)
        lidMidY -= smile * 2.0 * Math.sin(Math.PI * gu)

        if (id.endsWith('_iris')) {
          const gazeX = params.eyeBallX * 9.5 + physics.eyeJellyX * 2.2
          const gazeY = -params.eyeBallY * 6.5 + physics.eyeJellyY * 1.8 + drowsyDrop
          const scale = 1 + params.eyeStarry * 0.05 + params.joy * 0.02
          const squashX = 1 + physics.eyeJellyX * 0.034 - physics.eyeJellyY * 0.024
          const squashY = 1 - physics.eyeJellyX * 0.024 + physics.eyeJellyY * 0.036
          const sx = pivotX + (x - pivotX) * scale * squashX * farForeshorten + gazeX
          const sy = pivotY + (y - pivotY) * scale * squashY + gazeY
          pt = this.applyHeadTransform(sx, sy, liveHead, params, 0.74, 0.69, 0.05)
        } else if (id.endsWith('_starry')) {
          const gazeX = params.eyeBallX * 9.6 + physics.eyeJellyX * 3.0
          const gazeY = -params.eyeBallY * 6.5 + physics.eyeJellyY * 2.6 + drowsyDrop
          const twinkle = 0.90 + 0.12 * Math.sin(clockSec * 5.2 + (isL ? 0.8 : 0))
          const starRot = Math.sin(clockSec * 2.4 + (isL ? 0.5 : 0)) * 0.07
          const sx0 = pivotX + (x - pivotX) * twinkle * farForeshorten
          const sy0 = pivotY + (y - pivotY) * twinkle
          const rotS = rotateAround(sx0, sy0, pivotX, pivotY, starRot)
          pt = this.applyHeadTransform(rotS.x + gazeX, rotS.y + gazeY, liveHead, params, 0.76, 0.70, 0.05)
        } else if (id.endsWith('_highlight_main') || id.endsWith('_highlight_sub')) {
          const isMain = id.endsWith('_main')
          const jellyBoost = isMain ? 1.0 : 1.35
          const gx = params.eyeBallX * (isMain ? 10.2 : 8.5) + physics.eyeJellyX * 4.8 * jellyBoost
          const gy = -params.eyeBallY * (isMain ? 7.0 : 5.8) + physics.eyeJellyY * 4.4 * jellyBoost + drowsyDrop
          const squishY = isMain ? 0.72 + Math.min(1, open) * 0.28 : 1.0
          const spreadX = isMain ? 1 + (1 - Math.min(1, open)) * 0.16 : 1.0
          const hx = pivotX + (x - pivotX) * spreadX * farForeshorten + gx
          const hy = pivotY + (y - pivotY) * squishY + gy
          pt = this.applyHeadTransform(hx, hy, liveHead, params, 0.76, 0.70, 0.05)
        } else if (id.endsWith('_sclera')) {
          const topY = lidMidY + 1.0
          const botY = yBot - smile * 4.2 * Math.sin(Math.PI * u)
          const tEye = clamp((y - yOpen) / Math.max(8, yBot - yOpen), 0, 1)
          const sy = topY + tEye * Math.max(1.5, botY - topY)
          const sx = pivotX + (x - pivotX) * farForeshorten
          pt = this.applyHeadTransform(sx, sy, liveHead, params, 0.73, 0.69, 0.05)
        } else if (id.endsWith('_lashes_upper')) {
          const strokeThick = 0.86 + 0.14 * Math.min(1, openScale)
          const localScale = y < yOpen ? strokeThick * (0.58 + 0.42 * Math.min(1, openScale)) : strokeThick
          const outerEdge = isL ? u : 1 - u
          const wiggle = physics.lashWiggle * 2.2 * clamp(open, 0.25, 1) * smoothstep(0.55, 1.0, outerEdge)
          const sy = lidMidY + (y - yOpen) * localScale + wiggle
          const sx = pivotX + (x - pivotX) * farForeshorten
          pt = this.applyHeadTransform(sx, sy, liveHead, params, 0.74, 0.69, 0.05)
        } else if (id.endsWith('_crease')) {
          const drowsy = Math.max(0, 1 - Math.min(1, openScale))
          const shiftY = (lidMidY - yOpen) * 0.68 - drowsy * 1.5
          const sx = pivotX + (x - pivotX) * farForeshorten
          pt = this.applyHeadTransform(sx, y + shiftY, liveHead, params, 0.75, 0.70, 0.05)
        } else if (id.endsWith('_tear')) {
          const wobbleY = -smile * 2.2 + physics.eyeJellyY * 1.4
          const sx = pivotX + (x - pivotX) * farForeshorten + physics.eyeJellyX * 1.2
          pt = this.applyHeadTransform(sx, y + wobbleY, liveHead, params, 0.74, 0.69, 0.05)
        } else if (id.endsWith('_lashes_lower')) {
          const lift = -smile * 4.2 * Math.sin(Math.PI * u)
          const sx = pivotX + (x - pivotX) * farForeshorten
          pt = this.applyHeadTransform(sx, y + lift, liveHead, params, 0.73, 0.69, 0.05)
        } else {
          // Closed lids (calm & happy)
          const arch = evalBezierPath1D(u, 0.1, 1.0, 1.0, 0.1)
          const nodY = (1 - open) * 1.2 + (id.endsWith('_closed_happy') ? -smile * 1.6 * arch : 0)
          const sx = pivotX + (x - pivotX) * farForeshorten
          pt = this.applyHeadTransform(sx, y + nodY, liveHead, params, 0.74, 0.69, 0.05)
        }
      } else if (id.startsWith('mouth_')) {
        const open = clamp(params.mouthOpenY, 0, 1)
        const form = clamp(params.mouthForm, -1, 1)
        const funnel = clamp(params.mouthFunnel, 0, 1)
        const pucker = clamp(params.mouthPucker, 0, 1)
        const mouthX = clamp(params.mouthX, -1, 1)
        let widthScale: number
        let my: number
        if (id === 'mouth_closed' || id === 'mouth_sleepy' || id === 'mouth_shy') {
          widthScale = clamp(0.92 + form * 0.14 - pucker * 0.26, 0.65, 1.12)
          const curl = evalBezierPath1D(u, 1.0, -0.15, -0.15, 1.0)
          my = y - form * 2.2 * curl - mouthX * (u - 0.5) * 4.5
        } else if (id === 'mouth_pout') {
          widthScale = clamp(0.76 + open * 0.20 + funnel * 0.16 - pucker * 0.16, 0.62, 1.08)
          const poutScale = clamp(0.66 + open * 0.38 + funnel * 0.08 - pucker * 0.08, 0.62, 1.12)
          const upperLipY = this.mouthUpperLipY
          const dy = y - upperLipY
          my = (dy > 0 ? upperLipY + dy * poutScale : y) - mouthX * (u - 0.5) * 3.0
        } else if (id === 'mouth_talk') {
          widthScale = clamp(0.76 + open * 0.24 + form * 0.08 - funnel * 0.14 - pucker * 0.18, 0.64, 1.06)
          const talkScale = clamp(0.68 + open * 0.36 - pucker * 0.08, 0.64, 1.08)
          my = pivotY + (y - pivotY) * talkScale - mouthX * (u - 0.5) * 3.5
        } else {
          widthScale = clamp(0.80 + open * 0.20 + form * 0.10 - funnel * 0.22 - pucker * 0.26, 0.58, 1.10)
          const openScale = clamp(0.55 + open * 0.45 + funnel * 0.10 - pucker * 0.08, 0.52, 1.08)
          // Each smile layer uses the same pivot and shear in rig coordinates.
          my = pivotY + (y - pivotY) * openScale - mouthX * (x - pivotX) * 0.05
        }
        const mx = pivotX + (x - pivotX) * widthScale + mouthX * 6.5
        pt = this.applyHeadTransform(mx, my, liveHead, params, 0.76, 0.70, 0.05)
      } else if (id === 'brow_L' || id === 'brow_R') {
        const isL = id === 'brow_L'
        const browY = isL ? params.browLY : params.browRY
        const browAng = isL ? params.browLAngle : params.browRAngle
        const browForm = isL ? params.browLForm : params.browRForm
        const innerToOuter = isL ? u : 1 - u
        const dy = evalBrowCurveY(browY, browAng, innerToOuter, browForm)
        pt = this.applyHeadTransform(x, y + dy, liveHead, params, 0.76, 0.74, 0.05)
      } else if (id === 'hair_side_L' || id === 'hair_side_R') {
        const isL = id === 'hair_side_L'
        const sideSign = isL ? 1 : -1
        const sb = isL ? this.hairSideLBounds : this.hairSideRBounds
        const gv = clamp((y - sb.topY) / sb.h, 0, 1)
        const midW = Math.sin(gv * Math.PI * 0.85)
        const tipW = Math.pow(gv, 1.7)
        const dx = physics.hairSideMid * 15 * midW + physics.hairSideTip * 22 * tipW
        const dy = -Math.abs(physics.hairSideTip) * 4.0 * tipW
        const rot = rotateAround(x + dx, y + dy, sb.rootX, sb.rootY, physics.hairSideMid * 0.07)
        const parallaxX = 0.76 + axNorm * sideSign * 0.12
        pt = this.applyHeadTransform(rot.x, rot.y, liveHead, params, parallaxX, 0.76, 0.05)
      } else if (id === 'hair_bangs') {
        const tipW = smoothstep(0.22, 1.0, v)
        const dx = physics.hairFront * 14 * tipW + (shadowOffset?.x ?? 0)
        const dy = -Math.abs(physics.hairFront) * 2.2 * tipW + (shadowOffset?.y ?? 0)
        // Forehead cast shadow tracks face_base parallax so shadow never swims off forehead
        const pxMul = shadowOffset ? 0.42 : 0.88
        const pyMul = shadowOffset ? 0.36 : 0.82
        pt = this.applyHeadTransform(x + dx, y + dy, liveHead, params, pxMul, pyMul, 0.05)
      } else if (id === 'ahoge') {
        const tipW = smoothstep(1.0, 0.0, v)
        const ay = pivotY + (y - pivotY) * (1 + physics.whaleEar * 0.075)
        const ax = x + physics.ahoge * 10 * tipW * tipW
        const bounce = rotateAround(ax, ay, pivotX, pivotY, physics.ahoge * 0.24)
        pt = this.applyHeadTransform(bounce.x, bounce.y, liveHead, params, 0.72, 0.88, 0.04)
      } else {
        pt = this.applyHeadTransform(x, y, liveHead, params, 0.65, 0.65, 0.05)
      }

      // Bottom-anchored uniform NDC mapping (~3% padding) prevents ahoge & whale_tail edge clipping
      vertexData[i * 4] = (pt.x * invW - 1) * VIEWPORT_SCALE
      vertexData[i * 4 + 1] = -1 + (2 - pt.y * invH) * VIEWPORT_SCALE
    }
  }

  private uploadPart(
    part: RuntimePart,
    liveNeck: Vec2,
    liveHead: Vec2,
    params: Live2DParams,
    physics: PhysicsOutputs,
    clockSec: number,
    shadowOffset?: Vec2,
  ): void {
    const { gl } = this
    this.deformPartVertices(part, liveNeck, liveHead, params, physics, clockSec, shadowOffset)
    gl.bindVertexArray(part.vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, part.vbo)
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, part.vertexData)
  }

  private drawUploadedPart(
    part: RuntimePart,
    alpha: number,
    mode: 0 | 1 | 2 | 3 | 4,
    sparkleBoost = 0,
  ): void {
    const { gl } = this
    gl.bindVertexArray(mode === 4 ? part.wireVao : part.vao)
    if (mode !== 4) {
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, part.texture)
      gl.uniform1i(this.uTex, 0)
    }
    gl.uniform1f(this.uAlpha, alpha)
    gl.uniform1f(this.uSparkleBoost, sparkleBoost)
    gl.uniform1i(this.uMode, mode)
    if (mode === 4) {
      gl.drawElements(gl.LINES, part.wireIndexCount, gl.UNSIGNED_SHORT, 0)
    } else {
      gl.drawElements(gl.TRIANGLES, part.indexCount, gl.UNSIGNED_SHORT, 0)
    }
  }

  /** Hit-tests rendered alpha at client coordinates and classifies anatomical region for touch interaction. */
  hitTestRegion(clientX: number, clientY: number): 'head' | 'face' | 'body' | null {
    if (this.disposed || this.gl.isContextLost()) return null
    const rect = this.canvas.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return null
    const nx = (clientX - rect.left) / rect.width
    const ny = (clientY - rect.top) / rect.height
    if (nx < 0 || nx > 1 || ny < 0 || ny > 1) return null
    const px = Math.min(this.canvas.width - 1, Math.max(0, Math.floor(nx * this.canvas.width)))
    const py = Math.min(this.canvas.height - 1, Math.max(0, Math.floor((1 - ny) * this.canvas.height)))
    this.hitPixel[3] = 0
    this.gl.readPixels(px, py, 1, 1, this.gl.RGBA, this.gl.UNSIGNED_BYTE, this.hitPixel)
    if (this.hitPixel[3] < 16) return null
    const ndcY = 1 - 2 * ny
    const aPosY = (ndcY - this.lastPanY) / Math.max(1e-4, this.lastAspectY * this.lastZoom)
    const modelY = (-1 + 2 * VIEWPORT_SCALE - aPosY) / (2 * VIEWPORT_SCALE)
    if (modelY < 0.30) return 'head'
    if (modelY < 0.54) return 'face'
    return 'body'
  }

  render(
    params: Live2DParams,
    physics: PhysicsOutputs,
    view?: RenderViewOptions,
    clockSec = performance.now() / 1000,
  ): void {
    if (this.disposed || this.gl.isContextLost()) return
    const { gl } = this

    this.prepareLattices(params, physics)

    // Unified Body -> Neck -> Head Forward Kinematics evaluated ONCE per frame
    const liveNeck = this.evalBodyPoint(this.neckPx.x, this.neckPx.y, params, 1.0)
    const rawHeadOnBody = this.evalBodyPoint(this.headPx.x, this.headPx.y, params, 1.0)
    const liveHead = this.applyNeckDeform(rawHeadOnBody, this.headPx.y, liveNeck, params)

    const modelAspect = this.W / Math.max(1, this.H)
    const viewAspect = gl.drawingBufferWidth / Math.max(1, gl.drawingBufferHeight)
    this.lastAspectX = viewAspect > modelAspect ? modelAspect / viewAspect : 1.0
    this.lastAspectY = viewAspect > modelAspect ? 1.0 : viewAspect / modelAspect
    this.lastZoom = view?.zoom ?? 1.0
    this.lastPanX = view?.panX ?? 0.0
    this.lastPanY = view?.panY ?? 0.0

    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight)
    gl.stencilMask(0xff)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.STENCIL_BUFFER_BIT)
    gl.useProgram(this.program)
    gl.uniform2f(this.uAspect, this.lastAspectX, this.lastAspectY)
    gl.uniform1f(this.uZoom, this.lastZoom)
    gl.uniform2f(this.uPan, this.lastPanX, this.lastPanY)

    const partStates = view?.partStates
    const equipped = view?.equippedAccessories
    const overBangsQueue: Array<{ part: RuntimePart; passAlpha: number }> = []
    const visibleParts: RuntimePart[] = []
    const bangsPart = this.partById.get('hair_bangs')

    for (const part of this.parts) {
      if (part.accessory && !equipped?.includes(part.accessory.id)) continue
      const def = part.def
      const override = partStates?.[def.id]
      if (override?.visible === false) continue

      const stateAlpha = this.partOpacity(def.id, params) * (override?.opacity ?? 1)
      if (stateAlpha <= 0.004) continue
      visibleParts.push(part)

      const overAlpha = def.overBangsAlpha ?? 0
      if (overAlpha > 0) {
        const passAlpha = stateAlpha * overAlpha
        if (passAlpha > 0.004) {
          overBangsQueue.push({ part, passAlpha })
        }
      }

      // Deform & upload VBO ONCE per part per frame
      this.uploadPart(part, liveNeck, liveHead, params, physics, clockSec)

      const stencilWrite = def.stencilWrite ?? (def.id === 'hair_bangs' ? 6 : undefined)
      if (stencilWrite !== undefined) {
        gl.enable(gl.STENCIL_TEST)
        gl.stencilMask(0xff)
        gl.stencilFunc(gl.ALWAYS, stencilWrite, 0xff)
        gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE)
        gl.colorMask(false, false, false, false)
        this.drawUploadedPart(part, 1, 1, 0)
        gl.colorMask(true, true, true, true)
        gl.stencilMask(0x00)
        gl.disable(gl.STENCIL_TEST)
      }

      if (def.stencilTest !== undefined) {
        gl.enable(gl.STENCIL_TEST)
        gl.stencilMask(0x00)
        gl.stencilFunc(gl.EQUAL, def.stencilTest, 0xff)
        gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP)
      } else {
        gl.disable(gl.STENCIL_TEST)
      }

      const sparkle = this.partSparkleBoost(def.id, params)
      this.drawUploadedPart(part, stateAlpha, stateAlpha < 0.999 ? 2 : 0, sparkle)

      // Immediately after face_base (stencil ref 5), cast dynamic bangs forehead shadow (u_mode == 3)
      if (def.id === 'face_base' && bangsPart && partStates?.['hair_bangs']?.visible !== false) {
        const axNorm = params.angleX / 30
        const ayNorm = params.angleY / 30
        gl.enable(gl.STENCIL_TEST)
        gl.stencilMask(0x00)
        gl.stencilFunc(gl.EQUAL, 5, 0xff)
        gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP)
        this.uploadPart(
          bangsPart,
          liveNeck,
          liveHead,
          params,
          physics,
          clockSec,
          { x: 2.0 - axNorm * 5.5, y: 8.5 - ayNorm * 4.0 },
        )
        this.drawUploadedPart(bangsPart, 0.14 * (partStates?.['hair_bangs']?.opacity ?? 1), 3, 0)
        gl.disable(gl.STENCIL_TEST)
      }

      // Immediately after hair_bangs (stencil ref 6, BEFORE maid_headdress), render masked 透眉 & 透眼 pass
      if (def.id === 'hair_bangs' && overBangsQueue.length > 0) {
        gl.enable(gl.STENCIL_TEST)
        gl.stencilMask(0x00)
        gl.stencilFunc(gl.EQUAL, stencilWrite ?? 6, 0xff)
        gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP)
        for (const item of overBangsQueue) {
          this.drawUploadedPart(item.part, item.passAlpha, 2, 0)
        }
        gl.disable(gl.STENCIL_TEST)
        overBangsQueue.length = 0
      }
    }

    if (view?.showWireframe) {
      gl.disable(gl.STENCIL_TEST)
      for (const part of visibleParts) {
        this.drawUploadedPart(part, 0.45, 4, 0)
      }
    }

    gl.disable(gl.STENCIL_TEST)
    gl.bindVertexArray(null)
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    const { gl } = this
    for (const part of this.parts) {
      gl.deleteTexture(part.texture)
      gl.deleteBuffer(part.vbo)
      gl.deleteBuffer(part.ibo)
      gl.deleteBuffer(part.wireIbo)
      gl.deleteVertexArray(part.vao)
      gl.deleteVertexArray(part.wireVao)
    }
    gl.deleteProgram(this.program)
    gl.getExtension('WEBGL_lose_context')?.loseContext()
  }
}

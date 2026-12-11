import type { AccessoryId } from '../../../core/types'

export type RigPartGroup = 'hair' | 'body' | 'head' | 'face' | 'accessory'

export interface RigBounds {
  x: number
  y: number
  w: number
  h: number
}

export interface RigPoint {
  x: number
  y: number
}

export interface RigBustConfig {
  left: RigPoint
  right: RigPoint
  radius: RigPoint
  amount: number
}

export interface EyeGuideCurves {
  xStart: number
  xEnd: number
  upperOpen: [number, number, number]
  upperHalf: [number, number, number]
  upperClosed: [number, number, number]
  lowerOpen: [number, number, number]
}

export interface RigPartDef {
  id: string
  group: RigPartGroup
  src: string
  zIndex: number
  bounds: RigBounds
  pivot: RigPoint
  meshCols: number
  meshRows: number
  side?: 'L' | 'R'
  /** Writes alpha > 0.08 into this stencil ref (1=eyeR, 2=eyeL, 3=mouth, 4=body, 5=face, 6=hair_bangs). */
  stencilWrite?: number
  /** Renders only where stencil buffer equals this ref. */
  stencilTest?: number
  /** Optional second translucent pass over bangs (透眉 0.68 / 透眼 0.28). */
  overBangsAlpha?: number
  /** If true, renders an additional forehead shadow pass clipped to face stencil (ref 5). */
  castsForeheadShadow?: boolean
}

export interface RigDefinition {
  version: number
  character: string
  canvasWidth: number
  canvasHeight: number
  bodyPivot: RigPoint
  neckPivot: RigPoint
  headPivot: RigPoint
  bust?: RigBustConfig
  eyeGuides?: { L: EyeGuideCurves; R: EyeGuideCurves }
  parts: RigPartDef[]
}

export interface Live2DParams {
  angleX: number
  angleY: number
  angleZ: number
  bodyAngleX: number
  bodyAngleY: number
  bodyAngleZ: number
  armL: number
  armR: number
  eyeBallX: number
  eyeBallY: number
  eyeLOpen: number
  eyeROpen: number
  eyeLSmile: number
  eyeRSmile: number
  eyeStarry: number
  tear: number
  browLY: number
  browRY: number
  browLAngle: number
  browRAngle: number
  browLForm: number
  browRForm: number
  mouthOpenY: number
  mouthForm: number
  mouthFunnel: number
  mouthPucker: number
  mouthX: number
  sleepyMouth: number
  shyMouth: number
  cheekPuff: number
  blush: number
  breath: number
  joy: number
  syllablePop: number
  poseOffsetX: number
  poseOffsetY: number
}

export interface PhysicsOutputs {
  hairFront: number
  hairSideMid: number
  hairSideTip: number
  hairBackMid: number
  hairBackTip: number
  ahoge: number
  whaleEar: number
  whaleTail: number
  skirtSway: number
  ribbonSway: number
  eyeJellyX: number
  eyeJellyY: number
  lashWiggle: number
  accessorySway: number
  bustX: number
  bustY: number
}

export interface PhysicsTuningConfig {
  enabled: boolean
  hairStiffness: number
  hairDamping: number
  skirtIntensity: number
  eyeJellyIntensity: number
  earBounce: number
  breathEnabled: boolean
  breathAmp: number
  autoBlink: boolean
  bustIntensity: number
}

export interface RenderViewOptions {
  zoom: number
  panX: number
  panY: number
  showWireframe: boolean
  partStates?: Record<string, { visible?: boolean; opacity?: number }>
  equippedAccessories?: AccessoryId[]
}

export function createDefaultPhysicsTuning(): PhysicsTuningConfig {
  return {
    enabled: true,
    hairStiffness: 1.0,
    hairDamping: 1.0,
    skirtIntensity: 1.0,
    eyeJellyIntensity: 1.0,
    earBounce: 1.0,
    breathEnabled: true,
    breathAmp: 1.0,
    autoBlink: true,
    bustIntensity: 1.0,
  }
}

export function createDefaultViewOptions(): RenderViewOptions {
  return {
    zoom: 1.0,
    panX: 0.0,
    panY: 0.0,
    showWireframe: false,
  }
}

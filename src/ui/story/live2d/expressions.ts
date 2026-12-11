import type { PortraitEmotion } from '../../../core/types'
import { evaluateCueAtProgress, type Live2DCue } from './emotionDirector'
import type { Live2DParams } from './types'
import { evaluateSpeechMouth, VOWEL_TARGETS, type Viseme } from './viseme'

export interface EmotionPreset {
  angleX: number
  angleY: number
  angleZ: number
  bodyAngleX: number
  bodyAngleY: number
  bodyAngleZ: number
  armL: number
  armR: number
  eyeOpen: number
  eyeSmile: number
  eyeStarry: number
  tear: number
  browY: number
  browAngle: number
  browForm: number
  restMouthOpen: number
  mouthForm: number
  mouthFunnel: number
  mouthPucker: number
  sleepyMouth: number
  shyMouth: number
  cheekPuff: number
  blush: number
  joy: number
}

const PRESETS: Record<PortraitEmotion, EmotionPreset> = {
  normal: {
    angleX: 0,
    angleY: 0,
    angleZ: 0,
    bodyAngleX: 0,
    bodyAngleY: 0,
    bodyAngleZ: 0,
    armL: 0,
    armR: 0,
    eyeOpen: 1.0,
    eyeSmile: 0.0,
    eyeStarry: 0.0,
    tear: 0.0,
    browY: 0.0,
    browAngle: 0.0,
    browForm: 0.0,
    restMouthOpen: 0.0,
    mouthForm: 0.12,
    mouthFunnel: 0.0,
    mouthPucker: 0.0,
    sleepyMouth: 0.0,
    shyMouth: 0.0,
    cheekPuff: 0.0,
    blush: 0.22,
    joy: 0.0,
  },
  happy: {
    angleX: 5.5,
    angleY: 4.5,
    angleZ: 6.2,
    bodyAngleX: 2.5,
    bodyAngleY: 2.0,
    bodyAngleZ: 3.4,
    armL: 0.28,
    armR: 0.28,
    eyeOpen: 0.96,
    eyeSmile: 0.55,
    eyeStarry: 0.28,
    tear: 0.0,
    browY: 0.45,
    browAngle: 0.25,
    browForm: 0.32,
    restMouthOpen: 0.72,
    mouthForm: 0.90,
    mouthFunnel: 0.08,
    mouthPucker: 0.0,
    sleepyMouth: 0.0,
    shyMouth: 0.0,
    cheekPuff: 0.22,
    blush: 0.55,
    joy: 1.0,
  },
  laugh: {
    angleX: 3.0,
    angleY: 5.5,
    angleZ: 7.5,
    bodyAngleX: 3.0,
    bodyAngleY: 2.8,
    bodyAngleZ: 4.2,
    armL: 0.42,
    armR: 0.42,
    eyeOpen: 0.0,
    eyeSmile: 1.0,
    eyeStarry: 0.0,
    tear: 0.0,
    browY: 0.62,
    browAngle: 0.35,
    browForm: 0.38,
    restMouthOpen: 0.88,
    mouthForm: 1.0,
    mouthFunnel: 0.05,
    mouthPucker: 0.0,
    sleepyMouth: 0.0,
    shyMouth: 0.0,
    cheekPuff: 0.38,
    blush: 0.78,
    joy: 1.0,
  },
  shy: {
    angleX: -8.0,
    angleY: -7.0,
    angleZ: -8.0,
    bodyAngleX: -3.5,
    bodyAngleY: -2.5,
    bodyAngleZ: -3.8,
    armL: -0.18,
    armR: 0.12,
    eyeOpen: 0.90,
    eyeSmile: 0.14,
    eyeStarry: 0.0,
    tear: 1.0,
    browY: -0.15,
    browAngle: -0.68,
    browForm: -0.30,
    restMouthOpen: 0.0,
    mouthForm: -0.10,
    mouthFunnel: 0.0,
    mouthPucker: 0.0,
    sleepyMouth: 0.0,
    shyMouth: 1.0,
    cheekPuff: 0.22,
    blush: 1.0,
    joy: 0.25,
  },
  surprised: {
    angleX: 0.0,
    angleY: 6.8,
    angleZ: -3.5,
    bodyAngleX: 0.0,
    bodyAngleY: 3.2,
    bodyAngleZ: -1.5,
    armL: 0.35,
    armR: 0.35,
    eyeOpen: 1.12,
    eyeSmile: 0.0,
    eyeStarry: 1.0,
    tear: 0.0,
    browY: 0.90,
    browAngle: 0.22,
    browForm: 0.55,
    restMouthOpen: 0.78,
    mouthForm: -0.92,
    mouthFunnel: 0.92,
    mouthPucker: 0.42,
    sleepyMouth: 0.0,
    shyMouth: 0.0,
    cheekPuff: 0.0,
    blush: 0.36,
    joy: 0.45,
  },
  sleepy: {
    angleX: -1.5,
    angleY: -3.2,
    angleZ: 2.2,
    bodyAngleX: -0.8,
    bodyAngleY: -1.4,
    bodyAngleZ: 1.2,
    armL: -0.22,
    armR: -0.22,
    eyeOpen: 0.46,
    eyeSmile: 0.0,
    eyeStarry: 0.0,
    tear: 0.0,
    browY: -0.76,
    browAngle: -0.62,
    browForm: -0.58,
    restMouthOpen: 0.0,
    mouthForm: 0.0,
    mouthFunnel: 0.0,
    mouthPucker: 0.0,
    sleepyMouth: 1.0,
    shyMouth: 0.0,
    cheekPuff: 0.24,
    blush: 0.38,
    joy: 0.0,
  },
}

export function emotionPreset(emotion: PortraitEmotion): EmotionPreset {
  return PRESETS[emotion]
}

export function createNeutralParams(): Live2DParams {
  return {
    angleX: 0,
    angleY: 0,
    angleZ: 0,
    bodyAngleX: 0,
    bodyAngleY: 0,
    bodyAngleZ: 0,
    armL: 0,
    armR: 0,
    eyeBallX: 0,
    eyeBallY: 0,
    eyeLOpen: 1,
    eyeROpen: 1,
    eyeLSmile: 0,
    eyeRSmile: 0,
    eyeStarry: 0,
    tear: 0,
    browLY: 0,
    browRY: 0,
    browLAngle: 0,
    browRAngle: 0,
    browLForm: 0,
    browRForm: 0,
    mouthOpenY: 0,
    mouthForm: 0.12,
    mouthFunnel: 0,
    mouthPucker: 0,
    mouthX: 0,
    sleepyMouth: 0,
    shyMouth: 0,
    cheekPuff: 0,
    blush: 0.22,
    breath: 0,
    joy: 0,
    syllablePop: 0,
    poseOffsetX: 0,
    poseOffsetY: 0,
  }
}

export function applyEmotionPreset(out: Live2DParams, emotion: PortraitEmotion): Live2DParams {
  const p = PRESETS[emotion]
  out.angleX = p.angleX
  out.angleY = p.angleY
  out.angleZ = p.angleZ
  out.bodyAngleX = p.bodyAngleX
  out.bodyAngleY = p.bodyAngleY
  out.bodyAngleZ = p.bodyAngleZ
  out.armL = p.armL
  out.armR = p.armR
  out.eyeBallX = 0
  out.eyeBallY = 0
  out.eyeLOpen = p.eyeOpen
  out.eyeROpen = p.eyeOpen
  out.eyeLSmile = p.eyeSmile
  out.eyeRSmile = p.eyeSmile
  out.eyeStarry = p.eyeStarry
  out.tear = p.tear
  out.browLY = p.browY
  out.browRY = p.browY
  out.browLAngle = p.browAngle
  out.browRAngle = p.browAngle
  out.browLForm = p.browForm
  out.browRForm = p.browForm
  out.mouthOpenY = p.restMouthOpen
  out.mouthForm = p.mouthForm
  out.mouthFunnel = p.mouthFunnel
  out.mouthPucker = p.mouthPucker
  out.mouthX = 0
  out.sleepyMouth = p.sleepyMouth
  out.shyMouth = p.shyMouth
  out.cheekPuff = p.cheekPuff
  out.blush = p.blush
  out.joy = p.joy
  out.syllablePop = 0
  out.poseOffsetX = 0
  out.poseOffsetY = 0
  return out
}

export interface ExpressionFrameInput {
  emotion: PortraitEmotion
  emotionAge: number
  speaking: boolean
  mouthEnvelope: number
  syllablePop: number
  blinkAmount: number
  pointerX: number
  pointerY: number
  clockSec: number
  dt: number
  /** Optional custom mouth smoothing time constant (e.g. 0.015s for pre-smoothed real voice RMS). */
  mouthTau?: number
  /** Current line text and typed offset for phonetic AIUEO mouth shaping. */
  text?: string
  typed?: number
  /** Acoustic voice DSP cues from VoicePlayer. */
  audioZcr?: number
  audioBrightness?: number
  /** Optional explicit vowel override (used by Studio AIUEO pills). */
  forcedVowel?: Viseme | null
  /** Decaying touch interaction pulses [0..1]. */
  headPat?: number
  cheekPoke?: number
  /** Optional AI / story performance cue (supports gestures, gaze, and mid-line emotion beats). */
  cue?: Live2DCue
  /** Normalized progress through the current line [0..1] for mid-line emotion beats. */
  lineProgress?: number
  /** Optional Studio physics breath tuning. */
  breathEnabled?: boolean
  breathAmp?: number
}

const TWO_PI = Math.PI * 2
const breathPhases = new WeakMap<Live2DParams, number>()

function expLerp(current: number, target: number, dt: number, tau: number): number {
  const alpha = 1 - Math.exp(-Math.min(0.1, Math.max(0.001, dt)) / Math.max(0.005, tau))
  return current + (target - current) * alpha
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

/**
 * Smoothly updates Live2DParams in place from game emotion, phonetic+acoustic AIUEO lip sync,
 * touch interactions (head pat / cheek poke), blink, and high-responsiveness cursor gaze (±22° yaw).
 */
export function updateLive2DParams(out: Live2DParams, input: ExpressionFrameInput): Live2DParams {
  const resolved = evaluateCueAtProgress(input.cue, input.emotion, input.lineProgress ?? 0)
  const activeEmotion = resolved.emotion
  const preset = PRESETS[activeEmotion]
  const t = clamp(input.emotionAge, 0, 1)
  const dt = input.dt
  const dtClamped = clamp(dt, 0.001, 0.1)
  const breathSpeed = activeEmotion === 'sleepy' ? 1.25 : 1.75
  const prevBreathPhase = breathPhases.get(out)
  const breathPhase = prevBreathPhase === undefined
    ? (input.clockSec * breathSpeed) % TWO_PI
    : (prevBreathPhase + dtClamped * breathSpeed) % TWO_PI
  breathPhases.set(out, breathPhase)
  const breathAmp = input.breathEnabled === false ? 0 : (input.breathAmp ?? 1.0)
  const breath = clamp((0.5 + 0.5 * Math.sin(breathPhase)) * breathAmp, 0, 1.4)

  const headPat = clamp(input.headPat ?? 0, 0, 1)
  const cheekPoke = clamp(input.cheekPoke ?? 0, 0, 1)

  // Subtle idle micro-sway so character always feels warmly alive
  const idleX = Math.sin(input.clockSec * 0.68) * 2.2
  const sleepyNod = activeEmotion === 'sleepy' ? Math.sin(input.clockSec * 1.15) * 1.6 : 0
  const idleY = Math.sin(input.clockSec * 0.92 + 1.1) * 1.4 + sleepyNod
  const idleZ = Math.sin(input.clockSec * 0.55 + 0.5) * 1.6

  // Emotion-entry micro pose choreography + AI/Director gesture offsets
  let poseOffsetX = 0
  let poseOffsetY = 0
  let extraAngleZ = 0
  if (activeEmotion === 'shy') {
    poseOffsetY = 3.2 * Math.sin(Math.PI * t)
    poseOffsetX = 2.4 * Math.sin(t * Math.PI * 4) * Math.sin(Math.PI * t)
    extraAngleZ = 2.5 * Math.sin(t * Math.PI * 4) * Math.sin(Math.PI * t)
  } else if (activeEmotion === 'surprised') {
    poseOffsetY = -7.2 * Math.sin(Math.PI * t) * (1 - t)
  } else if (activeEmotion === 'laugh') {
    poseOffsetY = -4.2 * Math.abs(Math.sin(Math.PI * 2 * t)) * (1 - t)
  } else if (activeEmotion === 'sleepy') {
    poseOffsetY = 3.8 * Math.sin(Math.PI * t)
  }

  let gestureAngleX = 0
  let gestureAngleY = 0
  let gestureAngleZ = 0
  let gestureJoy = 0
  switch (resolved.gesture) {
    case 'tilt':
      gestureAngleZ = 7.5
      gestureAngleX = -4.0
      break
    case 'nod':
      gestureAngleY = Math.sin(input.clockSec * 3.8) * 3.2 - 1.5
      break
    case 'shake':
      gestureAngleX = Math.sin(input.clockSec * 7.2) * 5.2
      break
    case 'cheer':
      gestureAngleZ = Math.sin(input.clockSec * 4.4) * 4.2
      gestureAngleY = 2.5 + Math.abs(Math.sin(input.clockSec * 4.4)) * 2.2
      gestureJoy = 0.35
      break
    case 'shy_look_away':
      gestureAngleX = -6.5
      gestureAngleZ = -5.5
      break
    case 'drowsy_nod':
      gestureAngleY = -2.2 + Math.sin(input.clockSec * 1.35) * 2.4
      break
    case 'ear_perk':
      gestureAngleY = 4.0
      gestureJoy = 0.25
      break
  }

  let gazeXBias = 0
  let gazeYBias = 0
  switch (resolved.gaze) {
    case 'left':
      gazeXBias = -0.65
      break
    case 'right':
      gazeXBias = 0.65
      break
    case 'up':
      gazeYBias = 0.55
      break
    case 'down':
      gazeYBias = -0.55
      break
    case 'shy_away':
      gazeXBias = -0.52
      gazeYBias = -0.32
      break
  }

  const pointerX = clamp(input.pointerX, -1, 1)
  const pointerY = clamp(input.pointerY, -1, 1)

  const targetAngleX = clamp(preset.angleX + pointerX * 22.0 + idleX - cheekPoke * 8.0 + gestureAngleX, -26, 26)
  const targetAngleY = clamp(
    preset.angleY - pointerY * 16.0 + idleY - input.blinkAmount * 1.8 + input.syllablePop * 1.3 - headPat * 4.5 + gestureAngleY,
    -20,
    20,
  )
  const targetAngleZ = clamp(
    preset.angleZ - pointerX * 7.0 + idleZ + extraAngleZ + headPat * 5.0 - cheekPoke * 6.5 + gestureAngleZ,
    -15,
    15,
  )
  const targetBodyX = clamp(preset.bodyAngleX + pointerX * 9.0 + idleX * 0.35 + gestureAngleX * 0.3, -14, 14)
  const targetBodyY = clamp(preset.bodyAngleY - pointerY * 4.2 + gestureAngleY * 0.25, -10, 10)
  const targetBodyZ = clamp(preset.bodyAngleZ - pointerX * 5.0 + idleZ * 0.45 + gestureAngleZ * 0.35, -12, 12)
  const targetArmL = clamp(preset.armL - pointerX * 0.14 - pointerY * 0.08 + headPat * 0.25 + gestureJoy * 0.2, -1, 1)
  const targetArmR = clamp(preset.armR + pointerX * 0.14 - pointerY * 0.08 + headPat * 0.25 + gestureJoy * 0.2, -1, 1)

  const canBlink = activeEmotion !== 'laugh'
  const patSquint = headPat * 0.85
  const eyeOpenBase = canBlink ? preset.eyeOpen * (1 - input.blinkAmount) : preset.eyeOpen
  const eyeOpenTarget = clamp(eyeOpenBase * (1 - patSquint), 0, 1.15)
  const eyeSmileTarget = clamp(Math.max(preset.eyeSmile, headPat * 0.88), 0, 1)

  // AIUEO Phonetic + Acoustic Mouth Shaping
  let targetMouthOpen = preset.restMouthOpen
  let targetMouthForm = preset.mouthForm
  let targetMouthFunnel = preset.mouthFunnel
  let targetMouthPucker = preset.mouthPucker
  let targetSleepyMouth = preset.sleepyMouth
  let targetShyMouth = preset.shyMouth

  if (input.forcedVowel) {
    const vp = VOWEL_TARGETS[input.forcedVowel]
    targetMouthOpen = vp.open
    targetMouthForm = vp.form
    targetMouthFunnel = vp.funnel
    targetMouthPucker = vp.pucker
    if (input.forcedVowel !== 'REST') {
      targetSleepyMouth = 0
      targetShyMouth = 0
    }
  } else if (input.speaking) {
    const speech = evaluateSpeechMouth({
      speaking: true,
      mouthEnvelope: input.mouthEnvelope,
      text: input.text,
      typed: input.typed,
      clockSec: input.clockSec,
      zcr: input.audioZcr,
      brightness: input.audioBrightness,
      baseForm: activeEmotion === 'normal' ? 0.36 : preset.mouthForm,
    })
    targetMouthOpen = speech.open
    targetMouthForm = speech.form
    targetMouthFunnel = speech.funnel
    targetMouthPucker = speech.pucker
  }

  out.angleX = expLerp(out.angleX, targetAngleX, dt, 0.13)
  out.angleY = expLerp(out.angleY, targetAngleY, dt, 0.13)
  out.angleZ = expLerp(out.angleZ, targetAngleZ, dt, 0.15)
  out.bodyAngleX = expLerp(out.bodyAngleX, targetBodyX, dt, 0.20)
  out.bodyAngleY = expLerp(out.bodyAngleY, targetBodyY, dt, 0.20)
  out.bodyAngleZ = expLerp(out.bodyAngleZ, targetBodyZ, dt, 0.20)
  out.armL = expLerp(out.armL, targetArmL, dt, 0.18)
  out.armR = expLerp(out.armR, targetArmR, dt, 0.18)

  out.eyeBallX = expLerp(out.eyeBallX, clamp(pointerX * 0.86 + idleX * 0.04 + gazeXBias, -1, 1), dt, 0.075)
  out.eyeBallY = expLerp(out.eyeBallY, clamp(-pointerY * 0.72 + idleY * 0.03 + gazeYBias, -1, 1), dt, 0.075)

  out.eyeLOpen = expLerp(out.eyeLOpen, eyeOpenTarget, dt, 0.035)
  out.eyeROpen = expLerp(out.eyeROpen, eyeOpenTarget, dt, 0.035)
  const eyeSmileTau = activeEmotion === 'laugh' || headPat > 0.2 ? 0.035 : 0.1
  out.eyeLSmile = expLerp(out.eyeLSmile, eyeSmileTarget, dt, eyeSmileTau)
  out.eyeRSmile = expLerp(out.eyeRSmile, eyeSmileTarget, dt, eyeSmileTau)
  out.eyeStarry = expLerp(out.eyeStarry, resolved.eyeStarry ?? preset.eyeStarry, dt, 0.12)
  out.tear = expLerp(out.tear, resolved.tear ?? preset.tear, dt, 0.14)

  out.browLY = expLerp(out.browLY, preset.browY + input.syllablePop * 0.14 + headPat * 0.18, dt, 0.12)
  out.browRY = expLerp(out.browRY, preset.browY + input.syllablePop * 0.14 + headPat * 0.18, dt, 0.12)
  out.browLAngle = expLerp(out.browLAngle, preset.browAngle, dt, 0.12)
  out.browRAngle = expLerp(out.browRAngle, preset.browAngle, dt, 0.12)
  out.browLForm = expLerp(out.browLForm, preset.browForm, dt, 0.12)
  out.browRForm = expLerp(out.browRForm, preset.browForm, dt, 0.12)

  out.mouthOpenY = expLerp(out.mouthOpenY, clamp(targetMouthOpen, 0, 1), dt, input.mouthTau ?? 0.04)
  out.mouthForm = expLerp(out.mouthForm, clamp(targetMouthForm, -1, 1), dt, 0.085)
  out.mouthFunnel = expLerp(out.mouthFunnel, clamp(targetMouthFunnel, 0, 1), dt, 0.07)
  out.mouthPucker = expLerp(out.mouthPucker, clamp(targetMouthPucker, 0, 1), dt, 0.07)
  out.mouthX = expLerp(out.mouthX, cheekPoke * 0.45, dt, 0.1)
  out.sleepyMouth = expLerp(out.sleepyMouth, targetSleepyMouth, dt, 0.12)
  out.shyMouth = expLerp(out.shyMouth, targetShyMouth, dt, 0.12)
  out.cheekPuff = expLerp(out.cheekPuff, clamp(preset.cheekPuff + cheekPoke * 0.72, 0, 1), dt, 0.14)
  out.blush = expLerp(out.blush, clamp((resolved.blush ?? preset.blush) + Math.max(headPat, cheekPoke) * 0.5, 0, 1), dt, 0.16)
  out.breath = breath
  out.joy = expLerp(out.joy, clamp((resolved.joy ?? preset.joy) + gestureJoy + headPat * 0.7, 0, 1), dt, 0.18)
  out.syllablePop = input.syllablePop
  out.poseOffsetX = poseOffsetX
  out.poseOffsetY = poseOffsetY

  return out
}

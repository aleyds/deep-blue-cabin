import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseReply } from '../src/core/ai/aiClient'
import { createGame } from '../src/core/simulation'
import { bernstein3, evalBezier1D, evalBezierPath1D, evalBezierSurface4x4, evalCubicWarpDeltaInto, MultiPendulumChain, OneEuroFilter } from '../src/ui/story/live2d/bezierWarp'
import {
  composeCompanionCue,
  EMOTION_LABELS,
  evaluateCueAtProgress,
  inferTextLive2DCue,
  resolveRoomAvatarExpression,
  sanitizeLive2DCue,
} from '../src/ui/story/live2d/emotionDirector'
import { applyEmotionPreset, createNeutralParams, emotionPreset, updateLive2DParams } from '../src/ui/story/live2d/expressions'
import { DafeiyuPhysicsRig } from '../src/ui/story/live2d/physics'
import type { RigDefinition } from '../src/ui/story/live2d/types'
import { buildTextVisemeTimeline, charToViseme, evaluateSpeechMouth, VOWEL_TARGETS } from '../src/ui/story/live2d/viseme'
import { computePartOpacity, evalBrowCurveY, smoothstep } from '../src/ui/story/live2d/webglRenderer'
import { emotions } from '../src/ui/story/portraitFrames'

describe('Live2D Dafeiyu portrait rig & engine', () => {
  const smileParts = ['mouth_cavity', 'mouth_tongue', 'mouth_teeth', 'mouth_lip_open']

  it('ships a valid 56-part rig.json with existing WebP textures, bust metadata, and normalized pivots', () => {
    const rigUrl = new URL('../public/assets/live2d/dafeiyu/rig.json', import.meta.url)
    const rig = JSON.parse(readFileSync(rigUrl, 'utf8')) as RigDefinition

    expect(rig.character).toBe('dafeiyu')
    expect(rig.canvasWidth).toBe(960)
    expect(rig.canvasHeight).toBe(960)
    expect(rig.bodyPivot.y).toBeCloseTo(0.94, 2)
    expect(rig.bust?.amount).toBeGreaterThan(0)
    expect(rig.eyeGuides?.R).toBeDefined()
    expect(rig.eyeGuides?.L).toBeDefined()
    for (const side of ['R', 'L'] as const) {
      const g = rig.eyeGuides![side]
      expect(g.xEnd).toBeGreaterThan(g.xStart)
      for (let i = 0; i < 3; i++) {
        expect(g.upperOpen[i]).toBeLessThan(g.upperHalf[i])
        expect(g.upperHalf[i]).toBeLessThan(g.upperClosed[i])
        expect(g.upperClosed[i]).toBeLessThan(g.lowerOpen[i])
      }
    }
    expect(rig.parts).toHaveLength(56)

    const ids = new Set<string>()
    for (const part of rig.parts) {
      expect(ids.has(part.id)).toBe(false)
      ids.add(part.id)
      expect(part.bounds.w).toBeGreaterThan(8)
      expect(part.bounds.h).toBeGreaterThan(8)
      expect(part.pivot.x).toBeGreaterThanOrEqual(0)
      expect(part.pivot.x).toBeLessThanOrEqual(1)
      expect(part.pivot.y).toBeGreaterThanOrEqual(0)
      expect(part.pivot.y).toBeLessThanOrEqual(1)
      const partPath = new URL('../public/assets/live2d/dafeiyu/' + part.src, import.meta.url)
      expect(existsSync(partPath)).toBe(true)
      const bytes = readFileSync(partPath)
      expect(bytes.toString('ascii', 0, 4)).toBe('RIFF')
      expect(bytes.toString('ascii', 8, 12)).toBe('WEBP')
    }

    // Verify full 55+ part commercial hierarchy
    for (const required of [
      'back_hair', 'hair_back_R', 'hair_back_L', 'whale_tail',
      'body_inner', 'neck_shadow', 'skirt_pleated', 'apron_main', 'skirt_bow_R', 'skirt_bow_L',
      'arm_R', 'arm_L', 'chest_bow', 'face_base', 'face_blush', 'nose',
      'eye_R_sclera', 'eye_L_sclera', 'eye_R_iris', 'eye_L_iris',
      'eye_R_crease', 'eye_L_crease', 'eye_R_tear', 'eye_L_tear',
      'eye_R_closed_calm', 'eye_L_closed_calm', 'eye_R_closed_happy', 'eye_L_closed_happy',
      'eye_R_starry', 'eye_L_starry',
      'mouth_cavity', 'mouth_tongue', 'mouth_teeth', 'mouth_lip_open',
      'mouth_closed', 'mouth_talk', 'mouth_pout', 'mouth_sleepy', 'mouth_shy',
      'brow_R', 'brow_L', 'hair_side_R', 'hair_side_L', 'hair_bangs', 'maid_headdress', 'ahoge',
    ]) {
      expect(ids.has(required)).toBe(true)
    }

    // Verify authentic anime over-bangs translucency & forehead shadow flags
    const browL = rig.parts.find(p => p.id === 'brow_L')!
    const lashL = rig.parts.find(p => p.id === 'eye_L_lashes_upper')!
    const bangs = rig.parts.find(p => p.id === 'hair_bangs')!
    expect(browL.overBangsAlpha).toBeCloseTo(0.68, 2)
    expect(lashL.overBangsAlpha).toBeCloseTo(0.28, 2)
    expect(bangs.castsForeheadShadow).toBe(true)
    expect(bangs.stencilWrite).toBe(6)
  })

  it('evaluates Bernstein unity, 1D/4x4 Bézier helpers, and One-Euro adaptive filtering', () => {
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      const sum = bernstein3(0, t) + bernstein3(1, t) + bernstein3(2, t) + bernstein3(3, t)
      expect(sum).toBeCloseTo(1, 6)
    }
    const mid = evalBezier1D({ x: 0, y: 0 }, { x: 1, y: 4 }, { x: 3, y: 4 }, { x: 4, y: 0 }, 0.5)
    expect(mid.x).toBeCloseTo(2, 5)
    expect(mid.y).toBeCloseTo(3, 5)
    expect(evalBezierPath1D(0.5, 0, 1, 1, 0)).toBeCloseTo(0.75, 5)

    const flatGrid = Array.from({ length: 16 }, () => ({ x: 2.5, y: -1.5 }))
    const sample = evalBezierSurface4x4(flatGrid, 0.37, 0.61)
    expect(sample.x).toBeCloseTo(2.5, 5)
    expect(sample.y).toBeCloseTo(-1.5, 5)

    const dxArr = new Float32Array(16).fill(3.2)
    const dyArr = new Float32Array(16).fill(-2.4)
    const out = new Float32Array(2)
    evalCubicWarpDeltaInto(0.4, 0.7, dxArr, dyArr, out)
    expect(out[0]).toBeCloseTo(3.2, 4)
    expect(out[1]).toBeCloseTo(-2.4, 4)

    // One-Euro filter: damps jitter at rest, tracks large fast step quickly
    const f = new OneEuroFilter(1.2, 0.08, 1.0)
    const restOut: number[] = []
    for (let i = 0; i < 30; i++) restOut.push(f.filter((i % 2 === 0 ? 1 : -1) * 0.5, 1 / 60))
    expect(Math.max(...restOut.slice(10).map(Math.abs))).toBeLessThan(0.22)
    const stepVal = f.filter(20, 1 / 60)
    expect(stepVal).toBeGreaterThan(2.5)
  })

  it('keeps coupled Physics3 multi-pendulums finite and bounded under sharp motion impulses', () => {
    const chain = new MultiPendulumChain([
      { length: 0.9, reaction: 1.2, damping: 3.5, stiffness: 45, scale: 1.0, maxAngle: 1.1 },
      { length: 1.1, reaction: 1.4, damping: 3.0, stiffness: 32, scale: 1.2, maxAngle: 1.3 },
    ])
    for (let i = 0; i < 240; i++) {
      const input = i === 10 ? 15 : i === 60 ? -15 : Math.sin(i * 0.1)
      const [a, b] = chain.step(1 / 60, input, i === 10 ? 12 : 0)
      expect(Number.isFinite(a)).toBe(true)
      expect(Number.isFinite(b)).toBe(true)
      expect(Math.abs(a)).toBeLessThanOrEqual(1.15)
      expect(Math.abs(b)).toBeLessThanOrEqual(1.6)
    }

    const rig = new DafeiyuPhysicsRig()
    const params = createNeutralParams()
    params.joy = 1
    params.angleX = 18
    const out = rig.step(1 / 60, 1.5, params)
    for (const val of Object.values(out)) {
      expect(Number.isFinite(val)).toBe(true)
    }
  })

  it('maps all 6 game emotions and speech envelopes to bounded Live2D parameters', () => {
    for (const emo of emotions) {
      const preset = emotionPreset(emo)
      expect(preset.eyeOpen).toBeGreaterThanOrEqual(0)
      expect(preset.eyeOpen).toBeLessThanOrEqual(1.15)

      const p = createNeutralParams()
      for (let i = 0; i < 45; i++) {
        updateLive2DParams(p, {
          emotion: emo,
          emotionAge: i / 45,
          speaking: true,
          mouthEnvelope: 0.82,
          syllablePop: 0.5,
          blinkAmount: 0,
          pointerX: 1,
          pointerY: -1,
          clockSec: i / 60,
          dt: 1 / 60,
        })
      }
      expect(Math.abs(p.angleX)).toBeLessThanOrEqual(26)
      expect(Math.abs(p.angleY)).toBeLessThanOrEqual(20)
      expect(Math.abs(p.angleZ)).toBeLessThanOrEqual(15)
      expect(p.mouthOpenY).toBeGreaterThan(0.35)
    }

    // Specific iconic expression traits
    expect(emotionPreset('laugh').eyeOpen).toBe(0)
    expect(emotionPreset('laugh').eyeSmile).toBe(1)
    expect(emotionPreset('surprised').eyeStarry).toBe(1)
    expect(emotionPreset('surprised').mouthForm).toBeLessThan(-0.5)
    expect(emotionPreset('shy').blush).toBe(1)
    expect(emotionPreset('sleepy').eyeOpen).toBeLessThan(0.5)
    // Verify ascending and descending smoothstep ramps (critical for closed-eye & closed-mouth crossfades)
    expect(smoothstep(0.08, 0.24, 0.0)).toBe(0)
    expect(smoothstep(0.08, 0.24, 1.0)).toBe(1)
    expect(smoothstep(0.26, 0.06, 1.0)).toBe(0)
    expect(smoothstep(0.26, 0.06, 0.0)).toBe(1)
    expect(smoothstep(0.26, 0.06, 0.16)).toBeCloseTo(0.5, 5)
  })

  it('keeps DafeiyuPhysicsRig sway refresh-rate invariant across 30Hz, 60Hz, 120Hz, and 165Hz', () => {
    const runAtHz = (hz: number) => {
      const rig = new DafeiyuPhysicsRig()
      const params = createNeutralParams()
      const dt = 1 / hz
      let peakHairSide = 0
      let peakAhoge = 0
      let peakTail = 0
      for (let i = 0; i < hz; i++) {
        const sec = i * dt
        params.angleX = sec < 0.2 ? 0 : 18 * Math.sin((sec - 0.2) * 8)
        params.angleZ = sec < 0.2 ? 0 : 8 * Math.sin((sec - 0.2) * 8)
        params.joy = 0.8
        const out = rig.step(dt, sec, params)
        peakHairSide = Math.max(peakHairSide, Math.abs(out.hairSideTip))
        peakAhoge = Math.max(peakAhoge, Math.abs(out.ahoge))
        peakTail = Math.max(peakTail, Math.abs(out.whaleTail))
      }
      return { peakHairSide, peakAhoge, peakTail }
    }

    const r30 = runAtHz(30)
    const r60 = runAtHz(60)
    const r120 = runAtHz(120)
    const r165 = runAtHz(165)

    expect(r60.peakHairSide).toBeGreaterThan(0.05)
    for (const sample of [r30, r120, r165]) {
      expect(Math.abs(sample.peakHairSide - r60.peakHairSide) / r60.peakHairSide).toBeLessThan(0.08)
      expect(Math.abs(sample.peakAhoge - r60.peakAhoge) / r60.peakAhoge).toBeLessThan(0.08)
      expect(Math.abs(sample.peakTail - r60.peakTail) / r60.peakTail).toBeLessThan(0.08)
    }
  })

  it('maintains continuous phase without FM spikes on joy/sleepy transitions at large clockSec', () => {
    // 1. Physics tail/ear phase continuity at clockSec=300s vs clockSec=0s
    const measureTailPeak = (startSec: number) => {
      const rig = new DafeiyuPhysicsRig()
      const params = createNeutralParams()
      let peakTail = 0
      let peakEar = 0
      for (let i = 0; i < 120; i++) {
        const sec = startSec + i / 60
        params.joy = i < 30 ? 0 : Math.min(1, (i - 30) / 20)
        const out = rig.step(1 / 60, sec, params)
        if (i >= 30) {
          peakTail = Math.max(peakTail, Math.abs(out.whaleTail))
          peakEar = Math.max(peakEar, Math.abs(out.whaleEar))
        }
      }
      return { peakTail, peakEar }
    }

    const early = measureTailPeak(0)
    const late = measureTailPeak(300)
    expect(late.peakTail).toBeLessThan(early.peakTail * 1.4 + 0.05)
    expect(late.peakEar).toBeLessThan(early.peakEar * 1.4 + 0.05)

    // 2. Breath phase continuity when switching normal -> sleepy at clockSec=300s
    const p = createNeutralParams()
    updateLive2DParams(p, {
      emotion: 'normal',
      emotionAge: 1,
      speaking: false,
      mouthEnvelope: 0,
      syllablePop: 0,
      blinkAmount: 0,
      pointerX: 0,
      pointerY: 0,
      clockSec: 300,
      dt: 1 / 60,
    })
    const beforeBreath = p.breath
    updateLive2DParams(p, {
      emotion: 'sleepy',
      emotionAge: 0,
      speaking: false,
      mouthEnvelope: 0,
      syllablePop: 0,
      blinkAmount: 0,
      pointerX: 0,
      pointerY: 0,
      clockSec: 300 + 1 / 60,
      dt: 1 / 60,
    })
    expect(Math.abs(p.breath - beforeBreath)).toBeLessThan(0.05)
  })

  it('removes the speaking floor and responds quickly to pre-smoothed audio', () => {
    const p = createNeutralParams()
    p.mouthOpenY = 0.8
    for (let i = 0; i < 60; i++) {
      updateLive2DParams(p, {
        emotion: 'normal',
        emotionAge: 1,
        speaking: true,
        mouthEnvelope: 0,
        syllablePop: 0,
        blinkAmount: 0,
        pointerX: 0,
        pointerY: 0,
        clockSec: i / 60,
        dt: 1 / 60,
      })
    }
    expect(p.mouthOpenY).toBeLessThan(0.01)

    // Fast mouthTau (0.015s) for pre-smoothed real voice RMS
    const fast = createNeutralParams()
    updateLive2DParams(fast, {
      emotion: 'normal',
      emotionAge: 1,
      speaking: true,
      mouthEnvelope: 1.0,
      syllablePop: 0,
      blinkAmount: 0,
      pointerX: 0,
      pointerY: 0,
      clockSec: 0,
      dt: 1 / 60,
      mouthTau: 0.015,
    })
    expect(fast.mouthOpenY).toBeGreaterThan(0.6)
  })

  it('routes AIUEO vowels to their own visible mouth parts', () => {
    const probe = createNeutralParams()
    applyEmotionPreset(probe, 'shy')
    const parts = ['mouth_shy', 'mouth_talk', 'mouth_pout', ...smileParts]
    for (const [vowel, expected] of [
      ['A', smileParts], ['I', ['mouth_talk']], ['U', ['mouth_pout']],
      ['E', ['mouth_talk']], ['O', ['mouth_pout']],
    ] as const) {
      const { open, form, funnel, pucker } = VOWEL_TARGETS[vowel]
      Object.assign(probe, { mouthOpenY: open, mouthForm: form, mouthFunnel: funnel, mouthPucker: pucker })
      expect(parts.filter(id => computePartOpacity(id, probe) > 0), vowel).toEqual(expected)
    }
  })

  it('requires both a raised mouth form and a large opening for the smile layers', () => {
    const probe = createNeutralParams()
    applyEmotionPreset(probe, 'happy')
    expect(probe.mouthOpenY).toBe(0.72)
    const parts = ['mouth_talk', 'mouth_pout', ...smileParts]
    for (const [open, form, expected] of [
      [probe.mouthOpenY, probe.mouthForm, smileParts],
      [0.25, 0.92, ['mouth_talk']],
      [0.449, 0.50, ['mouth_talk']],
      [0.45, 0.499, ['mouth_talk']],
      [0.45, 0.50, smileParts],
    ] as const) {
      Object.assign(probe, { mouthOpenY: open, mouthForm: form })
      expect(parts.filter(id => computePartOpacity(id, probe) > 0)).toEqual(expected)
    }
  })

  it('draws only one mouth style across the overlapping low-volume opacity ramps', () => {
    const probe = createNeutralParams()
    const styles = [['mouth_closed', 'mouth_shy', 'mouth_sleepy'], ['mouth_talk'], ['mouth_pout'], smileParts]
    for (const emotion of ['normal', 'shy', 'sleepy'] as const) {
      applyEmotionPreset(probe, emotion)
      for (let step = 0; step <= 200; step++) {
        probe.mouthOpenY = step / 200
        for (const form of [-0.92, -0.45, 0.0, 0.85]) {
          probe.mouthForm = form
          const visible = styles.filter(ids => ids.some(id => computePartOpacity(id, probe) > 0))
          expect(visible).toHaveLength(1)
        }
      }
    }
  })

  it('orients brow angles naturally (/ \\ for shy/sleepy) and avoids normal->laugh calm-lid flash', () => {
    // Pixel Y is downward: smaller Y = higher on screen
    const shyPreset = emotionPreset('shy')
    expect(evalBrowCurveY(shyPreset.browY, shyPreset.browAngle, 0)).toBeLessThan(
      evalBrowCurveY(shyPreset.browY, shyPreset.browAngle, 1),
    )
    const sleepyPreset = emotionPreset('sleepy')
    expect(evalBrowCurveY(sleepyPreset.browY, sleepyPreset.browAngle, 0)).toBeLessThan(
      evalBrowCurveY(sleepyPreset.browY, sleepyPreset.browAngle, 1),
    )
    const laughPreset = emotionPreset('laugh')
    expect(evalBrowCurveY(laughPreset.browY, laughPreset.browAngle, 1)).toBeLessThan(
      evalBrowCurveY(laughPreset.browY, laughPreset.browAngle, 0),
    )

    // Transition normal -> laugh should never flash eye_L_closed_calm
    const p = createNeutralParams()
    applyEmotionPreset(p, 'normal')
    let maxCalmOpacity = 0
    for (let i = 0; i < 30; i++) {
      updateLive2DParams(p, {
        emotion: 'laugh',
        emotionAge: i / 30,
        speaking: false,
        mouthEnvelope: 0,
        syllablePop: 0,
        blinkAmount: 0,
        pointerX: 0,
        pointerY: 0,
        clockSec: i / 60,
        dt: 1 / 60,
      })
      maxCalmOpacity = Math.max(maxCalmOpacity, computePartOpacity('eye_L_closed_calm', p))
    }
    expect(maxCalmOpacity).toBe(0)
    expect(computePartOpacity('eye_L_closed_happy', p)).toBe(1)

    // Verify applyEmotionPreset initializes all fields cleanly without transient pose offset
    const shyInit = createNeutralParams()
    shyInit.poseOffsetY = 5
    shyInit.syllablePop = 0.8
    applyEmotionPreset(shyInit, 'shy')
    expect(shyInit.blush).toBe(1)
    expect(shyInit.cheekPuff).toBeCloseTo(emotionPreset('shy').cheekPuff, 5)
    expect(shyInit.poseOffsetY).toBe(0)
    expect(shyInit.syllablePop).toBe(0)
  })

  it('maps Chinese text & acoustic DSP cues to AIUEO 5D mouth parameters and handles sleepy/shy exclusive parts', () => {
    expect(charToViseme('啊')).toBe('A')
    expect(charToViseme('你')).toBe('I')
    expect(charToViseme('鱼')).toBe('U')
    expect(charToViseme('的')).toBe('E')
    expect(charToViseme('哦')).toBe('O')
    expect(charToViseme('，')).toBe('REST')

    const tl = buildTextVisemeTimeline('大肥鱼，你好！')
    expect(tl.length).toBe(7)
    expect(tl[3].viseme).toBe('REST')

    // Sibilant high-ZCR collapses toward I with reduced jaw opening
    const sib = evaluateSpeechMouth({ speaking: true, mouthEnvelope: 0.9, zcr: 0.8, clockSec: 1.0 })
    expect(sib.viseme).toBe('I')
    expect(sib.open).toBeLessThan(0.75)

    // Warm low-brightness rounded voice leans O/U
    const rnd = evaluateSpeechMouth({ speaking: true, mouthEnvelope: 0.85, zcr: 0.1, brightness: 0.12, text: '这', typed: 1, clockSec: 1.0 })
    expect(rnd.viseme).toBe('O')
    expect(rnd.funnel).toBeGreaterThan(0.8)

    // Sleepy uses exclusive mouth_sleepy, shy uses mouth_shy & eye_tear
    const slp = createNeutralParams()
    applyEmotionPreset(slp, 'sleepy')
    expect(computePartOpacity('mouth_sleepy', slp)).toBeCloseTo(1, 3)
    expect(computePartOpacity('mouth_closed', slp)).toBe(0)
    expect(computePartOpacity('mouth_shy', slp)).toBe(0)

    const shy = createNeutralParams()
    applyEmotionPreset(shy, 'shy')
    expect(computePartOpacity('mouth_shy', shy)).toBeCloseTo(1, 3)
    expect(computePartOpacity('eye_L_tear', shy)).toBeCloseTo(1, 3)
    expect(computePartOpacity('eye_R_tear', shy)).toBeCloseTo(1, 3)
  })

  it('supports AI-directed live2d performance cues, multi-beat text choreography, and room avatar resolution', () => {
    // 1. parseReply preserves legacy shape when live2d omitted, and parses/clamps structured live2d when supplied
    expect(parseReply('{"reply":"早安","moodDelta":5,"emotion":"surprised"}')).toEqual({
      reply: '早安',
      moodDelta: 5,
      emotion: 'surprised',
    })
    const aiDirected = parseReply(JSON.stringify({
      reply: '咦？你一直在这里陪我呀……谢谢你。',
      moodDelta: 8,
      emotion: 'surprised',
      live2d: {
        emotion: 'surprised',
        gesture: 'ear_perk',
        gaze: 'up',
        eyeStarry: 1.5,
        blush: 0.7,
        beats: [
          { at: 0.45, emotion: 'shy', gesture: 'shy_look_away', gaze: 'shy_away', blush: 0.95 },
          { at: 0.85, emotion: 'happy', gesture: 'nod' },
        ],
      },
    }))
    expect(aiDirected.emotion).toBe('surprised')
    expect(aiDirected.live2d?.eyeStarry).toBe(1)
    expect(aiDirected.live2d?.beats).toHaveLength(2)

    const early = evaluateCueAtProgress(aiDirected.live2d, 'normal', 0.2)
    expect(early).toMatchObject({ emotion: 'surprised', gesture: 'ear_perk', gaze: 'up', eyeStarry: 1 })
    const mid = evaluateCueAtProgress(aiDirected.live2d, 'normal', 0.6)
    expect(mid).toMatchObject({ emotion: 'shy', gesture: 'shy_look_away', gaze: 'shy_away', blush: 0.95 })
    const late = evaluateCueAtProgress(aiDirected.live2d, 'normal', 0.92)
    expect(late).toMatchObject({ emotion: 'happy', gesture: 'nod' })

    // 2. inferTextLive2DCue detects mid-sentence transitions across clauses
    const inferred = inferTextLive2DCue('咦？怎么突然下起雨了……唔，可以靠过来一点吗？', 'normal')
    expect(inferred.beats?.some(b => b.emotion === 'shy')).toBe(true)

    // 3. composeCompanionCue & updateLive2DParams drive gaze & gestures cleanly
    const composed = composeCompanionCue({
      aiEmotion: 'laugh',
      text: '多肉摆好啦，蛋糕也吃到了！',
      toolNames: ['arrange_decor', 'have_snack'],
    })
    expect(composed.emotion).toBe('laugh')
    expect(composed.joy).toBeGreaterThanOrEqual(0.9)

    const p = createNeutralParams()
    for (let i = 0; i < 40; i++) {
      updateLive2DParams(p, {
        emotion: 'normal',
        emotionAge: 1,
        speaking: true,
        mouthEnvelope: 0.4,
        syllablePop: 0,
        blinkAmount: 0,
        pointerX: 0,
        pointerY: 0,
        clockSec: i / 60,
        dt: 1 / 60,
        cue: sanitizeLive2DCue({ emotion: 'shy', gesture: 'shy_look_away', gaze: 'shy_away', blush: 0.9 }),
        lineProgress: 0.5,
      })
    }
    expect(p.blush).toBeGreaterThan(0.8)
    expect(p.eyeBallX).toBeLessThan(-0.3)

    // 4. resolveRoomAvatarExpression prioritizes thinking -> voice -> activeCue -> room state
    const game = createGame()
    const thinkingState = resolveRoomAvatarExpression({
      game,
      thinking: true,
      bubbleText: null,
      activeCue: null,
      cueText: '',
      cueStartedAt: 0,
      cueUntil: 0,
      voicePlaying: false,
      now: 1000,
    })
    expect(thinkingState.label).toBe(EMOTION_LABELS.thinking)
    expect(thinkingState.cue?.gesture).toBe('tilt')

    game.character.mode = 'Sleeping'
    const sleepState = resolveRoomAvatarExpression({
      game,
      thinking: false,
      bubbleText: null,
      activeCue: null,
      cueText: '',
      cueStartedAt: 0,
      cueUntil: 0,
      voicePlaying: false,
      now: 1000,
    })
    expect(sleepState.emotion).toBe('sleepy')
    expect(sleepState.label).toBe('困倦')
  })
})

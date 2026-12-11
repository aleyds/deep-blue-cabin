import type { AccessoryId, PortraitEmotion } from '../../../core/types'
import {
  canBlinkEmotion,
  mouthTarget,
  quantizeMouthState,
  smoothMouth,
} from '../portraitFrames'
import type { PortraitMesh, SpeechSyncInfo } from '../portraitMesh'
import { applyEmotionPreset, createNeutralParams, updateLive2DParams } from './expressions'
import { DafeiyuPhysicsRig } from './physics'
import { createDefaultViewOptions, type RenderViewOptions, type RigDefinition } from './types'
import { Live2DWebGLRenderer } from './webglRenderer'

export interface CreateLive2DOptions {
  view?: Partial<RenderViewOptions>
  interactive?: boolean
}

export interface Live2DPortrait extends PortraitMesh {
  setEquippedAccessories(equipped: AccessoryId[] | undefined): void
}

const RIG_BASE = () => import.meta.env.BASE_URL + 'assets/live2d/dafeiyu/'

let cachedRigPromise: Promise<RigDefinition> | null = null
const cachedPartImages = new Map<string, Promise<HTMLImageElement>>()

export function loadRigDefinition(): Promise<RigDefinition> {
  if (cachedRigPromise) return cachedRigPromise
  cachedRigPromise = fetch(RIG_BASE() + 'rig.json').then(async res => {
    if (!res.ok) throw new Error(`Failed to load Live2D rig.json (${res.status})`)
    return (await res.json()) as RigDefinition
  }).catch(err => {
    cachedRigPromise = null
    throw err
  })
  return cachedRigPromise
}

function loadPartImage(src: string): Promise<HTMLImageElement> {
  const url = RIG_BASE() + src
  const existing = cachedPartImages.get(url)
  if (existing) return existing
  const img = new Image()
  img.decoding = 'async'
  img.src = url
  const task = img.decode().then(() => img).catch(err => {
    cachedPartImages.delete(url)
    throw err
  })
  cachedPartImages.set(url, task)
  return task
}

export function preloadLive2DPortrait(): void {
  void loadRigDefinition().then(rig => {
    for (const part of rig.parts) void loadPartImage(part.src).catch(() => {})
  }).catch(() => {})
}

export function createLive2DPortrait(
  canvas: HTMLCanvasElement,
  onReady: () => void,
  options?: CreateLive2DOptions,
): Live2DPortrait {
  const physics = new DafeiyuPhysicsRig()
  const params = createNeutralParams()
  const viewOptions: RenderViewOptions = { ...createDefaultViewOptions(), ...options?.view }
  const interactive = options?.interactive ?? true

  let renderer: Live2DWebGLRenderer | null = null
  let alive = true
  let paused = false
  let raf = 0
  let emotion: PortraitEmotion = 'normal'
  let speaking = false
  let audioLevel: number | undefined
  let speechInfo: SpeechSyncInfo | undefined
  let changedAt = performance.now()
  let lastFrame = performance.now()
  let nextBlink = performance.now() + 3400
  let mouthEnvelope = 0
  let lastMouthState: 0 | 1 | 2 = 0
  let stateHoldUntil = 0
  let popEnergy = 0
  let headPat = 0
  let cheekPoke = 0

  let targetPointerX = 0
  let targetPointerY = 0
  let smoothPointerX = 0
  let smoothPointerY = 0

  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const width = Math.max(1, Math.round(canvas.clientWidth * dpr))
    const height = Math.max(1, Math.round(canvas.clientHeight * dpr))
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
    }
  }
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  resize()

  function onPointerMove(e: PointerEvent) {
    if (!interactive || e.pointerType === 'touch') return
    targetPointerX = (2 * e.clientX) / Math.max(1, window.innerWidth) - 1
    targetPointerY = (2 * e.clientY) / Math.max(1, window.innerHeight) - 1
  }
  function onPointerLeave() {
    targetPointerX = 0
    targetPointerY = 0
  }
  function onPointerDown(e: PointerEvent) {
    if (!interactive || !renderer) return
    const region = renderer.hitTestRegion(e.clientX, e.clientY)
    if (region === 'head') headPat = 1.0
    else if (region === 'face') cheekPoke = 1.0
  }
  if (interactive) {
    window.addEventListener('pointermove', onPointerMove)
    document.addEventListener('pointerleave', onPointerLeave)
    canvas.addEventListener('pointerdown', onPointerDown)
  }

  // Keep function name strictly `draw` for story_stage.py RAF instrumentation
  const draw = (now: number) => {
    if (!alive || !renderer || paused) {
      raf = 0
      return
    }
    const dt = Math.max(0.001, (now - lastFrame) / 1000)
    lastFrame = now

    const ptrAlpha = 1 - Math.exp(-Math.min(0.1, dt) / 0.16)
    smoothPointerX += (targetPointerX - smoothPointerX) * ptrAlpha
    smoothPointerY += (targetPointerY - smoothPointerY) * ptrAlpha
    headPat = Math.max(0, headPat - dt * 1.1)
    cheekPoke = Math.max(0, cheekPoke - dt * 1.25)

    const directLevel = audioLevel
    const hasDirectAudio = directLevel !== undefined
    const targetMouth = hasDirectAudio
      ? (speaking ? Math.max(0, Math.min(1, directLevel)) : 0)
      : mouthTarget(now / 1000, speaking)
    // Bypass middle low-pass when real voice RMS is provided (already smoothed by voicePlayer)
    mouthEnvelope = hasDirectAudio ? targetMouth : smoothMouth(mouthEnvelope, targetMouth, dt)

    const rawState = quantizeMouthState(mouthEnvelope, speaking)
    if (!speaking) {
      lastMouthState = 0
      stateHoldUntil = 0
    } else if (rawState !== lastMouthState && now >= stateHoldUntil) {
      lastMouthState = rawState
      stateHoldUntil = now + 78
      popEnergy = rawState > 0 ? 1 : 0.4
    }
    popEnergy = Math.max(0, popEnergy - dt * 9.5)

    // Natural anime blink (135ms cycle, 16% double-blink chance, skipped on laugh)
    const blinkAge = now - nextBlink
    const blinkDur = 135
    const blinking = canBlinkEmotion(emotion) && blinkAge >= 0 && blinkAge < blinkDur
    const blinkAmount = blinking ? Math.sin((Math.PI * blinkAge) / blinkDur) : 0
    if (blinkAge >= blinkDur) {
      nextBlink = Math.random() < 0.16 ? now + 155 : now + 3100 + Math.random() * 2300
    }

    const emotionAge = (now - changedAt) / (emotion === 'sleepy' ? 1450 : 800)
    updateLive2DParams(params, {
      emotion,
      emotionAge,
      speaking,
      mouthEnvelope,
      syllablePop: popEnergy,
      blinkAmount,
      pointerX: smoothPointerX,
      pointerY: smoothPointerY,
      clockSec: now / 1000,
      dt,
      mouthTau: hasDirectAudio ? 0.015 : 0.04,
      text: speechInfo?.text,
      typed: speechInfo?.typed,
      audioZcr: speechInfo?.audioZcr,
      audioBrightness: speechInfo?.audioBrightness,
      cue: speechInfo?.cue,
      lineProgress: speechInfo?.lineProgress,
      headPat,
      cheekPoke,
    })

    const physOut = physics.step(dt, now / 1000, params)
    renderer.render(params, physOut, viewOptions, now / 1000)

    canvas.dataset.mouthOpen = mouthEnvelope.toFixed(3)
    canvas.dataset.mouthState = String(lastMouthState)
    raf = requestAnimationFrame(draw)
  }

  const ready = loadRigDefinition().then(async rig => {
    const entries = await Promise.all(
      rig.parts.map(async part => [part.id, await loadPartImage(part.src)] as const),
    )
    if (!alive) return
    const images = new Map<string, HTMLImageElement>(entries)
    renderer = new Live2DWebGLRenderer(canvas, rig, images)
    // Initialize directly to current emotion before first draw to avoid normal-pose flash
    applyEmotionPreset(params, emotion)
    lastFrame = performance.now()
    if (!paused) draw(lastFrame)
    onReady()
  })

  return {
    ready,
    frame(next, action, level, speech) {
      if (next !== emotion) changedAt = performance.now()
      emotion = next
      speaking = action
      audioLevel = level
      speechInfo = speech
    },
    setEquippedAccessories(equipped) {
      viewOptions.equippedAccessories = equipped
    },
    setPaused(nextPaused) {
      if (paused === nextPaused) return
      paused = nextPaused
      if (paused) {
        if (raf) cancelAnimationFrame(raf)
        raf = 0
      } else if (alive && renderer && !raf) {
        lastFrame = performance.now()
        draw(lastFrame)
      }
    },
    dispose() {
      alive = false
      if (raf) cancelAnimationFrame(raf)
      observer.disconnect()
      if (interactive) {
        window.removeEventListener('pointermove', onPointerMove)
        document.removeEventListener('pointerleave', onPointerLeave)
        canvas.removeEventListener('pointerdown', onPointerDown)
      }
      renderer?.dispose()
      renderer = null
    },
  }
}

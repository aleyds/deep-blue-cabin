import { applyEmotionPreset, createNeutralParams, updateLive2DParams } from './expressions'
import {
  createIdleTelemetry,
  renderPrivacyLandmarks,
  StudioFaceTracker,
  type MockTrackingFrame,
  type TrackingTelemetry,
} from './faceTracker'
import { DafeiyuPhysicsRig } from './physics'
import {
  createDefaultPhysicsTuning,
  createDefaultViewOptions,
  type Live2DParams,
  type PhysicsTuningConfig,
  type RenderViewOptions,
  type RigDefinition,
} from './types'
import { VOWEL_PRESETS, type Viseme } from './viseme'
import { Live2DWebGLRenderer } from './webglRenderer'

export type StudioMode = 'follow' | 'demo' | 'webcam' | 'manual'
export type StudioEmotion = 'normal' | 'happy' | 'laugh' | 'shy' | 'surprised' | 'sleepy'

function decodeDataUrl(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = reject
    img.src = url
  })
}

function expLerp(cur: number, dst: number, dt: number, tau: number): number {
  const a = 1 - Math.exp(-Math.min(0.1, Math.max(0.001, dt)) / Math.max(0.005, tau))
  return cur + (dst - cur) * a
}

export function computeStudioBaseView(
  width = typeof window !== 'undefined' ? window.innerWidth : 1440,
  height = typeof window !== 'undefined' ? window.innerHeight : 900,
): { zoom: number; panX: number; panY: number } {
  if (width < 1024) {
    return { zoom: 1.05, panX: 0.0, panY: 0.02 }
  }
  const availW = Math.max(360, width - 600)
  const availH = Math.max(360, height - 136)
  const zoom = Math.max(0.64, Math.min(0.80, Math.min(availW, availH) / Math.max(1, height)))
  return { zoom: Number(zoom.toFixed(3)), panX: 0.0, panY: 0.02 }
}

export async function mount(
  canvas: HTMLCanvasElement,
  rig: RigDefinition,
  dataUrls: Record<string, string>,
  callbacks?: {
    onStats?: (stats: { fps: number; mouthOpen: number; params: Live2DParams; view: RenderViewOptions }) => void
    onTelemetry?: (telemetry: TrackingTelemetry) => void
    onInteract?: (region: 'head' | 'face') => void
  },
) {
  const entries = await Promise.all(
    rig.parts.map(async part => [part.id, await decodeDataUrl(dataUrls[part.id])] as const),
  )
  const images = new Map<string, HTMLImageElement>(entries)
  const renderer = new Live2DWebGLRenderer(canvas, rig, images)
  const physics = new DafeiyuPhysicsRig()
  const tracker = new StudioFaceTracker()
  const params = createNeutralParams()
  const manualState = createNeutralParams()
  const physicsTuning: PhysicsTuningConfig = createDefaultPhysicsTuning()
  const baseView = computeStudioBaseView()
  const viewOpts: RenderViewOptions = { ...createDefaultViewOptions(), ...baseView, partStates: {} }
  const targetView = { ...baseView }

  let mode: StudioMode = 'follow'
  let emotion: StudioEmotion = 'normal'
  let speaking = false
  let speakText: string | null = '欢迎来到深蓝小屋呀，今天海风好舒服，陪大肥鱼一起听雨看星星吧！'
  let forcedVowel: Viseme | null = null
  let sheetPanYOffset = 0
  let smoothSheetPanY = 0
  let changedAt = performance.now()
  let lastFrame = performance.now()
  let nextBlink = performance.now() + 2800
  let blinkStart = -1
  let pointerX = 0
  let pointerY = 0
  let smoothPX = 0
  let smoothPY = 0
  let headPat = 0
  let cheekPoke = 0
  let alive = true
  let raf = 0
  let fpsCount = 0
  let fpsStart = performance.now()
  let currentFps = 60
  let manualBreathPhase = (performance.now() / 1000) * 1.75
  let uiSyncAccum = 0
  let lastDetected = false
  let lastTelemetry: TrackingTelemetry = createIdleTelemetry(true)
  let privacyCanvas: HTMLCanvasElement | null = null
  let trackingVideo: HTMLVideoElement | null = null

  const resize = () => {
    const w = Math.max(1, canvas.clientWidth)
    const h = Math.max(1, canvas.clientHeight)
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const targetW = Math.max(1, Math.round(w * dpr))
    const targetH = Math.max(1, Math.round(h * dpr))
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW
      canvas.height = targetH
    }
  }
  const ro = new ResizeObserver(resize)
  ro.observe(canvas)
  resize()

  const onMove = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return
    pointerX = (2 * e.clientX) / Math.max(1, window.innerWidth) - 1
    pointerY = (2 * e.clientY) / Math.max(1, window.innerHeight) - 1
  }
  const onLeave = () => {
    pointerX = 0
    pointerY = 0
  }
  window.addEventListener('pointermove', onMove)
  document.addEventListener('pointerleave', onLeave)

  const syncManualFromPreset = (emo: StudioEmotion) => {
    applyEmotionPreset(manualState, emo)
    Object.assign(params, manualState)
  }

  const draw = (now: number) => {
    if (!alive) return
    const dt = Math.max(0.001, (now - lastFrame) / 1000)
    lastFrame = now
    const sec = now / 1000

    fpsCount++
    if (now - fpsStart >= 400) {
      currentFps = Math.round((fpsCount * 1000) / (now - fpsStart))
      fpsCount = 0
      fpsStart = now
    }

    headPat = Math.max(0, headPat - dt * 1.1)
    cheekPoke = Math.max(0, cheekPoke - dt * 1.25)

    // Smooth camera view interpolation + mobile sheet lift
    smoothSheetPanY = expLerp(smoothSheetPanY, sheetPanYOffset, dt, 0.11)
    viewOpts.zoom = expLerp(viewOpts.zoom, targetView.zoom, dt, 0.08)
    viewOpts.panX = expLerp(viewOpts.panX, targetView.panX, dt, 0.08)
    viewOpts.panY = expLerp(viewOpts.panY, targetView.panY + smoothSheetPanY, dt, 0.08)

    if (mode === 'manual') {
      Object.assign(params, manualState)
      manualBreathPhase = (manualBreathPhase + Math.min(0.1, dt) * 1.75) % (Math.PI * 2)
      params.breath = physicsTuning.breathEnabled
        ? (0.5 + 0.5 * Math.sin(manualBreathPhase)) * physicsTuning.breathAmp
        : 0
      if (blinkStart > 0) {
        const age = now - blinkStart
        if (age < 150) {
          const b = Math.sin((Math.PI * age) / 150)
          params.eyeLOpen = manualState.eyeLOpen * (1 - b)
          params.eyeROpen = manualState.eyeROpen * (1 - b)
        } else {
          blinkStart = -1
        }
      }
      if (forcedVowel) {
        const vp = VOWEL_PRESETS.find(v => v.id === forcedVowel)?.target
        if (vp) {
          params.mouthOpenY = vp.open
          params.mouthForm = vp.form
          params.mouthFunnel = vp.funnel
          params.mouthPucker = vp.pucker
        }
      } else if (speaking) {
        const wave = Math.pow(0.5 - 0.5 * Math.cos(sec * 16), 0.85) * (0.65 + 0.35 * Math.sin(sec * 5.3))
        params.mouthOpenY = wave
        params.mouthForm = emotion === 'normal' ? 0.38 : manualState.mouthForm
      }
    } else {
      let px = 0
      let py = 0
      let speechEnv = 0
      let forceSpeak = speaking
      let curBlink = 0

      if (mode === 'follow') {
        px = pointerX
        py = pointerY
      } else if (mode === 'demo') {
        px = Math.sin(sec * 0.92) * 0.78 + Math.sin(sec * 0.37) * 0.16
        py = -Math.sin(sec * 1.2) * 0.52
        const talkGate = Math.max(0, Math.sin(sec * 0.85))
        const demoWave = Math.pow(Math.max(0, Math.sin(sec * 5.2) * 0.5 + 0.5), 0.85) * talkGate * 0.78
        if (demoWave > 0.05) {
          forceSpeak = true
          speechEnv = demoWave
        }
      }

      const pAlpha = 1 - Math.exp(-Math.min(0.1, dt) / 0.14)
      smoothPX += (px - smoothPX) * pAlpha
      smoothPY += (py - smoothPY) * pAlpha

      if (physicsTuning.autoBlink && mode !== 'webcam') {
        if (blinkStart > 0) {
          const age = now - blinkStart
          if (age < 135) curBlink = Math.sin((Math.PI * age) / 135)
          else {
            blinkStart = -1
            nextBlink = now + (Math.random() < 0.16 ? 150 : 2800 + Math.random() * 2400)
          }
        } else if (now >= nextBlink) {
          blinkStart = now
        }
      }

      if (speaking) {
        const raw = Math.pow(0.5 - 0.5 * Math.cos(sec * 16.5), 0.82) * (0.62 + 0.38 * Math.sin(sec * 4.7))
        const syllablePause = Math.sin(sec * 2.15) > -0.68 ? 1 : 0
        speechEnv = raw * syllablePause
      }

      const typed = speakText ? (Math.floor(sec * 5.2) % speakText.length) + 1 : undefined

      updateLive2DParams(params, {
        emotion,
        emotionAge: (now - changedAt) / (emotion === 'sleepy' ? 1450 : 800),
        speaking: forceSpeak,
        mouthEnvelope: speechEnv,
        syllablePop: speechEnv > 0.48 ? 0.65 : 0,
        blinkAmount: curBlink,
        pointerX: smoothPX,
        pointerY: smoothPY,
        clockSec: sec,
        dt,
        text: speakText ?? undefined,
        typed,
        forcedVowel,
        headPat,
        cheekPoke,
        breathEnabled: physicsTuning.breathEnabled,
        breathAmp: physicsTuning.breathAmp,
      })

      // Apply live face tracking overlay if active
      if (mode === 'webcam' && tracker.isActive()) {
        const res = tracker.step(dt, now)
        lastTelemetry = res.telemetry
        const detectedChanged = res.telemetry.faceDetected !== lastDetected
        lastDetected = res.telemetry.faceDetected
        if (res.params && res.telemetry.faceDetected) {
          params.angleX = res.params.angleX
          params.angleY = res.params.angleY
          params.angleZ = res.params.angleZ
          params.bodyAngleX = res.params.angleX * 0.36
          params.bodyAngleZ = res.params.angleZ * 0.42
          params.eyeBallX = res.params.eyeBallX
          params.eyeBallY = res.params.eyeBallY
          params.eyeLOpen = res.params.eyeLOpen
          params.eyeROpen = res.params.eyeROpen
          if (!forcedVowel) {
            params.mouthOpenY = res.params.mouthOpenY
          }
        }
        if (res.telemetry.privacyMode && privacyCanvas) {
          renderPrivacyLandmarks(privacyCanvas, tracker.getLandmarks(), true)
        }
        // Immediate edge-triggered telemetry sync whenever faceDetected flips
        if (detectedChanged || uiSyncAccum >= 0.08) {
          callbacks?.onTelemetry?.({ ...res.telemetry })
        }
      }
    }

    const physOut = physics.step(dt, sec, params, physicsTuning)
    renderer.render(params, physOut, viewOpts, sec)

    uiSyncAccum += dt
    if (uiSyncAccum >= 0.066) {
      uiSyncAccum = 0
      callbacks?.onStats?.({
        fps: currentFps,
        mouthOpen: params.mouthOpenY,
        params: { ...params },
        view: { ...viewOpts },
      })
      if (mode === 'webcam' && tracker.isActive()) {
        callbacks?.onTelemetry?.({ ...lastTelemetry })
      }
    }
    raf = requestAnimationFrame(draw)
  }

  raf = requestAnimationFrame(draw)

  const controller = {
    rig,
    setMode(next: StudioMode) {
      mode = next
      if (next === 'manual') syncManualFromPreset(emotion)
    },
    setEmotion(next: StudioEmotion) {
      emotion = next
      changedAt = performance.now()
      forcedVowel = null
      syncManualFromPreset(next)
    },
    setSpeaking(next: boolean) {
      speaking = next
    },
    setSpeakText(next: string | null) {
      speakText = next
    },
    setVowel(v: Viseme | null) {
      forcedVowel = v
    },
    triggerBlink() {
      blinkStart = performance.now()
    },
    setCursorTarget(nx: number, ny: number) {
      pointerX = Math.max(-1, Math.min(1, nx))
      pointerY = Math.max(-1, Math.min(1, ny))
    },
    interactAtPoint(clientX: number, clientY: number): 'head' | 'face' | 'body' | null {
      const reg = renderer.hitTestRegion(clientX, clientY)
      if (reg === 'head') {
        headPat = 1.0
        callbacks?.onInteract?.('head')
      } else if (reg === 'face') {
        cheekPoke = 1.0
        callbacks?.onInteract?.('face')
      }
      return reg
    },
    setManualParam<K extends keyof Live2DParams>(key: K, value: number) {
      if (mode !== 'manual') {
        mode = 'manual'
        syncManualFromPreset(emotion)
      }
      manualState[key] = value as Live2DParams[K]
      forcedVowel = null
    },
    resetParams() {
      syncManualFromPreset(emotion)
      forcedVowel = null
    },
    setView(patch: Partial<Pick<RenderViewOptions, 'zoom' | 'panX' | 'panY' | 'showWireframe'>>) {
      if (typeof patch.zoom === 'number') targetView.zoom = Math.max(0.45, Math.min(3.2, patch.zoom))
      if (typeof patch.panX === 'number') targetView.panX = Math.max(-0.9, Math.min(0.9, patch.panX))
      if (typeof patch.panY === 'number') targetView.panY = Math.max(-0.9, Math.min(0.9, patch.panY))
      if (typeof patch.showWireframe === 'boolean') viewOpts.showWireframe = patch.showWireframe
    },
    resetView() {
      const base = computeStudioBaseView()
      targetView.zoom = base.zoom
      targetView.panX = base.panX
      targetView.panY = base.panY
    },
    getBaseView() {
      return computeStudioBaseView()
    },
    setSheetAutoLift(panYOffset: number) {
      sheetPanYOffset = panYOffset
    },
    setPartState(id: string, patch: { visible?: boolean; opacity?: number }) {
      const map = viewOpts.partStates!
      map[id] = { ...(map[id] ?? { visible: true, opacity: 1 }), ...patch }
    },
    resetParts() {
      viewOpts.partStates = {}
    },
    setPhysicsTuning(patch: Partial<PhysicsTuningConfig>) {
      Object.assign(physicsTuning, patch)
    },
    resetPhysics() {
      Object.assign(physicsTuning, createDefaultPhysicsTuning())
      physics.reset()
    },
    getPhysicsTuning(): PhysicsTuningConfig {
      return { ...physicsTuning }
    },
    getPartStates() {
      return viewOpts.partStates!
    },
    getParams(): Live2DParams {
      return { ...(mode === 'manual' ? manualState : params) }
    },
    captureSnapshot(): string {
      renderer.render(params, physics.step(1 / 60, performance.now() / 1000, params, physicsTuning), viewOpts, performance.now() / 1000)
      return canvas.toDataURL('image/png')
    },
    bindTrackingMedia(videoEl: HTMLVideoElement, privCanvas: HTMLCanvasElement) {
      trackingVideo = videoEl
      privacyCanvas = privCanvas
    },
    async startTracking() {
      if (!trackingVideo) throw new Error('Tracking video not mounted')
      await tracker.startCamera(trackingVideo)
      mode = 'webcam'
      lastDetected = false
      const tel = { ...createIdleTelemetry(true), active: true, source: 'optical' as const }
      lastTelemetry = tel
      callbacks?.onTelemetry?.(tel)
    },
    stopTracking() {
      tracker.stopCamera()
      tracker.setMockFrame(null)
      lastDetected = false
      lastTelemetry = createIdleTelemetry(true)
      callbacks?.onTelemetry?.(lastTelemetry)
      if (mode === 'webcam') mode = 'follow'
    },
    setPrivacyMode(enabled: boolean) {
      tracker.setPrivacyMode(enabled)
      lastTelemetry = { ...lastTelemetry, privacyMode: enabled }
      callbacks?.onTelemetry?.({ ...lastTelemetry })
    },
    calibrateTracking() {
      tracker.calibrateNeutral()
    },
    setTrackingSmoothing(v: number) {
      tracker.setSmoothing(v)
    },
    async setMicLipSync(enabled: boolean) {
      await tracker.enableMicLipSync(enabled)
    },
    setMockTracking(frame: MockTrackingFrame | null) {
      if (frame) {
        mode = 'webcam'
        tracker.setMockFrame(frame)
        const res = tracker.step(1 / 60, performance.now())
        lastDetected = res.telemetry.faceDetected
        lastTelemetry = res.telemetry
        if (res.telemetry.privacyMode && privacyCanvas) {
          renderPrivacyLandmarks(privacyCanvas, tracker.getLandmarks(), true)
        }
        callbacks?.onTelemetry?.({ ...res.telemetry })
      } else {
        tracker.setMockFrame(null)
        lastDetected = false
        lastTelemetry = createIdleTelemetry(true)
        callbacks?.onTelemetry?.(lastTelemetry)
        mode = 'follow'
      }
    },
    dispose() {
      alive = false
      cancelAnimationFrame(raf)
      ro.disconnect()
      tracker.stopCamera()
      window.removeEventListener('pointermove', onMove)
      document.removeEventListener('pointerleave', onLeave)
      renderer.dispose()
    },
  }

  return controller
}

export { VOWEL_PRESETS }

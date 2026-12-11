import { OneEuroFilter } from './bezierWarp'

export interface FaceLandmarkPt {
  x: number
  y: number
  z: number
}

export interface TrackingTelemetry {
  active: boolean
  fps: number
  faceDetected: boolean
  confidence: number
  headYaw: number
  headPitch: number
  headRoll: number
  jawOpen: number
  eyeBlinkL: number
  eyeBlinkR: number
  privacyMode: boolean
  source: 'mediapipe' | 'optical' | 'mock' | 'idle'
  error?: string
}

export interface TrackedFrameParams {
  angleX: number
  angleY: number
  angleZ: number
  eyeBallX: number
  eyeBallY: number
  eyeLOpen: number
  eyeROpen: number
  mouthOpenY: number
}

export interface MockTrackingFrame {
  faceDetected: boolean
  headYaw?: number
  headPitch?: number
  headRoll?: number
  eyeBallX?: number
  eyeBallY?: number
  eyeBlinkL?: number
  eyeBlinkR?: number
  jawOpen?: number
  landmarks?: FaceLandmarkPt[]
}

export function createIdleTelemetry(privacyMode = true): TrackingTelemetry {
  return {
    active: false,
    fps: 0,
    faceDetected: false,
    confidence: 0,
    headYaw: 0,
    headPitch: 0,
    headRoll: 0,
    jawOpen: 0,
    eyeBlinkL: 0,
    eyeBlinkR: 0,
    privacyMode,
    source: 'idle',
  }
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

/** Synthesize crisp 2D normalized face oval/brows/eyes/lips points for mock or optical fallback Privacy Mode. */
export function buildSyntheticPrivacyLandmarks(yawDeg: number, pitchDeg: number, rollDeg: number, jawOpen: number, blinkL: number, blinkR: number): FaceLandmarkPt[] {
  const pts: FaceLandmarkPt[] = []
  const cx = 0.5 - yawDeg / 140
  const cy = 0.5 - pitchDeg / 110
  const rad = (rollDeg * Math.PI) / 180
  const c = Math.cos(rad)
  const s = Math.sin(rad)
  const add = (lx: number, ly: number) => {
    pts.push({ x: cx + lx * c - ly * s, y: cy + lx * s + ly * c, z: 0 })
  }
  // 0..23: Face oval
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2
    add(Math.cos(a) * 0.21, Math.sin(a) * 0.27)
  }
  // 24..33: Brows (L/R x 5)
  for (let i = 0; i < 5; i++) add(-0.12 + i * 0.02, -0.10 - Math.sin((i / 4) * Math.PI) * 0.015)
  for (let i = 0; i < 5; i++) add(0.04 + i * 0.02, -0.10 - Math.sin((i / 4) * Math.PI) * 0.015)
  // 34..45: Eyes (L 6, R 6)
  const hL = Math.max(0.004, 0.024 * (1 - blinkL))
  const hR = Math.max(0.004, 0.024 * (1 - blinkR))
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2
    add(-0.08 + Math.cos(a) * 0.036, -0.045 + Math.sin(a) * hL)
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2
    add(0.08 + Math.cos(a) * 0.036, -0.045 + Math.sin(a) * hR)
  }
  // 46..57: Lips outer ring
  const mh = 0.012 + jawOpen * 0.042
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2
    add(Math.cos(a) * 0.055, 0.11 + Math.sin(a) * mh)
  }
  return pts
}

/**
 * Render dark radial-gradient Privacy Mode wireframe (`#162238 -> #0a101c` + cyan/green contours)
 * so raw webcam RGB video is completely hidden while live tracking telemetry stays visible.
 */
export function renderPrivacyLandmarks(
  canvas: HTMLCanvasElement,
  landmarks: readonly FaceLandmarkPt[],
  mirror = true,
): void {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const w = canvas.width
  const h = canvas.height
  if (w <= 0 || h <= 0) return

  const grad = ctx.createRadialGradient(w * 0.5, h * 0.45, w * 0.05, w * 0.5, h * 0.5, Math.max(w, h) * 0.72)
  grad.addColorStop(0, '#162238')
  grad.addColorStop(1, '#0a101c')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, w, h)

  if (landmarks.length === 0) return

  const px = (pt: FaceLandmarkPt) => (mirror ? 1 - pt.x : pt.x) * w
  const py = (pt: FaceLandmarkPt) => pt.y * h

  const drawLoop = (start: number, count: number, closed: boolean, stroke: string, lineWidth = 1.6) => {
    if (start + count > landmarks.length) return
    ctx.beginPath()
    ctx.strokeStyle = stroke
    ctx.lineWidth = lineWidth
    ctx.moveTo(px(landmarks[start]), py(landmarks[start]))
    for (let i = 1; i < count; i++) {
      ctx.lineTo(px(landmarks[start + i]), py(landmarks[start + i]))
    }
    if (closed) ctx.closePath()
    ctx.stroke()
  }

  if (landmarks.length === 58) {
    drawLoop(0, 24, true, 'rgba(56, 232, 200, 0.55)', 1.4)
    drawLoop(24, 5, false, 'rgba(94, 242, 165, 0.85)', 1.8)
    drawLoop(29, 5, false, 'rgba(94, 242, 165, 0.85)', 1.8)
    drawLoop(34, 6, true, 'rgba(72, 224, 255, 0.92)', 1.8)
    drawLoop(40, 6, true, 'rgba(72, 224, 255, 0.92)', 1.8)
    drawLoop(46, 12, true, 'rgba(94, 242, 165, 0.90)', 1.8)
  } else {
    // Full MediaPipe 468/478 landmark point cloud
    ctx.fillStyle = 'rgba(72, 228, 210, 0.75)'
    for (let i = 0; i < landmarks.length; i += 2) {
      const p = landmarks[i]
      ctx.fillRect(px(p) - 1, py(p) - 1, 2, 2)
    }
  }
}

/**
 * Local Studio Face Tracker supporting:
 * - Per-channel One-Euro Filter (jitter-free when still, instant when turning)
 * - Neutral pose calibration (`calibrateNeutral`)
 * - Optional MediaPipe FaceLandmarker loaded from local `./mediapipe/` assets (zero CDN)
 * - Built-in zero-CDN camera skin/motion optical centroid fallback (works even in `file:///` offline HTML)
 * - Mock tracking override (`setMockFrame`) for Playwright visual verification
 * - Optional Web Audio microphone RMS lip-sync
 */
export class StudioFaceTracker {
  private readonly yawFilter = new OneEuroFilter(1.6, 0.08, 1.0)
  private readonly pitchFilter = new OneEuroFilter(1.6, 0.08, 1.0)
  private readonly rollFilter = new OneEuroFilter(1.6, 0.06, 1.0)
  private readonly gazeXFilter = new OneEuroFilter(2.2, 0.08, 1.0)
  private readonly gazeYFilter = new OneEuroFilter(2.2, 0.08, 1.0)
  private readonly blinkLFilter = new OneEuroFilter(2.8, 0.12, 1.0)
  private readonly blinkRFilter = new OneEuroFilter(2.8, 0.12, 1.0)
  private readonly mouthFilter = new OneEuroFilter(2.8, 0.12, 1.0)

  private video: HTMLVideoElement | null = null
  private stream: MediaStream | null = null
  private probeCanvas: HTMLCanvasElement | null = null
  private probeCtx: CanvasRenderingContext2D | null = null
  private audioCtx: AudioContext | null = null
  private micStream: MediaStream | null = null
  private micAnalyser: AnalyserNode | null = null
  private micSamples = new Float32Array(512)
  private landmarker: { detectForVideo(v: HTMLVideoElement, t: number): { faceLandmarks?: FaceLandmarkPt[][]; faceBlendshapes?: Array<{ categories: Array<{ categoryName: string; score: number }> }> } } | null = null

  private active = false
  private privacyMode = true
  private audioLipSync = false
  private calYaw = 0
  private calPitch = 0
  private calRoll = 0
  private rawYaw = 0
  private rawPitch = 0
  private rawRoll = 0
  private fpsCount = 0
  private fpsStart = performance.now()
  private currentFps = 30
  private lastLandmarks: FaceLandmarkPt[] = []
  private mockFrame: MockTrackingFrame | null = null

  setPrivacyMode(enabled: boolean): void {
    this.privacyMode = enabled
  }

  setSmoothing(smoothing: number): void {
    const minCut = 2.6 - clamp(smoothing, 0, 1) * 1.8
    const beta = 0.02 + (1 - clamp(smoothing, 0, 1)) * 0.12
    for (const f of [this.yawFilter, this.pitchFilter, this.rollFilter, this.gazeXFilter, this.gazeYFilter]) {
      f.setParams(minCut, beta)
    }
  }

  calibrateNeutral(): void {
    this.calYaw = this.rawYaw
    this.calPitch = this.rawPitch
    this.calRoll = this.rawRoll
  }

  setMockFrame(frame: MockTrackingFrame | null): void {
    this.mockFrame = frame
    if (frame) {
      this.active = true
      this.currentFps = 30
    } else if (!this.stream) {
      this.active = false
    }
  }

  async enableMicLipSync(enable: boolean): Promise<void> {
    this.audioLipSync = enable
    if (!enable) {
      this.micStream?.getTracks().forEach(t => t.stop())
      this.micStream = null
      this.micAnalyser = null
      return
    }
    if (this.micAnalyser || !navigator.mediaDevices?.getUserMedia) return
    try {
      const mic = await navigator.mediaDevices.getUserMedia({ audio: true, video: false })
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      const ctx = new Ctx()
      const src = ctx.createMediaStreamSource(mic)
      const analyser = ctx.createAnalyser()
      analyser.fftSize = 512
      src.connect(analyser)
      this.micStream = mic
      this.audioCtx = ctx
      this.micAnalyser = analyser
    } catch {
      this.audioLipSync = false
    }
  }

  async startCamera(videoEl: HTMLVideoElement): Promise<void> {
    this.stopCamera()
    this.video = videoEl
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('当前环境不支持摄像头访问（请使用 Chrome 并允许权限）')
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
      audio: false,
    })
    this.stream = stream
    videoEl.srcObject = stream
    await videoEl.play().catch(() => {})

    // Try loading local MediaPipe tasks-vision ONLY if hosted over HTTP(S) with local ./mediapipe/ assets
    if (location.protocol !== 'file:') {
      try {
        const pkgName = '@mediapipe/' + 'tasks-vision'
        const mp = await import(/* @vite-ignore */ pkgName)
        const fileset = await mp.FilesetResolver.forVisionTasks('./mediapipe/wasm')
        this.landmarker = await mp.FaceLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: './mediapipe/face_landmarker.task', delegate: 'GPU' },
          outputFaceBlendshapes: true,
          runningMode: 'VIDEO',
          numFaces: 1,
        })
      } catch {
        this.landmarker = null
      }
    }

    this.probeCanvas = document.createElement('canvas')
    this.probeCanvas.width = 64
    this.probeCanvas.height = 48
    this.probeCtx = this.probeCanvas.getContext('2d', { willReadFrequently: true })
    this.active = true
    this.fpsCount = 0
    this.fpsStart = performance.now()
  }

  stopCamera(): void {
    if (!this.mockFrame) this.active = false
    this.stream?.getTracks().forEach(t => t.stop())
    this.stream = null
    if (this.video) {
      this.video.srcObject = null
      this.video = null
    }
    this.lastLandmarks = []
    this.landmarker = null
    this.micStream?.getTracks().forEach(t => t.stop())
    this.micStream = null
    this.micAnalyser = null
    void this.audioCtx?.close().catch(() => {})
    this.audioCtx = null
  }

  isActive(): boolean {
    return this.active
  }

  getLandmarks(): readonly FaceLandmarkPt[] {
    return this.lastLandmarks
  }

  private sampleMicLevel(): number {
    if (!this.audioLipSync || !this.micAnalyser) return 0
    this.micAnalyser.getFloatTimeDomainData(this.micSamples)
    let sq = 0
    for (let i = 0; i < this.micSamples.length; i++) sq += this.micSamples[i] * this.micSamples[i]
    return clamp((Math.sqrt(sq / this.micSamples.length) - 0.008) * 7, 0, 1)
  }

  step(dt: number, nowMs = performance.now()): { params: TrackedFrameParams | null; telemetry: TrackingTelemetry } {
    if (!this.active) {
      return { params: null, telemetry: createIdleTelemetry(this.privacyMode) }
    }

    const micMouth = this.sampleMicLevel()

    // 1) Mock tracking frame (Playwright QA / showcase)
    if (this.mockFrame) {
      const m = this.mockFrame
      if (!m.faceDetected) {
        this.lastLandmarks = []
        return {
          params: null,
          telemetry: { ...createIdleTelemetry(this.privacyMode), active: true, fps: 30, source: 'mock' },
        }
      }
      const yaw = this.yawFilter.filter(clamp((m.headYaw ?? 0) - this.calYaw, -26, 26), dt)
      const pitch = this.pitchFilter.filter(clamp((m.headPitch ?? 0) - this.calPitch, -20, 20), dt)
      const roll = this.rollFilter.filter(clamp((m.headRoll ?? 0) - this.calRoll, -15, 15), dt)
      const gx = this.gazeXFilter.filter(clamp(m.eyeBallX ?? yaw / 26, -1, 1), dt)
      const gy = this.gazeYFilter.filter(clamp(m.eyeBallY ?? pitch / 20, -1, 1), dt)
      const bl = clamp(m.eyeBlinkL ?? 0, 0, 1)
      const br = clamp(m.eyeBlinkR ?? 0, 0, 1)
      const jaw = clamp(Math.max(m.jawOpen ?? 0, micMouth), 0, 1)
      this.lastLandmarks = m.landmarks ?? buildSyntheticPrivacyLandmarks(yaw, pitch, roll, jaw, bl, br)
      return {
        params: {
          angleX: yaw,
          angleY: pitch,
          angleZ: roll,
          eyeBallX: gx,
          eyeBallY: gy,
          eyeLOpen: 1 - bl,
          eyeROpen: 1 - br,
          mouthOpenY: jaw,
        },
        telemetry: {
          active: true,
          fps: 30,
          faceDetected: true,
          confidence: 0.98,
          headYaw: yaw,
          headPitch: pitch,
          headRoll: roll,
          jawOpen: jaw,
          eyeBlinkL: bl,
          eyeBlinkR: br,
          privacyMode: this.privacyMode,
          source: 'mock',
        },
      }
    }

    // 2) Live webcam (MediaPipe or offline optical centroid fallback)
    if (!this.video || this.video.readyState < 2) {
      return {
        params: null,
        telemetry: { ...createIdleTelemetry(this.privacyMode), active: true, source: 'optical' },
      }
    }

    this.fpsCount++
    if (nowMs - this.fpsStart >= 800) {
      this.currentFps = Math.round((this.fpsCount * 1000) / (nowMs - this.fpsStart))
      this.fpsCount = 0
      this.fpsStart = nowMs
    }

    if (this.landmarker) {
      const res = this.landmarker.detectForVideo(this.video, nowMs)
      const lms = res.faceLandmarks?.[0]
      if (lms && lms.length > 10) {
        this.lastLandmarks = lms
        const bs: Record<string, number> = {}
        for (const c of res.faceBlendshapes?.[0]?.categories ?? []) bs[c.categoryName] = c.score
        const nose = lms[1]
        const eyeL = lms[33]
        const eyeR = lms[263]
        this.rawYaw = clamp((0.5 - nose.x) * 75, -26, 26)
        this.rawPitch = clamp((0.48 - nose.y) * 65, -20, 20)
        this.rawRoll = clamp(Math.atan2(eyeR.y - eyeL.y, eyeR.x - eyeL.x) * (180 / Math.PI), -15, 15)
        const yaw = this.yawFilter.filter(this.rawYaw - this.calYaw, dt)
        const pitch = this.pitchFilter.filter(this.rawPitch - this.calPitch, dt)
        const roll = this.rollFilter.filter(this.rawRoll - this.calRoll, dt)
        const bl = this.blinkLFilter.filter(bs.eyeBlinkLeft ?? 0, dt)
        const br = this.blinkRFilter.filter(bs.eyeBlinkRight ?? 0, dt)
        const jaw = this.mouthFilter.filter(Math.max(bs.jawOpen ?? 0, micMouth), dt)
        const gx = this.gazeXFilter.filter(clamp((bs.eyeLookInLeft ?? 0) - (bs.eyeLookOutLeft ?? 0), -1, 1), dt)
        const gy = this.gazeYFilter.filter(clamp((bs.eyeLookUpLeft ?? 0) - (bs.eyeLookDownLeft ?? 0), -1, 1), dt)
        return {
          params: { angleX: yaw, angleY: pitch, angleZ: roll, eyeBallX: gx, eyeBallY: gy, eyeLOpen: 1 - bl, eyeROpen: 1 - br, mouthOpenY: jaw },
          telemetry: {
            active: true,
            fps: this.currentFps,
            faceDetected: true,
            confidence: 0.96,
            headYaw: yaw,
            headPitch: pitch,
            headRoll: roll,
            jawOpen: jaw,
            eyeBlinkL: bl,
            eyeBlinkR: br,
            privacyMode: this.privacyMode,
            source: 'mediapipe',
          },
        }
      }
      this.lastLandmarks = []
      return {
        params: null,
        telemetry: { ...createIdleTelemetry(this.privacyMode), active: true, fps: this.currentFps, source: 'mediapipe' },
      }
    }

    // Offline optical skin-centroid tracker fallback (works in standalone file:///)
    if (this.probeCtx && this.probeCanvas) {
      const pw = this.probeCanvas.width
      const ph = this.probeCanvas.height
      this.probeCtx.drawImage(this.video, 0, 0, pw, ph)
      const data = this.probeCtx.getImageData(0, 0, pw, ph).data
      let sumX = 0
      let sumY = 0
      let cnt = 0
      for (let y = 4; y < ph - 4; y++) {
        for (let x = 8; x < pw - 8; x++) {
          const i = (y * pw + x) * 4
          const r = data[i], g = data[i + 1], b = data[i + 2]
          if (r > 95 && g > 40 && b > 20 && r - g > 12 && r > b) {
            sumX += x / pw
            sumY += y / ph
            cnt++
          }
        }
      }
      const detected = cnt >= 28
      if (!detected) {
        this.lastLandmarks = []
        return {
          params: null,
          telemetry: { ...createIdleTelemetry(this.privacyMode), active: true, fps: this.currentFps, source: 'optical' },
        }
      }
      this.rawYaw = clamp((0.5 - sumX / cnt) * 95, -24, 24)
      this.rawPitch = clamp((0.46 - sumY / cnt) * 85, -18, 18)
      this.rawRoll = 0
      const yaw = this.yawFilter.filter(this.rawYaw - this.calYaw, dt)
      const pitch = this.pitchFilter.filter(this.rawPitch - this.calPitch, dt)
      const jaw = this.mouthFilter.filter(micMouth, dt)
      this.lastLandmarks = buildSyntheticPrivacyLandmarks(yaw, pitch, 0, jaw, 0, 0)
      return {
        params: {
          angleX: yaw,
          angleY: pitch,
          angleZ: 0,
          eyeBallX: clamp(yaw / 24, -1, 1),
          eyeBallY: clamp(pitch / 18, -1, 1),
          eyeLOpen: 1,
          eyeROpen: 1,
          mouthOpenY: jaw,
        },
        telemetry: {
          active: true,
          fps: this.currentFps,
          faceDetected: true,
          confidence: 0.85,
          headYaw: yaw,
          headPitch: pitch,
          headRoll: 0,
          jawOpen: jaw,
          eyeBlinkL: 0,
          eyeBlinkR: 0,
          privacyMode: this.privacyMode,
          source: 'optical',
        },
      }
    }

    return {
      params: null,
      telemetry: { ...createIdleTelemetry(this.privacyMode), active: true, fps: this.currentFps, source: 'optical' },
    }
  }
}

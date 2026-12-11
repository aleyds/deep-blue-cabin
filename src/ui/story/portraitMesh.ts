import * as THREE from 'three'
import type { PortraitEmotion } from '../../core/types'
import type { Live2DCue } from './live2d/emotionDirector'
import {
  portraitFrames,
  mouthTarget,
  smoothMouth,
  quantizeMouthState,
  celMouthFrame,
  canBlinkEmotion,
  loadPortrait,
  type PortraitFrame,
} from './portraitFrames'

const vertexShader = `
varying vec2 portraitUV;
uniform float clock, sizePx, joy, emotionAge, pose, blinkNod, syllablePop;
uniform vec2 pointer;
float band(float value, float start, float end, float feather) {
  return smoothstep(start-feather,start+feather,value) * (1.0-smoothstep(end-feather,end+feather,value));
}
void main() {
  portraitUV = uv;
  vec2 p = vec2(uv.x, 1.0-uv.y), d = vec2(0.0);
  float edge = smoothstep(0.0,.075,p.x)*(1.0-smoothstep(.925,1.0,p.x))*(1.0-smoothstep(.92,1.0,p.y));
  float breath = smoothstep(.42,.65,p.y)*(1.0-smoothstep(.92,1.0,p.y))*sin(clock*1.75);
  d += vec2((p.x-.5)*1.8*breath,-2.0*breath);
  d.x += 2.2*sin(clock*2.2)*band(p.x,.30,.56,.045)*band(p.y,.01,.16,.045);
  float earClock = clock*mix(2.0,2.7,joy);
  d.y += 2.1*sin(earClock)*band(p.x,.06,.30,.045)*band(p.y,.26,.44,.04);
  d.y -= 2.1*sin(earClock+.8)*band(p.x,.70,.92,.045)*band(p.y,.22,.40,.04);
  float tail = smoothstep(.65,.81,p.x)*smoothstep(.59,.72,p.y);
  float angle = radians(mix(3.0,4.8,joy))*sin(clock*(1.9+.65*joy))*tail;
  vec2 arm = p-vec2(.73,.86);
  d += (mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*arm-arm)*sizePx;
  float hair = smoothstep(.45,.61,p.y)*(1.0-smoothstep(.22,.32,p.x)+smoothstep(.68,.78,p.x));
  d.x += 1.5*sin(clock*1.55+p.y*5.0)*hair;
  d += 3.0*pointer*(1.0-smoothstep(.32,.92,p.y));
  float headBand = 1.0-smoothstep(.50,.72,p.y);
  d.y += (1.1*blinkNod - 0.9*syllablePop)*headBand;
  float t = clamp(emotionAge,0.0,1.0);
  if (pose == 1.0) { d.y += 3.6*sin(3.14159*t); d.x += 2.0*sin(t*12.566)*sin(3.14159*t); }
  if (pose == 2.0) d.y -= 7.0*sin(3.14159*t)*(1.0-t);
  if (pose == 3.0) d.y -= 3.8*abs(sin(6.28318*t))*(1.0-t);
  if (pose == 4.0) d.y += 3.6*sin(3.14159*t);
  p += d*edge/sizePx;
  gl_Position = vec4(p*vec2(2.0,-2.0)+vec2(-1.0,1.0),0.0,1.0);
}`

const fragmentShader = `
varying vec2 portraitUV;
uniform sampler2D baseArt, normalArt, mouthArt, blinkArt;
uniform float replaceMouth, blinkOn;
vec2 imgUV(vec2 p) { return vec2(p.x, 1.0 - p.y); }
void main() {
  vec4 base = texture2D(baseArt, portraitUV);
  vec2 p = vec2(portraitUV.x, 1.0 - portraitUV.y);

  // 1. Crisp Cel Mouth Replacement (covers full mouth y=418..505px, zero lower-lip clipping, zero 0.5 alpha ghosting)
  if (replaceMouth > 0.5) {
    vec2 mDist = (p - vec2(0.496, 0.479)) / vec2(0.064, 0.046);
    float mMask = 1.0 - smoothstep(0.66, 1.0, length(mDist));
    if (mMask > 0.001) {
      vec4 mSample = texture2D(mouthArt, portraitUV);
      // Match warm blush / lighting delta of current emotion (e.g. shy, laugh) on skin pixels around the mouth
      vec3 deltaL = texture2D(baseArt, imgUV(vec2(0.452, 0.500))).rgb - texture2D(normalArt, imgUV(vec2(0.452, 0.500))).rgb;
      vec3 deltaR = texture2D(baseArt, imgUV(vec2(0.540, 0.500))).rgb - texture2D(normalArt, imgUV(vec2(0.540, 0.500))).rgb;
      vec3 skinDelta = 0.5 * (deltaL + deltaR);
      float lum = dot(mSample.rgb, vec3(0.299, 0.587, 0.114));
      float redness = mSample.r - mSample.g;
      float isSkin = smoothstep(0.68, 0.86, lum) * (1.0 - smoothstep(0.18, 0.26, redness));
      vec3 adaptedMouth = clamp(mSample.rgb + skinDelta * isSkin, 0.0, 1.0);
      base.rgb = mix(base.rgb, adaptedMouth, mMask);
    }
  }

  // 2. Crisp Cel Dual-Eye Blink (calm downward eyelashes, skips laugh, preserves bangs & cheek blush)
  if (blinkOn > 0.5) {
    float dLeft = length((p - vec2(0.390, 0.398)) / vec2(0.102, 0.090));
    float dRight = length((p - vec2(0.602, 0.384)) / vec2(0.102, 0.090));
    float eMask = max(1.0 - smoothstep(0.72, 1.0, dLeft), 1.0 - smoothstep(0.72, 1.0, dRight));
    if (eMask > 0.001) {
      vec4 bSample = texture2D(blinkArt, portraitUV);
      float lum = dot(bSample.rgb, vec3(0.299, 0.587, 0.114));
      float blueDom = bSample.b - bSample.r;
      float isEyelidSkin = smoothstep(0.55, 0.82, lum) * (1.0 - smoothstep(0.05, 0.15, blueDom));
      vec3 eyeDeltaL = texture2D(baseArt, imgUV(vec2(0.388, 0.468))).rgb - texture2D(normalArt, imgUV(vec2(0.388, 0.468))).rgb;
      vec3 eyeDeltaR = texture2D(baseArt, imgUV(vec2(0.602, 0.456))).rgb - texture2D(normalArt, imgUV(vec2(0.602, 0.456))).rgb;
      vec3 eyelidDelta = mix(eyeDeltaL, eyeDeltaR, smoothstep(0.45, 0.55, p.x));
      vec3 adaptedBlink = clamp(bSample.rgb + eyelidDelta * 0.45 * isEyelidSkin, 0.0, 1.0);
      base.rgb = mix(base.rgb, adaptedBlink, eMask);
    }
  }

  gl_FragColor = base;
  #include <colorspace_fragment>
}`

export interface SpeechSyncInfo {
  text?: string
  typed?: number
  audioZcr?: number
  audioBrightness?: number
  cue?: Live2DCue
  lineProgress?: number
}

export interface PortraitMesh {
  ready: Promise<void>
  frame(emotion: PortraitEmotion, speaking: boolean, audioLevel?:number, speech?:SpeechSyncInfo): void
  setPaused?(paused: boolean): void
  dispose(): void
}

export function createPortraitMesh(canvas: HTMLCanvasElement, onReady: () => void): PortraitMesh {
  const options = { alpha: true, antialias: false, depth: false, stencil: false }
  const context = canvas.getContext('webgl2', options)
  if (!context || !(context instanceof WebGL2RenderingContext)) throw new Error('WebGL2 unavailable')
  const renderer = new THREE.WebGLRenderer({ canvas, context, ...options })
  renderer.setClearColor(0, 0)
  const uniforms = {
    clock: { value: 0 }, sizePx: { value: 720 }, joy: { value: 0 }, pose: { value: 0 }, emotionAge: { value: 1 },
    pointer: { value: new THREE.Vector2() }, replaceMouth: { value: 0 }, blinkOn: { value: 0 },
    blinkNod: { value: 0 }, syllablePop: { value: 0 },
    baseArt: { value: null as THREE.Texture | null },
    normalArt: { value: null as THREE.Texture | null },
    mouthArt: { value: null as THREE.Texture | null },
    blinkArt: { value: null as THREE.Texture | null },
  }
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader, depthTest: false, depthWrite: false, transparent: true })
  const geometry = new THREE.PlaneGeometry(2, 2, 20, 20)
  const scene = new THREE.Scene(), camera = new THREE.Camera()
  const plane = new THREE.Mesh(geometry, material)
  plane.frustumCulled = false; scene.add(plane)
  const textures = new Map<PortraitFrame, THREE.Texture>(), target = new THREE.Vector2()
  let alive = true, raf = 0, emotion: PortraitEmotion = 'normal', speaking = false, audioLevel:number | undefined
  let changed = performance.now(), lastFrame = performance.now(), nextBlink = performance.now() + 3600
  let mouthEnvelope = 0, lastMouthState: 0 | 1 | 2 = 0, stateHoldUntil = 0, popEnergy = 0

  const resize = () => {
    const side = Math.max(1, canvas.clientWidth)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 960 / side))
    renderer.setSize(side, side, false); uniforms.sizePx.value = side
  }
  const observer = new ResizeObserver(resize)
  observer.observe(canvas); resize()
  function move(e: PointerEvent) {
    target.set(2 * e.clientX / innerWidth - 1, 2 * e.clientY / innerHeight - 1)
  }
  function leave() { target.set(0, 0) }
  window.addEventListener('pointermove', move); document.addEventListener('pointerleave', leave)

  const draw = (now: number) => {
    uniforms.clock.value = now / 1000
    uniforms.emotionAge.value = (now - changed) / (emotion === 'sleepy' ? 1450 : 800)
    uniforms.pointer.value.lerp(target, .065)
    uniforms.baseArt.value = textures.get(emotion)!
    uniforms.normalArt.value = textures.get('normal')!
    uniforms.blinkArt.value = textures.get('blink')!

    const delta = Math.max(0, (now - lastFrame) / 1000); lastFrame = now
    mouthEnvelope = smoothMouth(mouthEnvelope, audioLevel === undefined ? mouthTarget(now / 1000, speaking) : speaking ? audioLevel : 0, delta)

    // Hold each cel mouth state at least 75ms while speaking so lips never chatter on a single frame
    const rawState = quantizeMouthState(mouthEnvelope, speaking)
    if (!speaking) {
      lastMouthState = 0
      stateHoldUntil = 0
    } else if (rawState !== lastMouthState && now >= stateHoldUntil) {
      lastMouthState = rawState
      stateHoldUntil = now + 78
      popEnergy = rawState > 0 ? 1 : 0.4
    }
    popEnergy = Math.max(0, popEnergy - delta * 9.5)
    uniforms.syllablePop.value = popEnergy

    const targetMouthFrame = celMouthFrame(emotion, lastMouthState)
    uniforms.mouthArt.value = textures.get(targetMouthFrame)!
    uniforms.replaceMouth.value = targetMouthFrame === emotion ? 0 : 1

    const blinkAge = now - nextBlink
    const blinking = canBlinkEmotion(emotion) && blinkAge >= 0 && blinkAge < 110
    uniforms.blinkOn.value = blinking ? 1 : 0
    uniforms.blinkNod.value = blinking ? Math.sin(Math.PI * blinkAge / 110) : 0
    if (blinkAge >= 110) {
      // Occasional natural anime double-blink (16% chance)
      nextBlink = Math.random() < 0.16 ? now + 150 : now + 3400 + Math.random() * 2200
    }

    canvas.dataset.mouthOpen = mouthEnvelope.toFixed(3)
    canvas.dataset.mouthState = String(lastMouthState)
    renderer.render(scene, camera)
    raf = requestAnimationFrame(draw)
  }

  const ready = Promise.all(portraitFrames.map(async name => {
    const art = await loadPortrait(name)
    if (!alive) return
    const texture = new THREE.Texture(art)
    texture.colorSpace = THREE.SRGBColorSpace; texture.needsUpdate = true
    texture.generateMipmaps = false; texture.minFilter = THREE.LinearFilter; texture.magFilter = THREE.LinearFilter
    textures.set(name, texture)
    renderer.initTexture(texture)
  })).then(() => { if (alive) { draw(performance.now()); onReady() } })

  return {
    ready,
    frame(next, action, level) {
      if (next !== emotion) changed = performance.now()
      emotion = next; speaking = action; audioLevel = level
      uniforms.joy.value = Number(emotion === 'happy' || emotion === 'laugh')
      uniforms.pose.value = ({ normal: 0, happy: 0, shy: 1, surprised: 2, laugh: 3, sleepy: 4 })[emotion]
    },
    dispose() {
      alive = false; cancelAnimationFrame(raf); observer.disconnect()
      window.removeEventListener('pointermove', move); document.removeEventListener('pointerleave', leave)
      geometry.dispose(); material.dispose(); textures.forEach(texture => texture.dispose())
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}

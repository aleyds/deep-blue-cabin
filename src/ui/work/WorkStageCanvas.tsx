import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react'
import * as THREE from 'three'
import {
  ACTION_PERIOD,
  WORK_STAGE_GRID,
  WORK_STAGE_SIZE,
  actionMixAt,
  celActionFrameAt,
  beatBounceAt,
  loadWorkFramePair,
  workFragmentShader,
  workVertexShader,
} from './workStageMotion'

export interface WorkStageCanvasProps { frameA: string; frameB: string; settled: boolean }
const motionPreference = () => window.matchMedia('(prefers-reduced-motion: reduce)')
const subscribeMotion = (callback: () => void) => {
  const media = motionPreference()
  media.addEventListener('change', callback)
  return () => media.removeEventListener('change', callback)
}

interface RendererProps extends WorkStageCanvasProps {
  root: RefObject<HTMLDivElement | null>
  onReady(): void
  onFailure(): void
}

function MeshStage({ frameA, frameB, settled, root, onReady, onFailure }: RendererProps) {
  const canvas = useRef<HTMLCanvasElement>(null), settledRef = useRef(settled)
  const [ready, setReady] = useState(false)
  settledRef.current = settled
  useEffect(() => {
    const element = canvas.current!
    let live = true, raf = 0, renderer: THREE.WebGLRenderer | undefined
    const textures: THREE.Texture[] = []
    const lost = (event: Event) => { event.preventDefault(); if (live) onFailure() }
    element.addEventListener('webglcontextlost', lost)
    const uniforms = {
      frameA: { value: null as THREE.Texture | null },
      frameB: { value: null as THREE.Texture | null },
      clock: { value: 0 },
      celFrame: { value: 0 },
      beatPop: { value: 0 },
      motionStrength: { value: 1 },
      imageSize: { value: new THREE.Vector2(...WORK_STAGE_SIZE) },
      uvSpan: { value: new THREE.Vector2(1, 1) },
    }
    const geometry = new THREE.PlaneGeometry(2, 2, ...WORK_STAGE_GRID)
    const material = new THREE.ShaderMaterial({ uniforms, vertexShader: workVertexShader, fragmentShader: workFragmentShader, depthTest: false, depthWrite: false })
    const scene = new THREE.Scene(), camera = new THREE.Camera(), plane = new THREE.Mesh(geometry, material)
    plane.frustumCulled = false; scene.add(plane)
    const resize = () => {
      if (!renderer) return
      const width = Math.max(1, element.clientWidth), height = Math.max(1, element.clientHeight)
      const aspect = width / height, imageAspect = WORK_STAGE_SIZE[0] / WORK_STAGE_SIZE[1]
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))
      renderer.setSize(width, height, false)
      uniforms.uvSpan.value.set(Math.min(1, aspect / imageAspect), Math.min(1, imageAspect / aspect))
    }
    const observer = new ResizeObserver(resize)
    const cleanup = () => {
      live = false; cancelAnimationFrame(raf); observer.disconnect(); element.removeEventListener('webglcontextlost', lost)
      geometry.dispose(); material.dispose(); textures.forEach(texture => texture.dispose())
      renderer?.dispose(); renderer?.forceContextLoss()
    }
    try {
      const context = element.getContext('webgl2', { alpha: true, antialias: false, depth: false, stencil: false })
      if (!context || !(context instanceof WebGL2RenderingContext)) throw new Error('WebGL2 unavailable')
      renderer = new THREE.WebGLRenderer({ canvas: element, context, alpha: true, antialias: false, depth: false, stencil: false })
      renderer.setClearColor(0, 0); observer.observe(element); resize()
      void loadWorkFramePair(frameA, frameB).then(pair => {
        if (!live) return
        for (const image of [pair.a, pair.b]) {
          const texture = new THREE.Texture(image)
          texture.colorSpace = THREE.SRGBColorSpace; texture.minFilter = THREE.LinearFilter; texture.magFilter = THREE.LinearFilter
          texture.generateMipmaps = false; texture.needsUpdate = true; textures.push(texture); renderer!.initTexture(texture)
        }
        uniforms.frameA.value = textures[0]; uniforms.frameB.value = textures[1]
        const start = performance.now()
        let last = start, motion = 1
        const draw = (now: number) => {
          if (!live) return
          const seconds = (now - start) / 1000, delta = Math.min(.1, Math.max(0, (now - last) / 1000)); last = now
          const stopped = settledRef.current
          const cel = celActionFrameAt(seconds, stopped)
          const mix = stopped ? 1 : actionMixAt(seconds, false)
          motion += (Number(!stopped) - motion) * (1 - Math.exp(-delta / .11))
          uniforms.clock.value = seconds
          uniforms.celFrame.value = cel
          uniforms.beatPop.value = beatBounceAt(seconds, stopped)
          uniforms.motionStrength.value = motion
          element.dataset.actionMix = (stopped ? 1 : mix).toFixed(4)
          if (root.current) root.current.dataset.actionMix = (stopped ? 1 : mix).toFixed(4)
          renderer!.render(scene, camera); raf = requestAnimationFrame(draw)
        }
        draw(start); setReady(true); onReady()
      }).catch(() => { if (live) onFailure() })
    } catch { onFailure() }
    return cleanup
  }, [frameA, frameB, root, onReady, onFailure])
  return <canvas ref={canvas} className="work-stage-mesh" data-work-renderer="mesh" data-ready={ready} data-action-mix="0" aria-hidden="true"/>
}

function LayeredStage({ frameA, frameB, settled, root, onReady }: RendererProps) {
  const a = useRef<HTMLImageElement>(null), b = useRef<HTMLImageElement>(null), settledRef = useRef(settled)
  const [ready, setReady] = useState(false)
  settledRef.current = settled
  useEffect(() => {
    let live = true, raf = 0
    void loadWorkFramePair(frameA, frameB).then(async () => {
      const first = a.current, second = b.current
      if (!live || !first || !second) return
      await Promise.all([first.decode(), second.decode()])
      if (!live) return
      const start = performance.now()
      const draw = (now: number) => {
        if (!live) return
        const seconds = (now - start) / 1000
        const stopped = settledRef.current
        const cel = celActionFrameAt(seconds, stopped)
        b.current!.style.opacity = String(cel)
        if (root.current) root.current.dataset.actionMix = (stopped ? 1 : actionMixAt(seconds, false)).toFixed(4)
        raf = requestAnimationFrame(draw)
      }
      setReady(true); onReady(); draw(start)
    }).catch(() => {})
    return () => { live = false; cancelAnimationFrame(raf) }
  }, [frameA, frameB, root, onReady])
  return <>
    <img ref={a} className="work-stage-frame work-stage-frame-a" src={frameA} alt="" draggable={false} style={{ opacity: Number(ready) }}/>
    <img ref={b} className="work-stage-frame work-stage-frame-b" src={frameB} alt="" draggable={false} style={{ opacity: 0 }}/>
  </>
}

function StageSession(props: WorkStageCanvasProps) {
  const root = useRef<HTMLDivElement>(null)
  const [failed, setFailed] = useState(false), [meshReady, setMeshReady] = useState(false), [layeredReady, setLayeredReady] = useState(false)
  const reduced = useSyncExternalStore(subscribeMotion, () => motionPreference().matches)
  const meshLoaded = useCallback(() => setMeshReady(true), []), layeredLoaded = useCallback(() => setLayeredReady(true), []), fallback = useCallback(() => setFailed(true), [])
  const channel = reduced || failed ? 'layered' : 'mesh'
  return <div ref={root} className="work-stage-art" data-work-renderer={channel} data-ready={channel === 'mesh' ? meshReady : layeredReady}
    data-action-mix="0" data-action-period={ACTION_PERIOD} aria-hidden="true">
    {channel === 'mesh' ? <MeshStage {...props} root={root} onReady={meshLoaded} onFailure={fallback}/>
      : <LayeredStage {...props} root={root} onReady={layeredLoaded} onFailure={fallback}/>}
  </div>
}

export function WorkStageCanvas(props: WorkStageCanvasProps) {
  return <StageSession key={props.frameA + '\n' + props.frameB} {...props}/>
}

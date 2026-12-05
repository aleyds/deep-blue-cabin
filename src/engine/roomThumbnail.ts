import * as THREE from 'three'
import type { Phase } from '../core/types'

/** Draw into the live buffer immediately before copying. No permanently preserved GPU buffer is needed. */
export function captureRoom(renderer: THREE.WebGLRenderer, scene: THREE.Scene, phase: Phase): string | undefined {
  const canvas = renderer.domElement
  const { width, height } = renderer.getSize(new THREE.Vector2())
  if (width < 2 || height < 2 || renderer.getContext().isContextLost()) return undefined
  const out = document.createElement('canvas'); out.width = 320; out.height = 180
  const context = out.getContext('2d')
  if (!context) return undefined
  const viewport = renderer.getViewport(new THREE.Vector4())
  const w = Math.min(width, height * 16 / 9), h = w * 9 / 16
  const dprX = canvas.width / width, dprY = canvas.height / height
  const camera = new THREE.OrthographicCamera(-7.7, 7.7, 4.33125, -4.33125, .08, 65)
  camera.position.set(9.93, 8.28, 9.93); camera.lookAt(3, 1.35, 3)
  try {
    renderer.setViewport(0, 0, w, h); renderer.render(scene, camera)
    context.fillStyle = phase === 'night' ? '#20304d' : phase === 'dusk' ? '#bc9d9a' : '#e3ded1'
    context.fillRect(0,0,320,180)
    context.drawImage(canvas, 0, canvas.height - h * dprY, w * dprX, h * dprY, 0, 0, 320, 180)
    const image = out.toDataURL('image/webp', .76)
    return image.startsWith('data:image/webp;') ? image : undefined
  } finally { renderer.setViewport(viewport) }
}

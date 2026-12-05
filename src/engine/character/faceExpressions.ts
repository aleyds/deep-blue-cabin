import * as THREE from 'three'
import { bakeFaceMaps } from './faceAtlas'
import { closedMouthGeometry } from './faceMouth'
import { paintLid, type Eyelid, type FaceExpression } from './facePaint'

export type { FaceExpression } from './facePaint'

// The open eyes are recessed into the scanned face. A thin, curved eyelid sits
// in front of their blue pixels and behind the fringe when an eye is closed.
const lidBounds = { halfWidth: .156, bottom: .676, top: .793 }
function lidDepth(x: number, y: number): number {
  const side = Math.abs(x)
  const upper = THREE.MathUtils.smoothstep(y, .74, .775)
  return .164 - .11 * side - 2.48 * x * x + upper * .017 + .013 * THREE.MathUtils.smoothstep(side, .098, .14)
}

function lidGeometry(): THREE.BufferGeometry {
  const { halfWidth, bottom, top } = lidBounds
  const positions: number[] = [], normals: number[] = [], uvs: number[] = [], indices: number[] = []
  const columns = 18, rows = 12
  for (const side of [-1, 1]) {
    const start = positions.length / 3
    const n = new THREE.Vector3()
    for (let row = 0; row <= rows; row++) for (let col = 0; col <= columns; col++) {
      const x = side * halfWidth * .5 + (col / columns - .5) * halfWidth
      const y = bottom + (top - bottom) * row / rows
      // Match the surrounding cheek normal across the recessed eye socket.
      n.set(4.9 * x + .11 * Math.sign(x), .10 + (y - .715) * 2.2, 1).normalize()
      positions.push(x, y, lidDepth(x, y)); normals.push(n.x, n.y, n.z)
      uvs.push((x + halfWidth) / (2 * halfWidth), 1 - row / rows)
      if (row < rows && col < columns) {
        const i = start + row * (columns + 1) + col
        indices.push(i, i + 1, i + columns + 1, i + 1, i + columns + 2, i + columns + 1)
      }
    }
  }
  const result = new THREE.BufferGeometry()
  result.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  result.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  result.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  result.setIndex(indices)
  return result
}

function lidTexture(mode: Eyelid, source: THREE.Texture) {
  const { halfWidth, bottom, top } = lidBounds
  const canvas = document.createElement('canvas')
  canvas.width = 512; canvas.height = 192
  const ctx = canvas.getContext('2d')!
  const pixels = ctx.createImageData(canvas.width, canvas.height)
  for (let row = 0; row < canvas.height; row++) {
    const y = top - (row + .5) / canvas.height * (top - bottom)
    for (let col = 0; col < canvas.width; col++) {
      const x = ((col + .5) / canvas.width * 2 - 1) * halfWidth
      const offset = 4 * (row * canvas.width + col)
      paintLid(pixels.data, offset, mode, x, y, true)
    }
  }
  ctx.putImageData(pixels, 0, 0)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = source.colorSpace; texture.flipY = false
  texture.name = 'DafeiyuEyelids/' + mode
  return texture
}

interface FaceBinding {
  mesh: THREE.Mesh
  source: THREE.MeshStandardMaterial
  skin: THREE.MeshStandardMaterial
  openMouth: THREE.BufferGeometry
  closedMouth: THREE.BufferGeometry
  lid: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
}

export class FaceExpressions {
  private maps: Record<FaceExpression, THREE.Texture>
  private lidMaps: Record<Eyelid, THREE.CanvasTexture>
  private onModel: FaceBinding
  private onPillow: FaceBinding
  private standingName: FaceExpression = 'open'
  private sleepingName: 'sleep' | 'happy' = 'sleep'

  constructor(model: THREE.Object3D, sleepingHead: THREE.Object3D) {
    const face = model.getObjectByProperty('isSkinnedMesh', true) as THREE.SkinnedMesh
    const pillow = sleepingHead.getObjectByProperty('isMesh', true) as THREE.Mesh
    const original = (face.material as THREE.MeshStandardMaterial).map!
    this.maps = bakeFaceMaps(original, face.geometry)
    this.lidMaps = {
      sleep: lidTexture('sleep', original), happy: lidTexture('happy', original), tired: lidTexture('tired', original),
    }
    const geometry = lidGeometry()
    function bind(mesh: THREE.Mesh, parent: THREE.Object3D, lidSpace: THREE.Matrix4, meshSpace: THREE.Matrix4): FaceBinding {
      const source = mesh.material as THREE.MeshStandardMaterial, skin = source.clone()
      mesh.material = skin
      const lidMaterial = source.clone()
      lidMaterial.transparent = true; lidMaterial.depthWrite = false
      const lid = new THREE.Mesh(geometry, lidMaterial)
      lid.name = 'DafeiyuEyelids'; lid.receiveShadow = true
      lid.matrix.copy(lidSpace); lid.matrixAutoUpdate = false
      parent.add(lid)
      return { mesh, source, skin, lid, openMouth: mesh.geometry, closedMouth: closedMouthGeometry(mesh.geometry, face.geometry, meshSpace) }
    }
    const headIndex = face.skeleton.bones.findIndex(b => b.name === 'Head')
    const boneSpace = new THREE.Matrix4().multiplyMatrices(face.skeleton.boneInverses[headIndex], face.bindMatrix)
    this.onModel = bind(face, face.skeleton.bones[headIndex], boneSpace, new THREE.Matrix4())
    // extractHead keeps the original vertex indices, then transforms and recentres
    // the entire geometry. Recover that translation from a corresponding vertex.
    const headSpace = model.matrixWorld.clone().invert().multiply(face.matrixWorld)
    const sourcePoint = new THREE.Vector3().fromBufferAttribute(face.geometry.getAttribute('position'), 0).applyMatrix4(headSpace)
    const offset = new THREE.Vector3().fromBufferAttribute(pillow.geometry.getAttribute('position'), 0).sub(sourcePoint)
    headSpace.premultiply(new THREE.Matrix4().makeTranslation(offset.x, offset.y, offset.z))
    this.onPillow = bind(pillow, pillow, headSpace, headSpace)
    this.apply(this.onModel, 'open'); this.apply(this.onPillow, 'sleep')
  }

  get standing(): FaceExpression { return this.standingName }
  get sleeping(): 'sleep' | 'happy' { return this.sleepingName }

  setStanding(mode: FaceExpression): void {
    if (this.standingName === mode) return
    this.standingName = mode; this.apply(this.onModel, mode)
  }

  setSleeping(mode: 'sleep' | 'happy'): void {
    if (this.sleepingName === mode) return
    this.sleepingName = mode; this.apply(this.onPillow, mode)
  }

  private apply(binding: FaceBinding, mode: FaceExpression): void {
    binding.skin.map = this.maps[mode]
    binding.mesh.geometry = mode === 'open' || mode === 'happy' ? binding.openMouth : binding.closedMouth
    binding.lid.visible = mode !== 'open' && mode !== 'focus'
    if (mode !== 'open' && mode !== 'focus') binding.lid.material.map = this.lidMaps[mode]
  }

  dispose(): void {
    for (const binding of [this.onModel, this.onPillow]) {
      binding.lid.removeFromParent()
      binding.mesh.material = binding.source
      binding.mesh.geometry = binding.openMouth
      binding.closedMouth.dispose()
      binding.skin.dispose(); binding.lid.material.dispose()
    }
    this.onModel.lid.geometry.dispose()
    for (const name of ['sleep', 'happy', 'focus', 'tired'] as const) this.maps[name].dispose()
    for (const texture of Object.values(this.lidMaps)) texture.dispose()
  }
}

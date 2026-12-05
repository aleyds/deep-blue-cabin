import * as THREE from 'three'
import { paintFaceTexel, type FaceExpression, type PaintedFace } from './facePaint'

interface Sample { x: number; y: number; edge: number }
const painted: PaintedFace[] = ['sleep', 'happy', 'focus', 'tired']

/** Invert each xatlas triangle at texel centres. Using binding-space coordinates
 * keeps a lash continuous when its neighbouring triangles live on different islands. */
export function faceSamples(geometry: THREE.BufferGeometry, width: number, height: number, flipY: boolean) {
  const positions = geometry.getAttribute('position'), normals = geometry.getAttribute('normal')
  const uvs = geometry.getAttribute('uv'), index = geometry.index!
  const samples = new Map<number, Sample>()
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2)
    const ax = positions.getX(a), bx = positions.getX(b), cx = positions.getX(c)
    if (Math.min(ax, bx, cx) > .16 || Math.max(ax, bx, cx) < -.16) continue
    const ay = positions.getY(a), by = positions.getY(b), cy = positions.getY(c)
    if (Math.min(ay, by, cy) > .85 || Math.max(ay, by, cy) < .60) continue
    const az = positions.getZ(a), bz = positions.getZ(b), cz = positions.getZ(c)
    const an = normals.getZ(a), bn = normals.getZ(b), cn = normals.getZ(c)
    if (Math.max(az, bz, cz) <= .06 || Math.max(an, bn, cn) <= .32) continue
    const au = uvs.getX(a) * width, bu = uvs.getX(b) * width, cu = uvs.getX(c) * width
    const av = (flipY ? 1 - uvs.getY(a) : uvs.getY(a)) * height
    const bv = (flipY ? 1 - uvs.getY(b) : uvs.getY(b)) * height
    const cv = (flipY ? 1 - uvs.getY(c) : uvs.getY(c)) * height
    const det = (bv - cv) * (au - cu) + (cu - bu) * (av - cv)
    if (Math.abs(det) < .0001) continue
    // Extend the same paint into the texture gutter for bilinear and mip filtering.
    const aa = Math.abs(det) / Math.hypot(bu - cu, bv - cv)
    const ab = Math.abs(det) / Math.hypot(cu - au, cv - av)
    const ac = Math.abs(det) / Math.hypot(au - bu, av - bv)
    const left = Math.max(0, Math.floor(Math.min(au, bu, cu) - 2))
    const right = Math.min(width - 1, Math.ceil(Math.max(au, bu, cu) + 2))
    const top = Math.max(0, Math.floor(Math.min(av, bv, cv) - 2))
    const bottom = Math.min(height - 1, Math.ceil(Math.max(av, bv, cv) + 2))
    for (let row = top; row <= bottom; row++) for (let col = left; col <= right; col++) {
      const u = col + .5 - cu, v = row + .5 - cv
      const wa = ((bv - cv) * u + (cu - bu) * v) / det
      const wb = ((cv - av) * u + (au - cu) * v) / det
      const wc = 1 - wa - wb
      const edge = Math.min(wa * aa, wb * ab, wc * ac)
      if (edge < -1.8) continue
      const x = wa * ax + wb * bx + wc * cx, y = wa * ay + wb * by + wc * cy
      if (Math.abs(x) > .16 || y < .621 || y > .791 || wa * az + wb * bz + wc * cz <= .06 || wa * an + wb * bn + wc * cn <= .32) continue
      const idx = row * width + col
      const previous = samples.get(idx)
      if (!previous || previous.edge < edge) samples.set(idx, { x, y, edge })
    }
  }
  return samples
}

export function bakeFaceMaps(original: THREE.Texture, geometry: THREE.BufferGeometry): Record<FaceExpression, THREE.Texture> {
  const image = original.image as HTMLImageElement | ImageBitmap
  const width = image.width, height = image.height
  const samples = faceSamples(geometry, width, height, original.flipY)
  const maps = { open: original } as Record<FaceExpression, THREE.Texture>
  for (const name of painted) {
    const canvas = document.createElement('canvas')
    canvas.width = width; canvas.height = height
    const context = canvas.getContext('2d')!
    context.drawImage(image, 0, 0)
    const pixels = context.getImageData(0, 0, width, height)
    for (const [offset, point] of samples) paintFaceTexel(pixels.data, offset * 4, name, point.x, point.y)
    context.putImageData(pixels, 0, 0)
    const map = new THREE.CanvasTexture(canvas, undefined, original.wrapS, original.wrapT, original.magFilter, original.minFilter)
    map.mapping = original.mapping
    map.colorSpace = original.colorSpace; map.flipY = original.flipY
    map.anisotropy = original.anisotropy; map.channel = original.channel
    map.name = 'DafeiyuFace/' + name
    maps[name] = map
  }
  return maps
}

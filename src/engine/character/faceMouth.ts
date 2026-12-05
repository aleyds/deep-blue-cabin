import * as THREE from 'three'

/** The original smiling mouth has a physical cavity. Relax its geometry as well
 * as its colour so the old lip contour cannot reappear in side lighting. */
export function closedMouthGeometry(pose: THREE.BufferGeometry, binding: THREE.BufferGeometry, poseSpace: THREE.Matrix4) {
  const closed = pose.clone()
  const positions = binding.getAttribute('position'), normals = binding.getAttribute('normal')
  const dest = closed.getAttribute('position'), destNormals = closed.getAttribute('normal')
  const normalMatrix = new THREE.Matrix3().getNormalMatrix(poseSpace)
  const p = new THREE.Vector3(), n = new THREE.Vector3(), soft = new THREE.Vector3()
  for (let i = 0; i < positions.count; i++) {
    p.fromBufferAttribute(positions, i)
    const x = p.x - .002, y = p.y - .661
    if (Math.abs(x) > .065 || Math.abs(y) > .048 || p.z < .115) continue
    const radius = (x / .052) ** 2 + (y / .035) ** 2
    const amount = 1 - THREE.MathUtils.smoothstep(radius, .58, 1.60)
    if (!amount) continue
    // A single smooth continuation of the neighbouring lower cheek and chin.
    const z = .179 + .53 * y - 12 * y * y - 8.0 * x * x
    p.z = THREE.MathUtils.lerp(p.z, z, amount * .985)
    p.applyMatrix4(poseSpace)
    n.fromBufferAttribute(normals, i)
    soft.set(12 * x, -.40 + 15 * y, 1).normalize()
    n.lerp(soft, amount).normalize().applyNormalMatrix(normalMatrix)
    dest.setXYZ(i, p.x, p.y, p.z); destNormals.setXYZ(i, n.x, n.y, n.z)
  }
  return closed
}

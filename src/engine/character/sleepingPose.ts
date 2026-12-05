import * as THREE from 'three'

/** The production GLB has one skinned primitive. Make a static head from the same painted vertices. */
function extractHead(model: THREE.Object3D): THREE.Group {
  const head = new THREE.Group()
  model.updateMatrixWorld(true)
  const relative = new THREE.Matrix4().copy(model.matrixWorld).invert()
  model.traverse(object => {
    if (!(object instanceof THREE.SkinnedMesh)) return
    const mesh = object as THREE.SkinnedMesh
    const source = mesh.geometry
    const position = source.getAttribute('position')
    const skin = source.getAttribute('skinIndex')
    const weights = source.getAttribute('skinWeight')
    const index = source.index
    if (!skin || !weights || !index) return
    const headBones = mesh.skeleton.bones.map(b => b.name === 'Head' || b.name === 'Hair')
    const scores = new Float32Array(position.count)
    for (let i = 0; i < position.count; i++) {
      for (let j = 0; j < 4; j++) {
        if (headBones[skin.getComponent(i, j)]) scores[i] += weights.getComponent(i, j)
      }
    }
    const indices: number[] = []
    for (let i = 0; i < index.count; i += 3) {
      const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2)
      if (scores[a] + scores[b] + scores[c] < 2.04 || Math.min(position.getY(a), position.getY(b), position.getY(c)) < 0.48) continue
      indices.push(a, b, c)
    }
    const geometry = new THREE.BufferGeometry()
    for (const name of ['position', 'normal', 'uv']) geometry.setAttribute(name, source.getAttribute(name).clone())
    geometry.setIndex(indices)
    geometry.applyMatrix4(new THREE.Matrix4().multiplyMatrices(relative, mesh.matrixWorld))
    geometry.translate(0, -0.83, 0.045)
    const part = new THREE.Mesh(geometry, mesh.material)
    part.castShadow = true
    part.receiveShadow = true
    part.userData.character = true
    head.add(part)
  })
  head.name = 'SleepingHead'
  head.userData.character = true
  head.scale.setScalar(.90)
  head.rotation.set(-1.04, -.05, -.18, 'YXZ')
  head.position.set(-.04, .69, -.53)
  return head
}

function pairOfShoes(): THREE.Group {
  const group = new THREE.Group()
  const upper = new THREE.MeshStandardMaterial({ color: 0x28345e, roughness: .56 })
  const sock = new THREE.MeshStandardMaterial({ color: 0xfff1dd, roughness: .92 })
  const clasp = new THREE.MeshStandardMaterial({ color: 0xe8af6d, roughness: .76 })
  const sphere = new THREE.SphereGeometry(1, 12, 8)
  function piece(parent: THREE.Group, material: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number) {
    const m = new THREE.Mesh(sphere, material)
    m.position.set(x, y, z); m.scale.set(w, h, d); m.castShadow = true; parent.add(m)
  }
  for (const side of [-1, 1]) {
    const shoe = new THREE.Group()
    shoe.position.set(side * .068, 0, side * .012); shoe.rotation.y = side * .17
    piece(shoe, upper, 0, .032, .025, .053, .031, .082)
    piece(shoe, sock, 0, .059, -.016, .042, .029, .049)
    piece(shoe, upper, 0, .067, .013, .048, .012, .012)
    piece(shoe, clasp, side * .044, .06, .014, .008, .008, .009)
    for (let i = 0; i < 7; i++) {
      const a = i * Math.PI * 2 / 7
      piece(shoe, sock, .034 * Math.cos(a), .078, -.022 + .031 * Math.sin(a), .014, .009, .013)
    }
    group.add(shoe)
  }
  group.name = 'BedsideMaryJanes'
  return group
}

export class SleepingPose {
  private group = new THREE.Group()
  readonly head: THREE.Group
  private shoes = pairOfShoes()
  private quilt?: THREE.Object3D
  private tailPivot = new THREE.Group()
  private bed?: THREE.Object3D
  private flat?: THREE.Object3D
  private plush?: THREE.Object3D

  constructor(model: THREE.Object3D, covers: THREE.Group) {
    this.head = extractHead(model)
    covers.name = 'SleepingCovers'
    covers.position.set(0, .31898, .32974)
    this.quilt = covers.getObjectByName('Quilt_Sleep')
    const tail = covers.getObjectByName('Whale_Tail')
    if (tail) {
      // Tail geometry uses the original bed-frame origin. Rotate around its actual base.
      this.tailPivot.position.set(.035, .096, .355)
      covers.add(this.tailPivot); covers.updateMatrixWorld(true); this.tailPivot.attach(tail)
    }
    this.group.add(this.head, this.shoes, covers)
  }

  setBed(bed?: THREE.Object3D, standingWorld?: THREE.Vector3): void {
    if (bed === this.bed) return
    if (this.flat) this.flat.visible = true
    if (this.plush) this.plush.visible = true
    this.flat = this.plush = undefined
    this.group.removeFromParent(); this.bed = bed
    if (!bed) return
    bed.add(this.group)
    const approach = standingWorld ? bed.worldToLocal(standingWorld.clone()) : new THREE.Vector3(.9, 0, 0)
    this.shoes.position.set(approach.x < 0 ? -.69 : .69, .012, THREE.MathUtils.clamp(approach.z, -.46, .55))
    this.shoes.rotation.y = approach.x < 0 ? .62 : -.62
  }

  get visible(): boolean { return Boolean(this.bed) && this.group.visible }

  update(time: number, dreamAge: number, visible: boolean): void {
    if (!this.bed) return
    this.flat ??= this.bed.getObjectByName('Quilt_Flat')
    this.plush ??= this.bed.getObjectByName('Whale_Plush')
    this.group.visible = visible
    if (this.flat) this.flat.visible = !visible
    if (this.plush) this.plush.visible = !visible
    if (!visible) return
    if (this.quilt) this.quilt.scale.y = 1 + .016 * Math.sin(time * 1.28)
    // Two distinct nuzzles and tail taps, with zero displacement at both ends.
    const stroke = dreamAge < 1.6 ? Math.sin(Math.PI * dreamAge / .8) ** 2 : 0
    const side = dreamAge < .8 ? 1 : -1
    this.tailPivot.rotation.set(.025 * Math.sin(time * .98) - stroke * .21, .073 * Math.sin(time * .72), .032 * Math.sin(time * .83) + side * stroke * .075)
    this.head.position.set(-.04 + side * stroke * .022, .69 - .008 * stroke, -.53)
    this.head.rotation.set(-1.04 + stroke * .032, -.05 + side * stroke * .065, -.18 + .009 * Math.sin(time * 1.28) + side * stroke * .07, 'YXZ')
  }

  dispose(): void {
    this.setBed(undefined)
    this.head.traverse(node => { if (node instanceof THREE.Mesh) node.geometry.dispose() })
    const materials = new Set<THREE.Material>(), geometry = new Set<THREE.BufferGeometry>()
    this.shoes.traverse(node => { if (node instanceof THREE.Mesh) { geometry.add(node.geometry); materials.add(node.material) } })
    for (const item of [...materials, ...geometry]) item.dispose()
  }
}

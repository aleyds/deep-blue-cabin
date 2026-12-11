import {
  BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Group,
  LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial, PlaneGeometry, Points,
  ShaderMaterial, type Material, type Scene,
} from 'three'
import type { WeatherKind } from '../../core/types'
import { WINDOW_OPENING } from './window'

type ActiveWeather = Exclude<WeatherKind, 'clear'>
type WeatherLayer = { pane: Group; edge: Group }
type RainSite = { x: number; y: number; z: number; height: number; length: number; speed: number; phase: number }
type StarSite = { x: number; y: number; z: number; phase: number }

const paneHeight = WINDOW_OPENING.top - WINDOW_OPENING.bottom
const paneCenter = WINDOW_OPENING.bottom + paneHeight / 2
const paneWidth = WINDOW_OPENING.width - .07
const weatherDepth = -.028
const vertexUv = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

function sequence(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

function rain(sites: RainSite[], opacity: number) {
  const geometry = new BufferGeometry()
  const position = new BufferAttribute(new Float32Array(sites.length * 6), 3).setUsage(DynamicDrawUsage)
  const colors = new Float32Array(sites.length * 8)
  sites.forEach((site, i) => colors.set([1, 1, 1, .1, 1, 1, 1, .48 + site.phase * .45], i * 8))
  geometry.setAttribute('position', position)
  geometry.setAttribute('color', new BufferAttribute(colors, 4))
  const lines = new LineSegments(geometry, new LineBasicMaterial({
    color: '#d8edff', opacity, transparent: true, depthWrite: false, toneMapped: false, vertexColors: true,
  }))
  lines.frustumCulled = false
  lines.renderOrder = 4
  const update = (time: number) => {
    sites.forEach((site, i) => {
      const progress = (site.phase + time * site.speed / site.height) % 1
      const y = site.y - progress * site.height
      const x = site.x - progress * site.height * .18
      const length = site.length * Math.min(1, progress * 16, (1 - progress) * 16)
      position.setXYZ(i * 2, x, y, site.z)
      position.setXYZ(i * 2 + 1, x - length * .18, y - length, site.z)
    })
    position.needsUpdate = true
  }
  return { lines, update }
}

function veil(color: string, opacity: number) {
  return new ShaderMaterial({
    transparent: true, depthWrite: false, toneMapped: false, side: DoubleSide,
    uniforms: { tint: { value: new Color(color) }, opacity: { value: opacity } },
    vertexShader: vertexUv,
    fragmentShader: `
      uniform vec3 tint;
      uniform float opacity;
      varying vec2 vUv;
      void main() {
        vec2 p = abs(vUv * 2.0 - 1.0);
        float edge = (1.0 - smoothstep(0.5, 1.0, p.x)) * (1.0 - smoothstep(0.35, 1.0, p.y));
        float cloud = exp(-1.8 * p.x * p.x - 2.8 * p.y * p.y);
        gl_FragColor = vec4(tint, edge * cloud * opacity);
        #include <colorspace_fragment>
      }
    `,
  })
}

function stars(sites: StarSite[], material: ShaderMaterial) {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(sites.flatMap(({x, y, z}) => [x, y, z])), 3))
  geometry.setAttribute('phase', new BufferAttribute(new Float32Array(sites.map(({phase}) => phase)), 1))
  const points = new Points(geometry, material)
  points.renderOrder = 4
  return points
}

export class WeatherEffects {
  private readonly group = new Group()
  private readonly window = new Group()
  private readonly layers: Record<ActiveWeather, WeatherLayer> = {
    rain: { pane: new Group(), edge: new Group() },
    mist: { pane: new Group(), edge: new Group() },
    starfall: { pane: new Group(), edge: new Group() },
  }
  private readonly animated: Record<ActiveWeather, (time: number) => void>
  private weather: WeatherKind = 'clear'
  private since = 0

  constructor(scene: Scene) {
    const plane = new PlaneGeometry(1, 1)
    this.animated = { rain: this.buildRain(plane), mist: this.buildMist(plane), starfall: this.buildStars(plane) }
    this.group.name = 'CabinWeather'
    this.group.visible = false
    this.window.matrixAutoUpdate = false
    for (const { pane, edge } of Object.values(this.layers)) {
      pane.visible = edge.visible = false
      this.window.add(pane)
      this.group.add(edge)
    }
    this.group.add(this.window)
    this.group.traverse(object => { object.raycast = () => {} })
    scene.add(this.group)
  }

  private buildRain(plane: PlaneGeometry) {
    const { pane, edge } = this.layers.rain
    const random = sequence(133)
    const inside = rain(Array.from({ length: 65 }, (): RainSite => ({
      x: -.43 + random() * 1.07, y: WINDOW_OPENING.top - .057, z: weatherDepth,
      height: paneHeight - .12, speed: .65 + random() * .64, length: .028 + random() * .054, phase: random(),
    })), .78)
    const outside = rain(Array.from({ length: 166 }, (_, i): RainSite => {
      const along = -.46 + random() * 7.2, away = 6.30 + random() * .70
      return {
        x: i % 2 ? away + .46 : along, z: i % 2 ? along : away, y: 2.65 + random() * .60,
        height: 3.10, speed: 1.05 + random() * .62, length: .06 + random() * .08, phase: random(),
      }
    }), .33)
    const cloud = new Mesh(plane, new MeshBasicMaterial({
      color: '#7693b0', opacity: .42, transparent: true, depthWrite: false, toneMapped: false,
    }))
    cloud.scale.set(paneWidth, paneHeight - .046, 1)
    cloud.position.set(0, paneCenter, weatherDepth - .014)
    cloud.renderOrder = 3
    pane.add(cloud, inside.lines)
    edge.add(outside.lines)
    return (time: number) => { inside.update(time); outside.update(time) }
  }

  private buildMist(plane: PlaneGeometry) {
    const { pane, edge } = this.layers.mist
    const windowMist = veil('#edfafd', .68)
    const terraceMist = veil('#ddf8f4', .34)
    const strips = Array.from({ length: 4 }, (_, i) => {
      const strip = new Mesh(plane, windowMist)
      strip.scale.set(1.08 - i * .08, .39 - i * .036, 1)
      strip.renderOrder = 3 + i
      pane.add(strip)
      return strip
    })
    const sheets = Array.from({ length: 4 }, (_, i) => {
      const sheet = new Mesh(plane, terraceMist)
      sheet.rotation.x = -Math.PI / 2
      if (i % 2) sheet.rotation.z = Math.PI / 2
      sheet.scale.set(5.7, 1.12, 1)
      sheet.renderOrder = 3
      edge.add(sheet)
      return sheet
    })
    return (time: number) => {
      strips.forEach((strip, i) => strip.position.set(
        Math.sin(time * (.22 + i * .06) + i * 1.27) * .16,
        .36 + i * .185 + Math.sin(time * .32 + i) * .025, weatherDepth + i * .002,
      ))
      sheets.forEach((sheet, i) => {
        const along = 2.8 + Math.sin(time * .20 + i) * .94
        const away = 6.54 + (i >> 1) * .50 + Math.sin(time * .15 + i) * .22
        sheet.position.set(i % 2 ? away : along, .075 + i * .052, i % 2 ? along : away)
      })
    }
  }

  private buildStars(plane: PlaneGeometry) {
    const { pane, edge } = this.layers.starfall
    const random = sequence(724)
    const starlight = new ShaderMaterial({
      transparent: true, depthWrite: false, toneMapped: false,
      uniforms: { time: { value: 0 }, tint: { value: new Color('#ddf5ff') } },
      vertexShader: `
        attribute float phase;
        uniform float time;
        varying float brightness;
        void main() {
          brightness = 0.57 + 0.28 * sin(time * (1.6 + phase) + phase * 11.4);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = 2.5 + phase * 3.2 + brightness;
        }
      `,
      fragmentShader: `
        uniform vec3 tint;
        varying float brightness;
        void main() {
          float radius = length(gl_PointCoord - vec2(0.5));
          gl_FragColor = vec4(tint, (1.0 - smoothstep(0.05, 0.49, radius)) * brightness);
          #include <colorspace_fragment>
        }
      `,
    })
    pane.add(stars(Array.from({ length: 32 }, () => ({
      x: (random() - .5) * paneWidth, y: .58 + random() * .72, z: weatherDepth, phase: random(),
    })), starlight))
    edge.add(stars(Array.from({ length: 26 }, (_, i) => {
      const along = .15 + random() * 6.65, away = 6.27 + random() * .44
      return { x: i % 2 ? along : away, y: .18 + random() * 1.46, z: i % 2 ? away : along, phase: random() }
    }), starlight))
    const trail = new ShaderMaterial({
      transparent: true, depthWrite: false, toneMapped: false,
      uniforms: { opacity: { value: 0 }, tint: { value: new Color('#e5f8ff') } },
      vertexShader: vertexUv,
      fragmentShader: `
        uniform float opacity;
        uniform vec3 tint;
        varying vec2 vUv;
        void main() {
          vec2 p = vUv - vec2(0.15, 0.5);
          float head = exp(-75.0 * p.x * p.x - 14.0 * p.y * p.y);
          float tail = smoothstep(0.025, 0.15, vUv.x) * (1.0 - smoothstep(0.15, 1.0, vUv.x));
          tail *= exp(-14.0 * abs(p.y));
          float edge = 1.0 - smoothstep(0.28, 0.5, abs(p.y));
          gl_FragColor = vec4(tint, edge * opacity * max(0.84 * head, 0.60 * tail));
          #include <colorspace_fragment>
        }
      `,
    })
    const meteor = new Mesh(plane, trail)
    meteor.scale.set(.46, .094, 1)
    meteor.rotation.z = .54
    meteor.renderOrder = 5
    pane.add(meteor)
    return (time: number) => {
      starlight.uniforms.time.value = time
      const progress = (time % 4.15) / 1.65
      meteor.visible = progress < 1
      if (meteor.visible) {
        meteor.position.set(.43 - .79 * progress, 1.24 - .47 * progress, weatherDepth + .004)
        trail.uniforms.opacity.value = Math.min(1, progress * 8, (1 - progress) * 5)
      }
    }
  }

  update(elapsed: number, weather: WeatherKind, windowRoot?: Group) {
    if (weather !== this.weather) {
      if (this.weather !== 'clear') this.layers[this.weather].pane.visible = this.layers[this.weather].edge.visible = false
      if (weather !== 'clear') this.layers[weather].pane.visible = this.layers[weather].edge.visible = true
      this.group.visible = weather !== 'clear'
      this.weather = weather
      this.since = elapsed
    }
    if (weather === 'clear') return
    this.window.visible = windowRoot?.visible === true
    if (this.window.visible && windowRoot) {
      this.window.matrix.copy(windowRoot.matrixWorld)
      this.window.matrixWorldNeedsUpdate = true
    }
    this.animated[weather](elapsed - this.since)
  }

  dispose() {
    this.group.removeFromParent()
    const geometries = new Set<BufferGeometry>()
    const materials = new Set<Material>()
    this.group.traverse(object => {
      if (object instanceof Mesh || object instanceof LineSegments || object instanceof Points) {
        geometries.add(object.geometry)
        const material: Material = object.material
        materials.add(material)
      }
    })
    geometries.forEach(geometry => geometry.dispose())
    materials.forEach(material => material.dispose())
  }
}

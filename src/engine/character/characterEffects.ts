import * as THREE from 'three'
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js'
import type { GameState, Mode } from '../../core/types'
import './characterEffects.css'

import type { PresentationEvent } from '../../bridge/scenePort'

interface Particle { object: CSS2DObject; age: number; life: number; dx: number; dz: number; rise: number }

export class CharacterEffects {
  readonly group = new THREE.Group()
  private material = new THREE.MeshStandardMaterial({ color: 0x44ce99, emissive: 0x227a50, emissiveIntensity: .42, roughness: .32, metalness: .04, transparent: true, opacity: .84, flatShading: true })
  private crystal = new THREE.Mesh(new THREE.OctahedronGeometry(.101), this.material)
  private label = document.createElement('span')
  private bubbleText = document.createElement('span')
  private bubble = new CSS2DObject(this.label)
  private bubbleProjection = new THREE.Vector3()
  private particles: Particle[] = []
  private speechEnd = 0
  private speech = ''
  private lastBubble = -1
  private lastEvent = -1
  private nextZ = 0
  private lastMode?: Mode
  private lastIdle = 8
  private note = 0
  private tint = new THREE.Color()

  constructor() {
    this.crystal.name = 'MoodPlumbob'; this.crystal.scale.set(.77, 1.33, .77)
    this.crystal.userData.character = true
    this.bubble.center.set(.48, 1)
    this.label.className = 'cabin-speech-bubble'; this.label.append(this.bubbleText)
    this.group.add(this.crystal, this.bubble)
  }

  get crystalOpacity(): number { return this.material.opacity }

  frameFollowBubble(camera: THREE.Camera, width: number, height: number): void {
    if (!this.group.visible || !this.bubble.visible) return
    const point = this.group.localToWorld(this.bubbleProjection.copy(this.bubble.position)).project(camera)
    const horizontal = Math.max(0, 1 - (Math.min(210, width * .46) + 20) / width)
    const top = Math.max(0, 1 - 136 / height)
    // The normal overhead anchor can project past the frame during a close-up.
    point.x = THREE.MathUtils.clamp(point.x, -horizontal, horizontal)
    point.y = THREE.MathUtils.clamp(point.y, -.45, top)
    point.z = THREE.MathUtils.clamp(point.z, -.98, .998)
    this.bubble.position.copy(this.group.worldToLocal(point.unproject(camera)))
  }

  reset(time: number): void {
    this.speechEnd = time
    this.lastIdle = time + 8
    this.lastMode = undefined
    this.lastBubble = -1
    this.bubble.visible = false
    for (const particle of this.particles) { particle.object.removeFromParent(); particle.object.element.remove() }
    this.particles.length = 0
    for (const z of this.label.querySelectorAll('.cabin-dream-z')) z.remove()
  }

  private burst(chars: string[], sleeping = false): void {
    for (let i = 0; i < chars.length; i++) {
      const el = document.createElement('span')
      el.textContent = chars[i]
      Object.assign(el.style, { font: `bold ${sleeping ? 16 : 19}px/1 system-ui`, color: sleeping ? '#c2ddff' : i % 2 ? '#ffd779' : '#fd91a5', pointerEvents: 'none', textShadow: '0 2px 4px #394e7e70' })
      const object = new CSS2DObject(el)
      const angle = (i + .32) * 2.4
      object.position.set(sleeping ? .12 : Math.sin(angle) * .21, sleeping ? .24 : .10 + i * .036, sleeping ? 0 : Math.cos(angle) * .16)
      this.group.add(object)
      this.particles.push({ object, age: 0, life: sleeping ? 2.15 : 1.30, dx: Math.sin(angle) * .15, dz: Math.cos(angle) * .10, rise: sleeping ? .20 : .32 })
    }
  }

  private say(text: string, until: number): void { this.speech = text; this.speechEnd = until }

  private sleepZ(): void {
    const z = document.createElement('span')
    z.className = 'cabin-dream-z'; z.textContent = 'Zzz'; z.setAttribute('aria-hidden', 'true')
    this.label.appendChild(z)
    z.addEventListener('animationend', () => z.remove(), { once: true })
  }

  private showFood(note: string): void {
    const el = document.createElement('span')
    const paths = note.includes('蛋糕') ? '<path fill="#9bc7d8" d="M4 12h16v8H4z"/><path fill="#f0d6ae" d="m4 12 8-7 8 7z"/><circle fill="#44588d" cx="12" cy="5" r="2.5"/>'
      : note.includes('汽水') ? '<path fill="#7bc9cc" d="M9 3h6v4l2 3v10H7V10l2-3z"/><path stroke="#fff" stroke-width="2" d="M7 13h10"/>'
      : note.includes('热可可') ? '<path fill="#db967e" d="M4 9h13v7q-1 5-6 5t-7-5z"/><path d="M17 10h2q4 3-2 6M8 7q-3-3 0-5m4 5q-3-3 0-5" fill="none" stroke="#99634e" stroke-width="1.7"/>'
      : '<path fill="#7ebcc8" d="M3 12q6-10 14-2l5-4v12l-5-4Q9 22 3 12z"/><circle fill="#354e67" cx="8" cy="11" r="1.1"/>'
    el.innerHTML = `<svg aria-hidden="true" viewBox="0 0 24 24" width="23" height="23">${paths}</svg>`
    Object.assign(el.style, { pointerEvents: 'none', background: '#fff7e9', borderRadius: '50%', border: '1px solid #e6d9bd', padding: '3px', lineHeight: '0' })
    const object = new CSS2DObject(el); object.position.set(-.2, .10, .02); this.group.add(object)
    this.particles.push({ object, age: 0, life: 2.1, dx: -.055, dz: 0, rise: .15 })
  }

  update(game: GameState, anchor: THREE.Vector3, bubble: { text: string; id: number } | null, thinking: boolean, dt: number, time: number, building = false, event?: PresentationEvent | null): void {
    const mode = game.character.mode, sleep = mode === 'Sleeping'
    if (building) {
      if (this.group.visible) this.reset(time)
      this.group.visible = false
      this.material.opacity = 0
      this.crystal.visible = this.bubble.visible = false
      this.lastMode = mode
      this.lastBubble = bubble?.id ?? this.lastBubble
      this.nextZ = time + 1
      this.lastIdle = time + 5
      return
    }
    this.group.visible = true
    if(event && event.id !== this.lastEvent){
      this.lastEvent=event.id
      if(event.kind==='happyCelebrate'||event.kind==='jobComplete')this.burst(['✦','♡','✧','✦','♡'])
      if(event.kind==='shyNuzzle')this.burst(['♡','♥','♡'])
    }
    this.group.position.copy(anchor)
    this.material.opacity = THREE.MathUtils.lerp(this.material.opacity, game.prefs.plumbob && !sleep ? .84 : 0, 1 - Math.exp(-dt * 6.7))
    this.crystal.visible = this.material.opacity > .016
    this.crystal.position.set(sleep ? -.15 : 0, .04 + .027 * Math.sin(time * 2.1), 0)
    this.crystal.rotation.y = time * .93
    const color = thinking || mode === 'Working' || mode === 'Focusing' ? 0x6366f1 : Math.min(game.stats.energy, game.stats.hunger) < 30 ? 0xfbbf24 : mode === 'Petting' || mode === 'Eating' || game.stats.mood >= 73 ? 0x4ade80 : 0x38bdf8
    this.tint.setHex(color); this.material.color.lerp(this.tint, 1 - Math.exp(-dt * 7)); this.material.emissive.copy(this.material.color).multiplyScalar(.59)
    if (mode !== this.lastMode) {
      if (mode === 'Petting') this.burst(['♥', '✦', '♥', '✧', '♥'])
      if (mode === 'Eating') { this.showFood(game.recent[game.recent.length - 1] ?? ''); this.burst(['✦', '♡', '✧', '✦']) }
      if (sleep) this.nextZ = time + 1.0
      this.lastMode = mode
    }
    if (bubble && bubble.id !== this.lastBubble) {
      this.lastBubble = bubble.id; this.say(bubble.text, time + 4.8)
    } else if (!sleep && mode === 'Roaming' && time > this.lastIdle && time > this.speechEnd) {
      const notes = ['海风听起来，也像轻轻打字的声音。', '今天的浪花，会不会是蓝莓味？', '有你在，小屋就刚刚好。']
      this.say(notes[this.note++ % notes.length], time + 4.3); this.lastIdle = time + 36
    }
    if (sleep && time >= this.nextZ) { this.sleepZ(); this.nextZ = time + 1.66 }
    const line = time < this.speechEnd ? this.speech : sleep ? '睡觉中…' : ''
    this.bubble.visible = Boolean(line)
    if (line && this.bubbleText.textContent !== line) this.bubbleText.textContent = line
    this.bubble.position.set(sleep ? .20 : .12, sleep ? .22 : .24, 0)
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i]; p.age += dt
      if (p.age >= p.life) { p.object.removeFromParent(); p.object.element.remove(); this.particles.splice(i, 1); continue }
      p.object.position.x += p.dx * dt; p.object.position.z += p.dz * dt; p.object.position.y += p.rise * dt
      p.object.element.style.opacity = String(Math.min(1, (p.life - p.age) * 2))
    }
  }

  dispose(): void {
    this.crystal.geometry.dispose(); this.material.dispose(); this.label.remove()
    for (const p of this.particles) p.object.element.remove()
    this.group.removeFromParent()
  }
}

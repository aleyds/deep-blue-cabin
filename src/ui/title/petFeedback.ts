export const greetingDuration = 3200
export const shyGreeting = '唔…一直摸头会长不高的啦～ ♥'
export const greetings = [
  '早安呀，今天想先布置小屋，还是聊聊天？',
  '怀里的小蓝鲸软乎乎的，分你抱抱！',
  '阳光晒在尾巴上，暖洋洋的～',
  '窗边这块阳光，我一直给你留着呢。',
  '你听，小鲸鱼也在和你说早安。',
  '头发蹭到你啦？那就再靠近一点点。',
  '刚晾好的被子有太阳的味道，快来闻闻。',
]

export function refillGreetings(previous: string): string[] {
  const bag = [...greetings]
  for (let i = bag.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[bag[i], bag[j]] = [bag[j], bag[i]]
  }
  if (bag.at(-1) === previous) [bag[0], bag[bag.length - 1]] = [bag.at(-1)!, bag[0]]
  return bag
}

interface Mote {
  dx: number; dy: number; size: number; phase: number; color: string; symbol: number
}
export interface PetResponse { x: number; y: number; at: number; motes: Mote[] }

export function createResponse(x: number, y: number, at: number): PetResponse {
  const count = 6 + Math.floor(Math.random() * 4)
  const motes = Array.from({ length: count }, (_, i) => ({
    dx: 13 + Math.random() * 28, dy: -12 - Math.random() * 32, size: 3 + Math.random() * 4,
    phase: Math.random() * Math.PI * 2, color: i % 2 ? '#ffd5db' : '#ffe6bb', symbol: i < 3 ? i : 3,
  }))
  return { x, y, at, motes }
}

const signs = ['♡', '♪', '✦']

export function drawResponse(g: CanvasRenderingContext2D, burst: PetResponse, age: number, still: boolean): void {
  if (age < 0 || age > 1.5) return
  g.save()
  g.translate(burst.x, burst.y)
  g.globalCompositeOperation = 'lighter'
  if (age < .57) {
    const t = age / .57, radius = still ? 17 : 6 + 25 * t
    const glow = g.createRadialGradient(0, 0, 0, 0, 0, radius)
    glow.addColorStop(0, '#ffdfc6')
    glow.addColorStop(.48, 'rgba(255,226,200,.36)')
    glow.addColorStop(1, 'rgba(255,233,215,0)')
    g.globalAlpha = .21 * Math.sin(t * Math.PI)
    g.fillStyle = glow
    g.fillRect(-radius, -radius, radius * 2, radius * 2)
  }
  const t = age / 1.5
  const fade = Math.min(1, age * 8) * (1 - t) ** 1.45
  burst.motes.forEach((mote, i) => {
    // Light drifts toward the window; a small seeded offset keeps the center of the touch clear.
    const offset = i < 3 ? 9 : 4 + i * .8
    const travel = still ? .20 : 1 - (1 - t) ** 2
    const x = Math.cos(mote.phase) * offset + mote.dx * travel + (still ? 0 : Math.sin(t * 5 + mote.phase) * 3)
    const y = Math.sin(mote.phase) * offset + mote.dy * travel
    g.fillStyle = mote.color
    if (mote.symbol < 3) {
      g.globalAlpha = fade * .37
      g.font = (mote.size + 4) + 'px sans-serif'
      g.fillText(signs[mote.symbol], x, y)
    } else {
      const r = mote.size / 2
      if (!still && i % 2 === 0) {
        // A short tapered glint along the dust's path, fading toward its trailing end.
        const length = (3 + 5 * Math.sin(t * Math.PI)) * mote.size / 5
        g.save()
        g.translate(x, y); g.rotate(Math.atan2(mote.dy, mote.dx))
        const trail = g.createLinearGradient(-length, 0, 0, 0)
        trail.addColorStop(0, 'rgba(255,237,221,0)'); trail.addColorStop(1, mote.color)
        g.globalAlpha = .18 * fade; g.fillStyle = trail
        g.beginPath(); g.moveTo(-length, 0); g.lineTo(0, -.55); g.lineTo(0, .55); g.closePath(); g.fill()
        g.restore()
      }
      const haze = g.createRadialGradient(x, y, 0, x, y, r)
      haze.addColorStop(0, mote.color)
      haze.addColorStop(1, 'rgba(255,237,221,0)')
      g.fillStyle = haze
      g.globalAlpha = .52 * fade
      g.fillRect(x - r, y - r, 2 * r, 2 * r)
    }
  })
  g.restore()
}

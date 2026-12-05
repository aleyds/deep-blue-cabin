import { describe, expect, it } from 'vitest'
import { BufferGeometry, Float32BufferAttribute, Matrix4 } from 'three'
import { faceSamples } from '../src/engine/character/faceAtlas'
import { closedMouthGeometry } from '../src/engine/character/faceMouth'
import { paintFaceTexel, paintLid } from '../src/engine/character/facePaint'

describe('face atlas', () => {
  it('gives split UV islands the same binding-space coordinates and ignores rear faces', () => {
    const geometry = new BufferGeometry()
    const triangle = [.04, .7, .12, .12, .7, .12, .04, .78, .12]
    geometry.setAttribute('position', new Float32BufferAttribute([...triangle, ...triangle, ...triangle], 3))
    geometry.setAttribute('normal', new Float32BufferAttribute([
      0,0,1, 0,0,1, 0,0,1, 0,0,1, 0,0,1, 0,0,1, 0,0,-1, 0,0,-1, 0,0,-1,
    ], 3))
    geometry.setAttribute('uv', new Float32BufferAttribute([
      4,4, 20,4, 4,20, 36,4, 52,4, 36,20, 4,36, 20,36, 4,52,
    ].map(v => v / 64), 2))
    geometry.setIndex([0,1,2, 3,4,5, 6,7,8])
    const points = faceSamples(geometry, 64, 64, false)
    const first = points.get(8 * 64 + 8)!, second = points.get(8 * 64 + 40)!
    expect(first.x).toBeCloseTo(.0625)
    expect(first.y).toBeCloseTo(.7225)
    expect(second).toEqual(first)
    expect(points.has(8 * 64 + 28)).toBe(false)
    expect(points.has(40 * 64 + 8)).toBe(false)
    expect(faceSamples(geometry, 64, 64, true).get(55 * 64 + 8)).toEqual(first)
  })

  it('leaves every cool source texel untouched, including iris and fringe colours', () => {
    for (const mode of ['sleep', 'happy', 'focus', 'tired'] as const) {
      for (const rgb of [[165,155,215], [14,39,151]]) {
        const pixel = new Uint8ClampedArray([...rgb,255])
        paintFaceTexel(pixel, 0, mode, .076, .730)
        expect([...pixel]).toEqual([...rgb,255])
      }
    }
  })

  it('covers a blue pupil with the closed lid and exposes only its lower half when tired', () => {
    const pixel = new Uint8ClampedArray(4)
    paintLid(pixel, 0, 'sleep', .076, .730, true)
    expect(pixel[3]).toBe(255)
    paintLid(pixel, 0, 'tired', .076, .710, true)
    expect(pixel[3]).toBe(0)
    paintLid(pixel, 0, 'tired', .076, .750, true)
    expect(pixel[3]).toBe(255)
    paintLid(pixel, 0, 'happy', .076, .7405, true)
    expect([...pixel]).toEqual([36,52,90,255])
  })

  it('keeps the painted open smile for happy and closes it for focus and sleep', () => {
    const original = new Uint8ClampedArray([227,153,144,255])
    for (const mode of ['happy', 'focus', 'sleep'] as const) {
      const pixel = original.slice()
      paintFaceTexel(pixel, 0, mode, .002, .661)
      if (mode === 'happy') expect(pixel).toEqual(original)
      else expect([...pixel]).toEqual([255,233,229,255])
    }
  })

  it('relaxes the same mouth cavity on the translated pillow mesh and preserves the open geometry', () => {
    const source = new BufferGeometry()
    source.setAttribute('position', new Float32BufferAttribute([.002,.661,.135, .22,.67,.134], 3))
    source.setAttribute('normal', new Float32BufferAttribute([.4,0,.8, 0,0,1], 3))
    const shift = new Matrix4().makeTranslation(0, -.83, .045)
    const pillow = source.clone().applyMatrix4(shift)
    const closed = closedMouthGeometry(pillow, source, shift)
    expect(source.getAttribute('position').getZ(0)).toBeCloseTo(.135)
    expect(closed.getAttribute('position').getZ(0)).toBeGreaterThan(.22)
    expect(closed.getAttribute('position').getY(0)).toBeCloseTo(.661 - .83)
    expect(closed.getAttribute('position').getZ(1)).toBe(pillow.getAttribute('position').getZ(1))
  })
})

import { useEffect, useRef } from 'react'
import type { AccessoryId } from '../core/types'
import { createAccessoryOverlay } from './story/live2d/accessoryOverlays'

export function AccessoryArt({ id }: { id: AccessoryId }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const target = ref.current
    const art = createAccessoryOverlay(id)
    const drawing = target?.getContext('2d')
    if (!target || !art || !drawing) return
    const scale = Math.min((target.width - 16) / art.canvas.width, (target.height - 16) / art.canvas.height)
    const width = art.canvas.width * scale
    const height = art.canvas.height * scale
    drawing.clearRect(0, 0, target.width, target.height)
    drawing.drawImage(art.canvas, (target.width - width) / 2, (target.height - height) / 2, width, height)
  }, [id])
  return <canvas ref={ref} width={152} height={130} style={{ width: 76, maxWidth: '100%', height: 'auto' }} aria-hidden="true"/>
}

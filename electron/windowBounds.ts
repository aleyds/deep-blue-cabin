import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app, screen, type BrowserWindow, type Rectangle } from 'electron'

export const minimumSize = { width: 380, height: 520 }

function statePath() {
  return join(app.getPath('userData'), 'window-state.json')
}

export function readWindowBounds(): Rectangle | undefined {
  try {
    const saved: Rectangle = JSON.parse(readFileSync(statePath(), 'utf8'))
    if ([saved.x, saved.y, saved.width, saved.height].every(value =>
        Number.isInteger(value) && value >= -0x80000000 && value <= 0x7fffffff) &&
        saved.width >= minimumSize.width && saved.height >= minimumSize.height) return saved
  } catch {
    // A fresh profile or unreadable state uses the default bounds.
  }
}

export function writeWindowBounds(bounds: Rectangle) {
  const file = statePath()
  try {
    writeFileSync(file + '.tmp', JSON.stringify(bounds), 'utf8')
    renameSync(file + '.tmp', file)
  } catch (error) {
    console.warn('无法保存小屋窗口位置', error)
  }
}

export function fitWindowBounds(saved?: Rectangle): Rectangle {
  const primary = screen.getPrimaryDisplay().workArea
  const matching = saved && screen.getDisplayMatching(saved).workArea
  const visible = saved && matching && saved.x < matching.x + matching.width &&
    saved.x + saved.width > matching.x && saved.y < matching.y + matching.height &&
    saved.y + saved.height > matching.y
  const workArea = visible ? matching : primary
  const width = Math.max(minimumSize.width, Math.min(visible ? saved.width : 1280, workArea.width))
  const height = Math.max(minimumSize.height, Math.min(visible ? saved.height : 780, workArea.height))
  const x = visible ? Math.min(saved.x, workArea.x + workArea.width - width) : workArea.x + Math.round((workArea.width - width) / 2)
  const y = visible ? Math.min(saved.y, workArea.y + workArea.height - height) : workArea.y + Math.round((workArea.height - height) / 2)
  return { x: Math.max(workArea.x, x), y: Math.max(workArea.y, y), width, height }
}

export function miniWindowBounds(): Rectangle {
  const area = screen.getPrimaryDisplay().workArea
  const width = 420
  const height = 620
  return {
    x: area.x + Math.max(0, area.width - width),
    y: area.y + Math.max(0, area.height - height),
    width,
    height,
  }
}

export function setWindowBounds(window: BrowserWindow, bounds: Rectangle) {
  window.setBounds(bounds)
  if (process.platform !== 'win32' || Number.isInteger(screen.getDisplayMatching(bounds).scaleFactor)) return

  // At fractional Windows scales an odd edge can round the outer bounds up by one DIP.
  const actual = window.getBounds()
  const width = actual.width === bounds.width + 1 ? Math.max(minimumSize.width, bounds.width - 1) : bounds.width
  const height = actual.height === bounds.height + 1 ? Math.max(minimumSize.height, bounds.height - 1) : bounds.height
  if (width !== bounds.width || height !== bounds.height) window.setSize(width, height)
}

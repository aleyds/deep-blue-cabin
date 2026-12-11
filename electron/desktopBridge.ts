export type WindowMode = 'normal' | 'mini'

export interface DesktopWindowState {
  mode: WindowMode
  alwaysOnTop: boolean
}

export interface CabinDesktop {
  readonly isDesktop: true
  getWindowMode(): Promise<WindowMode>
  toggleMiniMode(): Promise<void>
  toggleAlwaysOnTop(): Promise<void>
  onWindowStateChange(callback: (state: DesktopWindowState) => void): () => void
  onOpenReleaseNotes(callback: () => void): () => void
}

export const windowChannels = {
  getMode: 'cabin:window-mode',
  toggleMini: 'cabin:toggle-mini',
  toggleTop: 'cabin:toggle-top',
  changed: 'cabin:window-state-change',
  openReleaseNotes: 'cabin:open-release-notes',
} as const

declare global {
  interface Window {
    readonly cabinDesktop?: CabinDesktop
  }
}

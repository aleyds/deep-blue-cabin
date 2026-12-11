import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { windowChannels, type CabinDesktop, type DesktopWindowState } from './desktopBridge'

const releaseNotesListeners = new Set<() => void>()
let releaseNotesPending = false
ipcRenderer.on(windowChannels.openReleaseNotes, () => {
  // A tray click during startup can arrive before React subscribes.
  releaseNotesPending = releaseNotesListeners.size === 0
  for (const listener of releaseNotesListeners) listener()
})

const cabinDesktop: CabinDesktop = {
  isDesktop: true,
  getWindowMode: () => ipcRenderer.invoke(windowChannels.getMode),
  toggleMiniMode: () => ipcRenderer.invoke(windowChannels.toggleMini),
  toggleAlwaysOnTop: () => ipcRenderer.invoke(windowChannels.toggleTop),
  onWindowStateChange(callback) {
    const listener = (_event: IpcRendererEvent, state: DesktopWindowState) => callback(state)
    ipcRenderer.on(windowChannels.changed, listener)
    return () => ipcRenderer.removeListener(windowChannels.changed, listener)
  },
  onOpenReleaseNotes(callback) {
    releaseNotesListeners.add(callback)
    if (releaseNotesPending) {
      releaseNotesPending = false
      callback()
    }
    return () => { releaseNotesListeners.delete(callback) }
  },
}

contextBridge.exposeInMainWorld('cabinDesktop', cabinDesktop)

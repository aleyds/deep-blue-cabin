import { join } from 'node:path'
import { app, BrowserWindow, ipcMain, Menu, protocol, shell, Tray, type IpcMainInvokeEvent, type Rectangle } from 'electron'
import { windowChannels, type DesktopWindowState, type WindowMode } from './desktopBridge'
import { CABIN_ORIGIN, createProtocolHandler } from './protocolHandler'
import { fitWindowBounds, miniWindowBounds, minimumSize, readWindowBounds, setWindowBounds, writeWindowBounds } from './windowBounds'

const title = '大肥鱼的深蓝小屋'
let mainWindow: BrowserWindow | undefined
let tray: Tray | undefined
let quitting = false
let mode: WindowMode = 'normal'
let normalBounds: Rectangle | undefined
let restoreMaximized = false
let normalAlwaysOnTop = false
let saveTimer: NodeJS.Timeout | undefined
let openReleaseNotesOnLoad = false

protocol.registerSchemesAsPrivileged([{
  scheme: 'cabin',
  privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true },
}])

function desktopAsset(name: string) {
  return join(app.getAppPath(), 'electron', 'assets', name)
}

function isCabinUrl(value: string): boolean {
  if (!URL.canParse(value)) return false
  const url = new URL(value)
  return `${url.protocol}//${url.host}` === CABIN_ORIGIN && !url.username && !url.password
}

function openExternal(value: string) {
  if (!URL.canParse(value)) return
  const url = new URL(value)
  if (url.protocol === 'http:' || url.protocol === 'https:') {
    void shell.openExternal(url.href).catch(() => console.warn('无法打开外部链接'))
  }
}

function showWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
}

function showReleaseNotes() {
  const contents = mainWindow?.webContents
  if (!contents || contents.isDestroyed()) return
  showWindow()
  if (contents.isLoadingMainFrame()) {
    openReleaseNotesOnLoad = true
    return
  }
  contents.send(windowChannels.openReleaseNotes)
}

function persistWindowBounds() {
  clearTimeout(saveTimer)
  if (normalBounds) writeWindowBounds(normalBounds)
}

function rememberNormalBounds() {
  if (!mainWindow || mode !== 'normal') return
  normalBounds = mainWindow.getNormalBounds()
  clearTimeout(saveTimer)
  saveTimer = setTimeout(persistWindowBounds, 250)
}

function toggleMiniMode() {
  const window = mainWindow
  if (!window) return
  if (mode === 'normal') {
    rememberNormalBounds()
    restoreMaximized = window.isMaximized()
    normalAlwaysOnTop = window.isAlwaysOnTop()
    mode = 'mini'
    if (restoreMaximized) window.unmaximize()
    setWindowBounds(window, miniWindowBounds())
    window.setAlwaysOnTop(true)
  } else {
    if (window.isMaximized()) window.unmaximize()
    setWindowBounds(window, fitWindowBounds(normalBounds))
    window.setAlwaysOnTop(normalAlwaysOnTop)
    mode = 'normal'
    if (restoreMaximized) window.maximize()
    rememberNormalBounds()
  }
  publishWindowState()
}

function toggleAlwaysOnTop() {
  if (!mainWindow) return
  mainWindow.setAlwaysOnTop(!mainWindow.isAlwaysOnTop())
  publishWindowState()
}

function publishWindowState() {
  if (!mainWindow) return
  const state: DesktopWindowState = { mode, alwaysOnTop: mainWindow.isAlwaysOnTop() }
  tray?.setContextMenu(Menu.buildFromTemplate([
    { label: '显示小屋', click: showWindow },
    { label: '切换迷你置顶陪伴窗', click: () => { showWindow(); toggleMiniMode() } },
    { label: '窗口置顶', type: 'checkbox', checked: state.alwaysOnTop, click: toggleAlwaysOnTop },
    { type: 'separator' },
    { label: '查看更新公告', click: showReleaseNotes },
    { label: '退出大肥鱼', click: () => app.quit() },
  ]))
  mainWindow.webContents.send(windowChannels.changed, state)
}

function handleDesktopAction<T>(channel: string, action: () => T) {
  ipcMain.handle(channel, (event: IpcMainInvokeEvent) => {
    const frame = event.senderFrame
    if (event.sender !== mainWindow?.webContents || !frame ||
        frame !== event.sender.mainFrame || !isCabinUrl(frame.url)) {
      throw new Error('桌面操作来源无效')
    }
    return action()
  })
}

function createWindow() {
  const bounds = fitWindowBounds(readWindowBounds())
  const window = new BrowserWindow({
    ...bounds,
    minWidth: minimumSize.width,
    minHeight: minimumSize.height,
    title,
    icon: desktopAsset(process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    backgroundColor: '#d9e6ee',
    show: false,
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  setWindowBounds(window, bounds)
  normalBounds = window.getNormalBounds()
  mainWindow = window
  window.once('ready-to-show', showWindow)
  window.on('move', rememberNormalBounds)
  window.on('resize', rememberNormalBounds)
  window.on('close', event => {
    rememberNormalBounds()
    persistWindowBounds()
    if (!quitting) {
      event.preventDefault()
      window.hide()
    }
  })
  window.on('closed', () => { mainWindow = undefined })
  window.webContents.on('did-finish-load', () => {
    if (!openReleaseNotesOnLoad) return
    openReleaseNotesOnLoad = false
    window.webContents.send(windowChannels.openReleaseNotes)
  })
  window.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.control && input.shift && !input.alt && !input.meta && input.code === 'KeyM') {
      event.preventDefault()
      if (!input.isAutoRepeat) toggleMiniMode()
    }
  })
  window.webContents.setWindowOpenHandler(({ url }) => {
    openExternal(url)
    return { action: 'deny' }
  })
  window.webContents.on('will-navigate', event => {
    if (isCabinUrl(event.url)) return
    event.preventDefault()
    openExternal(event.url)
  })
  window.webContents.on('will-frame-navigate', event => {
    if (!event.isMainFrame && !isCabinUrl(event.url)) event.preventDefault()
  })
  window.webContents.on('will-redirect', event => {
    if (isCabinUrl(event.url)) return
    event.preventDefault()
    if (event.isMainFrame) openExternal(event.url)
  })
  void window.loadURL(CABIN_ORIGIN + '/').catch(error => console.error('无法加载小屋', error))
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  if (process.platform === 'win32') app.setAppUserModelId('com.deepbluecabin.dafeiyu')
  app.on('second-instance', showWindow)
  app.on('activate', showWindow)
  app.on('before-quit', () => { quitting = true })
  void app.whenReady().then(() => {
    Menu.setApplicationMenu(null)
    protocol.handle('cabin', createProtocolHandler(join(app.getAppPath(), 'dist')))
    handleDesktopAction(windowChannels.getMode, () => mode)
    handleDesktopAction(windowChannels.toggleMini, toggleMiniMode)
    handleDesktopAction(windowChannels.toggleTop, toggleAlwaysOnTop)
    createWindow()
    tray = new Tray(desktopAsset('tray-icon.png'))
    tray.setToolTip(title)
    tray.on('click', showWindow)
    publishWindowState()
  })
}

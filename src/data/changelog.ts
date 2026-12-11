export const APP_VERSION = '0.4.0'
export const SEEN_VERSION_KEY = 'deep-blue-cabin.seen-version'

export type ChangeTag = 'new' | 'improve' | 'fix'

export interface ReleaseNoteItem {
  tag: ChangeTag
  title: string
  detail: string
}

export interface ReleaseNote {
  version: string
  badge: string
  headline: string
  greeting: string
  highlights: ReleaseNoteItem[]
}

export const RELEASE_NOTES: ReleaseNote[] = [
  {
    version: '0.4.0',
    badge: 'V4.0 桌面陪伴版',
    headline: '把深蓝小屋搬到桌面',
    greeting: '忙的时候也可以把我留在手边。等你空下来，我们再慢慢聊。',
    highlights: [
      { tag: 'new', title: '独立桌面客户端', detail: '小屋自带完整运行环境，无需安装 Node.js 或浏览器，直接打开就能玩。' },
      { tag: 'new', title: '大肥鱼的桌面图标与系统托盘', detail: '认准大肥鱼专属图标，也可以从系统托盘唤回小屋。' },
      { tag: 'new', title: '迷你置顶陪伴窗', detail: '按 Ctrl+Shift+M 切换到小窗，让大肥鱼陪在桌面一角。' },
      { tag: 'new', title: '版本更新公告', detail: '每次小屋添了新东西，都会记在这里，过去的更新也能随时翻看。' },
    ],
  },
  {
    version: '0.3.7',
    badge: 'V3.7 第三人称与小屋氛围',
    headline: '换个角度，看看小屋的日常',
    greeting: '窗外的天气变了。要不要一起听一会儿雨，再把墙上的壁纸换一换？',
    highlights: [
      { tag: 'improve', title: '真·第三人称与特写', detail: '按 V 切换到第三人称透视跟随，也可选特写视角，近一点看看大肥鱼。' },
      { tag: 'new', title: '6 项家具生活互动', detail: '走近家具试试，小屋里的日常多了几件可以亲手做的事。' },
      { tag: 'new', title: '3D 天气与环境白噪音', detail: '晴朗、细雨、海雾、星夜流星，各有自己的景色与环境声。' },
      { tag: 'new', title: '3 套壁纸主题', detail: '给小屋换一面墙，选一套和今天心情相配的壁纸。' },
      { tag: 'improve', title: '兼职轻节奏互动', detail: '兼职时跟着轻轻的节拍动动手，给工作添一点乐趣。' },
    ],
  },
  {
    version: '0.3.6',
    badge: 'V3.6 长期记忆与轻换装',
    headline: '把一起度过的日子记下来',
    greeting: '聊过的话和今天的小事，我都想慢慢记在小屋的日记里。',
    highlights: [
      { tag: 'new', title: 'AI 长期记忆与小屋日记', detail: '聊过的小事可以留在记忆里，也能在小屋日记中回看共同的日常。' },
      { tag: 'new', title: '5 件 Live2D 配饰', detail: '换上喜欢的配饰，大肥鱼在各个场景都会同步佩戴。' },
      { tag: 'new', title: '大屏陪伴舞台', detail: '想安静待一会儿时，可以打开大屏，让大肥鱼陪在身边。' },
      { tag: 'new', title: '浏览器语音输入', detail: '在支持语音输入的浏览器里，可以直接开口和大肥鱼聊天。' },
    ],
  },
  {
    version: '0.3.5',
    badge: 'V3.5 Live2D 与 AI 导演',
    headline: '大肥鱼会用表情接话了',
    greeting: '有些心情光靠文字说不清，我试着用表情和动作告诉你。',
    highlights: [
      { tag: 'new', title: '56 部件 Live2D 立绘', detail: '用 WebGL2 绘制 56 个活动部件，无需 Live2D SDK。' },
      { tag: 'new', title: 'AI 演出导演', detail: '导演指令让大肥鱼在对话中做出相应的表情和动作。' },
      { tag: 'improve', title: '小屋与聊天双端动态头像', detail: '小屋 HUD 和聊天窗口里的大肥鱼头像都动起来了。' },
    ],
  },
  {
    version: '0.3.4',
    badge: 'V3.4 全剧情本地配音',
    headline: '剧情里也能听见大肥鱼',
    greeting: '读到那些熟悉的话时，停一停，听我念给你听。',
    highlights: [
      { tag: 'new', title: '69 条本地少女配音', detail: '完整剧情收录了 69 条本地配音，播放无需消耗在线额度。' },
      { tag: 'improve', title: '声波同步口型', detail: '播放配音时，大肥鱼的口型会跟着声波变化。' },
    ],
  },
]

export function readSeenVersion(storage?: Pick<Storage, 'getItem'>): string | null {
  try {
    return (storage ?? globalThis.localStorage)?.getItem(SEEN_VERSION_KEY) ?? null
  } catch {
    return null
  }
}

export function markVersionSeen(version = APP_VERSION, storage?: Pick<Storage, 'setItem'>): void {
  try {
    (storage ?? globalThis.localStorage)?.setItem(SEEN_VERSION_KEY, version)
  } catch { /* Storage may be blocked or full. */ }
}

export function hasUnreadReleaseNotes(seenVersion: string | null, currentVersion = APP_VERSION): boolean {
  return seenVersion !== currentVersion
}

export function shouldAutoOpenReleaseNotes({ isDesktop, seenVersion, currentVersion }: {
  isDesktop: boolean
  seenVersion: string | null
  currentVersion?: string
}): boolean {
  return isDesktop === true && hasUnreadReleaseNotes(seenVersion, currentVersion)
}

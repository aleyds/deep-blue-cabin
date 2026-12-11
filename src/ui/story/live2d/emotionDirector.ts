import type { GameState, PortraitEmotion } from '../../../core/types'

export type Live2DGesture =
  | 'none'
  | 'tilt'
  | 'nod'
  | 'shake'
  | 'cheer'
  | 'shy_look_away'
  | 'drowsy_nod'
  | 'ear_perk'

export type Live2DGaze = 'center' | 'left' | 'right' | 'up' | 'down' | 'shy_away'

export interface Live2DBeat {
  /** Normalized progress through the line [0..1] when this expression beat begins. */
  at: number
  emotion: PortraitEmotion
  gesture?: Live2DGesture
  gaze?: Live2DGaze
  blush?: number
  eyeStarry?: number
  tear?: number
  joy?: number
}

export interface Live2DCue {
  emotion: PortraitEmotion
  gesture?: Live2DGesture
  gaze?: Live2DGaze
  blush?: number
  eyeStarry?: number
  tear?: number
  joy?: number
  beats?: Live2DBeat[]
}

export interface ResolvedCueFrame {
  emotion: PortraitEmotion
  gesture: Live2DGesture
  gaze: Live2DGaze
  blush?: number
  eyeStarry?: number
  tear?: number
  joy?: number
}

export const EMOTION_LABELS: Record<PortraitEmotion | 'thinking', string> = {
  normal: '温柔',
  happy: '开心',
  laugh: '大笑',
  shy: '害羞',
  surprised: '惊喜',
  sleepy: '困倦',
  thinking: '思考中',
}

const VALID_PORTRAIT_EMOTIONS = new Set<PortraitEmotion>([
  'normal',
  'happy',
  'laugh',
  'shy',
  'surprised',
  'sleepy',
])

const VALID_GESTURES = new Set<Live2DGesture>([
  'none',
  'tilt',
  'nod',
  'shake',
  'cheer',
  'shy_look_away',
  'drowsy_nod',
  'ear_perk',
])

const VALID_GAZES = new Set<Live2DGaze>([
  'center',
  'left',
  'right',
  'up',
  'down',
  'shy_away',
])

function clamp01(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v)
    ? Math.max(0, Math.min(1, v))
    : undefined
}

/** Map chat/game AI emotions into the 6 core Dafeiyu Live2D portrait emotions. */
export function mapAiEmotionToPortrait(emotion?: string): PortraitEmotion {
  if (emotion && VALID_PORTRAIT_EMOTIONS.has(emotion as PortraitEmotion)) {
    return emotion as PortraitEmotion
  }
  if (emotion === 'thinking') return 'normal'
  if (emotion === 'hungry') return 'sleepy'
  return 'happy'
}

/** Validate and clamp structured AI `live2d` performance directives safely. */
export function sanitizeLive2DCue(
  raw: unknown,
  fallbackEmotion: PortraitEmotion = 'happy',
): Live2DCue | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const obj = raw as Record<string, unknown>
  const emotion =
    typeof obj.emotion === 'string' && VALID_PORTRAIT_EMOTIONS.has(obj.emotion as PortraitEmotion)
      ? (obj.emotion as PortraitEmotion)
      : fallbackEmotion

  const gesture =
    typeof obj.gesture === 'string' && VALID_GESTURES.has(obj.gesture as Live2DGesture)
      ? (obj.gesture as Live2DGesture)
      : undefined
  const gaze =
    typeof obj.gaze === 'string' && VALID_GAZES.has(obj.gaze as Live2DGaze)
      ? (obj.gaze as Live2DGaze)
      : undefined
  const blush = clamp01(obj.blush)
  const eyeStarry = clamp01(obj.eyeStarry)
  const tear = clamp01(obj.tear)
  const joy = clamp01(obj.joy)

  let beats: Live2DBeat[] | undefined
  if (Array.isArray(obj.beats)) {
    const parsed: Live2DBeat[] = []
    for (const item of obj.beats.slice(0, 4)) {
      if (!item || typeof item !== 'object') continue
      const b = item as Record<string, unknown>
      const at = clamp01(b.at)
      const bEmo =
        typeof b.emotion === 'string' && VALID_PORTRAIT_EMOTIONS.has(b.emotion as PortraitEmotion)
          ? (b.emotion as PortraitEmotion)
          : undefined
      if (at === undefined || !bEmo) continue
      parsed.push({
        at,
        emotion: bEmo,
        ...(typeof b.gesture === 'string' && VALID_GESTURES.has(b.gesture as Live2DGesture)
          ? { gesture: b.gesture as Live2DGesture }
          : {}),
        ...(typeof b.gaze === 'string' && VALID_GAZES.has(b.gaze as Live2DGaze)
          ? { gaze: b.gaze as Live2DGaze }
          : {}),
        ...(clamp01(b.blush) !== undefined ? { blush: clamp01(b.blush) } : {}),
        ...(clamp01(b.eyeStarry) !== undefined ? { eyeStarry: clamp01(b.eyeStarry) } : {}),
        ...(clamp01(b.tear) !== undefined ? { tear: clamp01(b.tear) } : {}),
        ...(clamp01(b.joy) !== undefined ? { joy: clamp01(b.joy) } : {}),
      })
    }
    if (parsed.length > 0) {
      beats = parsed.sort((a, b) => a.at - b.at)
    }
  }

  const hasDirective =
    typeof obj.emotion === 'string' ||
    gesture !== undefined ||
    gaze !== undefined ||
    blush !== undefined ||
    eyeStarry !== undefined ||
    tear !== undefined ||
    joy !== undefined ||
    beats !== undefined
  if (!hasDirective) return undefined

  return {
    emotion,
    ...(gesture ? { gesture } : {}),
    ...(gaze ? { gaze } : {}),
    ...(blush !== undefined ? { blush } : {}),
    ...(eyeStarry !== undefined ? { eyeStarry } : {}),
    ...(tear !== undefined ? { tear } : {}),
    ...(joy !== undefined ? { joy } : {}),
    ...(beats ? { beats } : {}),
  }
}

interface ClauseMatch {
  emotion: PortraitEmotion
  gesture: Live2DGesture
  gaze: Live2DGaze
}

function classifyClause(clause: string, fallback: PortraitEmotion): ClauseMatch {
  if (/哇|咦|诶|真的吗|怎么多出|快看|[？！!?]{2,}|惊/.test(clause)) {
    return { emotion: 'surprised', gesture: 'ear_perk', gaze: 'center' }
  }
  if (/唔|害羞|脸红|靠过来|挨着|陪你呀|只尝一小口|拉钩|抱抱|摸摸|蹭蹭|撒娇/.test(clause)) {
    return { emotion: 'shy', gesture: 'shy_look_away', gaze: 'shy_away' }
  }
  if (/困|眨一下眼|小夜灯|晚安|哈欠|睡|累了/.test(clause)) {
    return { emotion: 'sleepy', gesture: 'drowsy_nod', gaze: 'down' }
  }
  if (/哈哈|嘿嘿|数对啦|接得真准|好耶|烟花|太棒|真好/.test(clause)) {
    return { emotion: 'laugh', gesture: 'cheer', gaze: 'center' }
  }
  if (/谢谢|好呀|暖暖|甜|喜欢|开心|可可|蛋糕|多肉/.test(clause)) {
    return { emotion: 'happy', gesture: 'nod', gaze: 'center' }
  }
  if (/[？?]$/.test(clause.trim())) {
    return { emotion: fallback, gesture: 'tilt', gaze: 'up' }
  }
  return { emotion: fallback, gesture: defaultGestureForEmotion(fallback), gaze: 'center' }
}

function defaultGestureForEmotion(emotion: PortraitEmotion): Live2DGesture {
  switch (emotion) {
    case 'happy':
      return 'nod'
    case 'laugh':
      return 'cheer'
    case 'shy':
      return 'shy_look_away'
    case 'surprised':
      return 'ear_perk'
    case 'sleepy':
      return 'drowsy_nod'
    default:
      return 'none'
  }
}

/** Infer primary emotion, micro-gesture, and optional intra-sentence emotion beats from natural Chinese lines. */
export function inferTextLive2DCue(text: string, baseEmotion: PortraitEmotion): Live2DCue {
  const clean = text.trim()
  if (!clean) return { emotion: baseEmotion }

  const rawClauses = clean
    .split(/(?<=[，。！？…；：,.!?\n])/)
    .map(c => c.trim())
    .filter(Boolean)

  if (rawClauses.length <= 1) {
    const m = classifyClause(clean, baseEmotion)
    return {
      emotion: baseEmotion,
      gesture: m.gesture !== 'none' ? m.gesture : defaultGestureForEmotion(baseEmotion),
      gaze: m.gaze,
    }
  }

  let offset = 0
  const total = clean.length
  const firstMatch = classifyClause(rawClauses[0], baseEmotion)
  const beats: Live2DBeat[] = []

  for (let i = 0; i < rawClauses.length; i++) {
    const cl = rawClauses[i]
    const at = Math.max(0, Math.min(0.9, offset / Math.max(1, total)))
    const match = classifyClause(cl, baseEmotion)
    if (i > 0 && match.emotion !== (beats.at(-1)?.emotion ?? baseEmotion)) {
      beats.push({
        at: Number(at.toFixed(2)),
        emotion: match.emotion,
        gesture: match.gesture,
        gaze: match.gaze,
      })
    }
    offset += cl.length
  }

  // Only emit beats when the sentence genuinely shifts emotion mid-line
  return {
    emotion: baseEmotion,
    gesture: firstMatch.gesture,
    gaze: firstMatch.gaze,
    ...(beats.length > 0 ? { beats } : {}),
  }
}

/** Combine AI explicit `live2d` directive, tool traces, and reply text into a final Live2D cue. */
export function composeCompanionCue(opts: {
  aiEmotion?: string
  live2d?: Live2DCue
  text: string
  toolNames?: string[]
  isFocusReward?: boolean
}): Live2DCue {
  const baseEmotion = opts.live2d?.emotion ?? mapAiEmotionToPortrait(opts.aiEmotion)
  const inferred = inferTextLive2DCue(opts.text, baseEmotion)

  let gesture = opts.live2d?.gesture ?? inferred.gesture
  let gaze = opts.live2d?.gaze ?? inferred.gaze
  let joy = opts.live2d?.joy

  if (opts.isFocusReward || opts.toolNames?.includes('do_room_activity')) {
    gesture = gesture ?? 'cheer'
    joy = joy ?? 0.92
  } else if (opts.toolNames?.includes('have_snack')) {
    gesture = gesture ?? 'cheer'
    joy = joy ?? 0.9
  }

  const beats = opts.live2d?.beats ?? inferred.beats
  return {
    emotion: baseEmotion,
    ...(gesture ? { gesture } : {}),
    ...(gaze ? { gaze } : {}),
    ...(opts.live2d?.blush !== undefined ? { blush: opts.live2d.blush } : {}),
    ...(opts.live2d?.eyeStarry !== undefined ? { eyeStarry: opts.live2d.eyeStarry } : {}),
    ...(opts.live2d?.tear !== undefined ? { tear: opts.live2d.tear } : {}),
    ...(joy !== undefined ? { joy } : {}),
    ...(beats ? { beats } : {}),
  }
}

/** Resolve active emotion/gesture/gaze at normalized utterance progress [0..1]. */
export function evaluateCueAtProgress(
  cue: Live2DCue | undefined,
  fallbackEmotion: PortraitEmotion,
  progress01: number,
): ResolvedCueFrame {
  if (!cue) {
    return { emotion: fallbackEmotion, gesture: 'none', gaze: 'center' }
  }
  const p = Math.max(0, Math.min(1, progress01))
  let active: Live2DBeat | undefined
  if (cue.beats?.length) {
    for (const beat of cue.beats) {
      if (p >= beat.at) active = beat
      else break
    }
  }
  return {
    emotion: active?.emotion ?? cue.emotion ?? fallbackEmotion,
    gesture: active?.gesture ?? cue.gesture ?? 'none',
    gaze: active?.gaze ?? cue.gaze ?? 'center',
    blush: active?.blush ?? cue.blush,
    eyeStarry: active?.eyeStarry ?? cue.eyeStarry,
    tear: active?.tear ?? cue.tear,
    joy: active?.joy ?? cue.joy,
  }
}

export interface RoomAvatarState {
  emotion: PortraitEmotion
  label: string
  speaking: boolean
  text: string
  progress: number
  cue?: Live2DCue
}

/** Compute live HUD / Chat avatar expression from AI state, active voice playback, and cabin room state. */
export function resolveRoomAvatarExpression(args: {
  game: GameState
  thinking: boolean
  bubbleText: string | null
  activeCue: Live2DCue | null
  cueText: string
  cueStartedAt: number
  cueUntil: number
  voicePlaying: boolean
  voiceText?: string
  voiceCue?: Live2DCue
  now: number
}): RoomAvatarState {
  if (args.thinking) {
    return {
      emotion: 'normal',
      label: EMOTION_LABELS.thinking,
      speaking: false,
      text: '',
      progress: 0,
      cue: { emotion: 'normal', gesture: 'tilt', gaze: 'up' },
    }
  }

  if (args.voicePlaying) {
    const cue = args.voiceCue ?? args.activeCue ?? undefined
    const text = args.voiceText || args.cueText
    const estDur = Math.max(1800, text.length * 145)
    const progress = Math.max(0, Math.min(1, (args.now - args.cueStartedAt) / estDur))
    const resolved = evaluateCueAtProgress(cue, cue?.emotion ?? 'happy', progress)
    return {
      emotion: resolved.emotion,
      label: EMOTION_LABELS[resolved.emotion],
      speaking: true,
      text,
      progress,
      cue,
    }
  }

  if (args.activeCue && args.now < args.cueUntil) {
    const text = args.bubbleText || args.cueText
    const estDur = Math.max(1800, text.length * 115)
    const progress = Math.max(0, Math.min(1, (args.now - args.cueStartedAt) / estDur))
    const resolved = evaluateCueAtProgress(args.activeCue, args.activeCue.emotion, progress)
    return {
      emotion: resolved.emotion,
      label: EMOTION_LABELS[resolved.emotion],
      speaking: Boolean(args.bubbleText),
      text,
      progress,
      cue: args.activeCue,
    }
  }

  const { mode } = args.game.character
  const { energy, mood } = args.game.stats
  let ambient: PortraitEmotion = 'normal'
  let gesture: Live2DGesture = 'none'
  if (mode === 'Sleeping' || energy < 24) {
    ambient = 'sleepy'
    gesture = 'drowsy_nod'
  } else if (mode === 'Petting') {
    ambient = 'shy'
    gesture = 'shy_look_away'
  } else if (mode === 'Eating') {
    ambient = 'happy'
    gesture = 'cheer'
  } else if (mood >= 82) {
    ambient = 'happy'
  }

  return {
    emotion: ambient,
    label: EMOTION_LABELS[ambient],
    speaking: false,
    text: '',
    progress: 0,
    cue: { emotion: ambient, gesture, gaze: 'center' },
  }
}

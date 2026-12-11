export type Viseme = 'REST' | 'A' | 'I' | 'U' | 'E' | 'O'

export interface VowelMouthTarget {
  open: number
  form: number
  funnel: number
  pucker: number
}

export const VOWEL_TARGETS: Record<Viseme, VowelMouthTarget> = {
  REST: { open: 0.0, form: 0.15, funnel: 0.0, pucker: 0.0 },
  A: { open: 0.94, form: 0.68, funnel: 0.12, pucker: 0.0 },
  I: { open: 0.36, form: 0.92, funnel: 0.0, pucker: 0.0 },
  U: { open: 0.42, form: -0.45, funnel: 0.55, pucker: 0.90 },
  E: { open: 0.62, form: 0.22, funnel: 0.05, pucker: 0.0 },
  O: { open: 0.82, form: -0.48, funnel: 0.95, pucker: 0.48 },
}

export interface VowelPresetDef {
  id: Viseme
  label: string
  kana: string
  target: VowelMouthTarget
}

export const VOWEL_PRESETS: readonly VowelPresetDef[] = [
  { id: 'REST', label: '闭', kana: '–', target: VOWEL_TARGETS.REST },
  { id: 'A', label: 'A', kana: 'あ', target: VOWEL_TARGETS.A },
  { id: 'I', label: 'I', kana: 'い', target: VOWEL_TARGETS.I },
  { id: 'U', label: 'U', kana: 'う', target: VOWEL_TARGETS.U },
  { id: 'E', label: 'E', kana: 'え', target: VOWEL_TARGETS.E },
  { id: 'O', label: 'O', kana: 'お', target: VOWEL_TARGETS.O },
]

// High-frequency Chinese character -> primary Mandarin final vowel (zero external runtime deps)
const CJK_VOWEL_GROUPS: Record<Exclude<Viseme, 'REST'>, string> = {
  A: '大啊呀哇哈他她它那哪吧吗嘛啦家花画发打拿怕马茶沙草早好笑要小高老到道宝脑跑抱找少超看半谈蓝天感然暖海在来太开快爱白还来买带快摆拍亮想样向香糖甜奶糕草莓芒芭泡包',
  I: '一你里起喜气衣以意已微西七十时是实石食识失师诗湿力立利礼理米迷秘比笔必地第低机鸡奇其期七洗系细下星晴听清轻青情定静镜晶银音因心新信亲欣咪',
  U: '鱼渔雨羽屋乌五午舞无物书出初处住主路木目母不部步补足租组祖族苏俗素速苦哭库枯酷呼湖胡糊虎熟猪朱珠注助突图吐土兔度肚毒读独绿女去区趣取',
  E: '的了呢么这着得可和色特个热社舍设舌车彻折哲这者河喝合盒黑给谁飞肥风封灯等冷能更生声深嗯哼咳呃呗',
  O: '哦喔我多波破摸佛罗说火错坐做活过落朵果国桌捉昨作错所缩锁若弱诺落托脱拖躲头手口走狗后够瘦肉豆楼收周州舟有友右又游由油',
}

const CHAR_TO_VISEME = new Map<string, Viseme>()
for (const [vowel, chars] of Object.entries(CJK_VOWEL_GROUPS) as Array<[Exclude<Viseme, 'REST'>, string]>) {
  for (const ch of chars) {
    if (/[\u3400-\u9fff]/.test(ch) && !CHAR_TO_VISEME.has(ch)) {
      CHAR_TO_VISEME.set(ch, vowel)
    }
  }
}

const KANA_ROWS = [
  'あいうえお', 'かきくけこ', 'がぎぐげご', 'さしすせそ', 'ざじずぜぞ',
  'たちつてと', 'だぢづでど', 'なにぬねの', 'はひふへほ', 'ばびぶべぼ',
  'ぱぴぷぺぽ', 'まみむめも', 'やゆよ', 'らりるれろ', 'わを', 'ぁぃぅぇぉ',
]
const PAUSE_RE = /^[，。！？、；：…～,.!?\s\n—]/

export function charToViseme(ch: string): Viseme {
  if (!ch || PAUSE_RE.test(ch)) return 'REST'
  const mapped = CHAR_TO_VISEME.get(ch)
  if (mapped) return mapped

  // Hiragana / Katakana normalization
  const code = ch.codePointAt(0) ?? 0
  if (code >= 0x30a1 && code <= 0x30f6) {
    ch = String.fromCharCode(code - 0x60)
  }
  for (const row of KANA_ROWS) {
    const idx = row.indexOf(ch)
    if (idx >= 0) return (['A', 'I', 'U', 'E', 'O'] as const)[idx % 5]
  }
  if (ch === 'ん' || ch === 'っ') return 'REST'

  const lower = ch.toLowerCase()
  if (lower === 'a') return 'A'
  if (lower === 'i' || lower === 'y') return 'I'
  if (lower === 'u' || lower === 'w') return 'U'
  if (lower === 'e') return 'E'
  if (lower === 'o') return 'O'

  // Deterministic balanced vowel spread for unseen CJK / consonant characters (never flat 'E')
  const order: Exclude<Viseme, 'REST'>[] = ['A', 'E', 'I', 'O', 'U']
  return order[code % order.length]
}

export interface VisemeSegment {
  viseme: Viseme
  startMs: number
  durMs: number
}

export function buildTextVisemeTimeline(text: string, rate = 1): VisemeSegment[] {
  const safeRate = Math.max(0.5, Math.min(2.5, rate))
  const out: VisemeSegment[] = []
  let t = 0
  for (const ch of text) {
    const isPause = PAUSE_RE.test(ch)
    const dur = (isPause ? 180 : 145) / safeRate
    const viseme = charToViseme(ch)
    out.push({ viseme, startMs: t, durMs: dur })
    t += dur
  }
  return out
}

export interface SpeechMouthSampleInput {
  speaking: boolean
  mouthEnvelope: number
  text?: string
  typed?: number
  clockSec: number
  zcr?: number
  brightness?: number
  baseForm?: number
}

export interface SpeechMouthOutput {
  viseme: Viseme
  open: number
  form: number
  funnel: number
  pucker: number
}

/**
 * Evaluates 5-dimensional AIUEO mouth parameters from:
 * 1) Real acoustic envelope + ZCR sibilance + spectral brightness (when voice audio is playing), and
 * 2) Current spoken Chinese/Kana/Latin character phonetics from `text` / `typed` (or organic phrase cycling).
 */
export function evaluateSpeechMouth(input: SpeechMouthSampleInput): SpeechMouthOutput {
  const baseForm = input.baseForm ?? 0.12
  if (!input.speaking) {
    return { viseme: 'REST', open: 0, form: baseForm, funnel: 0, pucker: 0 }
  }

  const env = Math.max(0, Math.min(1, input.mouthEnvelope))
  if (env <= 0.04) {
    return { viseme: 'REST', open: 0, form: baseForm, funnel: 0, pucker: 0 }
  }

  // Pick phonetic viseme from spoken character or smooth multi-vowel cycle
  let viseme: Viseme = 'E'
  if (input.text && input.text.length > 0) {
    const idx = Math.max(0, Math.min(input.text.length - 1, (input.typed ?? input.text.length) - 1))
    viseme = charToViseme(input.text.charAt(idx))
    if (viseme === 'REST') {
      // If hovering on punctuation while audio keeps speaking, look back 1 char
      if (idx > 0) viseme = charToViseme(input.text.charAt(idx - 1))
      if (viseme === 'REST') viseme = 'E'
    }
  } else {
    const seq: Viseme[] = ['A', 'I', 'E', 'O', 'U', 'A', 'E']
    const slot = Math.floor(input.clockSec * 5.2) % seq.length
    viseme = seq[slot]
  }

  // Acoustic spectral override from voice DSP cues (zcr detects s/sh/x sibilants; brightness separates O/U vs A/I)
  const zcr = input.zcr ?? 0
  const brightness = input.brightness ?? 0.45
  if (zcr > 0.58) {
    viseme = 'I'
  } else if (brightness > 0 && brightness < 0.24 && (viseme === 'E' || viseme === 'A')) {
    viseme = env > 0.55 ? 'O' : 'U'
  }

  const preset = VOWEL_TARGETS[viseme]
  const sibShrink = zcr > 0.55 ? 0.62 : 1.0
  const open = Math.max(0, Math.min(1, env * (0.55 + preset.open * 0.55) * sibShrink))

  return {
    viseme,
    open,
    form: preset.form * 0.72 + baseForm * 0.28,
    funnel: preset.funnel,
    pucker: preset.pucker,
  }
}

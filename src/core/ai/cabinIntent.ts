import { furnitureCatalog } from '../../data/furnitureCatalog'
import { jobCatalog } from '../../data/jobCatalog'
import type { FoodId, FurnitureKind } from '../types'

export interface CabinCall {
  name: string
  arguments: Record<string, unknown>
}

function clauses(text: string): string[] {
  return text.normalize('NFKC').toLowerCase().replace(/’/g, "'")
    .split(/[,.!?;、。！？\n]+|然后|接着|并且|同时|顺便|但是|不过|(?<!别|要|不|用)再(?=把|去|给|换|切|吃|喝|开|关|摆|拿|陪)|\b(?:and(?: then)?|then|but|also)\b/)
    .map((clause) => clause.trim()).filter(Boolean)
}

const negation = /(?:不要|不用|不必|不许|不准|不能|不想|不需要|莫要|禁止|别|不(?:买|花|吃|喝|关|开|切|换|摆|去|睡|接|放|静音))|\b(?:do not|don't|dont|never|without|no need|shouldn't|should not)\b/
const foods: [FoodId, RegExp][] = [
  ['whale_cake', /蛋糕|\bcake\b/],
  ['dried_fish', /鱼干|\bdried fish\b/],
  ['cocoa', /可可|\b(?:cocoa|hot chocolate)\b/],
  ['soda', /汽水|苏打|\bsoda\b/],
]
const snackNoun = /蛋糕|鱼干|零食|点心|汽水|可可|食物|东西|一口|甜点|\b(?:cake|fish|cocoa|chocolate|soda|snack|food|something|bite|treat)\b/
const snackOrder = /^(?:(?:请|麻烦|帮我|帮忙|可以|你|自己|先|再|去|快|就|来|顺手|给自己|给你|一起来|一起|记得|大肥鱼|现在|我请你|我想让你|让我请你|我给你|给她|让她)\s*)*(?:吃|喝|尝|买|购买|(?:拿|取|挑|找).{0,18}(?:吃|喝|尝))|^(?:(?:please|go|ahead|can you|could you|would you|you can|you may|let's|now|just|please do)\s+)*(?:buy|eat|have|drink|taste|enjoy|grab)\b/

function requestsSnack(clause: string) {
  return snackNoun.test(clause) && snackOrder.test(clause) && !/好(?:吃|喝)(?:吗|么)|是什么味|多少钱|(?:吃|喝|买)(?:过|了)|\b(?:did you|yesterday|costs?|prices?)\b/.test(clause)
}

export function allowsSnackPurchase(text: string): boolean {
  const parts = clauses(text)
  const stockOnly = parts.some((part) =>
    /(?:不要|不用|别|不许|不能|不必|不准|不想|不)(?:再|去|额外|另外|自己|给我)?(?:购买|买|花钱|花金币)|只(?:吃|用|拿)(?:背包|库存|现有|已有)|\b(?:don't|do not|never|no|without)\s+(?:buy(?:ing)?|purchas(?:e|ing)|spend(?:ing)?)\b|\b(?:only (?:from|what)|(?:inventory|stock) only)\b/.test(part))
  return !stockOnly && parts.some((part) => !negation.test(part) && requestsSnack(part))
}

type Rule = [pattern: RegExp, name: string, args: CabinCall['arguments']]
const rules: Rule[] = [
  [/(?:关掉?|关闭|熄灭?|灭掉?|关上)(?:琥珀|床头|台|房间的|小)?灯|灯(?:关掉|关上|关了|熄灭)|\b(?:turn|switch)\s+(?:off\s+(?:the\s+)?(?:bedside\s+)?(?:lights?|lamps?)|(?:the\s+)?(?:bedside\s+)?(?:lights?|lamps?)\s+off)\b|\blights? out\b/, 'set_cabin_ambience', { lamp: 'off' }],
  [/(?:打开|开下?|开启|点亮|开上)(?:琥珀|床头|台|房间的|小)?灯|灯(?:打开|开了|点亮)|\b(?:turn|switch)\s+(?:on\s+(?:the\s+)?(?:bedside\s+)?(?:lights?|lamps?)|(?:the\s+)?(?:bedside\s+)?(?:lights?|lamps?)\s+on)\b/, 'set_cabin_ambience', { lamp: 'on' }],
  [/(?:床头灯|台灯|灯光)(?:恢复|改成|切到|设为)?(?:随氛围|自动)|\b(?:lights?|lamps?) (?:back )?(?:to )?auto\b/, 'set_cabin_ambience', { lamp: 'auto' }],
  [/下一(?:首|曲)|换(?:一)?首(?:歌|曲)?|切歌|\b(?:next (?:song|track)|skip (?:this |the )?(?:song|track)|change (?:the )?(?:song|track))\b/, 'control_cabin_music', { nextTrack: true }],
  [/取消静音|解除静音|打开声音|恢复(?:音乐|声音)|\bunmute\b/, 'control_cabin_music', { muted: false }],
  [/(?<!取消|解除)静音|关闭(?:音乐|声音)|关掉(?:音乐|声音)|\bmute\b/, 'control_cabin_music', { muted: true }],
  [/(?:安静|助眠|轻柔|舒缓|夜间|深夜).{0,8}(?:音乐|歌|曲)|夜曲|\b(?:quiet|calm|soothing|sleep|bedtime|night)\s+(?:music|song|track)\b/, 'control_cabin_music', { lockScene: 'night', muted: false }],
  [/去睡(?:觉)?|睡觉(?:吧|去)?|钻(?:进)?被窝|上床(?:睡)?|\b(?:go to (?:sleep|bed)|get (?:in|into) bed|take a nap|sleep now)\b/, 'do_room_activity', { activity: 'sleep' }],
  [/起床|起来散步|去散步|伸个?懒腰|\b(?:wake up|get up|(?:go for|take) a walk|roam)\b/, 'do_room_activity', { activity: 'wake_roam' }],
  [/去(?:书桌|工作)|到书桌|敲键盘|\b(?:work at (?:the |your )?desk|go to (?:the |your )?desk|do (?:some )?desk work)\b/, 'do_room_activity', { activity: 'desk_work' }],
  [/撒娇|蹭蹭|摸摸头|\b(?:nuzzle|cuddle|snuggle)\b/, 'do_room_activity', { activity: 'shy_nuzzle' }],
  [/摇尾|欢呼|转(?:个)?圈|庆祝|\b(?:celebrate|spin around|wag your tail)\b/, 'do_room_activity', { activity: 'happy_celebrate' }],
  [/(?:看看|查看|说说|报告)(?:现在的?)?(?:小屋|房间)(?:的)?(?:状态|情况)|(?:小屋|房间)(?:现在)?(?:怎么样|状态如何)|\b(?:cabin|room) status\b/, 'get_cabin_status', {}],
]
const phaseWords = '深夜|夜晚|夜间|黑夜|晚上|星夜|黄昏|傍晚|日落|夕阳|晴天|晴昼|白天|白昼|自动'
const atmosphere = new RegExp('(?:切换?|换|调|改|设[置定]?|变)(?:一?下)?(?:氛围|场景|天气|时间)?(?:为|成|至|回|到)?(' + phaseWords + ')|(' + phaseWords + ')(?:氛围|模式|天气)|\\b(?:switch|set|change|make|turn)(?:\\s+(?:the|cabin|room|scene|sky|weather|atmosphere|ambience|time|it|to|into|back|outside))*\\s+(night(?:time)?|dusk|sunset|day(?:time)?|sunny|automatic|auto)\\b')
const decorAliases: [FurnitureKind, RegExp][] = [
  ['plant', /多肉|绿植|盆栽|\b(?:plant|succulent)\b/], ['whale_toy', /鲸鱼(?:玩偶|摆件)|\bwhale (?:toy|figurine)\b/],
  ['whale_rug', /地毯|\brug\b/], ['poster_whale', /海报|\bposter\b/], ['poster_ocean', /插画|\bocean print\b/],
  ['tapestry', /挂毯|\btapestry\b/], ['amber_lamp', /台灯|床头灯|\blamp\b/], ['shelf', /壁架|\bshelf\b/],
]

export function cabinIntents(text: string): CabinCall[] {
  const calls: CabinCall[] = []
  const mayBuy = allowsSnackPurchase(text)
  for (const part of clauses(text)) {
    if (negation.test(part) || /^(?:我(?:昨天|刚刚?|昨晚|喜欢|不喜欢)|i (?:just|already|like|love|don't like)\b)/.test(part)) continue
    const matches: { index: number; call: CabinCall }[] = []
    const add = (match: RegExpExecArray | null, name: string, args: CabinCall['arguments']) => {
      if (match) matches.push({ index: match.index, call: { name, arguments: args } })
    }
    for (const [pattern, name, args] of rules) add(pattern.exec(part), name, args)
    const phase = atmosphere.exec(part)
    if (phase) {
      const value = phase[1] || phase[2] || phase[3]
      const weather = /夜|晚上|night/.test(value) ? 'night' : /黄昏|傍晚|日落|夕阳|dusk|sunset/.test(value) ? 'dusk' : /自动|auto/.test(value) ? 'auto' : 'day'
      add(phase, 'set_cabin_ambience', { atmosphere: weather })
    }
    const hungry = /饿不饿|你饿了?[吗么]|\b(?:are you hungry|hungry yet)\b/.exec(part)
    if (hungry || requestsSnack(part)) {
      const food = foods.find(([, pattern]) => pattern.test(part))?.[0]
      add(hungry ?? snackOrder.exec(part), 'have_snack', { ...(food && { food }), autoBuyIfEmpty: mayBuy })
    }
    const cancel = /(?:取消|结束|停止|中止)(?:当前|这次|本次|这个|一下|正在进行的)?(?:的)?(?:日程|专注|番茄钟?|兼职|工作)|\b(?:cancel|stop|end)\s+(?:(?:the|current|this|my|our|focus)\s+)*(?:focus|timer|session|job|schedule)\b/.exec(part)
    if (cancel) add(cancel, 'manage_schedule', { kind: 'cancel' })
    else {
      const focus = /专注|番茄钟?|\b(?:focus|pomodoro)\b/.exec(part)
      if (focus) {
        const minutes = /(?:^|\D)(\d+)\s*(?:分钟|分|min(?:ute)?s?\b)/.exec(part)
        if (!minutes || ['15', '25', '45'].includes(minutes[1])) add(focus, 'manage_schedule', { kind: 'focus', focusMinutes: Number(minutes?.[1] ?? 25) })
      }
      const job = /去打工|接(?:个|一个|份|一份)?(?:海风)?(?:兼职|委托)|去做兼职|\b(?:take|pick up|start|accept|get)\s+(?:(?:a|the|part-time|part time)\s+)*(?:job|shift)\b/.exec(part)
      const selectedJob = Object.values(jobCatalog).find((entry) => part.includes(entry.name) || part.includes(entry.id))
      add(job, 'manage_schedule', { kind: 'job', ...(selectedJob && { jobId: selectedJob.id }) })
    }
    const kind = Object.values(furnitureCatalog).find((item) => part.includes(item.name) || part.includes(item.kind))?.kind
      ?? decorAliases.find(([, pattern]) => pattern.test(part))?.[0]
    const arrange = /摆(?:出|上|好|放|到|在)|放(?:上|到|在|出)|贴(?:到|在|上)|挂(?:到|在|上)|添置|买(?:下|个|张|一张|一个)?|\b(?:arrange|place|put|display|hang|buy)\b/.exec(part)
    if (kind || /摆件|家具|装饰|\b(?:decor|decoration|furniture|ornament)s?\b/.test(part)) add(arrange, 'arrange_decor', kind ? { kind } : {})
    calls.push(...matches.sort((a, b) => a.index - b.index).map(({ call }) => call))
  }
  return calls
}

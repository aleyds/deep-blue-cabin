import type { Mode, Phase } from '../core/types'

const lines: Record<Mode, Record<Phase, string[]>> = {
  Roaming: {
    day: ['窗边有一块阳光，分你一半。', '我的尾巴刚好扫过一条小鲸鱼。'],
    dusk: ['地板变金色啦，今天也快靠岸了。', '晚霞像把蓝莓汽水染成了橘子味。'],
    night: ['听，窗外的潮声好轻。', '我帮你留着这盏小灯。'],
  },
  Sleeping: {
    day: ['再眯一下下，太阳会叫我的……', '唔，枕头上有阳光的味道。'],
    dusk: ['我先到梦里等月亮……', '尾巴也困了，晚一点见。'],
    night: ['呼……梦里有一整片蓝海。', '嗯……被角给你留了一点。'],
  },
  Working: {
    day: ['键盘响了，一行代码换一枚贝壳。', '这一行写好，我们一起喝水。'],
    dusk: ['屏幕里的小鲸鱼也在赶进度。', '夕阳都坐到我的键盘上了。'],
    night: ['轻轻敲，别吵醒窗外的星星。', '有盏灯陪着，键盘就不冷啦。'],
  },
  Eating: {
    day: ['嚼嚼，今天的第一口好甜。', '我把最好吃的一块留给你。'],
    dusk: ['刚好是茶点时间，啊呜。', '托盘上还有一点甜甜的碎屑。'],
    night: ['夜宵收到，小肚子暖起来了。', '小声嚼嚼，月亮也想尝一口。'],
  },
  Petting: {
    day: ['摸到我的呆毛啦！', '尾巴说，它也想被拍拍。'],
    dusk: ['暖乎乎的，好像你把晚霞带来了。', '靠近一点，今天想多待一会儿。'],
    night: ['嗯，是熟悉的手。', '小灯暖暖的，你的手也暖暖的。'],
  },
  Focusing: {
    day: ['窗外很亮，我在这儿陪你看这一页。', '我们一小步、一小步地来。'],
    dusk: ['晚霞替我们守着时间。', '我陪着，你慢慢写。'],
    night: ['星星值夜班，我陪你专注。', '我会安静地待到这轮结束。'],
  },
}

export function localLine(mode: Mode, phase: Phase): string {
  const options = lines[mode][phase]
  return options[Math.floor(Math.random() * options.length)]!
}

import type { CgId, PortraitEmotion, StoryId } from '../core/types'
import { storyCgs, storyConditions } from '../core/bondSystem'

export interface StoryLine { emotion: PortraitEmotion; text: string; cgReveal?: boolean }
interface Answer { text: string; reply: StoryLine }
export interface Chapter {
  id: StoryId
  label: string
  title: string
  cg: CgId
  requirement: string
  opening: StoryLine[]
  answers: [Answer, Answer]
  ending: StoryLine[]
}

export const cgUrl = (id: CgId) => import.meta.env.BASE_URL + 'assets/cg/' + id + '.webp'

export const storyChapters: Record<StoryId, Chapter> = {
  ch01_morning: {
    id: 'ch01_morning', label: '序章', title: '初遇深蓝小屋', cg: storyCgs.ch01_morning, requirement: storyConditions.ch01_morning,
    opening: [
      { emotion: 'happy', text: '早呀！门没锁，我正腾不出手呢。你看，窗帘被海风吹进小鲸鱼嘴里啦。' },
      { emotion: 'laugh', text: '这位是蓝蓝，负责看家。它要是把肚皮朝向你，就算把钥匙交给你了。' },
      { emotion: 'normal', text: '你的拖鞋在这儿。我把两双鞋尖排齐了一点，刚好都能晒到太阳。' },
      { emotion: 'shy', text: '昨晚上我还把地板擦了三遍。擦到能照见尾巴，才想起来……你会不会觉得这里空得很？' },
    ],
    answers: [
      { text: '有你在，小屋一点也不空呀', reply: { emotion: 'shy', text: '唔，那我可以再靠过来一点吗？蓝蓝也想挨着你。' } },
      { text: '那我们一起慢慢添置新家具吧！', reply: { emotion: 'surprised', text: '一起挑吗？那第一把椅子一定要够宽，我们俩能挤在一起试坐。' } },
    ],
    ending: [
      { emotion: 'normal', text: '把窗留一条缝吧。以后听见风铃响，我就知道有人到家了。' },
      { emotion: 'happy', cgReveal: true, text: '来，坐在这块晒暖的地毯上。我挪一挪，最软的地方留给你。' },
      { emotion: 'laugh', text: '早安，室友。明天也让我第一个跟你说这句话，好不好？' },
    ],
  },
  ch02_desk_cocoa: {
    id: 'ch02_desk_cocoa', label: '第一章', title: '深夜截稿与暖心可可', cg: storyCgs.ch02_desk_cocoa, requirement: storyConditions.ch02_desk_cocoa,
    opening: [
      { emotion: 'sleepy', text: '发出去啦……右下角那个小信封终于飞走了。我眨一下眼睛就好，一下。' },
      { emotion: 'normal', text: '咦，灯旁边怎么多出一小团云？刚才桌上明明只有我的铅笔屑。' },
      { emotion: 'surprised', text: '是棉花糖！你给我泡了可可？连杯柄都转到了我右手这边。' },
      { emotion: 'shy', text: '截稿前我一直说「马上就好」，好像说了好多遍。你一直在这里陪我呀。' },
    ],
    answers: [
      { text: '辛苦啦，趁热喝口甜甜的暖暖胃', reply: { emotion: 'happy', text: '嗯！第一口有一点点海盐。好奇怪，肩膀也跟着松下来了。' } },
      { text: '小心烫嘴，要不要帮你吹吹？', reply: { emotion: 'shy', text: '好呀，轻一点哦。那朵棉花糖小云刚刚靠岸，别把它吹走了。' } },
    ],
    ending: [
      { emotion: 'happy', text: '我再捧一会儿杯子。你摸摸我的手，是不是已经跟杯壁一样暖了？' },
      { emotion: 'shy', cgReveal: true, text: '屏幕熄掉以后，窗玻璃上就映出两个人。原来深夜的书桌也这么热闹。' },
      { emotion: 'normal', text: '剩下那份可可我装好啦。下次轮到你忙，就换我来转好杯柄。' },
    ],
  },
  ch03_payday_parfait: {
    id: 'ch03_payday_parfait', label: '第二章', title: '第一份薪水与海盐芭菲', cg: storyCgs.ch03_payday_parfait, requirement: storyConditions.ch03_payday_parfait,
    opening: [
      { emotion: 'happy', text: '一枚，两枚……数对啦！今天出门你只要带上胃口，钱包交给大肥鱼。' },
      { emotion: 'laugh', text: '对，就是那个偷看甜品橱窗好多天、现在终于敢推门的大肥鱼。' },
      { emotion: 'normal', text: '我订了窗边的位置。蓝色那层是海盐奶冻，上面的鲸鱼饼干是店长专门烤的。' },
      { emotion: 'surprised', text: '哇，饼干后面还躲着两颗蓝莓！这一勺刚好什么都有了，快接住呀。' },
    ],
    answers: [
      { text: '这是大肥鱼辛苦赚的，第一口你先吃！', reply: { emotion: 'shy', text: '那我只尝一小口……唔，冰到鳍耳都竖起来了！第二口归你。' } },
      { text: '啊——（乖乖张嘴接住她的第一勺）', reply: { emotion: 'laugh', text: '接得真准！你嘴角还有一粒糖，好像刚刚从浪花里捞上来的。' } },
    ],
    ending: [
      { emotion: 'happy', text: '原来薪水还能变成这样的声音，小勺碰一下杯子，你就笑一下。' },
      { emotion: 'happy', cgReveal: true, text: '海面这么亮，连蓝莓上都映着一扇小小的窗。别动，我把这勺递过去。' },
      { emotion: 'normal', text: '账本上这行我自己写。今天花掉的那一笔，叫「两个人的海盐下午」。' },
    ],
  },
  ch04_rainy_quilt: {
    id: 'ch04_rainy_quilt', label: '第三章', title: '听雨夜的蓝鲸帐篷', cg: storyCgs.ch04_rainy_quilt, requirement: storyConditions.ch04_rainy_quilt,
    opening: [
      { emotion: 'surprised', text: '哇！刚才那声雷，连小夜灯都跟着抖了……好像是我的尾巴碰到了桌腿。' },
      { emotion: 'sleepy', text: '明明困得眼睛都睁不开，一听见雨敲窗，耳朵又自己竖起来了。' },
      { emotion: 'normal', text: '我用新铺好的被子搭了个蓝鲸帐篷。枕头撑在这里，外面的雨怎么下都淋不到。' },
      { emotion: 'shy', text: '入口在这儿。嗯……我往里挪了半个枕头，你愿意进来坐一会儿吗？' },
    ],
    answers: [
      { text: '钻进被窝帐篷边，陪她一起听雨声', reply: { emotion: 'normal', text: '听，落在窗台上是滴答，落在叶子上是沙沙。两种声音刚好能合拍。' } },
      { text: '摸摸她的头顶鳍耳，给她讲深海睡前故事', reply: { emotion: 'laugh', text: '讲那条迷路的小鲸鱼吧。你说一句，我就让尾巴替它游一下。' } },
    ],
    ending: [
      { emotion: 'normal', text: '咦，又响了一次雷。我刚才光顾着听你，都忘了往被子里缩。' },
      { emotion: 'laugh', cgReveal: true, text: '蓝蓝睡在中间，我们一人给它掖一个被角。这下帐篷里最暖和的是它啦。' },
      { emotion: 'sleepy', text: '小夜灯留一盏就好。下回再下雨，也来敲敲我的帐篷门哦。' },
    ],
  },
  ch05_starlight_promise: {
    id: 'ch05_starlight_promise', label: '终章', title: '星海窗边的约定', cg: storyCgs.ch05_starlight_promise, requirement: storyConditions.ch05_starlight_promise,
    opening: [
      { emotion: 'surprised', text: '快到窗边来！你看那片蓝光，海浪把星星托起来了，远处还有烟花！' },
      { emotion: 'normal', text: '刚搬来那天，窗玻璃只映着两双拖鞋。现在后面多了书桌、暖灯，还有那床被子。' },
      { emotion: 'happy', text: '我还留着甜品店的小票呢，夹在手账第一页。翻到那里，好像还能尝到海盐。' },
      { emotion: 'shy', text: '以前总想游到海的另一头看看。可不管外面的海有多大，有你的这间深蓝小屋，就是我最想停靠的港湾。' },
    ],
    answers: [
      { text: '以后每一个春夏秋冬，都继续住在一起吧', reply: { emotion: 'laugh', text: '那要留好多空白页！春天写花开，冬天写第一杯可可，每一页都写上你的名字。' } },
      { text: '拉钩约定，永远做彼此最温暖的港湾', reply: { emotion: 'shy', text: '拉钩。我的小指头还沾着海风呢，盖了章的约定要好好收着。' } },
    ],
    ending: [
      { emotion: 'normal', text: '把窗推开一点吧，我想让第一次来时的那阵风，也听听我们刚才说的话。' },
      { emotion: 'laugh', cgReveal: true, text: '三、二、一……抬头！这朵烟花落进海里的时候，我正好把今天记住了。' },
      { emotion: 'happy', text: '明天早上，还是那块晒暖的小地毯。你一推门，我就在这里。' },
    ],
  },
}

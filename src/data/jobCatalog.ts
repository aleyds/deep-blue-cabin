import type { JobId } from '../core/types'

export interface JobDef {
  id: JobId; name: string; level: number; seconds: number; energyCost: number; hungerCost: number
  baseCoins: number; xp: number; mood: number; bonusSnack: boolean; line: string
  art: string; artB: string; captions: readonly [string, string, string]
}

export const jobCatalog: Record<JobId, JobDef> = {
  aquarium_proofread: {
    id: 'aquarium_proofread', name: '海洋馆图鉴校对', level: 1, seconds: 20, energyCost: 12, hungerCost: 8,
    baseCoins: 45, xp: 10, mood: 0, bonusSnack: false, line: '校对完啦！原来翻车鱼小时候只有米粒那么大～',
    art: '/assets/jobs/job_aquarium_proofread.webp', artB: '/assets/jobs/job_aquarium_proofread_b.webp',
    captions: ['架好圆圆的小金丝眼镜，翻开深海图鉴…', '用放大镜仔细核对翻车鱼宝宝的鳍片数量！', '最后一页批注完毕，字迹工工整整～'],
  },
  jellyfish_radio: {
    id: 'jellyfish_radio', name: '水母助眠电台代班', level: 1, seconds: 28, energyCost: 16, hungerCost: 10,
    baseCoins: 70, xp: 15, mood: 5, bonusSnack: false, line: '念晚安稿的时候，差点把我自己也哄睡着啦…',
    art: '/assets/jobs/job_jellyfish_radio.webp', artB: '/assets/jobs/job_jellyfish_radio_b.webp',
    captions: ['戴上蓝鲸监听大耳机，调试复古麦克风…', '伴着窗外游过的水母微光，轻声念出晚安信…', '收到好多听众发来的海盐星星好评！'],
  },
  seabed_illust: {
    id: 'seabed_illust', name: '深海绘本插画约稿', level: 2, seconds: 36, energyCost: 22, hungerCost: 14,
    baseCoins: 115, xp: 22, mood: 0, bonusSnack: false, line: '给小蓝鲸画上了发光的星星尾巴，编辑夸画得超棒！',
    art: '/assets/jobs/job_seabed_illust.webp', artB: '/assets/jobs/job_seabed_illust_b.webp',
    captions: ['戴稳小画家贝雷帽，挤好海盐蓝水彩…', '一不小心往脸颊上蹭了一小抹蓝颜料～', '给小鲸鱼点亮最后一片银河，完美完稿！'],
  },
  tide_patisserie: {
    id: 'tide_patisserie', name: '潮汐甜品屋试吃报告', level: 3, seconds: 32, energyCost: 18, hungerCost: 6,
    baseCoins: 95, xp: 18, mood: 0, bonusSnack: true, line: '店长姐姐看我写得认真，还多送了一份甜点带回来分你吃！',
    art: '/assets/jobs/job_tide_patisserie.webp', artB: '/assets/jobs/job_tide_patisserie_b.webp',
    captions: ['端起刚出炉的蓝鲸泡芙，抱紧试吃记录板…', '啊呜一口！酥皮里全是冰凉绵密的海盐奶油！', '认真画满五颗小星星，店长还多塞了伴手礼！'],
  },
}

export const scores = {
  morning: { title: 'Future Bossa', file: 'bgm_future_bossa', bpm: 126 },
  day: { title: 'Lemonade Cafe', file: 'bgm_day_cafe', bpm: 114 },
  build: { title: 'Little Workshop', file: 'bgm_build_shop', bpm: 124 },
  dusk: { title: 'Amber Smile', file: 'bgm_dusk_smile', bpm: 98 },
  night: { title: '2:23 AM Starlight', file: 'bgm_night_lofi', bpm: 80 },
} as const

export type ScoreId = keyof typeof scores
export const audioFolder = 'assets/audio/'
export const audioManifest = audioFolder + 'manifest.json'
export const audioNames = Object.values(scores).flatMap(score => [score.file + '.mp3', score.file + '.ogg'])

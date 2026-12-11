export const workRhythmBeats = [0.24, 0.50, 0.76] as const
export const workRhythmWindow = 0.11
export const workRhythmMinimumHits = 2

export function workRhythmBeatAt(progress: number): number {
  return workRhythmBeats.findIndex(beat => progress >= beat - workRhythmWindow && progress <= beat + workRhythmWindow)
}

export function hitWorkRhythm(progress: number, hits: readonly number[]): number {
  const beat = workRhythmBeatAt(progress)
  return hits.includes(beat) ? -1 : beat
}

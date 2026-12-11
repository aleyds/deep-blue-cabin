import { describe, expect, it } from 'vitest'
import { contextFor } from '../src/core/ai/aiClient'
import { exportSave, importSave, parsePreferences } from '../src/core/saveSystem'
import { command, comfortOf, createGame, defaultPreferences, jobPayout } from '../src/core/simulation'
import type { RoomThemeId, WeatherKind } from '../src/core/types'
import { jobCatalog } from '../src/data/jobCatalog'
import { hitWorkRhythm, workRhythmBeatAt, workRhythmBeats, workRhythmMinimumHits, workRhythmWindow } from '../src/ui/work/workRhythm'

describe('V3.7 atmosphere preferences', () => {
  it('omits weather and theme from a new game and its save round trip', () => {
    const game = createGame()
    const parsed = parsePreferences({})
    for (const prefs of [game.prefs, parsed, importSave(exportSave(game)).prefs]) {
      expect(prefs).toEqual(defaultPreferences)
      expect(prefs).not.toHaveProperty('weather')
      expect(prefs).not.toHaveProperty('roomTheme')
    }
  })

  it.each([
    ['clear', 'classic'],
    ['rain', 'starlight'],
    ['mist', 'sakura_salt'],
    ['starfall', 'classic'],
  ] satisfies [WeatherKind, RoomThemeId][])('round trips %s weather and the %s theme', (weather, roomTheme) => {
    const prefs = { ...defaultPreferences, weather, roomTheme }
    expect(parsePreferences(prefs)).toEqual(prefs)
    expect(importSave(exportSave({ ...createGame(), prefs })).prefs).toEqual(prefs)
  })

  it.each([
    [{ weather: 'storm', roomTheme: 'starlight' }, { roomTheme: 'starlight' }],
    [{ weather: 'rain', roomTheme: ['classic'] }, { weather: 'rain' }],
    [{ weather: null, roomTheme: 'constructor' }, {}],
  ])('sanitizes invalid values in %j independently', (input, valid) => {
    const expected = { ...defaultPreferences, ...valid }
    expect(parsePreferences(input)).toStrictEqual(expected)
    const game = createGame()
    expect(importSave(JSON.stringify({ ...game, prefs: input })).prefs).toStrictEqual(expected)
  })

  it('omits weather from the AI context in a new game and with explicit clear weather', () => {
    const game = createGame()
    const baseline = contextFor(game)
    expect(baseline).not.toHaveProperty('weather')
    expect(contextFor({ ...game, prefs: { ...game.prefs, weather: 'clear' } })).toEqual(baseline)
  })

  it('adds rain while preserving the existing AI context fields', () => {
    const game = createGame()
    const raining = { ...game, prefs: { ...game.prefs, weather: 'rain' as const } }
    expect(contextFor(raining)).toEqual({ ...contextFor(game), weather: 'rain' })
  })
})

describe('V3.7 optional work rhythm', () => {
  it('accepts each beat and both ends of its timing window', () => {
    expect(workRhythmBeats).toEqual([.24, .50, .76])
    expect(workRhythmWindow).toBe(.11)
    workRhythmBeats.forEach((beat, index) => {
      expect(workRhythmBeatAt(beat)).toBe(index)
      expect(workRhythmBeatAt(beat - workRhythmWindow)).toBe(index)
      expect(workRhythmBeatAt(beat + workRhythmWindow)).toBe(index)
      expect(workRhythmBeatAt(beat - workRhythmWindow - .001)).toBe(-1)
      expect(workRhythmBeatAt(beat + workRhythmWindow + .001)).toBe(-1)
    })
  })

  it('counts each window once and requires two different beats to qualify', () => {
    const first = hitWorkRhythm(.24, [])
    expect(first).toBe(0)
    expect(hitWorkRhythm(.30, [first])).toBe(-1)
    expect(hitWorkRhythm(.37, [first])).toBe(-1)
    const second = hitWorkRhythm(.50, [first])
    expect(second).toBe(1)
    expect(workRhythmMinimumHits).toBe(2)
    expect(hitWorkRhythm(.51, [first, second])).toBe(-1)
    expect(hitWorkRhythm(.76, [first, second])).toBe(2)
    expect(hitWorkRhythm(1, [first, second])).toBe(-1)
  })

  it('upgrades a normal job to great success, adds 25% coins, and records the diary once', () => {
    const game = createGame()
    const job = jobCatalog.aquarium_proofread
    const normalCoins = jobPayout(job.baseCoins, comfortOf(game))
    const started = command(game, { type: 'startJob', id: job.id, theatrical: true, greatSuccess: false })
    expect(started.ok).toBe(true)

    const completed = command(started.state, { type: 'completeJob', boostGreatSuccess: true })
    expect(completed.ok).toBe(true)
    expect(completed.jobReward).toBe(job.id)
    const { state } = completed
    expect(state.coins - game.coins).toBe(Math.round(normalCoins * 1.25))
    expect(state.bonding).toMatchObject({ jobsCompleted: 1, jobEarnings: Math.round(normalCoins * 1.25), xp: job.xp, activeJob: null })
    expect(state.diary?.entries).toEqual([expect.objectContaining({ source: 'event', text: expect.stringContaining(`「${job.name}」大成功`) })])
    expect(command(state, { type: 'completeJob', boostGreatSuccess: true })).toMatchObject({ ok: false, state })
  })

  it.each([false, true])('retains the rolled great-success outcome %s when completed without a boost', greatSuccess => {
    const game = createGame()
    const job = jobCatalog.aquarium_proofread
    const started = command(game, { type: 'startJob', id: job.id, theatrical: true, greatSuccess })
    const completed = command(started.state, { type: 'completeJob' })
    expect(completed.ok).toBe(true)
    expect(completed.state.coins - game.coins).toBe(Math.round(jobPayout(job.baseCoins, comfortOf(game)) * (greatSuccess ? 1.25 : 1)))
    expect(completed.state.diary?.entries.length ?? 0).toBe(Number(greatSuccess))
  })
})

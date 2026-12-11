import { afterEach, describe, expect, it, vi } from 'vitest'
import { contextFor, defaultAi, getReply, parseReply } from '../src/core/ai/aiClient'
import { extractMemoryFromUtterance, formatDiaryContext, mergeDiary } from '../src/core/memoryDiary'
import { exportSave, importSave } from '../src/core/saveSystem'
import { advance, command, createGame } from '../src/core/simulation'
import type { DiaryEntry } from '../src/core/types'
import { createSpeechInputSession, isSpeechInputSupported } from '../src/engine/audio/speechInput'

const note: DiaryEntry = { id: 'example', day: 1, time: '08:15', text: '一起看了一会儿窗外。', source: 'manual' }

afterEach(() => vi.unstubAllGlobals())

describe('cabin diary', () => {
  it.each(['叫我小蓝', '以后喊我小蓝', '我是小蓝'])('extracts explicit player memory from %s', name => {
    expect(extractMemoryFromUtterance(`${name}。我喜欢热可可，我最爱鲸鱼蛋糕，我不喜欢咖啡，我平时看绘本。我们约定周日看海。`)).toEqual({
      playerName: '小蓝', facts: ['我喜欢热可可', '我最爱鲸鱼蛋糕', '我不喜欢咖啡', '我平时看绘本', '我们约定周日看海'],
    })
    expect(extractMemoryFromUtterance('你喜欢热可可吗？我是来找你聊天的。我喜欢鲸鱼吗？')).toEqual({ facts: [] })
  })

  it('merges within text and list limits without mutating the original diary', () => {
    const first = mergeDiary(undefined, { playerName: '  ' + '海'.repeat(24) + '  ', addFacts: ['建议看海', ' 建议看海 ', ' '] })
    expect(first).toEqual({ playerName: '海'.repeat(20), facts: ['建议看海'], entries: [] })
    let next = mergeDiary(first, { addFacts: Array.from({ length: 15 }, (_, index) => `回忆 ${index}`) })
    expect(next.facts).toEqual(Array.from({ length: 12 }, (_, index) => `回忆 ${index + 3}`))
    for (let index = 0; index < 19; index++) {
      next = mergeDiary(next, { addEntry: { ...note, text: `${index} ${'鱼'.repeat(125)}` } })
    }
    expect(next.entries).toHaveLength(16)
    expect(new Set(next.entries.map(entry => entry.id)).size).toBe(16)
    expect(next.entries[0]?.text.startsWith('3 ')).toBe(true)
    expect(next.entries.every(entry => entry.text.length === 120)).toBe(true)
    expect(first.facts).toEqual(['建议看海'])
    expect(first.entries).toEqual([])
    expect(formatDiaryContext(next)).toEqual({ playerName: next.playerName, facts: next.facts })
    expect(formatDiaryContext({ facts: [], entries: [note] })).toBeUndefined()
  })

  it('round-trips valid diary data and projects only recognized save fields', () => {
    const game = createGame()
    const dirty = {
      ...game,
      diary: {
        playerName: ' 小蓝 ', facts: [' 喜欢热可可 ', '喜欢热可可', '', 17, '鲸'.repeat(55), '密码：演示字符串'],
        key: 'fake-diary-secret', apiKey: 'fake-api-secret',
        entries: [
          { ...note, text: ' ' + '鱼'.repeat(130), authorization: 'fake-nested-secret', emotion: 'happy' },
          { ...note, id: 'other', emotion: 'invalid' },
          { ...note, id: 'negative', day: -1 }, { ...note, id: 'fractional', day: 1.5 },
          { ...note, id: 'wrong-time', time: '26:03' }, { ...note, id: '', text: '无标识' },
          { ...note, id: 'wrong-source', source: 'private' }, { ...note, id: 'empty', text: ' ' },
        ],
      },
    }
    const cleaned = importSave(JSON.stringify(dirty))
    expect(cleaned.diary).toEqual({
      playerName: '小蓝', facts: ['喜欢热可可', '鲸'.repeat(48)],
      entries: [{ ...note, text: '鱼'.repeat(120), emotion: 'happy' }, { ...note, id: 'other' }],
    })
    expect(importSave(exportSave(cleaned))).toEqual(cleaned)
    expect(importSave(JSON.stringify({ ...game, diary: '无效', wardrobe: [] }))).toEqual(game)
  })

  it('supports manual edits, removal, and clearing the player name', () => {
    const start = createGame()
    const added = command(start, { type: 'updateDiary', playerName: ' 小蓝 ', addFact: '喜欢热可可', addEntry: '一起看海。' }).state
    expect(start).not.toHaveProperty('diary')
    expect(added.diary).toMatchObject({ playerName: '小蓝', facts: ['喜欢热可可'], entries: [{ day: 1, time: '08:15', text: '一起看海。', source: 'manual' }] })
    const removed = command(added, { type: 'updateDiary', playerName: '', removeFact: '喜欢热可可', removeEntryId: added.diary!.entries[0]!.id }).state
    expect(removed.diary).toEqual({ facts: [], entries: [] })
  })

  it('records a story on completion, once, and records a focus reward', () => {
    const start = createGame()
    const unlocked = command(start, { type: 'unlockStoryCg', id: 'ch01_morning' }).state
    expect(unlocked).not.toHaveProperty('diary')
    const finish = { type: 'finishStory', id: 'ch01_morning' } as const
    const read = command(unlocked, finish).state
    expect(read.diary?.entries).toMatchObject([{ source: 'event', text: expect.stringContaining('初遇深蓝小屋') }])
    expect(command(read, finish).state.diary).toEqual(read.diary)

    const focus = command(read, { type: 'focus', minutes: 15 }, 0).state
    const result = advance(focus, 0, 15 * 60_000)
    expect(result.focusReward).toBe(true)
    expect(result.state.diary?.entries.at(-1)).toMatchObject({ source: 'event', text: expect.stringContaining('15 分钟') })
    expect(advance(result.state, 0, 15 * 60_000).state.diary).toEqual(result.state.diary)
  })

  it.each([true, false])('only records a job diary entry on great success (%s)', greatSuccess => {
    const started = command(createGame(), { type: 'startJob', id: 'aquarium_proofread', theatrical: true, greatSuccess }).state
    const result = command(started, { type: 'completeJob' })
    expect(result.jobReward).toBe('aquarium_proofread')
    if (greatSuccess) {
      expect(result.state.diary?.entries).toMatchObject([{ source: 'event', text: expect.stringContaining('海洋馆图鉴校对」大成功') }])
    } else {
      expect(result.state).not.toHaveProperty('diary')
    }
    expect(command(result.state, { type: 'completeJob' }).state.diary).toEqual(result.state.diary)
  })
})

describe('AI memory', () => {
  it('includes only usable explicit memory and preserves the original reply shape', () => {
    const reply = { reply: '我记住啦。', moodDelta: 3, emotion: 'happy' }
    const parseMemory = (memory: unknown) => parseReply(JSON.stringify({ ...reply, memory }))
    expect(parseReply(JSON.stringify(reply))).toEqual(reply)
    expect(parseMemory(' ')).toEqual(reply)
    expect(parseMemory(null)).toEqual(reply)
    expect(parseMemory({ key: 'fake-secret' })).toEqual(reply)
    expect(parseMemory('Authorization: Bearer fake-secret')).toEqual(reply)
    expect(parseMemory(' 小蓝喜欢热可可 ')).toEqual({ ...reply, memory: '小蓝喜欢热可可' })
    expect(parseMemory('🐳'.repeat(40)).memory).toBe('🐳'.repeat(36))
  })

  it('appends only name and facts to the unchanged room context', async () => {
    const fetch = vi.fn(async (_url: string, _options: RequestInit) => new Response(JSON.stringify({
      choices: [{ message: { content: '{"reply":"我记住啦。","moodDelta":3,"emotion":"happy"}' } }],
    })))
    vi.stubGlobal('fetch', fetch)
    const state = { ...createGame(), diary: { playerName: '小蓝', facts: ['喜欢热可可'], entries: [note] } }
    const provider = { ...defaultAi, key: 'fake-test-key' }
    await getReply(provider, state, [])
    await getReply(provider, { ...state, diary: { facts: [], entries: [note] } }, [])

    const [remembered, empty] = fetch.mock.calls.map(([, options]) => JSON.parse(String(options.body)).messages[0].content as string)
    const roomContext = '小屋当前情况 ' + JSON.stringify(contextFor(state))
    expect(remembered).toContain(roomContext + ' 长期记忆 ' + JSON.stringify({ playerName: '小蓝', facts: ['喜欢热可可'] }))
    expect(remembered).not.toContain(note.text)
    expect(empty).toContain(roomContext)
    expect(empty).not.toContain(' 长期记忆 ')
  })
})

describe('accessory wardrobe', () => {
  it('charges once, rejects unaffordable purchases, and cannot equip unowned items', () => {
    const start = createGame()
    const bought = command(start, { type: 'buyAccessory', id: 'round_glasses' })
    expect(bought.ok).toBe(true)
    expect(bought.state.coins).toBe(start.coins - 80)
    expect(bought.state.wardrobe).toEqual({ owned: ['round_glasses'], equipped: [] })
    expect(start).not.toHaveProperty('wardrobe')
    const duplicate = command(bought.state, { type: 'buyAccessory', id: 'round_glasses' })
    expect(duplicate.ok).toBe(false)
    expect(duplicate.state).toBe(bought.state)
    const broke = { ...bought.state, coins: 109 }
    expect(command(broke, { type: 'buyAccessory', id: 'whale_headphones' })).toMatchObject({ ok: false, state: broke })
    expect(command(bought.state, { type: 'toggleAccessory', id: 'star_hairclip' })).toMatchObject({ ok: false, state: bought.state })
  })

  it('swaps within a slot and preserves other equipped items', () => {
    const start = createGame()
    const glasses = command(start, { type: 'buyAccessory', id: 'round_glasses' }).state
    const star = command(glasses, { type: 'buyAccessory', id: 'star_hairclip' }).state
    const pearl = command(star, { type: 'buyAccessory', id: 'pearl_pin' }).state
    const withGlasses = command(pearl, { type: 'toggleAccessory', id: 'round_glasses' }).state
    const withStar = command(withGlasses, { type: 'toggleAccessory', id: 'star_hairclip' }).state
    const withPearl = command(withStar, { type: 'toggleAccessory', id: 'pearl_pin' }).state
    expect(withStar.wardrobe?.equipped).toEqual(['round_glasses', 'star_hairclip'])
    expect(withPearl.wardrobe?.equipped).toEqual(['round_glasses', 'pearl_pin'])
    expect(command(withPearl, { type: 'toggleAccessory', id: 'pearl_pin' }).state.wardrobe?.equipped).toEqual(['round_glasses'])
  })

  it('whitelists, deduplicates and enforces equipped ownership and slot exclusivity on import', () => {
    const state = importSave(JSON.stringify({
      ...createGame(), wardrobe: {
        owned: ['star_hairclip', 'other', 'pearl_pin', 'round_glasses', 'round_glasses', 12],
        equipped: ['cozy_scarf', 'star_hairclip', 'pearl_pin', 'round_glasses', 'other'],
        authorization: 'fake-wardrobe-secret',
      },
    }))
    expect(state.wardrobe).toEqual({ owned: ['star_hairclip', 'pearl_pin', 'round_glasses'], equipped: ['star_hairclip', 'round_glasses'] })
    expect(importSave(exportSave(state))).toEqual(state)
  })
})

describe('browser speech input', () => {
  it.each([undefined, {}])('safely degrades without a recognition constructor (%s)', browser => {
    vi.stubGlobal('window', browser)
    expect(isSpeechInputSupported()).toBe(false)
    const onTranscript = vi.fn()
    expect(createSpeechInputSession({ onTranscript })).toBeNull()
    expect(onTranscript).not.toHaveBeenCalled()
  })

  it('uses the prefixed API and replaces interim transcripts as results arrive', () => {
    const onTranscript = vi.fn(), onEnd = vi.fn()
    const stop = vi.fn()
    class Recognition {
      lang = ''
      interimResults = false
      continuous = true
      onresult?: (event: { results: { transcript: string }[][] }) => void
      onend?: () => void
      start() {
        expect([this.lang, this.interimResults, this.continuous]).toEqual(['zh-CN', true, false])
        this.onresult?.({ results: [[{ transcript: '小' }]] })
        this.onresult?.({ results: [[{ transcript: '小蓝。' }], [{ transcript: '早安。' }]] })
      }
      stop() { stop(); this.onend?.() }
    }
    vi.stubGlobal('window', { webkitSpeechRecognition: Recognition })
    const session = createSpeechInputSession({ onTranscript, onEnd })
    expect(session).not.toBeNull()
    session!.start()
    session!.stop()
    expect(onTranscript.mock.calls).toEqual([['小'], ['小蓝。早安。']])
    expect(stop).toHaveBeenCalledOnce()
    expect(onEnd).toHaveBeenCalledOnce()
  })
})

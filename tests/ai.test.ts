import { afterEach, describe, expect, it, vi } from 'vitest'
import { allowsSnackPurchase, bubbleExcerpt, contextFor, defaultAi, getReply, parseReply, testConnection } from '../src/core/ai/aiClient'
import { cabinIntents } from '../src/core/ai/cabinIntent'
import { cabinStatus, cabinTools, executeCabinTool, type ToolContext } from '../src/core/ai/cabinTools'
import { command, createGame } from '../src/core/simulation'
const config = { ...defaultAi, key: 'test-only-placeholder', model: 'test-model', baseUrl: 'http://127.0.0.1:9988/v1/' }
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })
describe('companion replies', () => {
  it('extracts a fenced object and clamps model-driven fields', () => {
    expect(
      parseReply('Here\n\x60\x60\x60json\n{"reply":"早上好","moodDelta":200,"emotion":"shy","suggestedAction":"sleep"}\n\x60\x60\x60'),
    ).toEqual({ reply: '早上好', moodDelta: 15, emotion: 'shy', suggestedAction: 'sleep' })
    expect(parseReply('{"reply":"嗨","moodDelta":-90,"emotion":"unknown","suggestedAction":"remove"}')).toEqual({
      reply: '嗨',
      moodDelta: -5,
      emotion: 'happy',
    })
    const long = '海'.repeat(99) + '。'
    expect(parseReply(JSON.stringify({reply:long})).reply).toBe(long)
    expect(Array.from(parseReply('🐳'.repeat(350)).reply)).toHaveLength(300)
    expect(bubbleExcerpt(long)).toBe('海'.repeat(57) + '…')
  })
  it('keeps usable free text and rejects empty provider replies', () => {
    expect(parseReply('坐过来吧。').reply).toBe('坐过来吧。')
    expect(() => parseReply('   ')).toThrow()
  })
  it('works offline before any credential exists', async () => {
    const spy = vi.fn()
    vi.stubGlobal('fetch', spy)
    const result = await getReply(defaultAi, createGame(), [{ role: 'user', text: '晚安' }])
    expect(result.online).toBe(false)
    expect(result.payload.reply).toContain('月光')
    expect(spy).not.toHaveBeenCalled()
  })
  it.each([true, false])('sends current room context with the chosen transport, proxy=%s', async (proxy) => {
    const spy = vi
      .fn()
      .mockResolvedValue(
        new Response(
          JSON.stringify({ choices: [{ message: { content: JSON.stringify({ reply: '我在呢', moodDelta: 6, emotion: 'happy' }) } }] }),
        ),
      )
    vi.stubGlobal('fetch', spy)
    const state = createGame()
    const result = await getReply({ ...config, proxy }, state, [{ role: 'user', text: '你好' }])
    expect(result.online).toBe(true)
    const [url, opts] = spy.mock.calls[0]
    expect(url).toBe(proxy ? '/api/ai-proxy' : 'http://127.0.0.1:9988/v1/chat/completions')
    const body = JSON.parse(opts.body)
    expect(opts.headers.Authorization).toBe('Bearer ' + config.key)
    expect(opts.headers['X-AI-Base-URL']).toBe(proxy ? 'http://127.0.0.1:9988/v1' : undefined)
    expect(body.messages[0].content).toContain(JSON.stringify(contextFor(state)))
    expect(opts.body).not.toContain(config.key)
    expect(opts.signal).toBeInstanceOf(AbortSignal)
  })
  it.each(['network', 'timeout', 'http'])('falls back when the service fails (%s)', async (why) => {
    const spy = vi.fn()
    if (why === 'http') spy.mockResolvedValue(new Response('', { status: 503 }))
    else spy.mockRejectedValue(why === 'timeout' ? new DOMException('timeout', 'TimeoutError') : new TypeError('network'))
    vi.stubGlobal('fetch', spy)
    const r = await getReply(config, createGame(), [], 'focus')
    expect(r.online).toBe(false)
    expect(r.payload.reply).toContain('专注')
    await expect(testConnection(config)).rejects.toBeDefined()
  })
})

const player = (text: string) => [{ role: 'user' as const, text }]
const call = (id: string, name: string, args: unknown) => ({ id, type: 'function', function: { name, arguments: JSON.stringify(args) } })
const provider = (content: string | null, tool_calls?: ReturnType<typeof call>[]) =>
  new Response(JSON.stringify({ choices: [{ message: { role: 'assistant', content, tool_calls } }] }))
const answer = (reply: string) => provider(JSON.stringify({ reply, moodDelta: 6, emotion: 'happy' }))

function cabin(text: string) {
  let state = createGame()
  let id = 0
  const ctx: ToolContext = {
    readGame: () => state,
    dispatch: (cmd) => { const outcome = command(state, cmd); state = outcome.state; return outcome.ok },
    music: { getSnapshot: () => ({ title: '潮声', muted: false, locked: false }), setMuted: vi.fn(), setLocked: vi.fn(), setTrack: vi.fn(), nextTrack: vi.fn() },
    present: vi.fn(), id: () => 'fixture-' + ++id, allowSnackPurchase: allowsSnackPurchase(text),
  }
  const port = {
    isCurrent: vi.fn(() => true), snapshot: () => cabinStatus(ctx),
    execute: vi.fn((name: string, args: unknown) => executeCabinTool(name, args, ctx)),
  }
  return { ctx, port }
}

describe('player chat with cabin tools', () => {
  const order = '帮我把场景切到夜晚，再把背包里的小多肉摆出来，然后自己拿块蛋糕吃吧'
  const requested = [
    call('sky', 'set_cabin_ambience', { atmosphere: 'night' }),
    call('plant', 'arrange_decor', { kind: 'plant' }),
    call('cake', 'have_snack', { food: 'whale_cake' }),
  ]

  it('forwards seven function schemas, runs calls in order, and returns all results to the provider', async () => {
    const { ctx, port } = cabin(order)
    const before = port.snapshot()
    const spy = vi.fn()
      .mockResolvedValueOnce(provider(null, [call('check', 'get_cabin_status', {}), ...requested]))
      .mockResolvedValueOnce(answer('多肉摆好了，蛋糕也尝到了。'))
    vi.stubGlobal('fetch', spy)
    const { online, payload } = await getReply(config, ctx.readGame(), player(order), 'chat', port)
    const [first, second] = spy.mock.calls.map(([, options]) => JSON.parse(options.body))
    expect(first.tools).toEqual(cabinTools.map(({ name, description, inputSchema }) => ({ type: 'function', function: { name, description, parameters: inputSchema } })))
    expect(first.tools).toHaveLength(7)
    expect(first.messages[0].content).toContain(JSON.stringify(before))
    expect(second.messages.slice(-5)[0]).toMatchObject({ role: 'assistant', content: null, tool_calls: expect.any(Array) })
    const results = second.messages.slice(-4)
    expect(results.map((m: { role: string }) => m.role)).toEqual(['tool', 'tool', 'tool', 'tool'])
    expect(results.map((m: { tool_call_id: string }) => m.tool_call_id)).toEqual(['check', 'sky', 'plant', 'cake'])
    expect(JSON.parse(results[0].content).data).toEqual(before)
    expect(port.execute.mock.calls.map(([name]) => name)).toEqual(['get_cabin_status', ...requested.map((r) => r.function.name)])
    expect(payload.actions?.map((trace) => trace.tool)).toEqual(requested.map((r) => r.function.name))
    expect(ctx.readGame().foods.whale_cake).toBe(0)
    expect(online).toBe(true)
    expect(payload.reply).toBe('多肉摆好了，蛋糕也尝到了。')
  })

  it('executes up to four calls in each of two rounds and ignores further calls in the final summary', async () => {
    const { ctx, port } = cabin(order)
    const makeRound = (id: string) => [
      call(id + 'read', 'get_cabin_status', {}),
      call(id + 'sky', 'set_cabin_ambience', { lamp: id === 'a' ? 'on' : 'off' }),
      call(id + 'activity', 'do_room_activity', { activity: id === 'a' ? 'shy_nuzzle' : 'happy_celebrate' }),
      call(id + 'decor', 'arrange_decor', { kind: id === 'a' ? 'plant' : 'whale_toy' }),
      call(id + 'extra', 'have_snack', { food: 'whale_cake' }),
    ]
    const spy = vi.fn().mockResolvedValueOnce(provider(null, makeRound('a'))).mockResolvedValueOnce(provider(null, makeRound('b')))
      .mockResolvedValueOnce(provider('都收拾好啦。', [call('ignored', 'have_snack', { food: 'whale_cake' })]))
    vi.stubGlobal('fetch', spy)
    const { online } = await getReply(config, ctx.readGame(), player(order), 'chat', port)
    expect(online).toBe(true)
    expect(spy).toHaveBeenCalledTimes(3)
    expect(port.execute).toHaveBeenCalledTimes(8)
    expect(ctx.readGame().foods.whale_cake).toBe(1)
    const bodies = spy.mock.calls.map(([, options]) => JSON.parse(options.body))
    expect(bodies.map((body) => Boolean(body.tools))).toEqual([true, true, false])
    expect(bodies[2].messages.filter((m: { role: string }) => m.role === 'tool')).toHaveLength(10)
    expect(JSON.parse(bodies[1].messages.at(-1).content).ok).toBe(false)
  })

  it.each([400, 422, 501])('retries status %s once as plain JSON and executes only its first four calls', async (status) => {
    const { ctx, port } = cabin(order)
    const spy = vi.fn().mockResolvedValueOnce(new Response('', { status })).mockResolvedValueOnce(provider(JSON.stringify({
      reply: '桌上放好了多肉。', toolCalls: [
        ...requested.map(({ function: fn }) => ({ name: fn.name, arguments: JSON.parse(fn.arguments) })),
        { name: 'get_cabin_status', arguments: {} }, { name: 'control_cabin_music', arguments: { muted: true } },
      ],
    })))
    vi.stubGlobal('fetch', spy)
    const { online, payload } = await getReply(config, ctx.readGame(), player(order), 'chat', port)
    const retry = JSON.parse(spy.mock.calls[1][1].body)
    expect(retry.tools).toBeUndefined()
    expect(retry.messages[0].content).toContain('toolCalls')
    expect(retry.messages[0].content).toContain('arrange_decor')
    expect(online).toBe(true)
    expect(payload.actions).toHaveLength(3)
    expect(port.execute).toHaveBeenCalledTimes(4)
    expect(spy).toHaveBeenCalledTimes(2)
  })

  it('does not repeat a feed after a duplicate id, repeated arguments, or a failed summary', async () => {
    const text = '吃蛋糕'
    const { ctx, port } = cabin(text)
    const feed = call('same', 'have_snack', { food: 'whale_cake' })
    const repeat = call('new-id', 'have_snack', { autoBuyIfEmpty: true, food: 'whale_cake' })
    const spy = vi.fn().mockResolvedValueOnce(provider(null, [feed, repeat])).mockResolvedValueOnce(provider(null, [feed]))
      .mockRejectedValueOnce(new TypeError('summary went offline'))
    vi.stubGlobal('fetch', spy)
    const { online, payload } = await getReply(config, ctx.readGame(), player(text), 'chat', port)
    expect(online).toBe(false)
    expect(payload.reply).toContain('蛋糕')
    expect(payload.actions).toHaveLength(1)
    expect(ctx.readGame().coins).toBe(300)
    expect(port.execute).toHaveBeenCalledTimes(1)
  })

  it('can downgrade a continuation with the existing results and never repeats a purchase', async () => {
    const text = '买块蛋糕吃吧'
    const { ctx, port } = cabin(text)
    ctx.readGame().foods.whale_cake = 0
    const feed = call('paid', 'have_snack', { food: 'whale_cake' })
    const spy = vi.fn().mockResolvedValueOnce(provider(null, [feed])).mockResolvedValueOnce(new Response('', { status: 422 }))
      .mockResolvedValueOnce(provider(JSON.stringify({ reply: '点心真甜。', toolCalls: [{ name: 'have_snack', arguments: { food: 'whale_cake' } }] })))
    vi.stubGlobal('fetch', spy)
    const { payload } = await getReply(config, ctx.readGame(), player(text), 'chat', port)
    expect(port.execute).toHaveBeenCalledTimes(1)
    expect(ctx.readGame().coins).toBe(264)
    expect(payload.actions).toHaveLength(1)
    const plain = JSON.parse(spy.mock.calls[2][1].body)
    expect(plain.tools).toBeUndefined()
    expect(plain.messages.map((m: { role: string }) => m.role)).toEqual(['system', 'user'])
    expect(plain.messages[0].content).toContain(payload.actions![0].summary)
  })

  it('does not grant a model-requested purchase from a previous player message or a hunger question', async () => {
    const text = '你饿不饿？'
    const { ctx, port } = cabin(text)
    ctx.allowSnackPurchase = true // Isolate the transport guard from the executor's independent guard.
    ctx.readGame().foods.whale_cake = 0
    const missing = call('unapproved', 'have_snack', { food: 'whale_cake', autoBuyIfEmpty: true })
    const invalid = { ...missing, id: 'invalid', function: { name: 'have_snack', arguments: '{broken}' } }
    const spy = vi.fn().mockResolvedValueOnce(provider(null, [missing, invalid, call('unknown', 'invented_tool', {})])).mockResolvedValueOnce(answer('背包里没蛋糕啦。'))
    vi.stubGlobal('fetch', spy)
    const history = [...player('去买块蛋糕'), { role: 'assistant' as const, text: '好呀。' }, ...player(text)]
    const { payload } = await getReply(config, ctx.readGame(), history, 'chat', port)
    expect(port.execute.mock.calls).toEqual([['have_snack', { food: 'whale_cake', autoBuyIfEmpty: false }]])
    expect(ctx.readGame().coins).toBe(300)
    expect(payload.actions).toBeUndefined()
    for (const message of JSON.parse(spy.mock.calls[1][1].body).messages.slice(-3)) expect(JSON.parse(message.content).ok).toBe(false)
  })

  it('discards late tool calls after a slot change, including when the slot changes mid-batch', async () => {
    for (const changedBeforeResponse of [true, false]) {
      const { ctx, port } = cabin(order)
      let active = true
      port.isCurrent.mockImplementation(() => active)
      port.execute.mockImplementation((name, args) => {
        const result = executeCabinTool(name, args, ctx)
        active = false
        return result
      })
      const spy = vi.fn().mockImplementation(async () => {
        if (changedBeforeResponse) active = false
        return provider(null, requested)
      })
      vi.stubGlobal('fetch', spy)
      await getReply(config, ctx.readGame(), player(order), 'chat', port)
      expect(port.execute).toHaveBeenCalledTimes(changedBeforeResponse ? 0 : 1)
      expect(ctx.readGame().foods.whale_cake).toBe(1)
      expect(spy).toHaveBeenCalledTimes(1)
    }
  })

  it('shares one 30s deadline with the proxy and ignores a provider result arriving after it', async () => {
    const { ctx, port } = cabin(order)
    let elapsed = 0
    vi.spyOn(performance, 'now').mockImplementation(() => elapsed)
    const timeout = vi.spyOn(AbortSignal, 'timeout')
    const spy = vi.fn().mockImplementationOnce(async () => { elapsed = 27000; return provider(null, [requested[0]]) })
      .mockImplementationOnce(async () => { elapsed = 30001; return provider(null, [requested[2]]) })
    vi.stubGlobal('fetch', spy)
    const { online } = await getReply(config, ctx.readGame(), player(order), 'chat', port)
    expect(online).toBe(false)
    expect(timeout.mock.calls).toEqual([[30000]])
    expect(spy.mock.calls[0][1].signal).toBe(spy.mock.calls[1][1].signal)
    expect(spy.mock.calls.map(([, options]) => Number(options.headers['X-Cabin-Chat-Budget-Ms']))).toEqual([30000, 3000])
    expect(port.execute.mock.calls.map(([name]) => name)).toEqual(['set_cabin_ambience'])
  })

  it.each(['ambient', 'focus'] as const)('keeps tools, purchases, and traces out of %s replies and connection checks', async (purpose) => {
    const { ctx, port } = cabin('吃蛋糕')
    const timeout = vi.spyOn(AbortSignal, 'timeout')
    const spy = vi.fn().mockImplementation(async () => provider(JSON.stringify({ reply: '我在呢。', toolCalls: [{ name: 'have_snack', arguments: {} }] }), requested))
    vi.stubGlobal('fetch', spy)
    const { payload } = await getReply(config, ctx.readGame(), player('吃蛋糕'), purpose, port)
    await testConnection(config)
    const offline = await getReply(defaultAi, ctx.readGame(), player('吃蛋糕'), purpose, port)
    for (const [, options] of spy.mock.calls) {
      expect(JSON.parse(options.body).tools).toBeUndefined()
      expect(options.headers['X-Cabin-Chat-Budget-Ms']).toBeUndefined()
    }
    expect(timeout.mock.calls.every(([ms]) => ms === 25000)).toBe(true)
    expect(payload.actions).toBeUndefined()
    expect(offline.payload.actions).toBeUndefined()
    expect(port.execute).not.toHaveBeenCalled()
  })

  it.each([order, 'Set the room to night, put the succulent on the desk, then eat a piece of cake.'])('changes real cabin state for an offline compound instruction: %s', async (text) => {
    const { ctx, port } = cabin(text)
    const spy = vi.fn()
    vi.stubGlobal('fetch', spy)
    const { payload, online } = await getReply(defaultAi, ctx.readGame(), player(text), 'chat', port)
    expect(online).toBe(false)
    expect(spy).not.toHaveBeenCalled()
    expect(ctx.readGame().prefs.atmosphere).toBe('night')
    expect(ctx.readGame().room.some((item) => item.kind === 'plant' && item.id.startsWith('fixture-') && item.slot)).toBe(true)
    expect(ctx.readGame().inventory.plant ?? 0).toBe(0)
    expect(ctx.readGame().foods.whale_cake).toBe(0)
    expect(payload.actions?.map((trace) => trace.tool)).toEqual(requested.map((r) => r.function.name))
    expect(payload.reply).toContain('蛋糕')
  })

  it('keeps a furniture proposal separate from action traces and reports an offline status read', async () => {
    const text = '看看小屋状态，然后添置海浪圆地毯'
    const { ctx, port } = cabin(text)
    const { payload } = await getReply(defaultAi, ctx.readGame(), player(text), 'chat', port)
    expect(payload.proposals).toEqual([{ kind: 'whale_rug', name: '海浪圆地毯', price: 70 }])
    expect(payload.actions).toBeUndefined()
    expect(payload.reply).toContain('300枚金币')
    expect(ctx.readGame().coins).toBe(300)
  })
})

describe('offline room commands', () => {
  it.each([
    ['关灯，切到深夜，放首安静助眠的歌，然后去睡觉', ['set_cabin_ambience', 'set_cabin_ambience', 'control_cabin_music', 'do_room_activity']],
    ['turn the lamp off, switch to dusk, play some quiet music, and go to sleep', ['set_cabin_ambience', 'set_cabin_ambience', 'control_cabin_music', 'do_room_activity']],
    ['不要再关灯，别吃蛋糕，然后去睡觉', ['do_room_activity']],
    ["Don't turn off the lights, never eat cake, but wake up", ['do_room_activity']],
    ['不想去睡觉，下一首歌，再把背包里的摆件摆出来', ['control_cabin_music', 'arrange_decor']],
    ['吃点东西，去打工', ['have_snack', 'manage_schedule']],
    ['开灯，静音，取消静音，接个兼职', ['set_cabin_ambience', 'control_cabin_music', 'control_cabin_music', 'manage_schedule']],
  ] as [string, string[]][])('parses ordered, non-negated commands in %s', (text, names) => expect(cabinIntents(text).map((item) => item.name)).toEqual(names))

  it.each([15, 25, 45])('understands a %s minute timer in both languages and preserves a cancellation', (minutes) => {
    for (const text of ['陪我专注' + minutes + '分钟', 'start a ' + minutes + ' minute focus timer']) {
      expect(cabinIntents(text)).toEqual([{ name: 'manage_schedule', arguments: { kind: 'focus', focusMinutes: minutes } }])
    }
    expect(cabinIntents('取消当前专注')).toEqual([{ name: 'manage_schedule', arguments: { kind: 'cancel' } }])
  })

  it.each([
    ['去买一块蛋糕吃', true], ['自己拿块蛋糕吃吧', true], ['please buy some cocoa', true], ['你饿不饿？', false],
    ['不要吃蛋糕', false], ['吃蛋糕，不要买', false], ['吃蛋糕，只吃背包里的', false], ['蛋糕好吃吗？', false],
    ['你吃过蛋糕吗？', false], ['我喜欢吃蛋糕', false], ['are you hungry?', false], ['eat cake from stock only', false],
    ["don't buy a cake", false], ['buy a rug', false],
  ] as [string, boolean][])('checks purchase consent against the current utterance: %s', (text, allowed) => expect(allowsSnackPurchase(text)).toBe(allowed))
})

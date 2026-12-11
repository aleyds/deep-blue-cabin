import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { CABIN_ORIGIN, contentType, createProtocolHandler, parseByteRange, resolveStaticPath } from '../electron/protocolHandler'

const html = '<title>大肥鱼的深蓝小屋</title>'
const audio = Buffer.from('0123456789')
const aiPayload = { messages: [{ role: 'user', content: '你好' }], model: 'test-model' }
const aiBody = JSON.stringify(aiPayload)
const aiHeaders = {
  'content-type': 'application/json; charset=utf-8',
  'x-ai-base-url': 'https://gateway.example/v1/',
  authorization: 'Bearer test-only-key',
  origin: CABIN_ORIGIN,
  'sec-fetch-site': 'same-origin',
}
const aiLimit = 96 * 1024
let fixture: string
let root: string
let handle: ReturnType<typeof createProtocolHandler>

beforeAll(async () => {
  fixture = await mkdtemp(join(tmpdir(), 'cabin-desktop-test-'))
  root = join(fixture, 'dist')
  const privateDirectory = join(fixture, 'outside-dist')
  await Promise.all([mkdir(join(root, 'assets'), { recursive: true }), mkdir(privateDirectory)])
  await Promise.all([
    writeFile(join(root, 'index.html'), html),
    writeFile(join(root, 'assets', '本地语音.mp3'), audio),
    writeFile(join(root, 'assets', 'empty.ogg'), ''),
    writeFile(join(privateDirectory, 'private.txt'), 'outside'),
    symlink(privateDirectory, join(root, 'linked'), 'junction'),
  ])
  handle = createProtocolHandler(root)
})

afterAll(async () => { if (fixture) await rm(fixture, { recursive: true, force: true }) })
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function local(pathname: string, init?: RequestInit) {
  return new Request(CABIN_ORIGIN + pathname, init)
}

function aiRequest(body = aiBody, headers: Record<string, string> = {}) {
  return local('/api/ai-proxy', { method: 'POST', headers: { ...aiHeaders, ...headers }, body })
}

function mockFetch() {
  const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => Response.json({ choices: [] }))
  vi.stubGlobal('fetch', fetcher)
  return fetcher
}

describe('desktop static protocol', () => {
  it('resolves percent-encoded Unicode assets inside the build root', () => {
    expect(resolveStaticPath(root, '/assets/' + encodeURIComponent('本地语音.mp3')))
      .toBe(join(root, 'assets', '本地语音.mp3'))
  })

  it.each([
    '/%2e%2e/outside-dist/private.txt',
    '/assets%2f..%2f..%2foutside-dist/private.txt',
    '/assets%5c..%5c..%5coutside-dist/private.txt',
    '//another-server/share/file',
    '/D%3a/private.txt',
    '/assets/voice.mp3%3Astream',
    '/assets/NUL.txt',
    '/assets/folder.%20/file',
    '/assets/a%00.mp3',
    '/assets/%FF.mp3',
  ])('rejects unsafe paths %s', path => {
    expect(resolveStaticPath(root, path)).toBeNull()
  })

  it('blocks another authority and a real path leaving the build through a directory link', async () => {
    expect((await handle(new Request('cabin://other/index.html'))).status).toBe(403)
    expect((await handle(new Request('cabin://app:443/index.html'))).status).toBe(403)
    expect((await handle(local('/linked/private.txt'))).status).toBe(403)
    expect((await handle(local('/assets%2f..%2f..%2foutside-dist/private.txt'))).status).toBe(403)
  })

  it.each([
    ['HTML', 'text/html; charset=utf-8'],
    ['js', 'text/javascript; charset=utf-8'],
    ['css', 'text/css; charset=utf-8'],
    ['json', 'application/json; charset=utf-8'],
    ['webp', 'image/webp'],
    ['png', 'image/png'],
    ['svg', 'image/svg+xml'],
    ['mp3', 'audio/mpeg'],
    ['ogg', 'audio/ogg'],
    ['glb', 'model/gltf-binary'],
    ['woff2', 'font/woff2'],
    ['unmapped', 'application/octet-stream'],
  ])('selects the content type for %s', (extension, mime) => {
    expect(contentType('file.' + extension)).toBe(mime)
  })

  it('serves the entry point for the home and SPA routes, while missing files and APIs stay 404', async () => {
    for (const route of ['/', '/room/welcome']) {
      const response = await handle(local(route))
      expect(response.status).toBe(200)
      expect(response.headers.get('content-type')).toBe('text/html; charset=utf-8')
      expect(await response.text()).toBe(html)
    }
    for (const route of ['/missing.js', '/assets/missing', '/api/other']) {
      expect((await handle(local(route))).status).toBe(404)
    }
    expect((await handle(local('/', { method: 'PUT' }))).headers.get('allow')).toBe('GET, HEAD')
  })

  it('streams the full voice file on GET and sends only its headers on HEAD', async () => {
    const url = '/assets/' + encodeURIComponent('本地语音.mp3')
    const response = await handle(local(url))
    expect(response.status).toBe(200)
    expect(response.headers.get('accept-ranges')).toBe('bytes')
    expect(response.headers.get('content-type')).toBe('audio/mpeg')
    expect(await response.text()).toBe(audio.toString())

    const head = await handle(local(url, { method: 'HEAD' }))
    expect(head.status).toBe(200)
    expect(head.headers.get('content-length')).toBe('10')
    expect(await head.text()).toBe('')
  })

  it('streams only the requested bytes and returns 416 for an unsatisfiable range', async () => {
    const url = '/assets/' + encodeURIComponent('本地语音.mp3')
    const response = await handle(local(url, { headers: { range: 'bytes=3-5' } }))
    expect(response.status).toBe(206)
    expect(response.headers.get('accept-ranges')).toBe('bytes')
    expect(response.headers.get('content-range')).toBe('bytes 3-5/10')
    expect(response.headers.get('content-length')).toBe('3')
    expect(await response.text()).toBe('345')

    const rejected = await handle(local(url, { headers: { range: 'bytes=10-' } }))
    expect(rejected.status).toBe(416)
    expect(rejected.headers.get('content-range')).toBe('bytes */10')
    const empty = await handle(local('/assets/empty.ogg', { headers: { range: 'bytes=-1' } }))
    expect(empty.status).toBe(416)
    expect(empty.headers.get('content-range')).toBe('bytes */0')
  })

  it('calculates explicit, open-ended and suffix ranges, clamping oversized endpoints', () => {
    expect(parseByteRange('bytes=0-0', 10)).toEqual([0, 0])
    expect(parseByteRange('bytes=2-', 10)).toEqual([2, 9])
    expect(parseByteRange('bytes=5-100', 10)).toEqual([5, 9])
    expect(parseByteRange('bytes=-3', 10)).toEqual([7, 9])
    expect(parseByteRange('bytes=-100', 10)).toEqual([0, 9])
    for (const invalid of ['bytes=-', 'bytes=-0', 'bytes=9-3', 'bytes=99-', 'bytes=1-2,3-4', 'items=0-1']) {
      expect(parseByteRange(invalid, 10)).toBeNull()
    }
  })
})

describe('desktop AI proxy', () => {
  it('requires same-origin JSON POST requests', async () => {
    const fetcher = mockFetch()
    expect((await handle(aiRequest(aiBody, { origin: 'https://remote.example' }))).status).toBe(403)
    expect((await handle(aiRequest(aiBody, { origin: 'null' }))).status).toBe(403)
    expect((await handle(aiRequest(aiBody, { 'sec-fetch-site': 'cross-site' }))).status).toBe(403)
    expect((await handle(aiRequest(aiBody, { 'content-type': 'application/json-extra' }))).status).toBe(405)
    expect((await handle(local('/api/ai-proxy'))).status).toBe(405)
    expect(fetcher).not.toHaveBeenCalled()
  })

  it.each([
    '',
    'unparseable',
    'file:///private',
    'https://user:password@gateway.example/v1',
    'https://@gateway.example/v1',
    'https://gateway.example/v1?query=value',
    'https://gateway.example/v1#fragment',
    'https://gateway.example/v1?',
    'https://gateway.example/v1#',
  ])('rejects unsafe or invalid base URLs %j', async base => {
    const fetcher = mockFetch()
    const response = await handle(aiRequest(aiBody, { 'x-ai-base-url': base }))
    expect(response.status).toBe(400)
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('requires a bearer token, messages array and string model before making any upstream request', async () => {
    const fetcher = mockFetch()
    expect((await handle(aiRequest(aiBody, { authorization: 'Basic test' }))).status).toBe(400)
    expect((await handle(aiRequest(aiBody, { authorization: 'Bearer ' }))).status).toBe(400)
    for (const body of ['{oops', 'null', '{}', '{"messages":{},"model":"test"}', '{"messages":[],"model":2}']) {
      expect((await handle(aiRequest(body))).status).toBe(400)
    }
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('enforces the 96 KiB limit on UTF-8 bytes and allows a request exactly at the limit', async () => {
    const fetcher = mockFetch()
    const oversized = JSON.stringify({ ...aiPayload, text: '鲸'.repeat(aiLimit / 3) })
    expect(oversized.length).toBeLessThan(aiLimit)
    expect((await handle(aiRequest(oversized))).status).toBe(413)
    expect((await handle(aiRequest(aiBody, { 'content-length': String(aiLimit + 1) }))).status).toBe(413)
    expect(fetcher).not.toHaveBeenCalled()

    const exact = aiBody + ' '.repeat(aiLimit - Buffer.byteLength(aiBody))
    expect((await handle(aiRequest(exact))).status).toBe(200)
    expect(fetcher.mock.calls[0][1]?.body).toBe(exact)
  })

  it('uses the plain and tool deadlines and honors a shorter remaining budget', async () => {
    const fetcher = mockFetch()
    const timeout = vi.spyOn(AbortSignal, 'timeout')
    const plain = await handle(aiRequest())
    await handle(aiRequest(JSON.stringify({ ...aiPayload, tools: [] })))
    await handle(aiRequest(aiBody, { 'x-cabin-chat-budget-ms': '1093' }))
    await handle(aiRequest(aiBody, { 'x-cabin-chat-budget-ms': '50000' }))
    expect(timeout.mock.calls).toEqual([[25000], [30000], [1093], [30000]])
    expect(plain.headers.get('cache-control')).toBe('no-store')
    expect(await plain.json()).toEqual({ choices: [] })
    expect(String(fetcher.mock.calls[0][0])).toBe('https://gateway.example/v1/chat/completions')
    expect(fetcher.mock.calls[0][1]).toMatchObject({ method: 'POST', redirect: 'manual' })
  })

  it('shares a deadline across redirects and only sends authorization to the original gateway origin', async () => {
    const fetcher = mockFetch()
      .mockResolvedValueOnce(new Response(null, { status: 301, headers: { location: '/normalized' } }))
      .mockResolvedValueOnce(new Response(null, { status: 307, headers: { location: 'https://provider.example/completion' } }))
    expect((await handle(aiRequest())).status).toBe(200)
    expect(fetcher.mock.calls.map(([url]) => String(url))).toEqual([
      'https://gateway.example/v1/chat/completions',
      'https://gateway.example/normalized',
      'https://provider.example/completion',
    ])
    expect(fetcher.mock.calls.map(([, options]) => new Headers(options?.headers).get('authorization')))
      .toEqual(['Bearer test-only-key', 'Bearer test-only-key', null])
    const firstSignal = fetcher.mock.calls[0][1]?.signal
    for (const [, options] of fetcher.mock.calls) {
      expect(options).toMatchObject({ method: 'POST', body: aiBody })
      expect(options?.signal).toBe(firstSignal)
    }
  })

  it.each(['http://other.example/completion', 'https://user:password@other.example/completion', 'file:///private'])(
    'does not fetch an unsafe redirect destination %s', async location => {
      const fetcher = mockFetch().mockResolvedValueOnce(new Response(null, { status: 307, headers: { location } }))
      expect((await handle(aiRequest())).status).toBe(502)
      expect(fetcher).toHaveBeenCalledTimes(1)
    },
  )

  it('stops after ten redirect hops', async () => {
    const fetcher = mockFetch().mockImplementation(async () => new Response(null, { status: 308, headers: { location: '/again' } }))
    expect((await handle(aiRequest())).status).toBe(502)
    expect(fetcher).toHaveBeenCalledTimes(11)
  })
})

describe('desktop Fish TTS proxy', () => {
  it('forwards a POST to the fixed endpoint with only the allowed headers and streams the audio', async () => {
    const fetcher = mockFetch().mockResolvedValueOnce(new Response(audio, {
      headers: { 'content-type': 'audio/mpeg', 'set-cookie': 'upstream-only=value' },
    }))
    const timeout = vi.spyOn(AbortSignal, 'timeout')
    const body = '{"text":"hello","format":"mp3"}'
    const response = await handle(local('/api/fish-tts?url=https://other.example/', {
      method: 'POST',
      headers: {
        ...aiHeaders, model: 's2.1-pro-free', cookie: 'private=value', 'x-test': 'rejected',
      },
      body,
    }))
    const [url, options] = fetcher.mock.calls[0]
    expect(url).toBe('https://api.fish.audio/v1/tts')
    expect(options).toMatchObject({ method: 'POST', redirect: 'error', signal: expect.any(AbortSignal) })
    expect(timeout.mock.calls).toEqual([[30000]])
    expect(Object.fromEntries(new Headers(options?.headers))).toEqual({
      authorization: 'Bearer test-only-key', 'content-type': 'application/json; charset=utf-8', model: 's2.1-pro-free',
    })
    expect(await new Response(options?.body).text()).toBe(body)
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('audio/mpeg')
    expect(response.headers.get('set-cookie')).toBeNull()
    expect(Buffer.from(await response.arrayBuffer())).toEqual(audio)
  })

  it('rejects cross-origin or non-POST requests and does not expose upstream redirects', async () => {
    const fetcher = mockFetch().mockResolvedValueOnce(new Response(null, {
      status: 302, headers: { location: 'https://other.example/' },
    }))
    expect((await handle(local('/api/fish-tts'))).status).toBe(405)
    expect((await handle(local('/api/fish-tts', {
      method: 'POST', headers: { origin: 'https://other.example' },
    }))).status).toBe(403)
    expect(fetcher).not.toHaveBeenCalled()

    const redirect = await handle(local('/api/fish-tts', { method: 'POST', body: '{}' }))
    expect(redirect.status).toBe(502)
    expect(redirect.headers.get('location')).toBeNull()
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
})

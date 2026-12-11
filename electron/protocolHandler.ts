import { createReadStream } from 'node:fs'
import { realpath, stat } from 'node:fs/promises'
import { extname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { Readable } from 'node:stream'
import { aiProxyBodyLimit, completionTimeout, requestCompletion } from '../server/aiCompletion'

export const CABIN_ORIGIN = 'cabin://app'

const windowsDevice = /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³]|conin\$|conout\$)(?: *\.|$)/i
const mimeTypes = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.webp', 'image/webp'],
  ['.png', 'image/png'],
  ['.svg', 'image/svg+xml'],
  ['.mp3', 'audio/mpeg'],
  ['.ogg', 'audio/ogg'],
  ['.glb', 'model/gltf-binary'],
  ['.woff2', 'font/woff2'],
])

function inside(root: string, file: string): boolean {
  const name = relative(root, file)
  return name !== '..' && !name.startsWith('..' + sep) && !isAbsolute(name)
}

export function resolveStaticPath(root: string, pathname: string): string | null {
  let decoded: string
  try { decoded = decodeURIComponent(pathname) } catch { return null }
  if (!decoded.startsWith('/') || decoded.startsWith('//') || /[\u0000-\u001f\\:*?"<>|]/.test(decoded)) return null

  if (decoded.split('/').some(part => /[ .]$/.test(part) || windowsDevice.test(part))) return null
  const file = resolve(root, '.' + decoded)
  return inside(root, file) ? file : null
}

export function contentType(file: string): string {
  return mimeTypes.get(extname(file).toLowerCase()) ?? 'application/octet-stream'
}

export function parseByteRange(header: string, size: number): [number, number] | null {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(header.trim())
  if (!match || (!match[1] && !match[2])) return null
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]))
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1
  return Number.isSafeInteger(start) && start <= end ? [start, end] : null
}

async function existingPath(file: string): Promise<string | null> {
  try {
    return await realpath(file)
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (code === 'ENOENT' || code === 'ENOTDIR') return null
    throw error
  }
}

function fileResponse(request: Request, file: string, size: number): Response {
  const headers = new Headers({
    'content-type': contentType(file),
    'accept-ranges': 'bytes',
    'cache-control': 'no-cache',
    'x-content-type-options': 'nosniff',
  })
  const range = request.headers.get('range')
  const limits = range === null ? [0, size - 1] : parseByteRange(range, size)
  if (!limits) {
    headers.set('content-range', 'bytes */' + size)
    return new Response(null, { status: 416, headers })
  }

  const [start, end] = limits
  headers.set('content-length', String(end - start + 1))
  if (range !== null) headers.set('content-range', 'bytes ' + start + '-' + end + '/' + size)
  let body: ReadableStream<Uint8Array> | null = null
  if (request.method === 'GET' && size > 0) {
    const stream = createReadStream(file, { start, end, signal: request.signal })
    body = Readable.toWeb(stream, { strategy: { highWaterMark: 1 } }) as ReadableStream<Uint8Array>
  }
  return new Response(body, { status: range === null ? 200 : 206, headers })
}

async function serveStatic(request: Request, root: string, pathname: string): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response(null, { status: 405, headers: { allow: 'GET, HEAD' } })
  }
  const file = resolveStaticPath(root, pathname)
  if (!file) return new Response(null, { status: 403 })

  const namespace = relative(root, file).split(sep, 1)[0].toLowerCase()
  if (namespace === 'api') return new Response(null, { status: 404 })

  // An absent asset must not look like a successful HTML navigation.
  const candidates = [file]
  if (namespace !== 'assets' && !extname(file)) candidates.push(join(root, 'index.html'))
  try {
    const physicalRoot = await existingPath(root)
    if (!physicalRoot) return new Response(null, { status: 404 })
    for (const candidate of candidates) {
      const physicalFile = await existingPath(candidate)
      if (!physicalFile) continue
      if (!inside(physicalRoot, physicalFile)) return new Response(null, { status: 403 })
      const info = await stat(physicalFile)
      if (info.isFile()) return fileResponse(request, physicalFile, info.size)
    }
    return new Response(null, { status: 404 })
  } catch {
    return new Response(null, { status: 500 })
  }
}

function jsonResponse(payload: unknown, status = 200): Response {
  return Response.json(payload, {
    status,
    headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
  })
}

function proxyError(status: number, error: string): Response {
  return jsonResponse({ error }, status)
}

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin')
  const site = request.headers.get('sec-fetch-site')
  return (origin === null || origin === CABIN_ORIGIN)
    && (site === null || site === 'same-origin' || site === 'none')
}

async function readAiBody(request: Request): Promise<string | null> {
  if (Number(request.headers.get('content-length')) > aiProxyBodyLimit) {
    void request.body?.cancel().catch(() => {})
    return null
  }
  if (!request.body) return ''
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let length = 0
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) return Buffer.concat(chunks, length).toString('utf8')
      length += value.byteLength
      if (length > aiProxyBodyLimit) {
        void reader.cancel().catch(() => {})
        return null
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }
}

function aiTarget(base: string): URL | null {
  const authority = /^https?:\/\/([^/\\?#]+)/i.exec(base)?.[1]
  if (!authority || authority.includes('@') || /[?#\\]/.test(base) || !URL.canParse(base)) return null
  const target = new URL(base)
  target.pathname = target.pathname.replace(/\/+$/, '') + '/chat/completions'
  return target
}

async function serveAi(request: Request): Promise<Response> {
  const mediaType = request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase()
  if (request.method !== 'POST' || mediaType !== 'application/json') {
    return proxyError(405, '需要 JSON POST 请求')
  }
  const base = request.headers.get('x-ai-base-url')
  const authorization = request.headers.get('authorization')
  if (!base || !authorization?.startsWith('Bearer ')) return proxyError(400, '连接参数不完整')
  const target = aiTarget(base)
  if (!target) return proxyError(400, '地址格式有误')

  try {
    const body = await readAiBody(request)
    if (body === null) return proxyError(413, '对话太长了')
    let payload: { messages?: unknown; model?: unknown; tools?: unknown } | null
    try { payload = JSON.parse(body) } catch { return proxyError(400, '请求格式有误') }
    if (!Array.isArray(payload?.messages) || typeof payload.model !== 'string') {
      return proxyError(400, '请求格式有误')
    }
    const timeout = completionTimeout(request.headers.get('x-cabin-chat-budget-ms'), payload.tools)
    const remote = await requestCompletion(target, authorization, body, timeout, request.signal)
    if (!remote.ok) {
      await remote.body?.cancel()
      return proxyError(remote.status, '服务暂未返回回复')
    }
    return jsonResponse(await remote.json())
  } catch {
    return proxyError(502, '连接暂不可用')
  }
}

async function serveFish(request: Request): Promise<Response> {
  if (request.method !== 'POST') return proxyError(405, '需要 POST 请求')
  const headers = new Headers()
  for (const name of ['authorization', 'model', 'content-type']) {
    const value = request.headers.get(name)
    if (value !== null) headers.set(name, value)
  }

  try {
    const options = {
      method: 'POST',
      headers,
      body: request.body,
      duplex: 'half',
      redirect: 'error',
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(30000)]),
    } satisfies RequestInit & { duplex: 'half' }
    const remote = await fetch('https://api.fish.audio/v1/tts', options)
    if (!remote.ok) {
      await remote.body?.cancel()
      return proxyError(remote.status >= 400 ? remote.status : 502, '语音服务暂不可用')
    }
    const type = remote.headers.get('content-type') ?? 'application/octet-stream'
    const mediaType = type.toLowerCase()
    if (!remote.body || (!mediaType.startsWith('audio/') && mediaType !== 'application/octet-stream')) {
      await remote.body?.cancel()
      return proxyError(502, '语音服务未返回可播放的音频')
    }
    return new Response(remote.body, {
      status: remote.status,
      headers: { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
    })
  } catch {
    return proxyError(502, '语音连接暂不可用')
  }
}

export function createProtocolHandler(distRoot: string): (request: Request) => Promise<Response> {
  const root = resolve(distRoot)
  return async request => {
    const url = new URL(request.url)
    if (url.protocol !== 'cabin:' || url.host !== 'app' || url.username || url.password) {
      return proxyError(403, '请从小屋页面连接')
    }
    if (url.pathname === '/api/ai-proxy' || url.pathname === '/api/fish-tts') {
      if (!sameOrigin(request)) return proxyError(403, '请从小屋页面连接')
      return url.pathname === '/api/ai-proxy' ? serveAi(request) : serveFish(request)
    }
    return serveStatic(request, root, url.pathname)
  }
}

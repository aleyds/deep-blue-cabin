import type { IncomingMessage, ServerResponse } from 'node:http'
import { isIPv4 } from 'node:net'
import type { Plugin } from 'vite'

function fail(res: ServerResponse, status: number, message: string) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify({ error: message }))
}

function localHost(authority: string): boolean {
  let name: string
  try { name = new URL('http://' + authority).hostname } catch { return false }
  if (name === 'localhost' || name === '[::1]') return true
  if (!isIPv4(name)) return false
  const [a,b] = name.split('.').map(Number)
  return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31)
}

async function requestCompletion(target: URL, authorization: string, body: string, timeout: number) {
  const signal = AbortSignal.timeout(timeout)
  let url = target
  // Compatible gateways commonly normalize a completion's path, including via 301.
  for (let hop = 0; hop <= 10; hop++) {
    const headers = new Headers({ 'content-type': 'application/json' })
    if (url.origin === target.origin) headers.set('authorization', authorization)
    const response = await fetch(url, { method: 'POST', headers, body, signal, redirect: 'manual' })
    const location = response.headers.get('location')
    if (!location || ![301, 302, 307, 308].includes(response.status)) return response
    await response.body?.cancel()
    const next = new URL(location, url)
    if (next.username || next.password || (next.protocol !== 'https:' && !(next.protocol === 'http:' && next.origin === url.origin))) throw new Error('上游重定向地址无效')
    url = next
  }
  throw new Error('上游重定向循环')
}

async function handle(req: IncomingMessage, res: ServerResponse) {
  const host = req.headers.host ?? ''
  const origin = req.headers.origin
  if (
    !localHost(host) ||
    (origin && origin !== 'http://' + host && origin !== 'https://' + host) ||
    req.headers['sec-fetch-site'] === 'cross-site'
  ) {
    return fail(res, 403, '请从本机或同一局域网的小屋页面连接')
  }
  if (req.method !== 'POST' || !req.headers['content-type']?.startsWith('application/json')) return fail(res, 405, '需要 JSON POST 请求')
  try {
    const base = req.headers['x-ai-base-url']
    const key = req.headers.authorization
    if (typeof base !== 'string' || !key?.startsWith('Bearer ')) return fail(res, 400, '连接参数不完整')
    const target = new URL(base)
    if (!['http:', 'https:'].includes(target.protocol) || target.username || target.password || target.search || target.hash)
      return fail(res, 400, '地址格式有误')
    target.pathname = target.pathname.replace(/\/+$/, '') + '/chat/completions'
    const parts: Buffer[] = []
    let size = 0
    for await (const part of req) {
      size += Buffer.byteLength(part)
      if (size > 96 * 1024) return fail(res, 413, '对话太长了')
      parts.push(Buffer.from(part))
    }
    const body = Buffer.concat(parts).toString('utf8')
    const payload = JSON.parse(body)
    if (!Array.isArray(payload.messages) || typeof payload.model !== 'string') return fail(res, 400, '请求格式有误')
    const remaining = Number(req.headers['x-cabin-chat-budget-ms'])
    const timeout = Number.isSafeInteger(remaining) && remaining > 0 ? Math.min(30000, remaining) : Array.isArray(payload.tools) ? 30000 : 25000
    const remote = await requestCompletion(target, key, body, timeout)
    if (!remote.ok) {
      await remote.body?.cancel()
      return fail(res, remote.status, '服务暂未返回回复')
    }
    const data = await remote.json()
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    res.end(JSON.stringify(data))
  } catch {
    fail(res, 502, '连接暂不可用')
  }
}
export function aiProxy(): Plugin {
  const mount = (server: { middlewares: { use: (path: string, middleware: typeof handle) => unknown } }) => {
    server.middlewares.use('/api/ai-proxy', handle)
  }
  return { name: 'local-cabin-ai', configureServer: mount, configurePreviewServer: mount }
}

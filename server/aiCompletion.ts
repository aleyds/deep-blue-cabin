export const aiProxyBodyLimit = 96 * 1024

export function completionTimeout(budget: string | string[] | null | undefined, tools: unknown): number {
  const remaining = Number(budget)
  if (Number.isSafeInteger(remaining) && remaining > 0) return Math.min(30000, remaining)
  return Array.isArray(tools) ? 30000 : 25000
}

export async function requestCompletion(target: URL, authorization: string, body: string, timeout: number, requestSignal?: AbortSignal) {
  const deadline = AbortSignal.timeout(timeout)
  const signal = requestSignal ? AbortSignal.any([requestSignal, deadline]) : deadline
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

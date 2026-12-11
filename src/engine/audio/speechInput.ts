interface Recognition {
  lang: string
  interimResults: boolean
  continuous: boolean
  onresult: ((event: { results: SpeechRecognitionResultList }) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
  abort(): void
}

type RecognitionConstructor = new () => Recognition
type SpeechWindow = Window & {
  SpeechRecognition?: RecognitionConstructor
  webkitSpeechRecognition?: RecognitionConstructor
}

interface SpeechInputCallbacks {
  onTranscript(text: string): void
  onError?(error: string): void
  onEnd?(): void
}

export interface SpeechInputSession {
  start(): void
  stop(): void
  dispose(): void
}

function recognitionConstructor(): RecognitionConstructor | undefined {
  if (typeof window === 'undefined') return undefined
  const browser = window as SpeechWindow
  if (typeof browser.SpeechRecognition === 'function') return browser.SpeechRecognition
  if (typeof browser.webkitSpeechRecognition === 'function') return browser.webkitSpeechRecognition
}

export function isSpeechInputSupported(): boolean {
  return Boolean(recognitionConstructor())
}

export function createSpeechInputSession(callbacks: SpeechInputCallbacks): SpeechInputSession | null {
  const Recognition = recognitionConstructor()
  if (!Recognition) return null

  let recognition: Recognition
  try {
    recognition = new Recognition()
    recognition.lang = 'zh-CN'
    recognition.interimResults = true
    recognition.continuous = false
  } catch {
    return null
  }

  let state: 'idle' | 'listening' | 'stopping' | 'closed' = 'idle'
  function close() {
    state = 'closed'
    recognition.onresult = null
    recognition.onerror = null
    recognition.onend = null
  }
  function finish(error?: string) {
    if (state === 'closed') return
    close()
    if (error && error !== 'aborted') callbacks.onError?.(error)
    callbacks.onEnd?.()
  }
  recognition.onresult = ({ results }) => {
    if (state !== 'listening' && state !== 'stopping') return
    // Each event contains the complete result list. Interim text replaces earlier interim text.
    callbacks.onTranscript(Array.from(results, result => result[0]?.transcript ?? '').join('').trim())
  }
  recognition.onerror = ({ error }) => finish(error)
  recognition.onend = () => finish()

  return {
    start() {
      if (state !== 'idle') return
      state = 'listening'
      try { recognition.start() } catch { finish('start-failed') }
    },
    stop() {
      if (state !== 'listening') return
      state = 'stopping'
      try { recognition.stop() } catch { finish('stop-failed') }
    },
    dispose() {
      const active = state === 'listening' || state === 'stopping'
      close()
      if (active) {
        try { recognition.abort() } catch { /* The service may already have stopped. */ }
      }
    },
  }
}

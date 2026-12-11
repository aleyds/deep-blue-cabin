import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type * as store from '../bridge/gameStore'
import type { Line } from '../core/ai/aiClient'
import type { AccessoryId } from '../core/types'
import { voicePlayer } from '../engine/audio/voicePlayer'
import { createLive2DPortrait, preloadLive2DPortrait, type Live2DPortrait } from './story/live2d/createLive2DPortrait'
import { resolveRoomAvatarExpression } from './story/live2d/emotionDirector'
import { portraitUrl } from './story/portraitFrames'

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)')
const subscribeMotion = (callback: () => void) => {
  const media = reducedMotion()
  media.addEventListener('change', callback)
  return () => media.removeEventListener('change', callback)
}

export function LiveAvatar({
  v,
  className,
  variant = 'hud',
  activeLine,
  equippedAccessories,
  voiceOwnerPrefix = 'chat-voice:',
}: {
  v: store.Snapshot
  className?: string
  variant?: 'hud' | 'chat' | 'stage'
  activeLine?: Line | null
  equippedAccessories?: AccessoryId[]
  voiceOwnerPrefix?: string
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const engineRef = useRef<Live2DPortrait | undefined>(undefined)
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)
  const [nowMs, setNowMs] = useState(() => Date.now())

  const reduced = useSyncExternalStore(subscribeMotion, () => reducedMotion().matches)
  const voice = useSyncExternalStore(voicePlayer.subscribe, voicePlayer.getSnapshot)
  const portraitMode = v.game.prefs.portraitMode ?? 'mesh'
  const channel = portraitMode === 'layered' || reduced || failed ? 'layered' : 'mesh'

  const voicePlaying =
    Boolean(voice.owner?.startsWith(voiceOwnerPrefix)) && voice.playing && !v.story && !v.work
  const state = resolveRoomAvatarExpression({
    game: v.game,
    thinking: v.thinking,
    bubbleText: v.bubble?.text ?? null,
    activeCue: v.avatarCue,
    cueText: v.avatarCueText,
    cueStartedAt: v.avatarCueStartedAt,
    cueUntil: v.avatarCueUntil,
    voicePlaying,
    voiceText: activeLine?.text,
    voiceCue: activeLine?.live2d,
    now: nowMs,
  })

  // Periodic tick while an active multi-beat cue or voice line is progressing
  useEffect(() => {
    const active = voicePlaying || (v.avatarCue !== null && Date.now() < v.avatarCueUntil)
    if (!active) return
    const timer = window.setInterval(() => setNowMs(Date.now()), 120)
    return () => window.clearInterval(timer)
  }, [voicePlaying, v.avatarCue, v.avatarCueUntil])

  useEffect(() => {
    preloadLive2DPortrait()
  }, [])

  useEffect(() => {
    if (channel !== 'mesh') return
    const element = canvasRef.current
    if (!element) return
    let live = true
    const onFail = () => {
      if (live) setFailed(true)
    }
    const onLost = (event: Event) => {
      event.preventDefault()
      onFail()
    }
    element.addEventListener('webglcontextlost', onLost)
    try {
      engineRef.current = createLive2DPortrait(
        element,
        () => {
          if (live) setReady(true)
        },
        {
          view: variant === 'stage'
            ? { zoom: 1.24, panX: 0.0, panY: -0.10 }
            : { zoom: 1.82, panX: 0.02, panY: -0.34 },
          interactive: true,
        },
      )
      void engineRef.current.ready.catch(onFail)
    } catch {
      onFail()
    }
    return () => {
      live = false
      element.removeEventListener('webglcontextlost', onLost)
      engineRef.current?.dispose()
      engineRef.current = undefined
      setReady(false)
    }
  }, [channel, variant])

  useEffect(() => {
    engineRef.current?.setEquippedAccessories(equippedAccessories)
  }, [channel, variant, equippedAccessories])

  const paused = Boolean(v.story || v.work || v.screen !== 'room')
  useEffect(() => {
    engineRef.current?.setPaused?.(paused)
  }, [channel, variant, paused])

  useEffect(() => {
    const level = voicePlaying && voice.analysed ? voice.level : undefined
    const chars = Array.from(state.text)
    const typed = state.speaking && chars.length > 0 ? Math.max(1, Math.round(state.progress * chars.length)) : undefined
    engineRef.current?.frame(state.emotion, state.speaking, level, {
      text: state.text || undefined,
      typed,
      audioZcr: voicePlaying && voice.analysed ? voice.zcr : undefined,
      audioBrightness: voicePlaying && voice.analysed ? voice.brightness : undefined,
      cue: state.cue,
      lineProgress: state.progress,
    })
  }, [
    channel,
    variant,
    state.emotion,
    state.speaking,
    state.text,
    state.progress,
    state.cue,
    voicePlaying,
    voice.analysed,
    voice.level,
    voice.zcr,
    voice.brightness,
  ])

  return (
    <div
      className={`live-avatar live-avatar-${variant}${className ? ' ' + className : ''}`}
      data-avatar-emotion={state.emotion}
      data-avatar-label={state.label}
      data-avatar-mode={channel}
      data-avatar-ready={channel === 'mesh' ? ready : true}
      title={`大肥鱼 · ${state.label}`}
    >
      {(!ready || channel !== 'mesh') && (
        <img
          className="live-avatar-fallback"
          src={portraitUrl(state.emotion)}
          alt="大肥鱼"
          draggable={false}
        />
      )}
      {channel === 'mesh' && (
        <canvas
          key={variant}
          ref={canvasRef}
          className="live-avatar-canvas"
          data-avatar-ready={ready}
          aria-hidden="true"
        />
      )}
    </div>
  )
}

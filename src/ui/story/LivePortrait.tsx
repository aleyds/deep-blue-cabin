import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { AccessoryId, PortraitEmotion, PortraitMode } from '../../core/types'
import type { Live2DCue } from './live2d/emotionDirector'
import { createLive2DPortrait, preloadLive2DPortrait, type Live2DPortrait } from './live2d/createLive2DPortrait'
import { portraitFrames, celMouthFrame, canBlinkEmotion, loadPortrait, portraitUrl, useFaceCue, type FaceCue } from './portraitFrames'
import { audioFaceCue } from './storyVoice'

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)')
const subscribeMotion = (callback: () => void) => {
  const media = reducedMotion()
  media.addEventListener('change', callback)
  return () => media.removeEventListener('change', callback)
}

function LayeredSpriteFallback({ emotion, cue }: { emotion: PortraitEmotion; cue: FaceCue }) {
  const [decoded, setDecoded] = useState<PortraitEmotion | null>(null)
  useEffect(() => {
    let live = true
    void Promise.all(['normal', 'talk', 'happy', 'surprised', 'blink', emotion].map(f => loadPortrait(f as typeof portraitFrames[number]))).then(() => {
      if (live) setDecoded(emotion)
    }).catch(() => {})
    return () => { live = false }
  }, [emotion])

  const state: 0 | 1 | 2 = cue === 'peak-mouth' ? 2 : cue === 'open-mouth' ? 1 : 0
  const mouthFrame = celMouthFrame(emotion, state)
  const showMouthOverride = mouthFrame !== emotion
  const mouthMask = 'radial-gradient(ellipse 6.4% 4.6% at 49.6% 47.9%, #000 66%, transparent 100%)'
  const eyeMask = 'radial-gradient(ellipse 10.2% 9.0% at 39.0% 39.8%, #000 72%, transparent 100%), radial-gradient(ellipse 10.2% 9.0% at 60.2% 38.4%, #000 72%, transparent 100%)'

  return <div className="story-art-layered">
    <div className={'story-art-emotion emotion-' + emotion}><div className="story-art-breath">
      <img src={portraitUrl(emotion)} alt="" draggable={false}/>
      {decoded === emotion && <>
        {showMouthOverride && <img className="layered-face" src={portraitUrl(mouthFrame)} style={{ maskImage: mouthMask, WebkitMaskImage: mouthMask, opacity: 1, transition: 'none' }} alt="" draggable={false}/>}
        {canBlinkEmotion(emotion) && cue === 'blink' && <img className="layered-eyes" src={portraitUrl('blink')} style={{ maskImage: eyeMask, WebkitMaskImage: eyeMask, opacity: 1, transition: 'none' }} alt="" draggable={false}/>}
      </>}
    </div></div>
  </div>
}

function LivePortraitMesh({ emotion, speaking, audioLevel, text, typed, audioZcr, audioBrightness, cue, lineProgress, equippedAccessories, onFail }: {
  emotion: PortraitEmotion; speaking: boolean; audioLevel?:number; text?: string; typed?: number; audioZcr?: number; audioBrightness?: number; cue?: Live2DCue; lineProgress?: number; equippedAccessories?: AccessoryId[]; onFail: () => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null), engine = useRef<Live2DPortrait | undefined>(undefined)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    let live = true
    const element = canvas.current!
    const lost = (event: Event) => { event.preventDefault(); if (live) onFail() }
    element.addEventListener('webglcontextlost', lost)
    try {
      engine.current = createLive2DPortrait(element, () => { if (live) setReady(true) })
      void engine.current.ready.catch(() => { if (live) onFail() })
    } catch { onFail() }
    return () => {
      live = false
      element.removeEventListener('webglcontextlost', lost)
      engine.current?.dispose(); engine.current = undefined
    }
  }, [onFail])
  useEffect(() => {
    engine.current?.setEquippedAccessories(equippedAccessories)
  }, [equippedAccessories])
  useEffect(() => {
    engine.current?.frame(emotion, speaking, audioLevel, { text, typed, audioZcr, audioBrightness, cue, lineProgress })
  }, [emotion, speaking, audioLevel, text, typed, audioZcr, audioBrightness, cue, lineProgress])
  return <>
    {!ready && <img className="story-art-start" src={portraitUrl(emotion)} alt=""/>}
    <canvas ref={canvas} className="story-art-mesh" data-ready={ready} aria-hidden="true"/>
  </>
}

export function LivePortrait({ emotion, speaking:textSpeaking, mode = 'mesh', audioLevel, audioPlaying, audioAnalysed, text, typed, audioZcr, audioBrightness, cue, lineProgress, equippedAccessories }: {
  emotion:PortraitEmotion; speaking:boolean; mode?:PortraitMode; audioLevel?:number; audioPlaying?:boolean; audioAnalysed?:boolean; text?:string; typed?:number; audioZcr?:number; audioBrightness?:number; cue?:Live2DCue; lineProgress?:number; equippedAccessories?:AccessoryId[]
}) {
  const [failed, setFailed] = useState(false)
  const fallback = useRef(() => setFailed(true)).current
  const reduced = useSyncExternalStore(subscribeMotion, () => reducedMotion().matches)
  const channel = mode === 'layered' || reduced || failed ? 'layered' : 'mesh'
  const speaking=audioPlaying ?? textSpeaking
  const fallbackCue=useFaceCue(emotion,speaking)
  const voiceLevel=audioPlaying===true && audioAnalysed ? audioLevel : undefined
  const faceCue=audioFaceCue(voiceLevel,speaking,fallbackCue)
  useEffect(() => {
    preloadLive2DPortrait()
    for (const name of portraitFrames) void loadPortrait(name).catch(() => {})
  }, [])
  return <div className="story-portrait" role="img" aria-label="大肥鱼" data-portrait={channel} data-emotion={emotion} data-cue={faceCue} data-speaking={speaking}>
    {channel === 'mesh' ? <LivePortraitMesh emotion={emotion} speaking={speaking} audioLevel={voiceLevel} text={text} typed={typed} audioZcr={audioZcr} audioBrightness={audioBrightness} cue={cue} lineProgress={lineProgress} equippedAccessories={equippedAccessories} onFail={fallback}/> : <LayeredSpriteFallback emotion={emotion} cue={faceCue}/>}
  </div>
}

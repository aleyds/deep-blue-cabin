import { UiSprite } from '../UiSprite'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { BookOpen, ChevronRight, Eye, FastForward, History, Pause, Play, Save, FolderOpen, Sparkle, Volume2, Waves, X } from 'lucide-react'
import type { AccessoryId, PortraitMode, StoryId } from '../../core/types'
import { cgUrl, storyChapters } from '../../data/storyChapters'
import { soundManager } from '../../engine/audio/soundManager'
import { voicePlayer } from '../../engine/audio/voicePlayer'
import { storyVoiceUrl } from '../../engine/audio/voiceCatalog'
import { LivePortrait } from './LivePortrait'
import { inferTextLive2DCue } from './live2d/emotionDirector'
import { storyAutoDelay, type StoryVoiceStatus } from './storyVoice'
import './story.css'

import type { StoryCursor } from '../../core/memorySlots'

export interface StoryStageProps {
  progress?: StoryCursor
  memoryOpen?: boolean
  canSave?: boolean
  revision?: number
  onMemory?(mode: 'save' | 'load'): void
  onProgress?(cursor: StoryCursor, choosing: boolean): void
  id: StoryId
  portraitMode: PortraitMode
  equippedAccessories?: AccessoryId[]
  freshCg: boolean
  onReveal(): void
  onBeginExit?(): void
  onFinish(choice: 0 | 1 | null): void
}

const punctuation = /[，。！？、；：…～,.!?]/u
let voiceSequence=0
export function StoryStage(props: StoryStageProps) {
  return <ChapterStage key={props.id+':'+(props.revision ?? 0)} {...props}/>
}

function ChapterStage({ id, portraitMode, equippedAccessories, freshCg, onReveal, onBeginExit, onFinish, progress, memoryOpen, canSave, onMemory, onProgress }: StoryStageProps) {
  const chapter = storyChapters[id]
  const [index, setIndex] = useState(progress?.index ?? 0), [typed, setTyped] = useState(progress?.typed ?? 0)
  const [answer, setAnswer] = useState<0 | 1 | null>(progress?.answer ?? null)
  const [auto, setAuto] = useState(false), [overlay, setOverlay] = useState<'hidden' | 'log' | null>(null)
  const [entering, setEntering] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [closing, setClosing] = useState(false)
  const exitTimer = useRef(0)
  const dialog = useRef<HTMLDialogElement>(null), nextButton = useRef<HTMLButtonElement>(null)
  const answers = useRef<HTMLDivElement>(null), log = useRef<HTMLOListElement>(null)
  const revealed = useRef(false), finished = useRef(false), newMemory = useRef(freshCg)
  const [voiceOwner]=useState(()=>'story:'+id+':'+(++voiceSequence))
  const voiceRevision=useRef(0),pausedRef=useRef(false)
  const [delivery,setDelivery]=useState<{src:string;reason:StoryVoiceStatus | null;endedAt:number} | null>(null)
  const voice=useSyncExternalStore(voicePlayer.subscribe,voicePlayer.getSnapshot)
  const title = chapter.label + ' · ' + chapter.title
  const branch = chapter.opening.length
  const lines = answer === null ? chapter.opening : [...chapter.opening, chapter.answers[answer].reply, ...chapter.ending]
  const line = lines[index]
  const complete = typed >= line.text.length
  const choosing = answer === null && index === branch - 1 && complete
  const cg = lines.slice(0, index + 1).some(node => node.cgReveal)
  const paused = overlay !== null || closing || !!memoryOpen
  pausedRef.current=paused
  const speaking = !complete && !paused && !punctuation.test(line.text.charAt(typed - 1))
  const lineCue = useMemo(() => inferTextLive2DCue(line.text, line.emotion), [line.text, line.emotion])
  const lineProgress = line.text.length > 0 ? typed / line.text.length : 0
  const voiceSrc=storyVoiceUrl(id,index,answer)
  const matchesVoice=voice.owner===voiceOwner && voice.src===voiceSrc
  const voiceStatus:StoryVoiceStatus=matchesVoice ? voice.status : delivery?.src===voiceSrc && delivery.reason ? delivery.reason : 'idle'
  const voiceEndedAt=matchesVoice ? voice.endedAt : delivery?.src===voiceSrc ? delivery.endedAt : 0
  const playing=matchesVoice && voice.playing && !paused
  const voiceAvailable=voiceStatus==='loading' || voiceStatus==='playing' || voiceStatus==='ended'
  const voiceLevel=matchesVoice ? voice.level : 0
  const playCurrentVoice=useCallback(() => {
    if(finished.current || pausedRef.current)return
    const revision=++voiceRevision.current
    setDelivery({src:voiceSrc,reason:null,endedAt:0})
    void voicePlayer.play(voiceSrc,voiceOwner).then(reason => {
      if(revision===voiceRevision.current && !finished.current)setDelivery({src:voiceSrc,reason,endedAt:reason==='ended'?Date.now():0})
    })
  },[voiceSrc,voiceOwner])
  useEffect(() => {
    playCurrentVoice()
    return () => {voiceRevision.current++;voicePlayer.stop(voiceOwner)}
  },[playCurrentVoice,voiceOwner])
  useEffect(() => {
    if(paused){voiceRevision.current++;voicePlayer.stop(voiceOwner)}
  },[paused,voiceOwner])
  useLayoutEffect(() => { onProgress?.({id,index,typed,answer},choosing) }, [id,index,typed,answer,choosing,onProgress])
  const reveal = useCallback(() => {
    if (revealed.current) return
    revealed.current = true; onReveal()
  }, [onReveal])
  const finish = useCallback(() => {
    if (finished.current) return
    finished.current = true
    voiceRevision.current++;voicePlayer.stop(voiceOwner)
    const settle = () => { reveal(); onFinish(answer) }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { settle(); return }
    setEntering(false); setClosing(true); onBeginExit?.()
    exitTimer.current = window.setTimeout(settle, 260)
  }, [answer, onBeginExit, onFinish, reveal,voiceOwner])

  useLayoutEffect(() => {
    const element = dialog.current!, trigger = document.activeElement as HTMLElement | null
    element.showModal(); nextButton.current?.focus({ preventScroll: true })
    const image = new Image(); image.src = cgUrl(chapter.cg)
    const entryTimer = window.setTimeout(() => setEntering(false), 580)
    return () => {
      window.clearTimeout(entryTimer); window.clearTimeout(exitTimer.current)
      element.close()
      requestAnimationFrame(() => {
        if (trigger?.isConnected && !trigger.closest('[inert]') && !document.querySelector('dialog[open]')) trigger.focus({ preventScroll: true })
      })
    }
  }, [chapter])
  useEffect(() => {
    if (complete || paused) return
    const delay = punctuation.test(line.text.charAt(typed - 1)) ? 180 : 35
    const timer = window.setTimeout(() => setTyped(n => Math.min(n + 1, line.text.length)), delay)
    return () => window.clearTimeout(timer)
  }, [complete, paused, line, typed])
  useEffect(() => {
    if (cg && !revealed.current) { reveal(); soundManager.play('enter') }
  }, [cg, reveal])
  useEffect(() => {
    if (choosing && !paused) answers.current?.querySelector('button')?.focus({ preventScroll: true })
    if (overlay === 'log') {
      log.current?.scrollTo({ top: log.current.scrollHeight })
      dialog.current?.querySelector<HTMLElement>('.story-log-close')?.focus({ preventScroll: true })
    }
    if (overlay === 'hidden') dialog.current?.querySelector<HTMLElement>('.story-restore')?.focus({ preventScroll: true })
  }, [choosing, paused, overlay])
  function resumeDialogue() {
    setOverlay(null)
    requestAnimationFrame(() => {
      if (choosing) answers.current?.querySelector('button')?.focus()
      else nextButton.current?.focus({ preventScroll: true })
    })
  }
  const next = useCallback(() => {
    if (paused || finished.current) return
    if (!complete) { setTyped(line.text.length); return }
    if (choosing) return
    if (index === lines.length - 1) { finish(); return }
    voiceRevision.current++;voicePlayer.stop(voiceOwner)
    setTyped(0); setIndex(current => current + 1)
  }, [paused, complete, choosing, index, lines.length, line, finish,voiceOwner])
  useEffect(() => {
    const delay=storyAutoDelay({auto,paused,choosing,complete,length:line.text.length,voiceStatus,endedAt:voiceEndedAt,now:Date.now()})
    if(delay===null)return
    const timer = window.setTimeout(next,delay)
    return () => window.clearTimeout(timer)
  }, [auto, paused, choosing, complete, line, next,voiceStatus,voiceEndedAt])
  useEffect(() => {
    function key(event: KeyboardEvent) {
      if (event.key === 'Escape' && !memoryOpen && dialog.current?.contains(event.target as Node)) {
        event.preventDefault(); event.stopImmediatePropagation(); finish()
      }
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [finish,memoryOpen])
  function choose(option: 0 | 1) {
    if (!choosing) return
    soundManager.play('click')
    voiceRevision.current++;voicePlayer.stop(voiceOwner)
    setAnswer(option); setTyped(0); setIndex(branch)
    requestAnimationFrame(() => nextButton.current?.focus({ preventScroll: true }))
  }
  const hidden = overlay === 'hidden'
  return <dialog ref={dialog} className={'story-stage' + (cg ? ' story-climax' : '') + (entering ? ' is-entering' : '') + (closing ? ' is-closing' : '')}
    aria-label={title} data-story={id} data-step={index} data-phase={cg ? 'cg' : 'dialogue'} data-complete={complete}
    data-voice-status={voiceStatus} data-voice-src={voiceSrc} data-voice-level={voiceLevel.toFixed(3)}
    onClickCapture={closing ? event => { event.preventDefault(); event.stopPropagation() } : undefined}
    onKeyDown={event => event.stopPropagation()} onCancel={event => { event.preventDefault(); finish() }}>
    <div className="story-veil" aria-hidden="true">
      {entering && <div className="story-light-pass"><i/><i/><i/><i/><i/><i/><i/></div>}
    </div>
    {cg && <><div className="story-cg-ambient" style={{ backgroundImage: 'url("' + cgUrl(chapter.cg) + '")' }}/><img className="story-cg" src={cgUrl(chapter.cg)} alt={chapter.title}/></>}
    <div className={'story-actor' + (cg ? ' story-actor-out' : '')} aria-hidden={cg}>
      <LivePortrait emotion={line.emotion} speaking={speaking && !cg} mode={portraitMode} equippedAccessories={equippedAccessories}
        text={line.text} typed={typed} cue={lineCue} lineProgress={lineProgress}
        audioPlaying={voiceAvailable ? playing && !cg : undefined}
        audioLevel={playing && voice.analysed ? voiceLevel : undefined}
        audioZcr={playing && voice.analysed ? voice.zcr : undefined}
        audioBrightness={playing && voice.analysed ? voice.brightness : undefined}
        audioAnalysed={playing && voice.analysed}/>
    </div>
    {hidden
      ? <button className="story-restore" aria-label="恢复剧情界面" onClick={resumeDialogue}/>
      : <>
        <button type="button" tabIndex={-1} className="story-field" aria-label="推进剧情" disabled={paused || choosing} onClick={next}/>
        <div className="story-commands" inert={overlay === 'log'}>
          <button type="button" onClick={() => setAuto(!auto)} aria-pressed={auto} title="自动播放">{auto ? <Pause/> : <Play/>}<span>自动</span></button>
          <button type="button" className="story-voice-button" aria-label="重听本句语音" title="重听本句语音"
            disabled={closing || !!memoryOpen} data-playing={playing} onClick={playCurrentVoice}><Volume2/>
            {playing && <span className="story-voice-wave" aria-hidden="true"><i/><i/><i/></span>}
          </button>
          {canSave && <><button type="button" onClick={()=>onMemory?.('save')} title="保存当前对话"><Save/><span>存档</span></button>
          <button type="button" onClick={()=>onMemory?.('load')} title="读取记忆"><FolderOpen/><span>读档</span></button></>}
          <button type="button" onClick={() => setOverlay('log')} title="回顾本章对话"><History/><span>回顾</span></button>
          <button type="button" onClick={() => setOverlay('hidden')} title="隐藏剧情界面"><Eye/><span>赏图</span></button>
          <button type="button" onClick={finish} title="跳过本章"><FastForward/><span>跳过本章</span></button>
        </div>
        {cg && newMemory.current && !paused && <div className="story-collected" role="status"><Sparkle size={16}/>新回忆已收录至主菜单画廊</div>}
        {choosing && !paused && <div className="story-choices" role="group" aria-label="选择回答" ref={answers}>
          {chapter.answers.map((option, i) => <button key={option.text} onClick={() => choose(i as 0 | 1)}>
            <span aria-hidden="true">{i === 0 ? 'A' : 'B'}</span>{option.text}<ChevronRight size={16}/></button>)}
        </div>}
        <section className="story-dialogue" inert={paused} aria-label="剧情对话">
          <div className="story-name"><UiSprite kind="bow"/><strong>大肥鱼</strong><span>· DeepSeek</span></div>
          <div className="story-chapter"><BookOpen size={14}/>{title}</div>
          <p className="story-line" aria-label={line.text} onClick={next}><span aria-hidden="true">{line.text.slice(0, typed)}</span></p>
          <button type="button" ref={nextButton} className="story-next" onClick={next} disabled={choosing}
            aria-label={!complete ? '显示完整台词' : index === lines.length - 1 && answer !== null ? '结束剧情' : '下一句'}>
            <>{complete ? <UiSprite kind="whale"/> : <ChevronRight size={19}/>}</>
          </button>
        </section>
      </>}
    {overlay === 'log' && <section className="story-log" role="region" aria-label="本章回顾">
      <div className="story-log-head"><h2><UiSprite kind="bow"/>本章回顾</h2><button className="story-log-close" aria-label="返回对话" onClick={resumeDialogue}><X size={19}/></button></div>
      <ol ref={log}>{lines.slice(0, index + 1).flatMap((entry, i) => {
        const item = <li key={i}><strong>大肥鱼</strong><p>{i === index ? entry.text.slice(0, typed) : entry.text}</p></li>
        return i === branch && answer !== null ? [<li key="you" className="story-log-you"><strong>你</strong><p>{chapter.answers[answer].text}</p></li>, item] : [item]
      })}</ol>
    </section>}
  </dialog>
}

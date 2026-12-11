import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type RefObject } from 'react'
import { FastForward, Sparkles, Volume2 } from 'lucide-react'
import * as store from '../../bridge/gameStore'
import { jobCatalog } from '../../data/jobCatalog'
import { foodCatalog } from '../../data/foodCatalog'
import { bondThresholds } from '../../core/bondSystem'
import { soundManager } from '../../engine/audio/soundManager'
import { voicePlayer } from '../../engine/audio/voicePlayer'
import { jobVoiceUrl } from '../../engine/audio/voiceCatalog'
import { WorkStageCanvas } from './WorkStageCanvas'
import { hitWorkRhythm, workRhythmBeats, workRhythmMinimumHits } from './workRhythm'
import { UiSprite } from '../UiSprite'
import { emitUiJuice } from '../effects/uiJuice'
import './work-stage.css'

const duration = 4600
type Work = NonNullable<store.Snapshot['work']>

export function WorkStageModal({ v }: { v: store.Snapshot }) {
  return v.work ? <WorkScene key={v.work.id} work={v.work} xp={v.game.bonding.xp}/> : null
}

function useRewardCount(result: Work['result'], xp: number) {
  const [count, setCount] = useState({ coins: 0, xp: 0 })
  useEffect(() => {
    if (!result) return
    const start = performance.now(), before = xp-result.xp
    let raf = 0
    const tick = (now: number) => {
      const t = Math.min(1, (now-start)/740), eased = 1-Math.pow(1-t, 3)
      setCount({ coins: Math.round(result.coins*eased), xp: before+result.xp*eased })
      if (t<1) raf=requestAnimationFrame(tick)
    }
    raf=requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [result, xp])
  return count
}

function WhaleSeal({ great, receipt }: { great: boolean; receipt: RefObject<HTMLElement | null> }) {
  const seal=useRef<HTMLDivElement>(null), fired=useRef(false)
  const [stamping,setStamping]=useState(false)
  useEffect(() => {
    if(fired.current)return
    const start=window.setTimeout(() => setStamping(true),160)
    const impact=window.setTimeout(() => {
      if(fired.current || !receipt.current?.isConnected)return
      const image=seal.current?.querySelector('img')
      if(!image)return
      fired.current=true
      const box=image.getBoundingClientRect()
      emitUiJuice({type:'stamp',x:box.left+box.width/2,y:box.top+box.height/2,great,receipt:receipt.current})
    },370)
    return () => {window.clearTimeout(start);window.clearTimeout(impact)}
  },[great,receipt])
  return <div ref={seal} className={'work-whale-seal'+(great ? ' great' : '')+(stamping ? ' is-stamping' : '')}
    aria-label={great ? '超完美达成！' : '委托达成'} data-stamp-state={stamping ? 'stamping' : 'waiting'}>
    <UiSprite kind={great ? 'greatSeal' : 'seal'}/>
    <strong>{great ? '超完美达成！' : '委托达成'}</strong>
  </div>
}

function WorkScene({ work, xp }: { work: Work; xp: number }) {
  const dialog = useRef<HTMLDialogElement>(null), skip = useRef<HTMLButtonElement>(null), collect = useRef<HTMLButtonElement>(null)
  const receipt=useRef<HTMLElement>(null), collected=useRef(false)
  const [progress, setProgress] = useState(0)
  const firstBeat = useRef<HTMLButtonElement>(null)
  const rhythmStart = useRef<number | null>(null)
  const rhythmHits = useRef<readonly number[]>([])
  const [hits, setHits] = useState<readonly number[]>([])
  const activeBeat = hitWorkRhythm(progress, hits)
  const complete = useCallback(() => store.completeWork(rhythmHits.current.length >= workRhythmMinimumHits), [])
  const job = jobCatalog[work.id], result = work.result
  const voice=useSyncExternalStore(voicePlayer.subscribe,voicePlayer.getSnapshot),voiceOwner='work:'+work.id
  const caption = progress<.45 ? 0 : progress<.85 ? 1 : 2
  const count = useRewardCount(result, xp)
  useEffect(()=>{
    if(!result)return
    const timer=window.setTimeout(()=>{void voicePlayer.play(jobVoiceUrl(work.id),voiceOwner)},590)
    return ()=>{window.clearTimeout(timer);voicePlayer.stop(voiceOwner)}
  },[result,work.id,voiceOwner])
  useLayoutEffect(() => {
    const element=dialog.current!, previous=document.activeElement as HTMLElement | null
    element.showModal(); firstBeat.current?.focus({preventScroll:true}); soundManager.play('panel')
    return () => { element.close(); if(previous?.isConnected)requestAnimationFrame(() => previous.focus({preventScroll:true})) }
  }, [])
  useEffect(() => {
    if(result){setProgress(1); collect.current?.focus({preventScroll:true}); return}
    const start=performance.now()
    rhythmStart.current = start
    let raf=0
    const tick=(now:number) => {
      const t=Math.min(1,(now-start)/duration)
      setProgress(t)
      if(t>=1)complete()
      else raf=requestAnimationFrame(tick)
    }
    raf=requestAnimationFrame(tick)
    return () => {
      rhythmStart.current = null
      cancelAnimationFrame(raf)
    }
  }, [result, complete])
  useEffect(() => { if(caption>0&&!result)soundManager.play('click') }, [caption, Boolean(result)])
  function tapRhythm(expectedBeat?: number) {
    const start = rhythmStart.current
    if (start === null || result) return
    const beat = hitWorkRhythm((performance.now() - start) / duration, rhythmHits.current)
    if (beat < 0 || (expectedBeat !== undefined && beat !== expectedBeat)) return
    rhythmHits.current = [...rhythmHits.current, beat]
    setHits(rhythmHits.current)
    soundManager.play('chime')
  }
  function collectReward(origin?: {x:number;y:number}) {
    if(!result || collected.current)return
    collected.current=true
    const box=collect.current?.getBoundingClientRect()
    const point=origin ?? {x:box ? box.left+box.width/2 : innerWidth/2,y:box ? box.top+box.height/2 : innerHeight/2}
    emitUiJuice({type:'coinBurst',...point,count:8,amount:result.coins})
    voicePlayer.stop(voiceOwner)
    store.closeWork()
  }
  const greatVisible=work.greatSuccess && (progress>=.6 || !!result)
  const beforeLevel=result?.levelBefore ?? 1, nextThreshold=bondThresholds[beforeLevel] ?? 250
  const previousThreshold=bondThresholds[beforeLevel-1] ?? 0
  return <dialog ref={dialog} className={'work-stage tone-'+work.id+(result ? ' is-settled' : '')+(greatVisible ? ' is-great' : '')}
    aria-label={job.name+' · 海风小剧场'} data-job={work.id} data-phase={result ? 'settlement' : 'vignette'}
    onCancel={event=>event.preventDefault()} onKeyDown={event=>{
      event.stopPropagation()
      const space = event.key === ' ' || event.code === 'Space'
      if (!result && space && event.target !== skip.current) {
        event.preventDefault()
        if (!event.repeat) tapRhythm()
      }
      if (result && (event.key === 'Enter' || space) && !(event.target as Element).closest('.work-voice-replay')) {
        event.preventDefault()
        if (!event.repeat) collectReward()
      }
    }}>
    <section className="work-theatre">
      <div className="work-stage-ambient" aria-hidden="true" style={{backgroundImage:'url("'+(result ? job.artB : job.art)+'")'}}/>
      <div className="work-picture">
        <WorkStageCanvas frameA={job.art} frameB={job.artB} settled={!!result}/>
      </div>
      <div className="work-stage-shade" aria-hidden="true"/>
      <div className="work-particles" aria-hidden="true">
        {Array.from({length:8},(_,i)=><i key={i} className="work-bokeh" style={{'--particle-x':(7+i*12)+'%', '--particle-delay':(-i*.63)+'s','--particle-duration':(4.1+i%4*.6)+'s','--particle-size':(14+i%3*13)+'px'} as CSSProperties}/>)}
        {Array.from({length:6},(_,i)=><svg key={i} className="work-light-star" viewBox="0 0 40 40" style={{'--particle-x':(12+i*15)+'%','--particle-delay':(-i*.57)+'s','--particle-duration':(3.7+i%3*.6)+'s'} as CSSProperties}><path d="M20 2C21.5 16.5 23.5 18.5 38 20C23.5 21.5 21.5 23.5 20 38C18.5 23.5 16.5 21.5 2 20C16.5 18.5 18.5 16.5 20 2Z"/></svg>)}
      </div>
      <header className="work-stage-head"><h2><UiSprite kind="bow"/>{job.name}</h2>
        {!result&&<button ref={skip} type="button" className="work-skip" onClick={complete}><FastForward size={16}/>快进结算</button>}
      </header>
      {greatVisible&&<div className="work-great-badge" role="status"><Sparkles size={18}/>灵感大爆发 · 报酬 +25%</div>}
      {!result&&<div className="work-live-caption">
        <p role="status">{job.captions[caption]}</p>
        <div className="work-rhythm" role="group" aria-labelledby="work-rhythm-hint" aria-keyshortcuts="Space">
          <span id="work-rhythm-hint">轻点星光 / 按空格合拍可提升大成功</span>
          <div className="work-rhythm-track">
            {workRhythmBeats.map((beat, index) => {
              const hit = hits.includes(index)
              return <button key={beat} ref={index === 0 ? firstBeat : undefined} type="button" className="work-rhythm-beat"
                aria-label={`第 ${index + 1} 个节拍${hit ? '，已合拍' : ''}`} data-active={activeBeat === index} data-hit={hit}
                style={{left: `${beat * 100}%`}} onClick={() => tapRhythm(index)}>
                <Sparkles size={16} aria-hidden="true"/>
                {hit && <span className="work-rhythm-feedback" aria-hidden="true">+1</span>}
              </button>
            })}
          </div>
          <span className="sr-only" role="status">{hits.length > 0 ? `已合拍 ${hits.length} 次` : ''}</span>
        </div>
        <progress aria-label="小剧场进度" max={1} value={progress}/><span>{Math.round(progress*100)}%</span>
      </div>}
      {result&&<section ref={receipt} className="work-receipt" aria-label="海风委托结算单">
        <div className="work-receipt-title"><UiSprite kind="bow"/><div><h3>海风委托手账笺</h3><span>{job.name} · 今日出勤记录</span></div></div>
        <WhaleSeal great={work.greatSuccess} receipt={receipt}/>
        <div className="work-reward"><UiSprite kind="coin"/><span>金币报酬</span><output>+{count.coins}</output></div>
        <div className="work-xp"><span><UiSprite kind="heart"/>羁绊经验 +{result.xp}</span><span>Lv.{result.levelAfter}</span>
          <progress aria-label="结算羁绊经验" max={Math.max(1,nextThreshold-previousThreshold)} value={Math.max(0,count.xp-previousThreshold)}/><i className="work-xp-star" aria-hidden="true" style={{left:Math.min(100,Math.max(0,(count.xp-previousThreshold)/Math.max(1,nextThreshold-previousThreshold)*100))+'%'}}/>
        </div>
        {result.levelAfter>result.levelBefore&&<p className="work-level-up" role="status">🎉 羁绊升至 Lv.{result.levelAfter}！</p>}
        {result.snack&&<p className="work-snack-reward">🍰 获赠：{foodCatalog[result.snack].name} ×1</p>}
        <p className="work-completion-line">「{job.line}」<button type="button" className="work-voice-replay" aria-label="重听兼职结算语音" aria-pressed={voice.owner===voiceOwner&&voice.playing} onClick={()=>{void voicePlayer.play(jobVoiceUrl(work.id),voiceOwner)}}><Volume2 size={18}/></button></p>
        <button ref={collect} type="button" className="work-collect" onClick={event=>collectReward(event.detail>0 ? {x:event.clientX,y:event.clientY} : undefined)}>收下报酬<UiSprite kind="heart"/></button>
      </section>}
    </section>
  </dialog>
}

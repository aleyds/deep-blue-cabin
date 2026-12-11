import {useCallback,useEffect,useRef,useState,useSyncExternalStore} from 'react'
import * as store from '../bridge/gameStore'
import type {SlotId} from '../core/memorySlots'
import {phaseOf} from '../core/timeSystem'
import {soundManager} from '../engine/audio/soundManager'
import {voicePlayer} from '../engine/audio/voicePlayer'
import {mountScene} from '../engine/sceneManager'
import {BuildRibbon} from './build/BuildRibbon'
import {RoomHud, RoomDrawer} from './RoomHud'
import {playTitleEntrance,TitleScreen} from './title/TitleScreen'
import {SaveLoadModal} from './title/SaveLoadModal'
import {WorkStageModal} from './work/WorkStageModal'
import {StoryStage} from './story/StoryStage'
import {bondLevel} from '../core/bondSystem'
import {UiJuiceLayer} from './effects/UiJuiceLayer'
import {emitUiJuice,getJuiceTapOrigin} from './effects/uiJuice'
import type {ReleaseNotesEntryProps} from './ReleaseNotesModal'

type Engine=Awaited<ReturnType<typeof mountScene>>
type Entry={id:SlotId;kind:'load'|'create'}

export function Cabin(releaseNotes:ReleaseNotesEntryProps){
  const v=useSyncExternalStore(store.subscribe,store.read)
  const host=useRef<HTMLDivElement>(null)
  const engine=useRef<Engine|null>(null)
  const pending=useRef<Entry|null>(null)
  const titleFrame=useRef<store.Snapshot|null>(null)
  const transitionTimer=useRef(0)
  const previousPanel=useRef<store.Panel>(null)
  const juicePrevious=useRef<store.Snapshot|null>(null)
  const voicedFeed=useRef(0)
  const [leaving,setLeaving]=useState(false)
  const [error,setError]=useState('')
  const [attempt,setAttempt]=useState(0)
  const phase=phaseOf(v.game)
  const room=v.screen==='room'
  const sceneActive=room || Boolean(v.story)
  useEffect(()=>{
    const event=v.presentationEvent
    if(room&&!v.story&&!v.work&&event?.kind==='feed'&&event.id!==voicedFeed.current){
      voicedFeed.current=event.id
      void voicePlayer.play('/assets/voice/bark_eat_0.mp3','room-interaction')
    }
  },[v.presentationEvent,room,v.story,v.work])
  useEffect(()=>()=>voicePlayer.stop('room-interaction'),[v.screen,v.roomRevision,v.story?.id,v.work?.id,v.memoryMode])
  useEffect(()=>{
    const before=juicePrevious.current
    juicePrevious.current=v
    if(!before||before.roomRevision!==v.roomRevision||before.screen!=='room'||!room)return
    const event=v.presentationEvent
    if(event?.kind==='focusComplete'&&event.id!==before.presentationEvent?.id){
      emitUiJuice({type:'coinBurst',x:innerWidth*.5,y:innerHeight*.45,count:6,amount:Math.max(0,v.game.coins-before.game.coins)})
    }
    if(bondLevel(v.game.bonding.xp)>bondLevel(before.game.bonding.xp)){
      emitUiJuice({type:'bondLevelUp',x:innerWidth*.5,y:innerHeight*.22})
    }
    const origin=getJuiceTapOrigin()
    const stockIncreased=Object.values(v.game.foods).reduce((sum,n)=>sum+n,0)>Object.values(before.game.foods).reduce((sum,n)=>sum+n,0)
      || Object.values(v.game.inventory).reduce((sum,n)=>sum+(n??0),0)>Object.values(before.game.inventory).reduce((sum,n)=>sum+(n??0),0)
    if(v.game.coins<before.game.coins||(origin.price&&stockIncreased&&v.game.coins!==before.game.coins)){
      emitUiJuice({type:'purchase',x:origin.x,y:origin.y,amount:origin.price??before.game.coins-v.game.coins})
    }
  },[v.game,v.roomRevision,v.screen,v.presentationEvent,room])
  useEffect(()=>{
    const active=v.activeSlot
    if(active){
      const slot=store.read().slots[active-1]
      if(slot)soundManager.adoptLegacyMute(slot.state.prefs.sound)
    }
  },[v.activeSlot])

  const enter=useCallback((entry:Entry)=>{
    if(!engine.current){pending.current=entry;return}
    if(transitionTimer.current)return
    const before=store.read()
    const ok=entry.kind==='create'?store.createSlot(entry.id):store.loadSlot(entry.id)
    if(!ok)return
    if(before.screen==='room')store.closePanel()
    engine.current.setActive(true)
    engine.current.enterRoom()
    void playTitleEntrance()
    if(before.screen==='title'){
      titleFrame.current=before
      setLeaving(true)
      const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches
      transitionTimer.current=window.setTimeout(()=>{
        transitionTimer.current=0
        titleFrame.current=null
        setLeaving(false)
        host.current?.querySelector('canvas')?.focus({preventScroll:true})
      },reduced?80:700)
    }
  },[])

  useEffect(()=>{
    const detach=soundManager.attach()
    store.setInteractionSound(kind=>{
      soundManager.play(kind)
      if(kind!=='pet')return
      const current=store.read(),event=current.presentationEvent
      if(current.screen!=='room'||current.story||current.work)return
      const feed=event?.kind==='feed'&&event.id!==voicedFeed.current
      if(feed)voicedFeed.current=event.id
      void voicePlayer.play('/assets/voice/'+(feed?'bark_eat_0':'bark_pet_0')+'.mp3','room-interaction')
    })
    const stopClock=store.startClock()
    return()=>{detach();stopClock();store.setInteractionSound(null);voicePlayer.stop();window.clearTimeout(transitionTimer.current)}
  },[])
  useEffect(()=>{
    if(!host.current)return
    let disposed=false
    setError('')
    mountScene(host.current, store.port).then(instance=>{
      if(disposed){instance.dispose();return}
      engine.current=instance
      const current=store.read()
      instance.setActive(current.screen==='room' || Boolean(current.story))
      store.setSceneHandle(instance)
      store.setThumbnailProvider(()=>instance.captureThumbnail())
      const waiting=pending.current
      pending.current=null
      if(waiting)enter(waiting)
    }).catch(()=>{if(!disposed)setError('小屋暂时未能载入')})
    return()=>{disposed=true;store.setSceneHandle(null);store.setThumbnailProvider(null);engine.current?.dispose();engine.current=null}
  },[attempt,enter])
  useEffect(()=>{engine.current?.setActive(sceneActive)},[sceneActive])
  useEffect(()=>{
    function key(e:KeyboardEvent){
      if(e.key.toLowerCase()!=='v'||e.defaultPrevented||e.isComposing||e.repeat||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return
      if(e.target instanceof HTMLElement&&(e.target.isContentEditable||e.target.matches('input,textarea,select')))return
      const current=store.read()
      if(leaving||current.screen!=='room'||current.build||current.story||current.panel||current.work||current.memoryMode)return
      e.preventDefault()
      store.toggleThirdPerson()
    }
    window.addEventListener('keydown',key)
    return()=>window.removeEventListener('keydown',key)
  },[leaving])
  const musicScene=!room?'title':v.game.focus||v.game.character.mode==='Sleeping'?'night':v.build||v.panel==='shop'?'build':phase
  useEffect(()=>{soundManager.setScene(musicScene)},[musicScene])
  const weather=room?v.game.prefs.weather??'clear':'clear'
  useEffect(()=>{soundManager.setWeather(weather)},[weather])
  useEffect(()=>{
    if(room&&previousPanel.current!==v.panel)soundManager.play('panel')
    previousPanel.current=v.panel
  },[v.panel,room])
  const load=(id:SlotId)=>enter({id,kind:'load'})
  const create=(id:SlotId)=>enter({id,kind:'create'})
  const returnHome=()=>{store.returnToTitle();if(store.read().screen==='title'){engine.current?.setActive(false);soundManager.play('panel')}}

  return <main className={['cabin',room?'in-room':'at-title',v.build?'building':'',leaving?'arriving':''].join(' ')}
    data-phase={phase} data-mode={v.game.character.mode} data-screen={room?'room':'title'}>
    <div className="world" ref={host} aria-hidden={!room||!!v.story} inert={!room||!!v.story} aria-label="可互动的深蓝小屋"/>
    {room&&<div className={'room-interface'+((v.story&&!v.story.closing)||v.work?' in-story':'')} inert={leaving||!!v.story||!!v.work||!!v.memoryMode}
      onPointerOver={event=>{
        if(event.pointerType==='touch')return
        const button=(event.target as Element).closest('button:not(:disabled)')
        if(button&&(!(event.relatedTarget instanceof Node)||!button.contains(event.relatedTarget)))soundManager.play('hover')
      }}
      onClickCapture={event=>{
        const button=(event.target as Element).closest('button:not(:disabled)')
        if(button&&!button.closest('.action-dock,.drawer-header,.cabin-audio')&&!button.matches('[data-sfx="panel"],[aria-label^="投喂"]'))soundManager.play('click')
      }}>
      <RoomHud v={v} onHome={returnHome}/>
      {v.build?<BuildRibbon v={v}/>:<RoomDrawer v={v} onLoad={load} onCreate={create} {...releaseNotes}/>}
    </div>}
    {(!room||leaving)&&<TitleScreen v={titleFrame.current??v} leaving={leaving} {...releaseNotes}
      onContinue={()=>{if(store.continueLatest()){engine.current?.setActive(true);void playTitleEntrance()}}}
      onNew={()=>{const i=v.slots.findIndex(s=>!s);if(i>=0)create((i+1) as SlotId)}}
      onLoad={load} onCreate={create} error={error} onRetry={()=>setAttempt(i=>i+1)}/>}
    {leaving&&<div aria-hidden="true" className="entry-mist"/>}
    {v.story&&<StoryStage id={v.story.id} portraitMode={v.game.prefs.portraitMode ?? 'mesh'} equippedAccessories={v.game.wardrobe?.equipped} freshCg={v.story.freshCg} progress={v.story.progress} revision={v.roomRevision} memoryOpen={!!v.memoryMode} canSave={v.story.source==='room'} onMemory={store.openMemory} onProgress={store.updateStoryProgress}
      onReveal={store.revealStoryCg} onBeginExit={store.beginStoryExit} onFinish={store.finishStory}/>}
    {v.work&&<WorkStageModal v={v}/>}
    {v.memoryMode&&<SaveLoadModal v={v}/>}
    {room&&error&&<div className="room-error glass" role="status">{error}<button className="primary" onClick={()=>setAttempt(i=>i+1)}>重新载入</button></div>}
    {v.toast&&!v.story&&<div className="toast" role="status">{v.toast}</div>}
    <UiJuiceLayer overlayKey={(v.story?.id??'')+':'+(v.work?.id??'')+':'+(v.memoryMode??'')}/>
  </main>
}

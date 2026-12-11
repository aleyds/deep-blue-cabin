import { UiSprite } from './UiSprite'
import {useEffect,useRef,useState,useSyncExternalStore,type CSSProperties} from 'react'
import {Armchair,Backpack,BookHeart,BriefcaseBusiness,Camera,Check,CircleDollarSign,Clock3,CloudFog,CloudDrizzle,Eye,FastForward,Fish,Focus,Gem,Heart,House,Maximize,MessageCircle,MoonStar,Pause,PictureInPicture2,Play,Save,FolderOpen,Settings,ShoppingBag,Sparkles,Sun,Sunset,UsersRound,Volume2,VolumeX,X,Zap,type LucideIcon} from 'lucide-react'
import type {CabinDesktop,WindowMode} from '../../electron/desktopBridge'
import type {SlotId} from '../core/memorySlots'
import type {Atmosphere, Stats, WeatherKind} from '../core/types'
import {comfortOf,moodLabel} from '../core/simulation'
import {clockText,weekdayText,phaseOf,minuteOfDay} from '../core/timeSystem'
import * as store from '../bridge/gameStore'
import {soundManager} from '../engine/audio/soundManager'
import {ChatPanel,SettingsPanel} from './CompanionPanels'
import {LiveAvatar} from './LiveAvatar'
import {FocusPanel,InventoryPanel} from './RoomPanels'
import { WorkPanel } from './work/WorkPanel'
import { BondPanel } from './work/BondPanel'
import { bondLevel,bondThresholds,bondTitles } from '../core/bondSystem'
import { jobCatalog } from '../data/jobCatalog'
import type { ReleaseNotesEntryProps } from './ReleaseNotesModal'

const skyNames:Record<Atmosphere,string>={auto:'自动',day:'晴昼',dusk:'黄昏',night:'深夜'}
const skies={auto:Clock3,day:Sun,dusk:Sunset,night:MoonStar}
const weatherOptions:Record<WeatherKind,{name:string;icon:LucideIcon}>={
  clear:{name:'晴朗',icon:Sun},rain:{name:'细雨',icon:CloudDrizzle},
  mist:{name:'海雾',icon:CloudFog},starfall:{name:'星夜流星',icon:Sparkles},
}
const docks=[['build','建造','建造/布置',Armchair],['shop','商店','商店',ShoppingBag],['bag','背包','投喂/背包',Backpack],['work','兼职','兼职',BriefcaseBusiness],['focus','专注','番茄专注',Focus],['chat','聊天','聊一聊',MessageCircle]] as const
const needs:[keyof Stats,string,LucideIcon,string,string][]=[
 ['energy','精力',Zap,'#74dbba','#b2f4c4'],['hunger','饱食',Fish,'#eba671','#ffd799'],
 ['social','陪伴',UsersRound,'#75b9ef','#aadfff'],['mood','心情',Heart,'#ed9db5','#ffc7d0']]
const modeNames={Roaming:'在小屋散步',Sleeping:'正在安睡',Working:'正在工作',Eating:'正在吃点心',Petting:'正在撒娇',Focusing:'正在专注'}

function Tool({name,icon:Icon,pressed,shortcut,action}:{name:string;icon:LucideIcon;pressed?:boolean;shortcut?:string;action:()=>void}){
  return <button type="button" className="water-tool" aria-label={name} title={shortcut?`${name} · ${shortcut}`:name} aria-keyshortcuts={shortcut} aria-pressed={pressed} data-sfx={name==='设置'||name==='返回主标题页'?'panel':undefined} onClick={action}><Icon strokeWidth={1.8}/></button>
}
function DesktopWindowTool({desktop}:{desktop:CabinDesktop}){
  const [mode,setMode]=useState<WindowMode>('normal')
  useEffect(()=>{
    let useInitialMode=true
    const unsubscribe=desktop.onWindowStateChange(state=>{
      useInitialMode=false
      setMode(state.mode)
    })
    void desktop.getWindowMode().then(initial=>{if(useInitialMode)setMode(initial)})
    return ()=>{useInitialMode=false;unsubscribe()}
  },[desktop])
  return <Tool name={mode==='mini'?'恢复完整窗':'迷你陪伴窗'} icon={PictureInPicture2} pressed={mode==='mini'} shortcut="Control+Shift+M" action={()=>{void desktop.toggleMiniMode()}}/>
}
function FollowCameraBar(){
  return <div className="follow-camera-bar" role="toolbar" aria-label="第三人称视角控制">
    <button type="button" onClick={()=>store.setFollowPreset('closeup')}>特写</button>
    <button type="button" onClick={()=>store.setFollowPreset('medium')}>中景</button>
    <button type="button" onClick={()=>store.setFollowPreset('room')}>环视</button>
    <div className="follow-zoom" role="group" aria-label="镜头缩放">
      <button type="button" aria-label="放大" title="放大" onClick={()=>store.nudgeFollowZoom('in')}>+</button>
      <button type="button" aria-label="拉远" title="拉远" onClick={()=>store.nudgeFollowZoom('out')}>−</button>
    </div>
    <button type="button" onClick={store.faceCharacterFront}>看正面</button>
    <button type="button" className="follow-exit" onClick={store.toggleThirdPerson}>退出</button>
  </div>
}
function WeatherClock({v}:{v:store.Snapshot}){
  const [open,setOpen]=useState(false)
  const area=useRef<HTMLDivElement>(null), toggle=useRef<HTMLButtonElement>(null)
  const g=v.game, phase=phaseOf(g), weather=g.prefs.weather??'clear'
  const Sky=weather==='clear'?skies[phase]:weatherOptions[weather].icon
  const select=(patch:Partial<Pick<typeof g.prefs,'atmosphere'|'weather'>>)=>{
    store.dispatch({type:'prefs',patch});setOpen(false);toggle.current?.focus()
  }
  useEffect(()=>{if(!open)return
    const outside=(e:PointerEvent)=>{if(!area.current?.contains(e.target as Node))setOpen(false)}
    const escape=(e:KeyboardEvent)=>{if(e.key==='Escape'){setOpen(false);toggle.current?.focus()}}
    window.addEventListener('pointerdown',outside);window.addEventListener('keydown',escape)
    return()=>{window.removeEventListener('pointerdown',outside);window.removeEventListener('keydown',escape)}
  },[open])
  return <div className="clock-area" ref={area}><section className="clock glass" aria-label="天气与时间">
    <button className={'sky-toggle sky-'+phase} ref={toggle} aria-label="切换氛围" title={'切换氛围 · '+skyNames[phase]+(weather==='clear'?'':' · '+weatherOptions[weather].name)} aria-expanded={open} onClick={()=>setOpen(!open)}><Sky/></button>
    <div className="time-readout"><span>{weekdayText(g.minutes)}</span><time>{clockText(g.minutes)}</time></div>
    <div className="clock-speed">{([[0,'暂停',Pause],[1,'正常速度',Play],[3,'三倍速度',FastForward]] as const).map(([n,name,I])=><button type="button" key={n} aria-label={name} title={name} aria-pressed={g.prefs.speed===n} onClick={()=>store.dispatch({type:'prefs',patch:{speed:n}})}><I size={13} fill="currentColor"/></button>)}</div>
  </section>{open&&<div className="sky-menu glass" aria-label="房间氛围" role="group">
    {(Object.keys(skies) as Atmosphere[]).map(key=>{const I=skies[key];return <button type="button" key={key} aria-pressed={g.prefs.atmosphere===key} onClick={()=>select({atmosphere:key})}><I size={15}/>{skyNames[key]}{g.prefs.atmosphere===key&&<Check size={14}/>}</button>})}
    <div className="sky-weather" aria-label="窗外天气" role="group">
      <span className="sky-weather-label" aria-hidden="true">窗外天气</span>
      {(Object.keys(weatherOptions) as WeatherKind[]).map(key=>{
        const {name,icon:Icon}=weatherOptions[key]
        return <button type="button" key={key} aria-pressed={weather===key} onClick={()=>select({weather:key})}><Icon size={15}/>{name}{weather===key&&<Check size={14}/>}</button>
      })}
    </div>
  </div>}</div>
}
export function RoomHud({v,onHome}:{v:store.Snapshot;onHome:()=>void}){
  const audio=useSyncExternalStore(soundManager.subscribe,soundManager.getSnapshot)
  const desktop=window.cabinDesktop?.isDesktop ? window.cabinDesktop : undefined
  const g=v.game
  const bond=g.bonding,level=bondLevel(bond.xp),next=bondThresholds[level],job=bond.activeJob
  return <><WeatherClock v={v}/><nav className="top-tools" aria-label="小屋工具" data-desktop={desktop ? '' : undefined}>
    <Tool name={v.camera==='wide'?'切换陪伴近景':'切换房间全景'} icon={v.camera==='wide'?Camera:Maximize} action={store.toggleCamera}/>
    <Tool name={v.camera==='follow'?'退出第三人称':'第三人称跟随'} icon={Eye} pressed={v.camera==='follow'} shortcut="V" action={store.toggleThirdPerson}/>
    <Tool name={audio.muted?'开启声音':'静音'} icon={audio.muted?VolumeX:Volume2} action={()=>soundManager.toggleMuted()}/>
    <Tool name="头顶棱晶" icon={Gem} pressed={g.prefs.plumbob} action={()=>store.dispatch({type:'prefs',patch:{plumbob:!g.prefs.plumbob}})}/>
    <Tool name="存档" icon={Save} action={()=>store.openMemory('save')}/>
    <Tool name="读档" icon={FolderOpen} action={()=>store.openMemory('load')}/>
    <Tool name="设置" icon={Settings} pressed={v.panel==='settings'} action={()=>store.openPanel('settings')}/>
    {desktop&&<DesktopWindowTool desktop={desktop}/>}
    <Tool name="返回主标题页" icon={House} action={onHome}/></nav>
    {v.camera==='follow'&&!v.build&&!v.story&&<FollowCameraBar/>}
    {!v.build&&<><section className="profile" aria-label="主角档案">
      <div className="profile-tail glass"><div className="profile-identity"><h2>大肥鱼</h2><span className="mood">心情：{moodLabel(g)}</span>
        {(g.character.mode==='Sleeping'||g.character.mode==='Working')&&<button type="button" className="wake" onClick={()=>store.dispatch({type:'roam'})}>{g.character.mode==='Sleeping'?'唤醒':'小憩'}</button>}{g.character.mode==='Sleeping'&&(minuteOfDay(g.minutes)>=1260||minuteOfDay(g.minutes)<330)&&<button className="wake morning-wake" onClick={()=>store.dispatch({type:'sleepUntilMorning'})}>☀️ 睡到天亮</button>}</div>
        <div className="resources"><span title="金币" data-hud="coins"><UiSprite kind="coin"/>{Math.floor(g.coins)}</span><span title="房间舒适度"><Sparkles/>{comfortOf(g)}</span>
          <button type="button" className="hud-bond" data-hud="bond" aria-label="羁绊手账" aria-pressed={v.panel==='bond'} title={bondTitles[level]+(next?' · 距下一级 '+(next-bond.xp)+' XP':' · 羁绊满级')} onClick={()=>store.openPanel('bond')}><UiSprite kind="heart"/>Lv.{level}</button></div></div>
      <LiveAvatar v={v} className="profile-portrait" variant="hud" equippedAccessories={g.wardrobe?.equipped}/></section>
      <div className="room-actions"><section className="needs glass" aria-label="角色需求">{needs.map(([k,label,I,a,b])=><div className="need" key={k} title={label+' '+Math.round(g.stats[k])+'%'} style={{'--jelly-a':a,'--jelly-b':b} as CSSProperties}><I size={15}/><span>{label}</span><progress aria-label={label} max={100} value={g.stats[k]}/><output>{Math.round(g.stats[k])}%</output></div>)}</section>
        <nav className="action-dock" role="toolbar" aria-label="小屋操作">{docks.map(([id,label,name,I])=><button key={id} title={name} aria-label={name} aria-pressed={v.panel===id} onClick={()=>store.openPanel(id)}><I/><span>{label}</span>{id==='focus'&&g.focus&&<i/>}</button>)}</nav></div></>}
    {g.focus&&!v.build&&v.panel!=='focus'&&<button className="focus-chip glass" onClick={()=>store.openPanel('focus')}><Clock3 size={14}/>{String(Math.floor(v.focusSeconds/60)).padStart(2,'0')}:{String(v.focusSeconds%60).padStart(2,'0')}</button>}
    {job&&!v.build&&v.panel!=='work'&&<button className="focus-chip job-chip glass" aria-label="查看当前委托" onClick={()=>store.openPanel('work')}><BriefcaseBusiness size={14}/>{jobCatalog[job.id].name} · 剩余 {Math.ceil(job.remaining)}s</button>}
    <span className="sr-only" data-testid="activity">{modeNames[g.character.mode]}</span></>
}
export interface SlotActions{onLoad:(id:SlotId)=>void;onCreate:(id:SlotId)=>void}
export function RoomDrawer({v,onLoad,onCreate,...releaseNotes}:{v:store.Snapshot}&SlotActions&ReleaseNotesEntryProps){
  const section=useRef<HTMLDivElement>(null),panel=v.panel
  useEffect(()=>{if(!panel)return
    const before=document.activeElement as HTMLElement|null, root=section.current
    root?.focus({preventScroll:true})
    function key(e:KeyboardEvent){
      if(v.story||e.defaultPrevented)return
      if(e.key==='Escape'){e.preventDefault();store.closePanel();return}
      if(e.key!=='Tab'||!root)return
      const items=[...root.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select,textarea,[tabindex="0"]')].filter(el=>el.offsetParent!==null)
      if(e.shiftKey&&(document.activeElement===items[0]||document.activeElement===root)){e.preventDefault();items.at(-1)?.focus()}
      else if(!e.shiftKey&&document.activeElement===items.at(-1)){e.preventDefault();items[0]?.focus()}
    }
    window.addEventListener('keydown',key);return()=>{window.removeEventListener('keydown',key);if(before?.isConnected)before.focus({preventScroll:true})}
  },[panel,Boolean(v.story)])
  if(!panel||panel==='build')return null
  const opt=docks.find(([k])=>k===panel),title=panel==='settings'?'系统设置':panel==='bond'?'羁绊手账':panel==='work'?'海风兼职':opt?.[2],I=panel==='bond'?BookHeart:opt?.[3]??Settings
  return <div className="panel-wrap"><div className="scrim" onClick={store.closePanel}/><section ref={section} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className={'room-drawer drawer-'+panel}><header className="drawer-header"><div><UiSprite kind="bow"/><I size={19}/><h2>{title}</h2></div><Tool name="关闭面板" icon={X} action={store.closePanel}/></header>
    <div className="panel-body">{panel==='shop'||panel==='bag'?<InventoryPanel v={v} shop={panel==='shop'}/>:panel==='work'?<WorkPanel v={v}/>:panel==='bond'?<BondPanel v={v}/>:panel==='focus'?<FocusPanel v={v}/>:panel==='chat'?<ChatPanel v={v}/>:<SettingsPanel v={v} onLoad={onLoad} onCreate={onCreate} {...releaseNotes}/>}</div>
    </section></div>
}

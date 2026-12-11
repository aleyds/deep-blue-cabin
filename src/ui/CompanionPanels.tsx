import { useEffect,useRef,useState,useSyncExternalStore } from 'react'
import {Armchair,Check,ChevronRight,Clock3,Cookie,FlaskConical,Gem,Heart,Lamp,LoaderCircle,MessageSquare,Mic,MicOff,Music2,NotebookPen,PanelTopClose,PanelTopOpen,ScanFace,Send,ShoppingBag,Sun,Volume2} from 'lucide-react'
import type {ToolTrace} from '../core/ai/cabinTools'
import * as store from '../bridge/gameStore'
import {testConnection,type AiSettings,type Line} from '../core/ai/aiClient'
import type {SlotId} from '../core/memorySlots'
import {roomThemeCatalog} from '../data/roomThemeCatalog'
import {APP_VERSION} from '../data/changelog'
import type {ReleaseNotesEntryProps} from './ReleaseNotesModal'
import {AudioSettings} from './title/AudioSettings'
import {MemorySlots} from './title/MemorySlots'
import {voicePlayer} from '../engine/audio/voicePlayer'
import {barkVoiceUrl} from '../engine/audio/voiceCatalog'
import {fishTts} from '../engine/audio/fishTts'
import {createSpeechInputSession,isSpeechInputSupported,type SpeechInputSession} from '../engine/audio/speechInput'
import {LiveAvatar} from './LiveAvatar'
import {resolveRoomAvatarExpression} from './story/live2d/emotionDirector'
import './title/fish-voice.css'

const actionIcons = {set_cabin_ambience:Lamp, control_cabin_music:Music2, have_snack:Cookie, do_room_activity:Heart, manage_schedule:Clock3, arrange_decor:Armchair}
function ChatActions({actions}: {actions?: ToolTrace[]}) {
  if (!actions?.length) return null
  return <ul className="chat-actions" aria-label="已执行的小屋动作">{actions.map((action,i) => {
    const Icon = actionIcons[action.tool as keyof typeof actionIcons] ?? Check
    return <li key={i} data-tool={action.tool}><Icon size={13} aria-hidden="true"/>{action.summary}</li>
  })}</ul>
}

let chatVoiceSequence=0
const chatVoiceState=()=>{const state=voicePlayer.getSnapshot();return (state.owner??'')+':'+state.status+':'+state.requestId}
const draftLimit = 700
const speechErrors: Record<string, string> = {
  'not-allowed': '请在浏览器中允许麦克风权限后重试。',
  'service-not-allowed': '浏览器未允许使用语音识别服务。',
  'audio-capture': '找不到可用的麦克风。',
  'no-speech': '没有听清，再试一次吧。',
  network: '语音识别服务暂时连接不上。',
}

export function ChatPanel({ v }: { v: store.Snapshot }) {
  const [draft, setDraft] = useState('')
  const [stageOpen, setStageOpen] = useState(false)
  const [listening, setListening] = useState(false)
  const [speechNotice, setSpeechNotice] = useState('')
  const speechInput = useRef<SpeechInputSession | null>(null)
  const conversation = useRef<HTMLDivElement>(null)
  const canDictate = isSpeechInputSupported()
  const equippedAccessories = v.game.wardrobe?.equipped
  const [owner]=useState(()=>'chat-voice:'+ ++chatVoiceSequence)
  const [reading,setReading]=useState<Line|null>(null),[activeReply,setActiveReply]=useState<Line|null>(null),[voiceNotice,setVoiceNotice]=useState('')
  const previous=useRef({chat:v.chat,revision:v.roomRevision}),mounted=useRef(false),request=useRef(0)
  const fish=useSyncExternalStore(fishTts.subscribe,fishTts.getSnapshot)
  useSyncExternalStore(voicePlayer.subscribe,chatVoiceState)
  const voice=voicePlayer.getSnapshot()
  const latestReply = activeReply ?? [...v.chat].reverse().find(m => m.role === 'assistant') ?? null
  const avatarState = resolveRoomAvatarExpression({
    game: v.game,
    thinking: v.thinking,
    bubbleText: v.bubble?.text ?? null,
    activeCue: v.avatarCue,
    cueText: v.avatarCueText,
    cueStartedAt: v.avatarCueStartedAt,
    cueUntil: v.avatarCueUntil,
    voicePlaying: Boolean(voice.owner?.startsWith('chat-voice:')) && voice.playing,
    voiceText: latestReply?.text,
    voiceCue: latestReply?.live2d,
    now: Date.now(),
  })
  useEffect(()=>{
    mounted.current=true
    return ()=>{
      mounted.current=false;request.current++;fishTts.cancel(owner);voicePlayer.stop(owner)
      speechInput.current?.dispose()
      speechInput.current = null
    }
  },[owner])
  useEffect(()=>{
    const before=previous.current,last=v.chat.at(-1),oldTail=before.chat.at(-1)
    previous.current={chat:v.chat,revision:v.roomRevision}
    if(before.revision!==v.roomRevision)return
    const appended=last?.role==='assistant' && v.chat!==before.chat && (!oldTail || (v.chat.includes(oldTail) && v.chat.indexOf(oldTail)<v.chat.length-1))
    if(appended && v.screen==='room' && v.panel==='chat' && !v.story && !v.work){
      request.current++;fishTts.cancel(owner);setReading(null);setVoiceNotice('');setActiveReply(last)
      void voicePlayer.play(barkVoiceUrl(last.text),owner)
    }
  },[v.chat,v.roomRevision,v.screen,v.panel,Boolean(v.story),Boolean(v.work),owner])
  useEffect(()=>{
    if(v.screen!=='room' || v.panel!=='chat' || v.story || v.work){
      request.current++;fishTts.cancel(owner);voicePlayer.stop(owner);setReading(null)
      cancelSpeechInput()
    }
  },[v.roomRevision,v.screen,v.panel,Boolean(v.story),Boolean(v.work),owner])
  async function readReply(line:Line) {
    const id=++request.current,revision=v.roomRevision
    setReading(line);setVoiceNotice('')
    try {
      const src=await fishTts.synthesize(line.text,owner),current=store.read()
      if(!mounted.current || id!==request.current || current.roomRevision!==revision || current.screen!=='room' || current.panel!=='chat' || current.story || current.work)return
      setActiveReply(line);void voicePlayer.play(src,owner)
    } catch(error) {
      if(mounted.current && id===request.current)setVoiceNotice(error instanceof Error?error.message:'语音暂时未能播放。')
    } finally {if(mounted.current && id===request.current)setReading(null)}
  }
  useEffect(() => {
    const log = conversation.current
    if (log) log.scrollTop = log.scrollHeight
  }, [stageOpen, v.chat, v.thinking, v.pendingActions])
  function cancelSpeechInput() {
    if (!speechInput.current) return
    speechInput.current.dispose()
    speechInput.current = null
    setListening(false)
  }
  function toggleSpeechInput() {
    if (speechInput.current) {
      speechInput.current.stop()
      return
    }
    if (!canDictate) return
    setSpeechNotice('')
    const prefix = draft && !/\s$/.test(draft) ? draft + ' ' : draft
    const session = createSpeechInputSession({
      onTranscript: text => setDraft(text ? (prefix + text).slice(0, draftLimit) : draft),
      onError: error => setSpeechNotice(speechErrors[error] ?? '语音输入暂时不可用。'),
      onEnd: () => {
        speechInput.current = null
        setListening(false)
      },
    })
    if (!session) {
      setSpeechNotice('语音输入暂时不可用。')
      return
    }
    speechInput.current = session
    setListening(true)
    session.start()
  }
  function send() {
    if (!draft.trim() || v.thinking) return
    cancelSpeechInput()
    setSpeechNotice('')
    store.sendChat(draft)
    setDraft('')
  }
  const StageIcon = stageOpen ? PanelTopClose : PanelTopOpen
  const MicrophoneIcon = canDictate && !listening ? Mic : MicOff
  return (
    <div className="chat-panel">
      <div className="chat-identity">
        <LiveAvatar v={v} className="chat-avatar" variant="chat" activeLine={latestReply} equippedAccessories={equippedAccessories} />
        <div>
          <div className="chat-name-row">
            <h3>大肥鱼</h3>
            <span className="chat-emotion-pill" data-emotion={v.thinking ? 'thinking' : avatarState.emotion}>
              {avatarState.label}
            </span>
          </div>
          <small className="online-chip">{v.thinking ? '正在想…' : v.online === false || !v.ai.key ? '本地陪伴' : '鲸语连线'}</small>
        </div>
        <button type="button" className="chat-stage-toggle" aria-expanded={stageOpen}
          aria-controls={stageOpen ? 'chat-companion-stage' : undefined} onClick={() => setStageOpen(!stageOpen)}>
          <StageIcon size={15} aria-hidden="true" />{stageOpen ? '收起立绘' : '大屏陪伴'}
        </button>
      </div>
      {stageOpen && <div className="chat-stage" id="chat-companion-stage">
        <LiveAvatar v={v} variant="stage" activeLine={latestReply} equippedAccessories={equippedAccessories} />
      </div>}
      <div ref={conversation} className="conversation" role="log" aria-live="polite">
        {!v.chat.length && <p className="assistant-line">我在呀。今天想聊些什么？</p>}
        {v.chat.map((m, i) => m.role==='user' ? <p key={i} className="user-line">{m.text}</p> :
          <div key={i} className="assistant-turn">
            <p className="assistant-line">{m.text}</p>
            {fish.enabled&&fish.key&&<button type="button" className="chat-read-button" aria-label="朗读这条回复"
              aria-pressed={activeReply===m && voice.owner===owner && voice.playing} disabled={reading===m}
              onClick={()=>void readReply(m)}>{reading===m ? <LoaderCircle size={14} className="spin"/> : <Volume2 size={14}/>}朗读</button>}
            <ChatActions actions={m.actions}/>
            {m.proposals?.map(offer=><button type="button" className="furniture-offer" key={offer.kind}
              onClick={()=>store.acceptFurnitureProposal(m,offer.kind)}><ShoppingBag size={15}/>答应大肥鱼：买下{offer.name}（{offer.price} 金币）</button>)}
          </div>)}
        {v.thinking && <ChatActions actions={v.pendingActions}/>}
        {v.thinking && (
          <span className="thinking">
            <LoaderCircle size={14} className="spin" />
            思考中
          </span>
        )}
      </div>
      {v.suggestion && (
        <button className="soft-btn" onClick={store.followSuggestion}>
          {{ sleep: '去睡觉', work: '去工作', eat: '去投喂', roam: '去散步' }[v.suggestion]}
        </button>
      )}
      {voiceNotice&&<p className="chat-voice-note" role="status">{voiceNotice}</p>}
      {speechNotice&&<p className="chat-voice-note" role="status">{speechNotice}</p>}
      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault()
          send()
        }}
      >
        <textarea
          aria-label="聊天内容"
          placeholder="和大肥鱼说说话…"
          maxLength={draftLimit}
          rows={2}
          value={draft}
          onChange={(e) => {
            cancelSpeechInput()
            setDraft(e.target.value)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              send()
            }
          }}
        />
        <button type="button" className="chat-mic" aria-label="语音输入" aria-pressed={listening} disabled={!canDictate}
          title={!canDictate ? '当前浏览器不支持语音输入' : listening ? '停止听写' : '开始听写'} onClick={toggleSpeechInput}>
          <MicrophoneIcon size={18} aria-hidden="true" />
        </button>
        <button className="send" aria-label="发送消息" disabled={!draft.trim() || v.thinking}>
          <Send size={18} />
        </button>
      </form>
    </div>
  )
}

export function SettingsPanel({v,onLoad,onCreate,onOpenReleaseNotes,releaseNotesUnread}:{
  v:store.Snapshot;onLoad:(id:SlotId)=>void;onCreate:(id:SlotId)=>void
}&ReleaseNotesEntryProps){
  const [tab,setTab]=useState<'room'|'audio'|'ai'|'save'>('room')
  const [form,setForm]=useState<AiSettings>({...v.ai}),[testing,setTesting]=useState(false),[result,setResult]=useState('')
  const [confirm,setConfirm]=useState(false)
  const prefs=v.game.prefs
  async function test(){
    setTesting(true);setResult('')
    try{await testConnection(form);setResult('连接成功')}catch{setResult('连接未成功，请核对地址、密钥和模型。')}finally{setTesting(false)}
  }
  return <div className="shared-settings"><div className="segmented settings-tabs" aria-label="设置分类">
    {([['room','画面与小屋'],['audio','音频与 BGM'],['ai','AI 连接'],['save','记忆存档']] as const).map(([key,label])=><button type="button" key={key} aria-pressed={tab===key} onClick={()=>{setTab(key);setConfirm(false)}}>{label}</button>)}
  </div>
  {tab==='room'?<div className="settings-fields">
    <button type="button" className="option-row settings-release-notes" aria-haspopup="dialog"
      aria-description={releaseNotesUnread?'有未读更新':undefined} onClick={onOpenReleaseNotes}>
      <NotebookPen size={20} aria-hidden="true"/><span>版本更新公告</span><small>v{APP_VERSION}</small>
      {releaseNotesUnread&&<i className="release-notes-unread" aria-hidden="true"/>}
      <ChevronRight size={16} aria-hidden="true"/>
    </button>
    <label className="option-row"><Sun size={20}/><span>小屋氛围</span><select value={prefs.atmosphere} onChange={e=>store.dispatch({type:'prefs',patch:{atmosphere:e.target.value as typeof prefs.atmosphere}})}><option value="auto">自动</option><option value="day">晴昼</option><option value="dusk">黄昏</option><option value="night">深夜</option></select></label>
    <fieldset className="room-theme-field">
      <legend>小屋壁纸主题</legend>
      <div className="room-theme-cards">{Object.values(roomThemeCatalog).map(theme=><button
        type="button" key={theme.id} aria-pressed={(prefs.roomTheme??'classic')===theme.id} title={theme.description}
        onClick={()=>store.dispatch({type:'prefs',patch:{roomTheme:theme.id}})}>
        <span className="room-theme-swatch" aria-hidden="true" style={{background:`linear-gradient(148deg,${theme.preview[0]} 50%,${theme.preview[1]} 50%)`}}/>
        {theme.name}
      </button>)}</div>
      <small>{roomThemeCatalog[prefs.roomTheme??'classic'].description}</small>
    </fieldset>
    <label className="option-row"><Lamp size={20}/><span>床头灯</span><select value={prefs.lamp} onChange={e=>store.dispatch({type:'prefs',patch:{lamp:e.target.value as typeof prefs.lamp}})}><option value="auto">随氛围</option><option value="on">常亮</option><option value="off">熄灯</option></select></label>
    <label className="option-row"><ScanFace size={20}/><span>剧情立绘表现</span><select aria-label="剧情立绘表现" value={prefs.portraitMode??'mesh'} onChange={e=>store.dispatch({type:'prefs',patch:{portraitMode:e.target.value==='layered'?'layered':'mesh'}})}><option value="mesh">灵动 2.5D · Live2D（推荐）</option><option value="layered">经典原画（备用）</option></select></label>
    {([['plumbob','头顶棱晶',Gem],['autoTalk','自主聊天',MessageSquare]] as const).map(([key,label,I])=><label className="option-row" key={key}><I size={20}/><span>{label}{key==='autoTalk'&&<small>每次至少间隔 3 分钟</small>}</span><input type="checkbox" role="switch" checked={prefs[key]} onChange={()=>store.dispatch({type:'prefs',patch:{[key]:!prefs[key]}})}/></label>)}
  </div>:tab==='audio'?<AudioSettings/>:tab==='ai'?(<form
          className="settings-fields"
          onSubmit={(e) => {
            e.preventDefault()
            store.setAi(form)
            setResult('连接设置已保存')
          }}
        >
          <label>
            Base URL
            <input type="url" value={form.baseUrl} onChange={(e) => setForm({ ...form, baseUrl: e.target.value })} required />
          </label>
          <label>
            API Key
            <input
              type="password"
              autoComplete="off"
              value={form.key}
              autoCapitalize="off"
              spellCheck={false}
              onChange={(e) => setForm({ ...form, key: e.target.value })}
            />
          </label>
          <label>
            Model Name
            <input value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} required />
          </label>
          <fieldset>
            <legend>连接方式</legend>
            <div className="segmented">
              <button type="button" aria-pressed={form.proxy} onClick={() => setForm({ ...form, proxy: true })}>
                本地代理
              </button>
              <button type="button" aria-pressed={!form.proxy} onClick={() => setForm({ ...form, proxy: false })}>
                浏览器直连
              </button>
            </div>
          </fieldset>
          <div className="panel-line">
            <button type="button" className="soft-btn" disabled={testing} onClick={() => void test()}>
              {testing ? <LoaderCircle className="spin" size={15} /> : <FlaskConical size={15} />}测试连接
            </button>
            <button className="primary">
              <Check size={15} />
              保存设置
            </button>
          </div>
          {result && (
            <p role="status" className="form-result">
              {result}
            </p>
          )}
        </form>):<>
    <MemorySlots v={v} onLoad={onLoad} onCreate={onCreate}/>
    {v.screen==='room'&&<div className="reset-section">{confirm?<><p>恢复当前槽位的初始房间、金币与背包？</p><div className="panel-line"><button className="soft-btn" onClick={()=>setConfirm(false)}>保留当前进度</button><button className="danger" onClick={()=>{store.resetGame();setConfirm(false)}}>确认重置</button></div></>:<button className="reset-link" onClick={()=>setConfirm(true)}>重置当前小屋</button>}</div>}
  </>}</div>
}

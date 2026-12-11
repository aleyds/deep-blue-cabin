import { UiSprite } from '../UiSprite'
import { useState } from 'react'
import { BookOpen, Check, Heart, Image as Picture, LockKeyhole, Play, Trash2 } from 'lucide-react'
import { bondLevel, bondThresholds, bondTitles, storyEligible } from '../../core/bondSystem'
import { comfortOf } from '../../core/simulation'
import type { CabinDiary, CgId, DiaryEntry } from '../../core/types'
import { storyChapters } from '../../data/storyChapters'
import * as store from '../../bridge/gameStore'
import { CgLightbox } from '../title/CgLightbox'
import './work.css'

const entrySources: Record<DiaryEntry['source'], string> = { chat: '聊天', event: '小屋事件', manual: '手动记录' }

function MemoryDiary({ diary }: { diary?: CabinDiary }) {
  const [nameDraft, setNameDraft] = useState<string>()
  const [fact, setFact] = useState('')
  const currentName = diary?.playerName ?? ''
  const playerName = nameDraft ?? currentName
  const entries = [...(diary?.entries ?? [])].reverse().sort((a, b) => b.day - a.day || b.time.localeCompare(a.time))

  return <div className="diary-page">
    <form className="diary-card" onSubmit={event => {
      event.preventDefault()
      if (store.dispatch({ type: 'updateDiary', playerName })) setNameDraft(undefined)
    }}>
      <h3><label htmlFor="diary-player-name">玩家称呼</label></h3>
      <div className="diary-edit">
        <input id="diary-player-name" value={playerName} onChange={event => setNameDraft(event.target.value)} maxLength={20} placeholder="想让大肥鱼怎么称呼你？"/>
        <button type="submit" className="soft-btn" disabled={playerName.trim() === currentName}>保存</button>
      </div>
    </form>

    <section className="diary-card">
      <h3><Heart aria-hidden="true"/>大肥鱼记住的事</h3>
      {diary?.facts.length ? <ul className="diary-facts">{diary.facts.map(memory => <li key={memory}>
        <span>{memory}</span>
        <button type="button" className="diary-remove" aria-label={'删除记忆 '+memory} onClick={() => store.dispatch({ type: 'updateDiary', removeFact: memory })}><Trash2 aria-hidden="true"/></button>
      </li>)}</ul> : <p className="diary-empty">还没有记住的事。</p>}
      <form className="diary-edit" onSubmit={event => {
        event.preventDefault()
        if (store.dispatch({ type: 'updateDiary', addFact: fact })) setFact('')
      }}>
        <input aria-label="新增记忆" value={fact} onChange={event => setFact(event.target.value)} maxLength={48} placeholder="写下一个喜好或约定"/>
        <button type="submit" className="soft-btn" aria-label="添加记忆" disabled={!fact.trim()}>添加</button>
      </form>
    </section>

    <section className="diary-card diary-log">
      <h3><BookOpen aria-hidden="true"/>小屋日记</h3>
      {entries.length ? <ol className="diary-entries">{entries.map(entry => <li key={entry.id}>
        <div className="diary-date"><span>第 {entry.day} 天 · <time dateTime={entry.time}>{entry.time}</time></span><small>{entrySources[entry.source]}</small></div>
        <p>{entry.text}</p>
      </li>)}</ol> : <p className="diary-empty">小屋日记还是空的。</p>}
    </section>
  </div>
}

export function BondPanel({ v }: { v: store.Snapshot }) {
  const [selected,setSelected] = useState<CgId|null>(null)
  const [tab, setTab] = useState<'bond' | 'diary'>('bond')
  const {game}=v, bond=game.bonding, level=bondLevel(bond.xp), comfort=comfortOf(game)
  const next=bondThresholds[level], previous=bondThresholds[level-1]
  return <div className="bond-journal">
    <div className="segmented bond-tabs" role="group" aria-label="羁绊手账分类">
      <button type="button" aria-pressed={tab === 'bond'} onClick={() => setTab('bond')}>羁绊与剧情</button>
      <button type="button" aria-pressed={tab === 'diary'} onClick={() => setTab('diary')}>记忆日记</button>
    </div>
    {tab === 'diary' ? <MemoryDiary diary={game.diary}/> : <>
    <header className="bond-heading">
    <div className="bond-stamp"><UiSprite kind="heart"/></div><div><small>羁绊 Lv.{level}</small><h3>{bondTitles[level]}</h3></div>
    <span>{next ? `${bond.xp} / ${next} XP` : `${bond.xp} XP · 满级`}</span>
    <progress aria-label="羁绊等级进度" max={next ? next-previous : 1} value={next ? bond.xp-previous : 1}/>
  </header>
    <div className="bond-records">{Object.values(storyChapters).map(chapter=>{
      const available=storyEligible(chapter.id,game,comfort), seen=bond.seenStories.includes(chapter.id)
      const unlocked=bond.unlockedCgs.includes(chapter.cg)
      return <article key={chapter.id} data-story={chapter.id} className={'bond-record '+(available?'available':'locked')}>
        <div className="bond-symbol">{seen?<Check/>:available?<BookOpen/>:<LockKeyhole/>}</div>
        <div className="bond-record-copy"><small>{chapter.label}</small><h3>{chapter.title}</h3>
          {available ? <div className="bond-actions">
            <button type="button" aria-label={(seen?'重温剧情 ':'阅读剧情 ')+chapter.title} onClick={()=>store.openStory(chapter.id)}><Play/>{seen?'重温剧情':'阅读剧情'}</button>
            {unlocked&&<button type="button" aria-label={'查看 CG '+chapter.title} onClick={()=>setSelected(chapter.cg)}><Picture/>查看 CG</button>}
          </div>:<p>{chapter.requirement}</p>}
        </div>
      </article>
    })}</div>
    {selected&&<CgLightbox selected={selected} unlocked={bond.unlockedCgs} onClose={()=>setSelected(null)}/>}
    </>}
  </div>
}

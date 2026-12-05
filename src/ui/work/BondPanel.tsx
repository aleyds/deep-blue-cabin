import { UiSprite } from '../UiSprite'
import { useState } from 'react'
import { BookOpen, Check, Heart, Image as Picture, LockKeyhole, Play } from 'lucide-react'
import { bondLevel, bondThresholds, bondTitles, storyEligible } from '../../core/bondSystem'
import { comfortOf } from '../../core/simulation'
import type { CgId } from '../../core/types'
import { storyChapters } from '../../data/storyChapters'
import * as store from '../../bridge/gameStore'
import { CgLightbox } from '../title/CgLightbox'
import './work.css'

export function BondPanel({ v }: { v: store.Snapshot }) {
  const [selected,setSelected] = useState<CgId|null>(null)
  const {game}=v, bond=game.bonding, level=bondLevel(bond.xp), comfort=comfortOf(game)
  const next=bondThresholds[level], previous=bondThresholds[level-1]
  return <div className="bond-journal"><header className="bond-heading">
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
  </div>
}

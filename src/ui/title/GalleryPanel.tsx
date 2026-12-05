import { useState } from 'react'
import { Check, Expand, Image as Picture, LockKeyhole, Play, Sparkles } from 'lucide-react'
import { cgUrl, storyChapters } from '../../data/storyChapters'
import type { CgId } from '../../core/types'
import * as store from '../../bridge/gameStore'
import { CgLightbox } from './CgLightbox'
import './gallery.css'

export function GalleryPanel({ v }: { v: store.Snapshot }) {
  const { gallery } = v
  const [selected,setSelected] = useState<CgId | null>(null)
  const entries = Object.values(storyChapters)
  return <section className="gallery-panel" aria-label="回忆珍藏">
    <header className="gallery-summary"><img src="/assets/portraits/dafeiyu_happy.webp" alt="" aria-hidden="true"/>
      <div><div><Sparkles size={16}/><strong>回忆珍藏</strong><span>{gallery.unlockedCgs.length} / {entries.length}</span></div>
        <progress aria-label="画廊收集进度" value={gallery.unlockedCgs.length} max={entries.length}/></div>
    </header>
    <div className="gallery-cards">{entries.map(chapter=>{
      const unlocked = gallery.unlockedCgs.includes(chapter.cg), chosen = gallery.titleWallpaper === chapter.cg
      return <article className={'gallery-card'+(unlocked?'':' is-locked')} key={chapter.id} data-cg={chapter.cg}>
        {unlocked ? <button type="button" className="gallery-picture" title="全屏鉴赏" aria-label={'全屏鉴赏 '+chapter.title} onClick={()=>setSelected(chapter.cg)}>
          <img src={cgUrl(chapter.cg)} alt={chapter.title}/><span><Expand size={16}/></span></button> :
          <div className="gallery-silhouette" aria-label="尚未收录"><LockKeyhole size={22}/></div>}
        <div className="gallery-detail"><small>{chapter.label}</small><h3>{chapter.title}</h3>
          {unlocked ? <div className="gallery-actions">
            <button type="button" aria-label={'重温剧情 '+chapter.title} onClick={()=>store.openStory(chapter.id)}><Play/>重温剧情</button>
            <button type="button" aria-label={(chosen?'恢复默认背景':'设为标题背景')+' '+chapter.title} aria-pressed={chosen} onClick={()=>store.setTitleWallpaper(chosen?null:chapter.cg)}>
              {chosen?<Check/>:<Picture/>}{chosen?'恢复默认':'设为背景'}</button>
          </div> : <p>{chapter.requirement}</p>}
        </div>
      </article>
    })}</div>
    {selected && <CgLightbox selected={selected} unlocked={gallery.unlockedCgs} onClose={()=>setSelected(null)}/>}
  </section>
}

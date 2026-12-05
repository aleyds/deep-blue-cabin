import { UiSprite } from '../UiSprite'
import { Backpack, BookOpen, BriefcaseBusiness, Candy, Coins, Fish, Heart, LockKeyhole, Palette, Radio, Timer, Zap } from 'lucide-react'
import { jobCatalog } from '../../data/jobCatalog'
import { bondLevel } from '../../core/bondSystem'
import { comfortOf, jobPayout, jobUnavailable } from '../../core/simulation'
import { timeOfDay } from '../../core/timeSystem'
import * as store from '../../bridge/gameStore'
import './work.css'
import './work-stage.css'

const icons = {aquarium_proofread:BookOpen,jellyfish_radio:Radio,seabed_illust:Palette,tide_patisserie:Candy}

export function WorkPanel({ v }: { v: store.Snapshot }) {
  const { game } = v
  const { activeJob, xp, jobEarnings } = game.bonding
  const comfort = comfortOf(game), level = bondLevel(xp)
  const jobs = Object.values(jobCatalog)
  const closed = timeOfDay(game.minutes) === 'night'
  const low = jobs.some(job=>level>=job.level && game.stats.energy<job.energyCost+10) || game.stats.hunger<15
  return <div className="work-board">
    {closed&&<div className="work-closed" role="status">🌙 夜深打烊啦（每日 06:00 – 21:00 开放委托，先去睡一觉吧～）</div>}
    {activeJob ? <section className="job-active" aria-label="当前委托"><div className="job-active-heading"><BriefcaseBusiness size={17}/><h3>{jobCatalog[activeJob.id].name}</h3><output>剩余 {Math.ceil(activeJob.remaining)}s</output></div>
      <progress aria-label="委托进度" max={activeJob.total} value={activeJob.total-activeJob.remaining}/>
      <button type="button" className="soft-btn" onClick={()=>store.dispatch({type:'cancelJob'})}>中止委托</button></section>
      : <div className="work-summary"><span><BriefcaseBusiness/>可接委托</span><span><UiSprite kind="coin"/>已赚 {jobEarnings}</span></div>}
    {low&&!activeJob&&<div className="work-snack"><span>吃点零食，补充体力。</span><button type="button" aria-label="打开零食背包" onClick={()=>store.openPanel('bag')}><Backpack size={15}/>去背包</button></div>}
    <div className="job-list">{jobs.map(job=>{
      const Icon = icons[job.id], locked = level<job.level, reason=jobUnavailable(game,job.id,true)
      return <article key={job.id} className={'job-entry tone-'+job.id} data-job={job.id}>
        <div className="job-marker"><Icon size={22}/></div><div className="job-copy">
          <h3>{job.name}</h3>
          <div className="job-costs"><span><Timer/>4.6s 小剧场</span><span title="精力消耗"><Zap/>−{job.energyCost}</span><span title="饱食消耗"><Fish/>−{job.hungerCost}</span></div>
          <div className="job-pay"><span title="金币报酬"><UiSprite kind="coin"/>+{jobPayout(job.baseCoins,comfort)}</span><span title="羁绊经验"><UiSprite kind="heart"/>+{job.xp}</span>{job.mood>0&&<span>心情 +{job.mood}</span>}{job.bonusSnack&&<span>零食 ×1</span>}</div>
        </div><button type="button" className="job-accept" aria-label={'接取'+job.name} disabled={Boolean(reason)} title={reason??'接取委托'} onClick={()=>store.dispatch({type:'startJob',id:job.id})}>
          {closed ? '已打烊' : locked ? <><LockKeyhole size={13}/>Lv.{job.level}</> : activeJob?.id===job.id?'进行中':'接取'}</button>
        {reason&&!locked&&!activeJob&&!low&&<small className="job-reason">{reason}</small>}
      </article>
    })}</div>
  </div>
}

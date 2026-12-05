import { afterEach, describe, expect, it, vi } from 'vitest'
import { command, advance, comfortOf, createGame, jobPayout, jobUnavailable } from '../src/core/simulation'
import { exportSave, importSave } from '../src/core/saveSystem'
import { jobCatalog } from '../src/data/jobCatalog'
import { minuteOfDay, sleepHours } from '../src/core/timeSystem'
import type { GameState, JobId } from '../src/core/types'

afterEach(() => vi.restoreAllMocks())

function sleeping(minutes: number, energy = 98): GameState {
  const game = createGame()
  game.minutes = minutes
  game.stats.energy = energy
  game.character.mode = 'Sleeping'
  game.character.targetId = 'bed'
  return game
}

describe('V3.1 everyday life', () => {
  it.each([6*60, 12*60, 21*60+59])('keeps a rested character in place when clicking the bed at %i', minutes => {
    const game = createGame()
    game.minutes = minutes
    game.stats.energy = 90
    const result = command(game, {type:'interact', id:'bed'})
    expect(result.ok).toBe(false)
    expect(result.message).toContain('睡得饱饱')
    expect(result.state).toBe(game)
    expect(game.character).toMatchObject({mode:'Roaming', path:[]})
  })

  it('allows a nap below 90 and wakes only after reaching 100', () => {
    const game = createGame()
    game.stats.energy = 89.99
    expect(command(game, {type:'interact', id:'bed'}).ok).toBe(true)
    const resting = sleeping(12*60, 98)
    const almost = advance(resting, .1).state
    expect(almost.character.mode).toBe('Sleeping')
    const full = advance(almost, 1.5)
    expect(full.state.stats.energy).toBe(100)
    expect(full.state.character.mode).toBe('Roaming')
    expect(full.message).toContain('小憩醒来')
  })

  it.each([22*60, 23*60+59, 2*1440+5*60+58])('stays asleep at night despite full energy at %i', minutes => {
    const game = createGame()
    game.minutes = minutes
    game.stats.energy = 100
    expect(sleepHours(minutes)).toBe(true)
    expect(command(game, {type:'interact',id:'bed'}).ok).toBe(true)
    const recovering = advance(sleeping(minutes), .1).state
    expect(recovering.stats.energy).toBeGreaterThan(98)
    expect(recovering.character.mode).toBe('Sleeping')
    const full = advance(sleeping(minutes,100), 1).state
    expect(full.stats.energy).toBe(100)
    expect(full.character.mode).toBe('Sleeping')
  })

  it('naturally wakes at dawn and permits an explicit night wake', () => {
    const dawn = advance(sleeping(5*60+59,100),1).state
    expect(minuteOfDay(dawn.minutes)).toBe(360)
    expect(dawn.character.mode).toBe('Roaming')
    expect(command(sleeping(23*60), {type:'roam'}).state.character.mode).toBe('Roaming')
  })

  it.each([[21*60,1440+420],[23*60+58,1440+420],[2*1440+120,2*1440+420],[329,420]])('sleeps from %i to the upcoming 07:00 at %i', (minutes, target) => {
    const game = sleeping(minutes,32)
    game.stats.hunger = 65
    game.stats.mood = 94
    const result = command(game,{type:'sleepUntilMorning'})
    expect(result.ok).toBe(true)
    expect(result.state.minutes).toBe(target)
    expect(result.state.stats).toMatchObject({energy:100,hunger:55,mood:98})
    expect(result.state.character).toMatchObject({mode:'Roaming',path:[]})
    expect(game.minutes).toBe(minutes)
  })

  it('rejects sleep-to-morning outside bedtime or without being asleep', () => {
    expect(command(sleeping(12*60),{type:'sleepUntilMorning'}).ok).toBe(false)
    const game=createGame(); game.minutes=23*60
    expect(command(game,{type:'sleepUntilMorning'}).ok).toBe(false)
  })

  it.each([96,100])('preserves food, bond and character state at %i hunger', hunger => {
    const game=createGame(); game.stats.hunger=hunger
    const result=command(game,{type:'feed',id:'whale_cake'})
    expect(result.ok).toBe(false)
    expect(result.message).toContain('圆滚滚')
    expect(result.state).toBe(game)
    expect(game.foods.whale_cake).toBe(1)
    expect(game.bonding.xp).toBe(0)
    game.stats.hunger=95.99
    expect(command(game,{type:'feed',id:'whale_cake'}).state.foods.whale_cake).toBe(0)
  })

  it.each(['desk','chair','computer'])('avoids a pointless workstation walk to %s when tired or hungry', id => {
    const game=createGame(); game.stats.energy=17.99
    let result=command(game,{type:'interact',id})
    expect(result.ok).toBe(false)
    expect(result.message).toContain('先吃点零食或休息')
    expect(result.state).toBe(game)
    game.stats.energy=18; game.stats.hunger=14.99
    expect(command(game,{type:'interact',id}).ok).toBe(false)
    game.stats.hunger=15
    result=command(game,{type:'interact',id})
    expect(result.ok).toBe(true)
    expect(result.state.character.intent).toBe('work')
  })
})

describe('V3.1 theatrical jobs', () => {
  it.each([0,359,1260,1439])('closes all four jobs at minute %i regardless of displayed atmosphere', minutes => {
    const game=createGame(); game.minutes=minutes; game.bonding.xp=200
    game.prefs.atmosphere='day'
    for(const id of Object.keys(jobCatalog) as JobId[]){
      expect(jobUnavailable(game,id,true)).toContain('打烊')
      expect(command(game,{type:'startJob',id,theatrical:true}).ok).toBe(false)
    }
    expect(game.bonding.activeJob).toBeNull()
  })

  it.each([360,1259])('opens all four jobs at minute %i without requiring a room workstation', minutes => {
    const game=createGame(); game.minutes=minutes; game.bonding.xp=200
    game.prefs.atmosphere='night'; game.room=game.room.filter(p=>!['desk','chair','computer'].includes(p.id))
    for(const id of Object.keys(jobCatalog) as JobId[]){
      expect(jobUnavailable(game,id,true)).toBeNull()
      expect(command(game,{type:'startJob',id,theatrical:true}).ok).toBe(true)
    }
  })

  it.each(Object.keys(jobCatalog) as JobId[])('settles %s once, charges fixed costs, and advances the clock only at settlement', id => {
    const game=createGame(), job=jobCatalog[id]; game.bonding.xp=200
    const started=command(game,{type:'startJob',id,theatrical:true,greatSuccess:false})
    expect(started.ok).toBe(true)
    const pending=advance(started.state,900).state
    expect(pending.minutes).toBe(game.minutes)
    expect(pending.stats).toEqual(game.stats)
    expect(pending.coins).toBe(game.coins)
    const reloaded=importSave(exportSave(pending))
    expect(reloaded.bonding.activeJob).toMatchObject({id,theatrical:true,greatSuccess:false})
    const paid=command(reloaded,{type:'completeJob'})
    const coins=jobPayout(job.baseCoins,comfortOf(game))
    expect(paid).toMatchObject({ok:true,jobReward:id,message:job.line})
    expect(paid.state.minutes).toBe(game.minutes+job.seconds*1.5)
    expect(paid.state.stats).toMatchObject({energy:game.stats.energy-job.energyCost,hunger:game.stats.hunger-job.hungerCost})
    expect(paid.state.coins).toBe(game.coins+coins)
    expect(paid.state.bonding).toMatchObject({activeJob:null,jobsCompleted:1,jobEarnings:coins,xp:200+job.xp})
    const count=(state:GameState)=>Object.values(state.foods).reduce((a,b)=>a+b,0)
    expect(count(paid.state)-count(game)).toBe(job.bonusSnack?1:0)
    const again=command(importSave(exportSave(paid.state)),{type:'completeJob'})
    expect(again.ok).toBe(false)
    expect(again.state.coins).toBe(paid.state.coins)
    expect(again.state.bonding.jobsCompleted).toBe(1)
  })

  it.each([.249,.25])('uses the 25 percent success boundary at roll %f', roll => {
    vi.spyOn(Math,'random').mockReturnValue(roll)
    const game=createGame(), id='jellyfish_radio'
    const started=command(game,{type:'startJob',id,theatrical:true}).state
    expect(started.bonding.activeJob?.greatSuccess).toBe(roll<.25)
    const paid=command(importSave(exportSave(started)),{type:'completeJob'}).state
    const normal=jobPayout(jobCatalog[id].baseCoins,comfortOf(game))
    expect(paid.coins-game.coins).toBe(Math.round(normal*(roll<.25?1.25:1)))
  })
})

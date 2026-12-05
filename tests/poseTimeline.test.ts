import { describe, expect, it } from 'vitest'
import { createGame } from '../src/core/simulation'
import { PoseTimeline } from '../src/engine/character/poseTimeline'

describe('character presentation timing', () => {
  it.each(['happyCelebrate', 'shyNuzzle'] as const)('plays %s once in real time without changing simulation state', kind => {
    const pose = new PoseTimeline()
    const game = createGame(), before = JSON.stringify(game)
    const event = {id:1,kind}
    pose.update(0,game,event,0)
    expect(pose.state.gesture).toBe(kind === 'happyCelebrate' ? 'celebrate' : 'nuzzle')
    pose.update(0,game,event,2.1)
    expect(pose.state.gesture).not.toBe(kind === 'happyCelebrate' ? 'celebrate' : 'nuzzle')
    expect(JSON.stringify(game)).toBe(before)
  })
  it('closes the eyes for 130 ms and reopens between a pair of blinks', () => {
    const pose = new PoseTimeline(() => 0)
    const game = createGame()
    const frame = (seconds: number) => {
      pose.update(seconds, game, null)
      return pose.state.expression
    }
    expect(frame(3.19)).toBe('open')
    expect(frame(.011)).toBe('sleep')
    expect(frame(.127)).toBe('sleep')
    expect(frame(.004)).toBe('open')
    expect(frame(.180)).toBe('sleep')
    expect(frame(.130)).toBe('open')
    expect(frame(3.19)).toBe('open')
  })

  it('waits up to 5.8 seconds between ordinary blinks', () => {
    const pose = new PoseTimeline(() => 1)
    const game = createGame()
    pose.update(5.79, game, null)
    expect(pose.state.blinking).toBe(false)
    pose.update(.011, game, null)
    expect(pose.state.blinking).toBe(true)
    pose.update(.130, game, null)
    expect(pose.state.blinking).toBe(false)
    pose.update(.20, game, null)
    expect(pose.state.blinking).toBe(false)
  })

  it('finishes the dream response and celebration in real time while paused', () => {
    const pose = new PoseTimeline()
    const game = createGame()
    game.character.mode = 'Sleeping'
    const tap = { id: 1, kind: 'sleepPet' } as const
    pose.update(0, game, tap, 0)
    pose.update(0, game, tap, 1.59)
    expect(pose.state.sleepExpression).toBe('happy')
    pose.update(0, game, tap, .02)
    expect(pose.state.sleepExpression).toBe('sleep')
    game.character.mode = 'Roaming'
    const reward = { id: 2, kind: 'focusComplete' } as const
    pose.update(0, game, reward, 0)
    expect(pose.state.celebrating).toBe(true)
    pose.update(0, game, reward, 2.01)
    expect(pose.state.celebrating).toBe(false)
  })

  it('restores the food from a saved meal and switches it on a second feed', () => {
    const pose = new PoseTimeline()
    const game = createGame()
    game.character.mode = 'Eating'
    game.recent = ['吃到了蓝莓鲸鱼蛋糕，好喜欢。', '和大肥鱼聊了一会儿天。']
    pose.update(0, game, null)
    expect(pose.state.snack).toBe('whale_cake')
    pose.update(.2, game, { id: 1, kind: 'feed', food: 'cocoa' })
    expect(pose.state.snack).toBe('cocoa')
    expect(pose.age).toBe(0)
    game.character.mode = 'Roaming'
    pose.update(.2, game, null)
    expect(pose.state.snack).toBeNull()
  })
})

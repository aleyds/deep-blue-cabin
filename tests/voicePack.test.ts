import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { storyChapters } from '../src/data/storyChapters'
import { jobCatalog } from '../src/data/jobCatalog'
import { greetings, shyGreeting } from '../src/ui/title/petFeedback'
import { barkVoiceNames, barkVoiceUrl, jobVoiceUrl, storyVoiceUrl, titleVoiceUrl, voiceFiles } from '../src/engine/audio/voiceCatalog'

const directory=new URL('../public/assets/voice/',import.meta.url)
const filename=(url:string)=>url.split('/').at(-1)
describe('the complete local voice pack',()=>{
  it('accounts for exactly 45 story, 4 job, 8 title and 12 bark files without missing or extra assets',()=>{
    expect(voiceFiles).toHaveLength(69)
    expect(new Set(voiceFiles).size).toBe(69)
    expect(readdirSync(directory).filter(name=>name.endsWith('.mp3')).sort()).toEqual([...voiceFiles].sort())
  })
  it.each(voiceFiles)('has a nonempty valid MPEG audio header in %s',name=>{
    const bytes=readFileSync(new URL(name,directory))
    expect(bytes.length).toBeGreaterThan(512)
    let offset=0
    if(bytes.toString('ascii',0,3)==='ID3')offset=10+((bytes[6]&127)<<21)+((bytes[7]&127)<<14)+((bytes[8]&127)<<7)+(bytes[9]&127)
    expect(bytes[offset]).toBe(255)
    expect(bytes[offset+1]&224).toBe(224)
    expect((bytes[offset+1]>>1)&3).toBe(1)
    expect(bytes[offset+2]>>4).not.toBe(15)
  })
  it.each(Object.values(storyChapters))('maps all opening, both replies and ending lines in $id',chapter=>{
    chapter.opening.forEach((_,index)=>expect(filename(storyVoiceUrl(chapter.id,index,null))).toBe(chapter.id+'_open_'+index+'.mp3'))
    chapter.answers.forEach((_,answer)=>{
      expect(filename(storyVoiceUrl(chapter.id,chapter.opening.length,answer))).toBe(chapter.id+'_reply_'+answer+'.mp3')
      chapter.ending.forEach((_,index)=>expect(filename(storyVoiceUrl(chapter.id,chapter.opening.length+1+index,answer))).toBe(chapter.id+'_end_'+index+'.mp3'))
    })
  })
  it('maps every job and the original seven greeting indexes plus the shy greeting',()=>{
    for(const job of Object.values(jobCatalog))expect(filename(jobVoiceUrl(job.id))).toBe('job_'+job.id+'.mp3')
    expect(greetings).toHaveLength(7);expect(shyGreeting).not.toBe('')
    greetings.forEach((_,index)=>expect(filename(titleVoiceUrl(index))).toBe('title_greet_'+index+'.mp3'))
    expect(filename(titleVoiceUrl('shy'))).toBe('title_shy.mp3')
  })
})
describe('zero-quota local voice barks',()=>{
  it.each([
    ['哈哈，好开心呀','laugh'],['谢谢，你真棒','happy'],['唔，有点害羞','shy'],['晚安，我有点困','sleepy'],
    ['哇？！','surprised'],['吃到蛋糕啦','eat'],['再摸头蹭蹭','pet'],['我一直在这里听你说','normal'],
  ])('uses the local %s response with %s emotion', (text,emotion)=>{
    const name=filename(barkVoiceUrl(text))!
    expect(name).toMatch(new RegExp('^bark_'+emotion+'_[01]\\.mp3$'))
    expect(barkVoiceNames).toContain(name.replace('.mp3',''))
    expect(barkVoiceUrl(text)).toBe(barkVoiceUrl(text))
  })
})

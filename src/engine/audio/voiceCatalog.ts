import { storyChapters } from '../../data/storyChapters'
import { jobCatalog } from '../../data/jobCatalog'
import type { JobId, StoryId } from '../../core/types'

const voiceUrl=(file:string)=>import.meta.env.BASE_URL+'assets/voice/'+file+'.mp3'
export function storyVoiceUrl(id:StoryId,index:number,answer:number|null):string {
  const chapter=storyChapters[id]
  if(index<chapter.opening.length)return voiceUrl(id+'_open_'+index)
  if(answer===null)return ''
  if(index===chapter.opening.length)return voiceUrl(id+'_reply_'+answer)
  return voiceUrl(id+'_end_'+(index-chapter.opening.length-1))
}
export const jobVoiceUrl=(id:JobId)=>voiceUrl('job_'+id)
export const titleVoiceUrl=(index:number|'shy')=>voiceUrl(index==='shy'?'title_shy':'title_greet_'+index)
export const barkVoiceNames=[
  'bark_happy_0','bark_happy_1','bark_laugh_0','bark_laugh_1','bark_normal_0','bark_normal_1',
  'bark_shy_0','bark_shy_1','bark_surprised_0','bark_sleepy_0','bark_eat_0','bark_pet_0',
] as const
export function barkVoiceUrl(text:string):string {
  let variant=0
  for(const char of text)variant=(variant*31+char.charCodeAt(0))>>>0
  const suffix=variant%2
  if(/吃|点心|蛋糕|零食|投喂|好吃/.test(text))return voiceUrl('bark_eat_0')
  if(/摸头|撒娇|蹭蹭|蹭过|被摸/.test(text))return voiceUrl('bark_pet_0')
  if(/哈哈|嘿嘿|开心|轻笑|好笑/.test(text))return voiceUrl('bark_laugh_'+suffix)
  if(/谢谢|好呀|太棒|真棒|好棒/.test(text))return voiceUrl('bark_happy_'+suffix)
  if(/困|晚安|睡/.test(text))return voiceUrl('bark_sleepy_0')
  if(/害羞|唔|脸红/.test(text))return voiceUrl('bark_shy_'+suffix)
  if(/哇|惊讶|[？！!?]{2,}/.test(text))return voiceUrl('bark_surprised_0')
  return voiceUrl('bark_normal_'+suffix)
}
export const voiceFiles=[
  ...Object.values(storyChapters).flatMap(chapter=>[
    ...chapter.opening.map((_,index)=>chapter.id+'_open_'+index),
    ...chapter.answers.map((_,index)=>chapter.id+'_reply_'+index),
    ...chapter.ending.map((_,index)=>chapter.id+'_end_'+index),
  ]),
  ...Object.keys(jobCatalog).map(id=>'job_'+id),
  ...Array.from({length:7},(_,index)=>'title_greet_'+index),'title_shy',...barkVoiceNames,
].map(name=>name+'.mp3')

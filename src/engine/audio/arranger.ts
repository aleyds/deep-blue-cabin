import { scores, type ScoreId } from './catalog'
export { scores, type ScoreId } from './catalog'
const chords = [
  [53,60,64,69], [55,62,65,71], [52,59,62,67], [57,64,67,72],
  [50,57,60,65], [55,62,65,71], [48,55,59,64], [48,55,59,62],
]
const roots = [41,43,40,45,38,43,36,36]
const tunes = {
  morning: [76,72,71,74,67,71,76,79,77,72,71,74,76,79,74,72],
  day: [72,76,74,79,71,74,72,76,69,77,74,71,67,72,71,67],
  build: [77,81,79,74,76,79,81,84,81,77,79,74,76,79,74,72],
  dusk: [69,72,71,67,67,71,72,69,65,69,71,74,72,67,64,67],
  night: [72,79,76,83,81,76,74,71,69,76,72,79,76,74,71,67],
}
const hz=(midi:number)=>440*2**((midi-69)/12)
export type SoundEffect = 'hover'|'click'|'panel'|'pet'|'enter'|'reward'|'stamp'|'coin'|'levelup'|'chime'

export class Arranger {
  private sand:AudioBuffer
  private nightEchoes=new WeakMap<AudioNode,{delay:DelayNode;level:GainNode}>()
  private coinStep=0
  private coinAt=-Infinity

  constructor(private context:AudioContext){
    const length=Math.floor(context.sampleRate*.12)
    this.sand=context.createBuffer(1,length,context.sampleRate)
    const data=this.sand.getChannelData(0)
    let seed=173
    for(let i=0;i<length;i++){seed=(1664525*seed+1013904223)>>>0;data[i]=(seed/2147483648)-1}
  }

  private tone(out:AudioNode,at:number,pitch:number,duration:number,level:number,wave:OscillatorType='sine',slide?:number,attack=.012){
    const ctx=this.context, note=ctx.createOscillator(), envelope=ctx.createGain()
    note.type=wave;note.frequency.setValueAtTime(pitch,at)
    if(slide)note.frequency.exponentialRampToValueAtTime(slide,at+duration*.72)
    envelope.gain.setValueAtTime(.00004,at)
    envelope.gain.exponentialRampToValueAtTime(level,at+attack)
    envelope.gain.exponentialRampToValueAtTime(.00004,at+duration)
    note.connect(envelope);envelope.connect(out);note.start(at);note.stop(at+duration+.015)
    note.onended=()=>{note.disconnect();envelope.disconnect()}
  }

  private keys(out:AudioNode,midi:number,at:number,duration:number,level:number,dark=false){
    const ctx=this.context,filter=ctx.createBiquadFilter();filter.type='lowpass';filter.Q.value=.5
    filter.frequency.setValueAtTime(dark?1200:2800,at)
    filter.frequency.exponentialRampToValueAtTime(dark?420:690,at+duration)
    filter.connect(out)
    this.tone(filter,at,hz(midi),duration,level)
    this.tone(filter,at,hz(midi)*2.006,duration*.48,level*.24,'sine',undefined,.006)
    this.tone(filter,at,hz(midi)*3.012,duration*.20,level*.09,'triangle',undefined,.006)
    window.setTimeout(()=>filter.disconnect(),(at-ctx.currentTime+duration+.12)*1000)
  }

  private shaker(out:AudioNode,at:number,level:number){
    const ctx=this.context,s=ctx.createBufferSource(),high=ctx.createBiquadFilter(),env=ctx.createGain()
    s.buffer=this.sand;high.type='highpass';high.frequency.value=5000
    env.gain.setValueAtTime(.00005,at);env.gain.exponentialRampToValueAtTime(level,at+.009);env.gain.exponentialRampToValueAtTime(.00005,at+.081)
    s.connect(high);high.connect(env);env.connect(out);s.start(at);s.stop(at+.087)
    s.onended=()=>{s.disconnect();high.disconnect();env.disconnect()}
  }

  beat(out:AudioNode,score:ScoreId,step:number,at:number){
    const beat=step%8,bar=Math.floor(step/8)%8,eighth=30/scores[score].bpm
    const chord=chords[bar],melody=tunes[score][bar*2+(beat>=4?1:0)]
    if(score==='night'){
      if(beat===0){
        this.keys(out,roots[bar]+12,at,2.6,.077,true)
        for(const [i,n] of chord.entries())this.keys(out,n,at+.027*i,1.9,.027,true)
      }
      if(beat===0||beat===5){
        const f=hz(melody)
        this.tone(out,at,f,1.54,.086,'sine',undefined,.007)
        this.tone(out,at,f*2.99,.55,.021,'sine',undefined,.005)
        let ambience=this.nightEchoes.get(out)
        if(!ambience){
          const delay=this.context.createDelay(.6),level=this.context.createGain()
          delay.delayTime.value=.235;level.gain.value=.18;delay.connect(level);level.connect(out)
          ambience={delay,level};this.nightEchoes.set(out,ambience)
        }
        this.tone(ambience.delay,at,f,1.34,.064)
      }
      return
    }
    if(beat===0||beat===4||((score==='morning'||score==='build')&&beat===7)){
      const bass=roots[bar]+(beat===4?7:beat===7?12:0)
      this.tone(out,at,hz(bass),eighth*(beat===7?.78:2.1),beat===7?.055:.117,'sine',undefined,.022)
    }
    if(beat%2===1||((score==='build'||score==='morning')&&beat===4))this.shaker(out,at+(beat%2?.014:0),score==='dusk'?.013:(beat===3||beat===7)?.047:.028)
    if(score==='day'){
      if(beat%2===0)this.keys(out,chord[(beat/2+bar)%4],at,eighth*2.25,.085)
      if(beat===1||beat===5){this.tone(out,at,hz(melody),.39,.095);this.tone(out,at,hz(melody)*3.98,.12,.019)}
    }else if(score==='build'){
      if([0,3,6].includes(beat))for(const [i,n] of chord.entries())this.tone(out,at+i*.011,hz(n+12),.29,.045,'triangle')
      if([1,4,7].includes(beat)){const f=hz(melody-(beat===4?5:0));this.tone(out,at,f,.31,.089);this.tone(out,at,f*3.97,.105,.018)}
    }else{
      if([0,3,6].includes(beat))for(const [i,n] of chord.entries())this.keys(out,n,at+i*(score==='dusk'?.027:.015),eighth*(score==='dusk'?3.4:2.12),.051,score==='dusk')
      if(beat===2||beat===7){const f=hz(melody);this.tone(out,at+.014,f,eighth*2.3,.063);this.tone(out,at+.014,f*2,.19,.016,'triangle')}
    }
  }

  titleChime(out: AudioNode, midi: number) {
    const at = this.context.currentTime, frequency = hz(midi)
    this.tone(out, at, frequency, .84, .064, 'sine', undefined, .009)
    this.tone(out, at + .012, frequency * 2.004, .40, .020, 'sine')
    this.tone(out, at + .026, frequency * 3.01, .24, .007, 'sine')
  }

  effect(out:AudioNode,effect:SoundEffect){
    const now=this.context.currentTime
    if(effect==='hover')this.tone(out,now,505,.12,.038,'sine',710)
    else if(effect==='click'){this.tone(out,now,920,.20,.087,'sine',680);this.tone(out,now+.045,1370,.24,.033)}
    else if(effect==='panel'){this.tone(out,now,315,.32,.059,'sine',625,.045);this.tone(out,now+.06,485,.31,.030,'sine',715,.052)}
    else if(effect==='pet'){this.tone(out,now,337,.26,.086,'triangle',460,.03);this.tone(out,now+.16,458,.29,.067,'sine',386,.022)}
    else if(effect==='reward'){this.tone(out,now,hz(83),.27,.058,'sine');this.tone(out,now+.10,hz(90),.50,.057,'sine')}
    else if(effect==='chime')this.titleChime(out,81)
    else if(effect==='stamp'){
      this.tone(out,now,135,.17,.115,'triangle',68,.005)
      this.tone(out,now+.014,880,.20,.042,'sine',660,.006)
      this.tone(out,now+.033,1320,.29,.025,'sine',undefined,.007)
    }
    else if(effect==='coin'){
      if(now-this.coinAt>.55)this.coinStep=0
      this.coinAt=now
      const frequency=hz(79+Math.min(4,this.coinStep++)*2)
      this.tone(out,now,frequency,.22,.061,'sine',undefined,.004)
      this.tone(out,now+.012,frequency*2.01,.115,.023,'sine',undefined,.004)
    }
    else if(effect==='levelup'){
      for(const [index,midi] of [60,64,67,71,74,79].entries()){
        this.tone(out,now+index*.06,hz(midi),.47,.061,'sine',undefined,.009)
        this.tone(out,now+index*.06+.009,hz(midi)*2.004,.20,.018,'sine',undefined,.006)
      }
    }
    else for(const [i,n] of [65,69,76].entries())this.keys(out,n,now+i*.10,.53,.091)
  }
}

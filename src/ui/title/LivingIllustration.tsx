import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { soundManager } from '../../engine/audio/soundManager'
import { voicePlayer } from '../../engine/audio/voicePlayer'
import { titleVoiceUrl } from '../../engine/audio/voiceCatalog'
import { createResponse, drawResponse, greetingDuration, greetings, refillGreetings, shyGreeting, type PetResponse } from './petFeedback'

const dust = Array.from({ length: 20 }, (_, i) => ({
  x: ((i * 307 + 79) % 1260) / 1280,
  y: ((i * 131 + 23) % 700) / 720,
  r: .8 + (i % 4) * .35, speed: .004 + (i % 6) * .0007,
}))
export function LivingIllustration({ active, wallpaper }: { active: boolean; wallpaper?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null), movement = useRef<HTMLDivElement>(null)
  const target = useRef({ x: 0, y: 0 }), responses = useRef<PetResponse[]>([])
  const taps=useRef<number[]>([]), bag=useRef<string[]>([]), previous=useRef('')
  const dismiss=useRef(0)
  const fade=useRef(0)
  const [fading,setFading]=useState(false)
  const [greeting,setGreeting]=useState<{text:string; at:number} | null>(null)
  const reduced = useRef(false)
  useEffect(()=>{
    if(!active){responses.current=[];taps.current=[];setGreeting(null);voicePlayer.stop('title-pet')}
    return ()=>{window.clearTimeout(dismiss.current);window.clearTimeout(fade.current);voicePlayer.stop('title-pet')}
  },[active])
  useEffect(() => {
    const field = movement.current, c = canvas.current
    if (!field || !c) return
    const g = c.getContext('2d')
    if (!g) return
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onPreference = () => { reduced.current = media.matches }
    onPreference(); media.addEventListener('change', onPreference)
    const resize = () => {
      const width = Math.max(320, Math.min(1600, Math.round(field.offsetWidth * Math.min(devicePixelRatio, 1.2))))
      c.width = width; c.height = Math.round(width * 720 / 1280)
    }
    const ro = new ResizeObserver(resize); ro.observe(field); resize()
    const move = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return
      target.current = {x: (e.clientX / innerWidth - .5) * -20, y: (e.clientY / innerHeight - .5) * -20}
    }
    const reset = () => { target.current = {x: 0, y: 0} }
    window.addEventListener('pointermove',move); document.addEventListener('pointerleave',reset)
    let frame=0, x=0, y=0, last=performance.now()
    const start = last
    const tick=(stamp:number)=>{
      frame=requestAnimationFrame(tick)
      if (document.hidden || (!responses.current.length && stamp-last < 29)) return
      const dt = Math.min(.1,(stamp-last)/1000)
      last=stamp
      const t=(stamp-start)/1000, still=reduced.current
      const follow=1-Math.pow(.92,dt*30)
      x+=((still?0:target.current.x)-x)*follow; y+=((still?0:target.current.y)-y)*follow
      const scale=still?1.05:1.05+.004*(1-Math.cos(t*Math.PI/4))
      field.style.transform='translate3d('+x.toFixed(2)+'px,'+y.toFixed(2)+'px,0) scale('+scale.toFixed(5)+')'
      g.setTransform(c.width/1280,0,0,c.height/720,0,0);g.clearRect(0,0,1280,720)
      const breath=still?.7:.62+.25*Math.sin(t*Math.PI/3)
      for(const [top,bottom,width] of [[1015,372,112],[1180,694,55]]){
        g.save();const grad=g.createLinearGradient(top,0,bottom,635)
        grad.addColorStop(0,'rgba(255,246,211,'+(.10*breath)+')');grad.addColorStop(.64,'rgba(255,239,199,'+(.063*breath)+')');grad.addColorStop(1,'rgba(255,238,192,0)')
        g.fillStyle=grad;g.beginPath();g.moveTo(top-width*.25,0);g.lineTo(top+width*.3,0);g.lineTo(bottom+width*.94,630);g.lineTo(bottom-width*.94,630);g.closePath();g.fill();g.restore()
      }
      const halo=g.createRadialGradient(127,317,4,127,317,54)
      halo.addColorStop(0,'rgba(255,220,155,'+(still?.12:.15+.045*Math.sin(t*1.45))+')');halo.addColorStop(1,'rgba(255,217,144,0)')
      g.fillStyle=halo;g.fillRect(70,260,114,114)
      if(!still){
        dust.forEach((p,i)=>{
          const yy=((p.y-t*p.speed)%1+1)%1*720,xx=p.x*1280+12*Math.sin(t*.25+i)
          g.fillStyle='rgba(255,244,188,'+(.30+.36*Math.pow(Math.sin(t*.48+i),2))+')'
          g.beginPath();g.arc(xx,yy,p.r,0,Math.PI*2);g.fill()
        })
        const phase=(t%4)/4
        if(phase<.75){
          g.save();g.strokeStyle='rgba(212,249,255,'+(.65*Math.sin(phase/.75*Math.PI))+')';g.lineWidth=1.05
          g.beginPath();g.arc(1089+Math.sin(phase*7)*7,237-phase*51,2+phase*5,0,Math.PI*2);g.stroke();g.restore()
        }
      }
      if(responses.current.length){
        responses.current=responses.current.filter(p=>stamp-p.at<1500)
        for(const response of responses.current)drawResponse(g,response,Math.max(0,(stamp-response.at)/1000),still)
      }
    }
    frame=requestAnimationFrame(tick)
    return ()=>{ cancelAnimationFrame(frame);ro.disconnect();media.removeEventListener('change',onPreference);window.removeEventListener('pointermove',move);document.removeEventListener('pointerleave',reset) }
  },[])
  function pet(event: MouseEvent<HTMLButtonElement>) {
    const bounds=canvas.current?.getBoundingClientRect()
    if(!bounds?.width||!bounds.height)return
    // The bounding box includes the cropped cover image, parent zoom and current parallax.
    const x=event.detail===0?835:(event.clientX-bounds.left)*1280/bounds.width
    const y=event.detail===0?490:(event.clientY-bounds.top)*720/bounds.height
    const at=performance.now()
    responses.current=[...responses.current.slice(-5),createResponse(x,y,at)]
    taps.current=[...taps.current.filter(t=>at-t<=2500).slice(-2),at]
    let text=shyGreeting
    if(taps.current.length<3){
      if(!bag.current.length)bag.current=refillGreetings(previous.current)
      text=bag.current.pop()!
      previous.current=text
    }
    setGreeting({text,at})
    void voicePlayer.play(titleVoiceUrl(text===shyGreeting ? 'shy' : greetings.indexOf(text)),'title-pet')
    setFading(false)
    window.clearTimeout(fade.current)
    fade.current=window.setTimeout(()=>setFading(true),greetingDuration-350)
    window.clearTimeout(dismiss.current)
    dismiss.current=window.setTimeout(()=>setGreeting(null),greetingDuration)
    void soundManager.unlock().then(()=>soundManager.playTitleChime())
  }
  return <div className="title-art-stage">
    <div className="title-art-sizing"><div className="title-art-zoom"><div className="title-art-motion" ref={movement}>
      <div className="title-art-picture" style={wallpaper ? { backgroundImage:'url("'+wallpaper+'")' } : undefined} aria-hidden="true"/>
      <canvas className="title-art-effects" ref={canvas} aria-hidden="true"/>
      {active&&<button type="button" className="title-whale-hotspot" aria-label="摸摸大肥鱼和鲸鱼玩偶" onClick={pet}/>}
    </div></div></div>
    <div className="title-greeting-anchor" aria-live="polite" aria-atomic="true">
      {active&&greeting&&<span className={'title-greeting'+(fading?' is-fading':'')}><span key={greeting.at} className="title-greeting-text">{greeting.text}</span></span>}
    </div>
  </div>
}

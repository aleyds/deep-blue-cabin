"""Real pointer, touch, keyboard, canvas, and Web Audio checks for the V3 title."""
import argparse
import json
from datetime import datetime
from pathlib import Path
from playwright.sync_api import sync_playwright
from memory_title import OUT, btn, enter_from_menu, go_home, room, strip, tap, title, watch


PROBE = """(() => {
  const p=window.titleProbe={clicks:[],haze:[],motes:[],signs:[],stroke:0,notes:[],frame:0,scales:[],boxes:0,boxAge:0};
  const pitches=[349.228231,440,659.255114,523.251131,587.329536,783.990872,880];
  const fn=AudioParam.prototype.setValueAtTime;
  AudioParam.prototype.setValueAtTime=function(value,at,...other){
    if(pitches.some(hz=>Math.abs(value-hz)<.002))p.notes.push({hz:value,at});
    return fn.call(this,value,at,...other);
  };
  document.addEventListener('click',e=>{
    if(!e.target.closest('.title-whale-hotspot'))return;
    const r=document.querySelector('.title-art-effects').getBoundingClientRect();
    p.clicks.push({x:e.detail?(e.clientX-r.x)*1280/r.width:835,y:e.detail?(e.clientY-r.y)*720/r.height:490,at:performance.now()});
  },true);
  const proto=CanvasRenderingContext2D.prototype;
  for(const method of ['clearRect','fillRect','fillText','stroke']){
    const original=proto[method];
    proto[method]=function(...args){
      if(this.canvas.classList.contains('title-art-effects')&&p.clicks.length){
        if(method==='clearRect'){
          p.frame++;p.scales.push({t:performance.now(),s:new DOMMatrix(getComputedStyle(this.canvas.parentElement).transform).a});
        }
        if(this.globalCompositeOperation==='lighter'){
          const tr=this.getTransform(), x=tr.e*1280/this.canvas.width,y=tr.f*720/this.canvas.height;
          const point={x,y,at:performance.now(),a:this.globalAlpha,frame:p.frame};
          if(method==='fillRect'&&args[2]>=11)p.haze.push(point);
          if(method==='fillRect'&&args[2]<=7.01)p.motes.push(point);
          if(method==='fillText')p.signs.push({...point,glyph:args[0]});
          if(method==='stroke')p.stroke++;
        }
      }
      return original.apply(this,args);
    }
  }
  document.addEventListener('DOMContentLoaded',()=>{
    let previous=null;
    new MutationObserver(()=>{
      const box=document.querySelector('.title-greeting');
      if(box!==previous){if(box)p.boxes++;else if(previous)p.boxAge=performance.now()-p.clicks.at(-1).at;previous=box}
    }).observe(document.documentElement,{childList:true,subtree:true})
  },{once:true});
})()"""

def shot(page,name):
    path=OUT/('playtest-title-touch'+name+'.jpg')
    page.screenshot(path=path,type='jpeg',quality=80,timeout=45000)
    assert path.stat().st_size<350_000
    return {'file':path.name,'bytes':path.stat().st_size,'quality':80}


def select_spot(page,x,y,is_mobile):
    p=page.evaluate("""([x,y])=>{
      const c=document.querySelector('.title-art-effects').getBoundingClientRect();
      const px=c.x+x*c.width/1280,py=c.y+y*c.height/720;
      return {x:px,y:py,hit:!!document.elementFromPoint(px,py)?.closest('.title-whale-hotspot')};
    }""",[x,y])
    assert p['hit'],p
    if is_mobile: page.touchscreen.tap(p['x'],p['y'])
    else: page.mouse.click(p['x'],p['y'])
    page.wait_for_function("""()=>{const p=titleProbe,c=p.clicks.at(-1);return p.haze.some(h=>h.at>=c.at&&Math.hypot(h.x-c.x,h.y-c.y)<.1)}""")
    return page.evaluate("""()=>{const p=titleProbe,c=p.clicks.at(-1),hit=p.haze.find(o=>o.at>=c.at&&Math.hypot(o.x-c.x,o.y-c.y)<.1);
      return {x:c.x,y:c.y,error:Math.hypot(hit.x-c.x,hit.y-c.y),filter:getComputedStyle(document.querySelector('.title-art-picture')).filter};}""")


def no_overlap(page):
    result=page.evaluate("""()=>{
      const b=document.querySelector('.title-greeting').getBoundingClientRect();
      const m=document.querySelector('.title-menu').getBoundingClientRect(),p=document.querySelector('.title-art-effects').getBoundingClientRect();
      const f={left:p.x+785*p.width/1280,top:p.y+329*p.height/720,right:p.x+952*p.width/1280,bottom:p.y+439*p.height/720};
      const area=r=>Math.max(0,Math.min(r.right,b.right)-Math.max(r.left,b.left))*Math.max(0,Math.min(r.bottom,b.bottom)-Math.max(r.top,b.top));
      return {menu:area(m),face:area(f),logo:area(document.querySelector('.title-brand').getBoundingClientRect()),
        inside:b.left>=0 && b.top>=0 && b.right<=innerWidth && b.bottom<=innerHeight};
    }""")
    assert result=={'menu':0,'face':0,'logo':0,'inside':True},result
    return result


def interactions(browser,url,width,height,errors,out,touch=False):
    ctx=browser.new_context(viewport={'width':width,'height':height},device_scale_factor=1,has_touch=touch,is_mobile=touch)
    page=watch(ctx,errors)
    page.add_init_script(script=PROBE)
    page.add_init_script(script="localStorage.setItem('deep-blue-cabin.audio.v2',JSON.stringify({muted:false,bgmVolume:0,sfxVolume:.9}))")
    page.goto(url); title(page)
    page.wait_for_function("getComputedStyle(document.querySelector('.title-arrival')).opacity==='0'")
    if not touch: page.mouse.move(width*.92, height*.30);page.wait_for_timeout(300)
    points=[]
    # Under a portrait crop the fluke can leave the frame; the hair and plush remain visible.
    points.append(select_spot(page,848,363,touch))
    first=page.locator('.title-greeting').inner_text()
    points.append(select_spot(page,820,490,touch))
    second=page.locator('.title-greeting').inner_text()
    assert first!=second
    if width>=390:
        page.wait_for_function("Number(getComputedStyle(document.querySelector('.title-greeting')).opacity)>.98")
        screenshot=shot(page,'-mobile' if touch else '')
    else: screenshot=None
    geometry=no_overlap(page)
    point=(899,399) if touch else (1090,554)
    points.append(select_spot(page,*point,touch))
    assert '长不高' in page.locator('.title-greeting').inner_text()
    page.wait_for_function('!document.querySelector(".title-greeting")',timeout=5000)
    duration=page.evaluate('titleProbe.boxAge')
    assert 3000<=duration<3600 and page.evaluate('titleProbe.boxes')==1,duration
    # Keep the true room score silent in this profile to isolate the five pitched chimes.
    hot=btn(page,'摸摸大肥鱼和鲸鱼玩偶'); hot.focus(); page.keyboard.press('Space')
    page.wait_for_function("""()=>{const p=titleProbe,c=p.clicks.at(-1);return p.haze.some(o=>o.at>=c.at&&Math.abs(o.x-835)<.01&&Math.abs(o.y-490)<.01)}""")
    normal=page.locator('.title-greeting').inner_text()
    assert normal not in (first,second) and '长不高' not in normal
    page.keyboard.press('Space')
    page.wait_for_timeout(180)
    proof=page.evaluate("""()=>{const p=titleProbe, click=p.clicks[0], limit=p.clicks[1].at;
      const sample=p.signs.find(o=>o.at<limit).frame;
      const ageSamples=[];
      for(let i=0;i<p.scales.length;i++){
        const a=p.scales[i],b=p.scales.slice(i+1).find(v=>v.t-a.t>=80);
        if(b)ageSamples.push(Math.abs(b.s-a.s)/((b.t-a.t)/1000));
      }
      return {firstMotes:p.motes.filter(v=>v.frame===sample).length+p.signs.filter(v=>v.frame===sample).length,
      symbols:[...new Set(p.signs.map(o=>o.glyph))],maxHalo:Math.max(...p.haze.map(v=>v.a)),ringStrokes:p.stroke,
      boxMounts:p.boxes,backgroundScaleRate:Math.max(...ageSamples),
      chimes:p.notes.filter(v=>[523.251131,587.329536,659.255114,783.990872,880].some(f=>Math.abs(f-v.hz)<.002)).map(v=>Math.round(v.hz)),
      pearl:getComputedStyle(document.querySelector('.title-greeting')).backgroundColor};}""")
    assert 6<=proof['firstMotes']<=9 and proof['ringStrokes']==0 and proof['maxHalo']<=.24,proof
    assert set(proof['symbols'])==set('♡♪✦') and proof['chimes'][:5]==[523,587,659,784,880],proof
    assert proof['boxMounts']==2 and proof['backgroundScaleRate']<.012 and '255, 252, 246' in proof['pearl'],proof
    assert all(p['error']<.1 and p['filter']=='none' for p in points)
    out[f'{width}x{height}']={'input':'touch' if touch else 'mouse','points':points,'keyboardPlushAnchor':True,
        'threeTapLine':True,'greetingLifetimeMs':round(duration),'nonrepeating':True,'bubbleBounds':geometry,**proof,
        **({'screenshot':screenshot} if screenshot else {})}
    ctx.close()


def count_chords(page):
    notes=page.evaluate('titleProbe.notes')
    pitches=[349.228231,440,659.255114]
    by_pitch=[[n['at'] for n in notes if abs(n['hz']-hz)<.002] for hz in pitches]
    return sum(min([sum(abs(t-(start+delay))<.002 for t in group) for delay,group in zip([0,.1,.2],by_pitch)])
               for start in set(by_pitch[0]))


def audio(browser,url,errors,out):
    ctx=browser.new_context(viewport={'width':1120,'height':720})
    page=watch(ctx,errors)
    page.add_init_script(script=PROBE)
    # Retain live SFX gain, while removing musical notes that happen to have the same pitches.
    page.add_init_script(script="""localStorage.setItem('deep-blue-cabin.audio.v2',JSON.stringify({muted:false,bgmVolume:0,sfxVolume:.9}))""")
    page.goto(url);title(page)
    def start(label): page.evaluate('titleProbe.notes=[]');enter_from_menu(page,label)
    def one(key):
        count=count_chords(page)
        assert count==1,(key,count,page.evaluate('titleProbe.notes'))
        out[key]=count
    start('新的开始');one('coldNew');go_home(page)
    start('继续陪伴');one('continue');go_home(page)
    strip(page,'读取记忆').click()
    page.evaluate('titleProbe.notes=[]')
    tap(page,'读取槽位 1');room(page);one('load');go_home(page)
    for _ in range(3):
        enter_from_menu(page,'新的开始');go_home(page)
    page.evaluate('titleProbe.notes=[]')
    strip(page,'新的开始').click();tap(page,'覆盖槽位 4')
    page.get_by_role('alertdialog').get_by_role('button',name='取消',exact=True).click()
    assert count_chords(page)==0
    out['fullSlotCancelled']=0
    tap(page,'覆盖槽位 4');tap(page,'确认覆盖槽位 4');room(page,new_slot=True);one('fullSlotConfirmed')
    ctx.close()


def main():
    parser=argparse.ArgumentParser();parser.add_argument('url');args=parser.parse_args()
    out={'url':args.url,'testedAt':datetime.now().astimezone().isoformat(),'checks':{},'audioArpeggios':{},'errors':[]}
    OUT.mkdir(parents=True,exist_ok=True)
    with sync_playwright() as p:
        chrome=Path('C:/Program Files/Google/Chrome/Application/chrome.exe')
        browser=p.chromium.launch(executable_path=str(chrome) if chrome.exists() else None,headless=True,
            args=['--enable-unsafe-swiftshader','--disable-background-timer-throttling'])
        try:
            interactions(browser,args.url,1440,900,out['errors'],out['checks'])
            interactions(browser,args.url,390,844,out['errors'],out['checks'],True)
            audio(browser,args.url,out['errors'],out['audioArpeggios'])
            assert not out['errors'],out['errors']
            out['passed']=True
        except Exception as e:
            out['passed']=False;out['failure']=str(e);raise
        finally:
            browser.close();(OUT/'title-touch-verification.json').write_text(json.dumps(out,ensure_ascii=False,indent=2),encoding='utf-8')
    print(json.dumps(out,ensure_ascii=True,indent=2))


if __name__=='__main__':main()

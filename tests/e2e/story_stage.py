"""Exercise the production StoryStage on a Vite development URL in isolation."""
import json
import sys
from datetime import datetime
from pathlib import Path
from playwright.sync_api import sync_playwright

URL = (sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:5192').rstrip('/')
IDS = ['ch01_morning', 'ch02_desk_cocoa', 'ch03_payday_parfait', 'ch04_rainy_quilt', 'ch05_starlight_promise']
PORTRAIT_FRAMES = {'normal', 'happy', 'laugh', 'shy', 'surprised', 'sleepy', 'talk', 'blink'}
RIG_PATH = '/assets/live2d/dafeiyu/'


def boot(browser, mobile=False, reduced=False, disable_gl=False):
    context = browser.new_context(viewport={'width':390,'height':844} if mobile else {'width':1280,'height':760},
                                  reduced_motion='reduce' if reduced else 'no-preference', device_scale_factor=1)
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda msg: errors.append(str(msg)))
    page.on('console', lambda msg: errors.append(msg.text) if msg.type=='error' else None)
    if disable_gl:
        page.add_init_script("""const get=HTMLCanvasElement.prototype.getContext;
          HTMLCanvasElement.prototype.getContext=function(type,...options){return type==='webgl2'?null:get.call(this,type,...options)}""")
    page.route('**/src/main.tsx*', lambda route: route.fulfill(content_type='application/javascript',body='')
               if route.request.resource_type=='script' else route.continue_())
    page.goto(URL+'/')
    page.evaluate(r"""async() => {
      document.body.style.cssText='margin:0;background:#839eab';
      const button=document.createElement('button');button.id='source';button.textContent='重温剧情';document.body.prepend(button);
      const main=await(await fetch('/src/main.tsx')).text();
      const chapter=await(await fetch('/src/ui/story/StoryStage.tsx')).text();
      const load=async(text,pattern)=>(await import(text.match(pattern)[1])).default;
      const react=await load(chapter,/from "([^"]*\/react\.js[^"]*)"/);
      const client=await load(main,/from "([^"]*\/react-dom_client\.js[^"]*)"/);
      const {StoryStage}=await import('/src/ui/story/StoryStage.tsx');
      const storyData=(await import('/src/data/storyChapters.ts')).storyChapters;
      const root=client.createRoot(document.querySelector('#root'));
      const nativeRAF=requestAnimationFrame.bind(window);
      window.drawCosts=[];
      window.requestAnimationFrame=f=>nativeRAF(t=>{
        if(f.name!=='draw')return f(t);
        const then=performance.now();try{return f(t)}finally{drawCosts.push(performance.now()-then)}
      });
      window.openStage=(id,mode)=>{
        document.querySelector('#source').focus();
        window.events=[];window.cues=[];window.chapterData=storyData[id];
        root.render(react.createElement(StoryStage,{id,portraitMode:mode,freshCg:true,
          onReveal:()=>events.push('cg'),onFinish:c=>{events.push(c);root.render(null)}}));
      };
      new MutationObserver(records=>{for(const r of records) if(r.target.matches('.story-portrait')) {
        const {cue,emotion,speaking}=r.target.dataset;cues.push([performance.now(),cue,emotion,speaking]);
      }}).observe(document.body,{subtree:true,attributes:true,attributeFilter:['data-cue','data-speaking']});
    }""")
    return context,page,errors


def start(page, story, mode):
    page.evaluate('([id,mode])=>openStage(id,mode)',[story,mode])
    page.wait_for_selector('.story-stage[open]')
    assert page.locator('.story-stage').evaluate('e=>e.matches(":modal")')


def finish_line(page):
    if page.locator('.story-stage').get_attribute('data-complete') != 'true':
        page.locator('.story-next').click()


def check_focused_source(page):
    page.wait_for_selector('.story-stage',state='detached')
    page.wait_for_function("document.activeElement.id==='source'")


def run():
    with sync_playwright() as p:
        chrome=Path('C:/Program Files/Google/Chrome/Application/chrome.exe')
        browser=p.chromium.launch(executable_path=str(chrome) if chrome.exists() else None,
                                  args=['--enable-unsafe-swiftshader'],headless=True)
        ctx,page,errors=boot(browser)
        portrait_requests=[]
        rig_requests=[]
        def record_assets(request):
            if '/assets/portraits/' in request.url:
                portrait_requests.append(request.url.split('/assets/portraits/', 1)[1])
            if RIG_PATH in request.url:
                rig_requests.append(request.url.split(RIG_PATH, 1)[1])
        page.on('request', record_assets)
        with page.expect_response(lambda response: response.url.endswith(RIG_PATH + 'rig.json')) as rig_response:
            start(page,IDS[0],'mesh')
        page.wait_for_selector('.story-art-mesh[data-ready=true]')
        page.wait_for_function("""cues.some(r=>r[1]==='closed-mouth') && cues.some(r=>r[1]==='open-mouth')""")
        complete=page.locator('.story-stage[data-complete=true]')
        complete.wait_for()
        # Finishing the text does not stop the voice. The idle cue starts after speech ends.
        page.wait_for_selector('.story-portrait[data-speaking=false]',timeout=12000)
        page.wait_for_function("""cues.some(r=>r[1]==='blink')""",timeout=8500)
        page.wait_for_function("""cues.at(-1)[1]==='rest'""")
        sample=page.evaluate("""() => {
          const i=cues.findIndex(r=>r[1]==='blink'), j=cues.findIndex((r,n)=>n>i&&r[1]==='rest');
          const costs=drawCosts.slice(5).sort((a,b)=>a-b);
          return {blinkMs:Math.round(cues[j][0]-cues[i][0]), submitMedianMs:costs[Math.floor(costs.length*.5)],
            submitP95Ms:costs[Math.floor(costs.length*.95)], samples:costs.length,
            cacheLoads:[...performance.getEntriesByType('resource')].filter(e=>e.name.includes('/assets/portraits/')).length}
        }""")
        assert 65<=sample['blinkMs']<=350, sample
        assert set(portrait_requests)=={f'dafeiyu_{frame}.webp' for frame in PORTRAIT_FRAMES}, portrait_requests
        rig = rig_response.value.json()
        part_requests = {part['src'] for part in rig['parts']}
        assert len(rig['parts'])==len(part_requests)==56
        assert sorted(rig_requests)==sorted({'rig.json', *part_requests}), rig_requests
        sample['live2dParts'] = len(part_requests)
        page.get_by_role('button',name='自动',exact=True).click()
        page.wait_for_function("document.querySelector('.story-stage').dataset.step==='1'",timeout=6500)
        page.get_by_role('button',name='自动',exact=True).click()
        page.get_by_role('button',name='回顾').click()
        assert page.get_by_role('region',name='本章回顾').is_visible()
        page.keyboard.press('Escape');check_focused_source(page)
        assert page.evaluate('events')==['cg',None]
        cases=0
        for story in IDS:
            for answer in [0,1]:
                start(page,story,'layered' if answer else 'mesh')
                if answer:
                    page.wait_for_selector('.story-art-layered img:nth-child(2)',state='attached')
                else:
                    page.wait_for_selector('.story-art-mesh[data-ready=true]')
                for index in range(8):
                    assert page.locator('.story-stage').get_attribute('data-step')==str(index)
                    finish_line(page)
                    if index==3:
                        opts=page.locator('.story-choices button')
                        assert opts.count()==2
                        opts.nth(answer).click()
                        assert page.locator('.story-line').get_attribute('aria-label')==page.evaluate(
                            'n=>chapterData.answers[n].reply.text',answer)
                    elif index==6:
                        assert page.locator('.story-stage').get_attribute('data-phase')=='cg'
                        assert page.locator('.story-cg').evaluate('img=>img.complete&&img.naturalWidth===1672')
                        page.get_by_role('button',name='赏图').click()
                        assert page.locator('.story-dialogue').count()==0
                        page.get_by_role('button',name='恢复剧情界面').click()
                        page.locator('.story-next').click()
                    else:
                        page.locator('.story-next').click()
                check_focused_source(page)
                assert page.evaluate('events')==['cg',answer]
                cases+=1
        start(page,IDS[0],'mesh')
        canvas=page.locator('.story-art-mesh[data-ready=true]');canvas.wait_for()
        canvas.evaluate("node=>node.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext()")
        page.wait_for_selector('.story-portrait[data-portrait=layered]')
        page.get_by_role('button',name='赏图').click()
        page.keyboard.press('Escape');check_focused_source(page)
        assert not errors,errors
        ctx.close()
        for reduced,disabled in [(True,False),(False,True)]:
            ctx,page,issues=boot(browser,mobile=True,reduced=reduced,disable_gl=disabled)
            start(page,IDS[0],'mesh')
            page.wait_for_selector('.story-portrait[data-portrait=layered]')
            assert page.evaluate('document.documentElement.scrollWidth')==390
            page.wait_for_function("cues.some(r=>r[1]==='open-mouth') && cues.some(r=>r[1]==='closed-mouth')")
            page.get_by_role('button',name='跳过本章').click()
            check_focused_source(page)
            assert page.evaluate('events')==['cg',None] and not issues,(issues,page.evaluate('events'))
            ctx.close()
        browser.close()
        report={'url':URL,'generated':datetime.now().astimezone().isoformat(),'routes':cases,'meshSamples':sample,
                'metric':'CPU time of the requestAnimationFrame draw callback, Chrome headless with WebGL2.',
                'fallback':['reduced motion','unavailable WebGL2','context loss'],'consoleErrors':errors}
        dest=Path(__file__).resolve().parents[2]/'docs/qa/story-stage-verification.json'
        dest.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
        print(json.dumps(report,ensure_ascii=False))

if __name__=='__main__':
    run()

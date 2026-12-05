"""Isolated V3.2 work renderer: actual GPU mix, fixed background, and fallback paths."""
import argparse
import io
import json
import re
from pathlib import Path

from PIL import Image, ImageChops
from playwright.sync_api import sync_playwright

QA = Path(__file__).resolve().parents[2] / 'docs/qa'
FRAME_A = '/assets/jobs/job_aquarium_proofread.webp'
FRAME_B = '/assets/jobs/job_aquarium_proofread_b.webp'


def dependency(source, name):
    matches = re.findall(r'["\']([^"\']*/' + re.escape(name) + r'\.js(?:\?[^"\']*)?)["\']', source)
    assert matches, 'Vite dependency missing: ' + name
    return matches[0]


def mount(page, url, scenario):
    page.goto(url)
    page.locator('.world canvas[data-ready=true]').wait_for(timeout=60000)
    if scenario == 'reduced':
        page.emulate_media(reduced_motion='reduce')
    if scenario == 'no-webgl':
        page.evaluate("""() => {
          const native = HTMLCanvasElement.prototype.getContext;
          HTMLCanvasElement.prototype.getContext = function(kind, options) {
            if(kind === 'webgl2' && this.closest('#renderer-probe')) return null;
            return native.call(this,kind,options);
          };
        }""")
    source = page.request.get(url + '/src/ui/work/WorkStageCanvas.tsx').text()
    main = page.request.get(url + '/src/main.tsx').text()
    react = dependency(source, 'react')
    dom = dependency(main, 'react-dom_client')
    page.evaluate("""async ({react,dom,frameA,frameB}) => {
      const [reactModule,domModule,{WorkStageCanvas}] = await Promise.all([
        import(react),import(dom),import('/src/ui/work/WorkStageCanvas.tsx')]);
      const createElement=reactModule.createElement ?? reactModule.default.createElement;
      const createRoot=domModule.createRoot ?? domModule.default.createRoot;
      const style = document.createElement('style');
      style.textContent = '#renderer-probe{position:fixed;inset:0;z-index:2147483000;background:#183248}'
        +'#renderer-probe .work-stage-art{position:absolute;inset:0;width:100%;height:100%;overflow:hidden;transform:none!important}'
        +'#renderer-probe canvas,#renderer-probe img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;transform:none!important}';
      document.head.append(style);
      const host = document.createElement('div'); host.id='renderer-probe'; document.body.append(host);
      const root = createRoot(host);
      window.__probeRender = settled => root.render(createElement(WorkStageCanvas,{frameA,frameB,settled}));
      window.__probeRender(false);
    }""", {'react': react, 'dom': dom, 'frameA': FRAME_A, 'frameB': FRAME_B})
    art = page.locator('#renderer-probe .work-stage-art')
    art.locator('[data-ready=true]').wait_for() if art.get_attribute('data-ready') is None else page.wait_for_function(
        "document.querySelector('#renderer-probe .work-stage-art')?.dataset.ready==='true'")
    return art


def mix_wait(page, high):
    page.wait_for_function("""high => {
      const mix=Number(document.querySelector('#renderer-probe .work-stage-art').dataset.actionMix);
      return high ? mix>.86 : mix<.02;
    }""", arg=high)


def settled_pose_samples(page, art):
    """Use real decoded B pixels where feathering would visibly retain the A pose."""
    samples = page.evaluate("""async ({frameA,frameB}) => {
      const {localMotionMask,loadWorkFrame}=await import('/src/ui/work/workStageMotion.ts');
      const images=await Promise.all([frameA,frameB].map(loadWorkFrame));
      const box=document.querySelector('#renderer-probe .work-stage-art').getBoundingClientRect();
      const width=Math.round(box.width),height=Math.round(box.height);
      const imageAspect=images[0].naturalWidth/images[0].naturalHeight,aspect=width/height;
      const spanX=Math.min(1,aspect/imageAspect),spanY=Math.min(1,imageAspect/aspect);
      const pixels=images.map(image=>{
        const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
        const ctx=canvas.getContext('2d');
        ctx.drawImage(image,(1-spanX)*image.naturalWidth/2,(1-spanY)*image.naturalHeight/2,
          image.naturalWidth*spanX,image.naturalHeight*spanY,0,0,width,height);
        return ctx.getImageData(0,0,width,height).data;
      });
      const regions={left_hand:[.42,.66,.50,.79],right_hand:[.57,.69,.66,.84],collar_and_apron:[.49,.55,.61,.78]};
      return Object.entries(regions).flatMap(([region,bounds])=>{
        const candidates=[];
        for(let y=Math.ceil(bounds[1]*height);y<bounds[3]*height;y++){
          for(let x=Math.ceil(bounds[0]*width);x<bounds[2]*width;x++){
            const u=((x+.5)/width-.5)*spanX+.5,v=((y+.5)/height-.5)*spanY+.5;
            const mask=localMotionMask(u,v),at=4*(y*width+x);
            const a=Array.from(pixels[0].slice(at,at+3)),b=Array.from(pixels[1].slice(at,at+3));
            const delta=Math.max(...a.map((value,i)=>Math.abs(value-b[i]))),ghostDelta=delta*(1-mask);
            if(mask<.85 && ghostDelta>24){
              const neighbor=4*(y*width+Math.min(width-1,x+1));
              const variation=Math.max(...b.map((value,i)=>Math.abs(value-pixels[1][neighbor+i])));
              if(variation<35)candidates.push({region,x,y,mask,sourceDelta:delta,ghostDelta,frameA:a,frameB:b});
            }
          }
        }
        candidates.sort((a,b)=>b.ghostDelta-a.ghostDelta);
        const selected=[];
        for(const candidate of candidates){
          if(selected.every(other=>Math.hypot(other.x-candidate.x,other.y-candidate.y)>8))selected.push(candidate);
          if(selected.length===8)break;
        }
        if(!selected.length)throw new Error('No significant low-mask B pose samples in '+region);
        return selected;
      });
    }""", {'frameA': FRAME_A, 'frameB': FRAME_B})
    actual=Image.open(io.BytesIO(art.screenshot(type='png'))).convert('RGB')
    for sample in samples:
        rgb=actual.getpixel((sample['x'],sample['y']))
        error=max(abs(rgb[i]-sample['frameB'][i]) for i in range(3))
        sample['actualRGB']=rgb
        sample['bError']=error
        assert error<=16, ('settled B still includes A pose',sample)
    return samples


def exercise(browser, url, scenario):
    context = browser.new_context(viewport={'width': 1280, 'height': 720}, locale='zh-CN')
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('console', lambda message: errors.append(message.text) if message.type == 'error' else None)
    page.set_default_timeout(22000)
    result = {'scenario': scenario}
    try:
        art = mount(page, url, scenario)
        expected = 'layered' if scenario in ('reduced', 'no-webgl') else 'mesh'
        assert art.get_attribute('data-work-renderer') == expected
        result['renderer'] = expected
        if expected == 'mesh':
            assert art.locator('canvas[data-work-renderer=mesh][data-ready=true]').count() == 1
        else:
            sources = art.locator('img').evaluate_all('list=>list.map(i=>i.getAttribute("src"))')
            assert FRAME_A in sources and FRAME_B in sources, sources
            result['bothDecodedFrames'] = sources
        mix_wait(page, False)
        a = Image.open(io.BytesIO(art.screenshot(type='png'))).convert('RGB')
        mix_wait(page, True)
        b = Image.open(io.BytesIO(art.screenshot(type='png'))).convert('RGB')
        for u, v in ((.1,.2),(.2,.5),(.5,.94),(.99,.6)):
            x, y = round(u*a.width), round(v*a.height)
            bounds = (max(0,x-3),max(0,y-3),min(a.width,x+4),min(a.height,y+4))
            assert ImageChops.difference(a.crop(bounds),b.crop(bounds)).getbbox() is None, (scenario,u,v)
        region=(round(a.width*.34),round(a.height*.06),round(a.width*.98),round(a.height*.88))
        assert ImageChops.difference(a.crop(region),b.crop(region)).getbbox() is not None
        result['fixedBackgroundPatches'] = 4
        result['actualCharacterPixelsChanged'] = True
        if scenario == 'context-loss':
            art.locator('canvas').evaluate("element=>element.dispatchEvent(new Event('webglcontextlost',{cancelable:true}))")
            page.wait_for_function("document.querySelector('#renderer-probe .work-stage-art')?.dataset.workRenderer==='layered'")
            assert art.locator('img').count() >= 2
            result['afterContextLoss'] = 'layered'
        page.evaluate('window.__probeRender(true)')
        page.wait_for_function("Number(document.querySelector('#renderer-probe .work-stage-art').dataset.actionMix)>.99")
        # Both action mix and local motion damp out; pixel checks happen after that transition.
        page.wait_for_timeout(900)
        result['settledMix'] = float(art.get_attribute('data-action-mix'))
        result['settledPoseSamples']=settled_pose_samples(page,art)
        result['settledMaxBPixelError']=max(sample['bError'] for sample in result['settledPoseSamples'])
        data = art.screenshot(type='jpeg', quality=80, timeout=60000)
        assert len(data)<350000, (scenario,len(data))
        name='v32-renderer-'+scenario+'-temp.jpg'
        (QA/name).write_bytes(data)
        result['temporaryScreenshot']={'file':name,'bytes':len(data),'quality':80}
        assert not errors, errors
        result['consoleErrors']=errors
        return result
    finally:
        context.close()


if __name__ == '__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('url',nargs='?',default='http://127.0.0.1:5192')
    args=parser.parse_args()
    with sync_playwright() as playwright:
        browser=playwright.chromium.launch(channel='chrome',args=['--enable-unsafe-swiftshader'])
        try:
            results=[]
            for scenario in ('mesh','reduced','no-webgl','context-loss'):
                result=exercise(browser,args.url.rstrip('/'),scenario)
                results.append(result)
                brief={key:value for key,value in result.items() if key!='settledPoseSamples'}
                brief['settledPoseSampleCount']=len(result['settledPoseSamples'])
                print(json.dumps(brief,ensure_ascii=False),flush=True)
            (QA/'v32-renderer.json').write_text(json.dumps(results,ensure_ascii=False,indent=2),encoding='utf-8')
        finally:
            browser.close()

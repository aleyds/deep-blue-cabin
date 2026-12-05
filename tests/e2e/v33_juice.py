"""Isolated real-browser checks for UI juice, native dialogs, and effect cleanup."""
import argparse
import io
import json
import re
from pathlib import Path

from PIL import Image, ImageChops
from playwright.sync_api import sync_playwright

QA=Path(__file__).resolve().parents[2]/'docs/qa'


def dependency(source,name):
    found=re.findall(r'["\']([^"\']*/'+re.escape(name)+r'\.js(?:\?[^"\']*)?)["\']',source)
    assert found,name
    return found[0]


def source_module(source,path):
    found=re.findall(r'["\']('+re.escape(path)+r'(?:\?[^"\']*)?)["\']',source)
    assert found,path
    return found[0]


def mount(page,url,scenario):
    html=page.request.get(url+'/').text()
    html=re.sub(r'<script\b[^>]*\bsrc=["\']/src/main\.tsx(?:\?[^"\']*)?["\'][^>]*>\s*</script>','',html)
    assert '/src/main.tsx' not in html
    # This component-only fixture needs Vite's style helpers, but no HMR socket.
    client="""const styles=new Map();export function createHotContext(){return {data:{},accept(){},dispose(){},prune(){},invalidate(){},on(){},send(){}}}
      export function updateStyle(id,css){let node=styles.get(id);if(!node){node=document.createElement('style');styles.set(id,node);document.head.append(node)}node.textContent=css}
      export function removeStyle(id){styles.get(id)?.remove();styles.delete(id)}
      export function injectQuery(url){return url}"""
    page.route('**/@vite/client*',lambda route:route.fulfill(status=200,content_type='text/javascript',body=client))
    page.route('**/__v33_juice_fixture',lambda route:route.fulfill(status=200,content_type='text/html',body=html))
    if scenario=='reduced':page.emulate_media(reduced_motion='reduce')
    page.goto(url+'/__v33_juice_fixture')
    page.wait_for_function("typeof window.$RefreshReg$==='function'")
    if scenario=='no-popover':
        page.evaluate("Object.defineProperty(HTMLElement.prototype,'showPopover',{value:undefined,configurable:true})")
    source=page.request.get(url+'/src/ui/effects/UiJuiceLayer.tsx').text()
    main=page.request.get(url+'/src/main.tsx').text()
    page.evaluate("""async ({react,dom,busPath,soundPath})=>{
      const [reactModule,domModule,{UiJuiceLayer},bus,{soundManager}]=await Promise.all([
        import(react),import(dom),import('/src/ui/effects/UiJuiceLayer.tsx'),
        import(busPath),import(soundPath)]);
      const createElement=reactModule.createElement??reactModule.default.createElement;
      const createRoot=domModule.createRoot??domModule.default.createRoot;
      document.body.style.cssText='margin:0;background:#2b476b;min-height:100vh';
      const style=document.createElement('style');
      style.textContent='#juice-buy{position:fixed;left:800px;top:500px;width:200px;height:55px}'
        +'#juice-wallet-zone{position:fixed;left:40px;top:600px}#juice-wallet{display:block;width:100px;height:42px;background:#ffefc9;color:#21395c;text-align:center;line-height:42px}'
        +'#juice-ribbon{position:fixed;left:420px;top:50px;width:440px;height:55px;background:#21395c}'
        +'#juice-dialog{position:fixed;left:420px;top:220px;right:auto;bottom:auto;margin:0;box-sizing:border-box;width:440px;height:280px;padding:25px;border:0;background:#21395c;color:#fff}'
        +'#juice-dialog::backdrop{background:#152846b3}#juice-receipt{height:135px;background:#dce8f4;margin:0}'
        +'#juice-dialog-action{position:absolute;left:160px;top:210px;width:130px;height:40px}'
        +'#juice-receipt.test-is-entering{animation:juice-test-paper-in 450ms linear both}@keyframes juice-test-paper-in{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}'
        +'@media(prefers-reduced-motion:reduce){.cabin *{animation-duration:1ms!important;animation-delay:0ms!important}}';
      document.head.append(style);
      const fixture=document.createElement('div');fixture.innerHTML='<button id="juice-buy" data-price="36">购买零食</button>'
        +'<div id="juice-wallet-zone"><span id="juice-wallet" data-hud="coins">300 金币</span></div>'
        +'<header id="juice-ribbon" class="drawer-header">海风手账</header>'
        +'<dialog id="juice-dialog"><section id="juice-receipt" class="work-receipt"></section><button id="juice-dialog-action">继续</button></dialog>';
      document.body.append(fixture);
      window.__juiceHits=0;window.__juiceDialogHits=0;window.__juiceSounds=[];
      document.getElementById('juice-buy').addEventListener('click',()=>window.__juiceHits++);
      document.getElementById('juice-dialog-action').addEventListener('click',()=>window.__juiceDialogHits++);
      soundManager.play=effect=>window.__juiceSounds.push({effect,time:performance.now()});
      const nativeTimeout=window.setTimeout.bind(window),nativeClear=window.clearTimeout.bind(window);
      const nativeRaf=window.requestAnimationFrame.bind(window),nativeCancel=window.cancelAnimationFrame.bind(window);
      const timers=new Set(),rafs=new Set();
      window.setTimeout=(callback,delay,...args)=>{let id;id=nativeTimeout(()=>{timers.delete(id);callback(...args)},delay);timers.add(id);return id};
      window.clearTimeout=id=>{timers.delete(id);nativeClear(id)};
      window.requestAnimationFrame=callback=>{let id;id=nativeRaf(now=>{rafs.delete(id);callback(now)});rafs.add(id);return id};
      window.cancelAnimationFrame=id=>{rafs.delete(id);nativeCancel(id)};
      window.__juiceResourceCount=()=>({timers:timers.size,rafs:rafs.size});
      window.__juiceEmit=event=>bus.emitUiJuice(event);
      window.__juiceOrigin=bus.getJuiceTapOrigin;
      const host=document.createElement('div');host.className='cabin';document.body.append(host);
      const root=createRoot(host);
      window.__juiceOverlay=key=>root.render(createElement(UiJuiceLayer,{overlayKey:key}));
      window.__juiceUnmount=()=>root.unmount();
      window.__juiceOverlay('room');
    }""",{'react':dependency(source,'react'),'dom':dependency(main,'react-dom_client'),
      'busPath':source_module(source,'/src/ui/effects/uiJuice.ts'),'soundPath':source_module(source,'/src/engine/audio/soundManager.ts')})
    page.locator('.ui-juice-layer').wait_for(state='attached')


def empty(page):
    page.wait_for_function("document.querySelectorAll('[data-juice]').length===0")
    assert page.evaluate('window.__juiceResourceCount()')=={'timers':0,'rafs':0}
    assert page.locator('.is-bouncing,.is-stamp-shaking,.ribbon-sheen').count()==0


def exercise(browser,url,scenario):
    context=browser.new_context(viewport={'width':1280,'height':720},locale='zh-CN')
    page=context.new_page();page.set_default_timeout(22000)
    errors=[]
    page.on('pageerror',lambda error:errors.append(str(error)))
    page.on('console',lambda message:errors.append(message.text) if message.type=='error' else None)
    result={'scenario':scenario}
    try:
        mount(page,url,scenario)
        page.locator('#juice-buy').click()
        assert page.evaluate('window.__juiceHits')==1
        assert page.evaluate('window.__juiceOrigin().price')==36
        assert page.locator('[data-juice=tapSparkle]').count()==1
        assert page.evaluate('document.activeElement.id')=='juice-buy'
        if scenario=='reduced':
            duration=page.locator('.juice-spark').first.evaluate('node=>getComputedStyle(node).animationDuration')
            assert duration=='0.16s',duration
            result['reducedFadeDuration']=duration
        empty(page)
        page.locator('#juice-buy').focus();page.keyboard.press('Enter')
        origin=page.evaluate('window.__juiceOrigin()')
        rect=page.locator('#juice-buy').bounding_box()
        assert origin=={'x':rect['x']+rect['width']/2,'y':rect['y']+rect['height']/2,'price':36},origin
        result['keyboardOrigin']=origin
        empty(page)
        page.evaluate("document.getElementById('juice-buy').disabled=true;document.getElementById('juice-buy').click()")
        assert page.locator('[data-juice]').count()==0
        assert page.evaluate('window.__juiceHits')==2
        page.evaluate("document.getElementById('juice-buy').disabled=false")
        page.evaluate("""()=>{
          const receipt=document.getElementById('juice-receipt');
          window.__juiceEmit({type:'stamp',x:650,y:330,great:true,receipt});
          window.__juiceEmit({type:'coinBurst',x:900,y:520,count:8,amount:75});
          window.__juiceEmit({type:'bondLevelUp',x:640,y:150});
          window.__juiceEmit({type:'purchase',x:900,y:520,amount:36});
        }""")
        assert page.locator('[data-juice]').count()==4
        if scenario!='reduced':
            page.wait_for_function("window.__juiceSounds.filter(item=>item.effect==='coin').length===2")
            page.wait_for_timeout(120)
            assert page.locator('#juice-wallet').evaluate("node=>node.classList.contains('is-bouncing')")
            result['lastCoinBounceRetainedAt120ms']=True
        else:
            assert page.locator('#juice-receipt.is-stamp-shaking').count()==0
            assert page.locator('.juice-confetti').count()==4
        empty(page)
        result['sounds']=page.evaluate('window.__juiceSounds.map(item=>item.effect)')
        # A hidden/inert HUD redirects the independent flights to disappearing stars.
        page.evaluate("""()=>{
          document.getElementById('juice-wallet-zone').inert=true;
          document.getElementById('juice-wallet-zone').style.opacity='0';
          window.__juiceEmit({type:'coinBurst',x:640,y:350,count:6});
        }""")
        if scenario!='reduced':page.locator('.juice-coin.is-star').first.wait_for()
        empty(page)
        page.evaluate("document.getElementById('juice-wallet-zone').inert=false;document.getElementById('juice-wallet-zone').style.opacity='1'")
        if scenario!='reduced':
            audit=page.evaluate("""()=>new Promise(resolve=>{
              const dialog=document.getElementById('juice-dialog'),receipt=document.getElementById('juice-receipt');
              dialog.showModal();window.__juiceOverlay('paper');receipt.classList.add('test-is-entering');void receipt.offsetWidth;
              const original=receipt.getAnimations().find(animation=>animation.animationName==='juice-test-paper-in');
              const start=performance.now(),samples=[],times=[450,550,650];
              window.setTimeout(()=>window.__juiceEmit({type:'stamp',x:640,y:355,receipt}),370);
              const tick=now=>{
                const elapsed=now-start;
                if(times.length&&elapsed>=times[0]){samples.push({at:times.shift(),opacity:Number(getComputedStyle(receipt).opacity),sameEntrance:receipt.getAnimations().includes(original)});}
                if(times.length)requestAnimationFrame(tick);else{receipt.classList.remove('test-is-entering');resolve(samples)}
              };requestAnimationFrame(tick);
            })""")
            assert all(sample['opacity']>.95 and sample['sameEntrance'] for sample in audit),audit
            result['paperEntranceAudit']=audit
            empty(page)
            page.evaluate("document.getElementById('juice-dialog').close();window.__juiceOverlay('room')")
            page.wait_for_timeout(30)
        # Capture a clean modal baseline, then open it over an already-active effect.
        page.evaluate("""()=>{
          document.getElementById('juice-dialog').showModal();
          document.getElementById('juice-dialog-action').focus();window.__juiceOverlay('native-baseline');
        }""")
        page.wait_for_timeout(35)
        baseline=Image.open(io.BytesIO(page.screenshot(type='png'))).convert('RGB')
        page.evaluate("document.getElementById('juice-dialog').close();window.__juiceOverlay('room')")
        page.wait_for_timeout(35)
        page.evaluate("""()=>{
          window.__juiceEmit({type:'stamp',x:640,y:355});
          document.getElementById('juice-dialog').showModal();
          document.getElementById('juice-dialog-action').focus();window.__juiceOverlay('native');
        }""")
        page.wait_for_timeout(65)
        layer=page.locator('.ui-juice-layer')
        if scenario=='no-popover':assert layer.evaluate("node=>node.closest('dialog')?.id")=='juice-dialog'
        else:assert layer.evaluate("node=>node.matches(':popover-open')")
        assert layer.evaluate('node=>getComputedStyle(node).pointerEvents')=='none'
        assert page.evaluate('document.activeElement.id')=='juice-dialog-action'
        if scenario=='reduced':
            page.locator('.juice-spark').evaluate_all('nodes=>nodes.forEach(node=>node.getAnimations().forEach(animation=>{animation.pause();animation.currentTime=40}))')
        visible=Image.open(io.BytesIO(page.screenshot(type='png'))).convert('RGB')
        diff=ImageChops.difference(baseline.crop((585,300,695,410)),visible.crop((585,300,695,410)))
        changed=sum(1 for pixel in diff.get_flattened_data() if max(pixel)>20)
        assert changed>5,('Effect hidden under native modal',scenario,changed)
        result['nativeDialogVisiblePixels']=changed
        page.locator('#juice-dialog-action').click()
        assert page.evaluate('window.__juiceDialogHits')==1
        result['nativeDialogClickPassed']=True
        empty(page)
        page.evaluate("document.getElementById('juice-dialog').close();window.__juiceOverlay('room')")
        page.wait_for_timeout(30)
        # Active timers and RAFs must also clean up on unmount, not only by expiry.
        page.evaluate("window.__juiceEmit({type:'coinBurst',x:640,y:355,count:8});window.__juiceEmit({type:'bondLevelUp',x:640,y:200});window.__juiceEmit({type:'stamp',x:640,y:355,receipt:document.getElementById('juice-receipt')})")
        page.locator('[data-juice=coinBurst]').wait_for()
        page.evaluate('window.__juiceUnmount()')
        assert page.locator('.ui-juice-layer').count()==0
        assert page.evaluate('window.__juiceResourceCount()')=={'timers':0,'rafs':0}
        assert page.locator('.is-bouncing,.is-stamp-shaking,.ribbon-sheen').count()==0
        assert page.locator('#juice-receipt').evaluate("node=>node.getAnimations().filter(animation=>!('animationName' in animation)).length") == 0
        sounds=page.evaluate('window.__juiceSounds.length')
        page.evaluate("window.__juiceEmit({type:'stamp',x:640,y:355})")
        assert page.evaluate('window.__juiceSounds.length')==sounds
        result['unmountedResources']={'timers':0,'rafs':0}
        assert not errors,errors
        result['consoleErrors']=errors
        return result
    finally:context.close()


if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('url',nargs='?',default='http://127.0.0.1:5192');args=parser.parse_args()
    with sync_playwright() as playwright:
        browser=playwright.chromium.launch(channel='chrome',args=['--enable-unsafe-swiftshader'])
        try:
            results=[]
            for scenario in ('normal','reduced','no-popover'):
                result=exercise(browser,args.url.rstrip('/'),scenario);results.append(result);print(json.dumps(result,ensure_ascii=False),flush=True)
            (QA/'v33-juice.json').write_text(json.dumps(results,ensure_ascii=False,indent=2),encoding='utf-8')
        finally:browser.close()

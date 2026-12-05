"""Storybook UI, real game juice triggers and V3.1/V3.2 player contracts."""
import argparse
import json
import re
import time
from datetime import datetime
from playwright.sync_api import sync_playwright
import v31_full as baseline

QA=baseline.QA
button,auto,end_story,import_game=baseline.button,baseline.auto,baseline.end_story,baseline.import_game
original_shot=baseline.shot
CHAPTERS=['ch01_morning','ch02_desk_cocoa','ch03_payday_parfait','ch04_rainy_quilt','ch05_starlight_promise']

def snapshot(page,name,mobile,out):
    if name=='playtest-work-stamp':
        page.wait_for_function("Number(document.querySelector('.work-stage-art')?.dataset.actionMix)>.999")
        audit=page.evaluate("""()=>{
          const art=document.querySelector('.work-stage-art'),paper=document.querySelector('.work-receipt'),shade=document.querySelector('.work-stage-shade');
          const a=art.getBoundingClientRect(),r=paper.getBoundingClientRect(),s=getComputedStyle(paper);
          return {art:[a.x,a.y,a.width,a.height],paper:[r.x,r.y,r.width,r.height],blur:getComputedStyle(shade).backdropFilter,
            paperBlur:s.backdropFilter,transform:getComputedStyle(art).transform,seal:paper.querySelector('.work-whale-seal img').getAttribute('src'),text:paper.innerText};
        }""")
        assert audit['blur']==audit['paperBlur']=='none',audit
        assert 'SEA BREEZE' not in audit['text'] and 'DEEP BLUE' not in audit['text']
        assert audit['seal'].endswith(('seal_whale_complete.webp','seal_whale_great.webp'))
        a,r=audit['art'],audit['paper']
        if mobile:
            assert a[1]+a[3]<=r[1]+2,audit
            assert abs(a[2]/a[3]-1672/941)<.01,audit
        else:
            assert '1.14' in audit['transform'],audit
            face={'right':a[0]+a[2]*.67,'top':a[1]+a[3]*.24,'bottom':a[1]+a[3]*.54}
            assert face['right']<r[0] and face['top']>=0 and face['bottom']<=page.viewport_size['height'],(audit,face)
        out.setdefault('composition',{})['mobile' if mobile else 'desktop']=audit
    if name=='playtest-galgame-dialogue':
        assert page.locator('.story-next img[src$="cursor_mini_whale.webp"]').count()==1
        assert page.locator('.story-dialogue').evaluate("e=>getComputedStyle(e).backdropFilter==='none'")
    original_shot(page,name,mobile,out)

baseline.shot=snapshot

def watch(page,errors):
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)

def install_audit(page):
    page.evaluate("""()=>{
      window.juiceAudit=[];const seen=new WeakSet();
      const read=e=>{if(e instanceof Element){for(const n of [e,...e.querySelectorAll('[data-juice]')]){
        if(n.hasAttribute('data-juice')&&!seen.has(n)){seen.add(n);juiceAudit.push({type:n.dataset.juice,time:performance.now()})}
      }}};
      new MutationObserver(records=>records.forEach(r=>r.addedNodes.forEach(read))).observe(document.body,{childList:true,subtree:true});
    }""")

def assert_idle(page):
    page.wait_for_function("document.querySelectorAll('.ui-juice-effect').length===0",timeout=6000)
    assert page.locator('[data-hud=coins].is-bouncing').count()==0

def room_ui_and_juice(browser,url,mobile,out):
    viewport={'width':390,'height':844} if mobile else {'width':1280,'height':720}
    context=browser.new_context(viewport=viewport,has_touch=mobile,is_mobile=mobile,locale='zh-CN')
    page=context.new_page();page.set_default_timeout(22000);errors=[];watch(page,errors)
    result={'viewport':viewport}
    try:
        page.goto(url);page.locator('.world canvas[data-ready=true]').wait_for(timeout=60000)
        menu=page.locator('.title-menu').inner_text()
        assert not any(word in menu for word in ('CONTINUE','NEW GAME','LOAD','GALLERY','SETTINGS'))
        snapshot(page,'playtest-title',mobile,out)
        page.locator('.title-primary').click();page.locator('.story-stage').wait_for();end_story(page)
        button(page,'暂停').click();install_audit(page)
        assert page.locator('[data-hud=coins] img[src$="icon_whale_coin.webp"]').count()==1
        assert page.locator('[data-hud=bond] img[src$="icon_bond_heart.webp"]').count()==1
        assert_idle(page)
        snapshot(page,'playtest-day',mobile,out)
        button(page,'商店').click()
        page.locator('.drawer-header .ui-sprite-bow').wait_for()
        snapshot(page,'playtest-shop',mobile,out)
        coins=auto(page)['state']['coins']
        buy=button(page,'购买蓝莓鲸鱼蛋糕');buy.click()
        page.locator('[data-juice=purchase]').wait_for()
        assert page.locator('[data-juice=purchase] .juice-price').inner_text()=='−36'
        assert auto(page)['state']['coins']==coins-36
        assert page.locator('.ui-juice-layer').evaluate("e=>getComputedStyle(e).pointerEvents==='none'&&e.matches(':popover-open')")
        button(page,'关闭面板').click();assert_idle(page)

        state=auto(page)['state'];state['bonding']['xp']=85;state['bonding']['seenStories']=CHAPTERS
        state['stats']['energy']=84;state['stats']['hunger']=55;state['prefs']['speed']=0
        import_game(page,state)
        button(page,'兼职').click();snapshot(page,'playtest-work-panel',mobile,out)
        button(page,'接取海洋馆图鉴校对').click();page.locator('.work-stage').wait_for()
        button(page,'快进结算').click();page.locator('.work-receipt').wait_for()
        page.locator('[data-juice=stamp]').wait_for()
        assert page.locator('.ui-juice-layer').evaluate("e=>e.matches(':popover-open')")
        page.wait_for_timeout(650)
        assert page.locator('.work-receipt').evaluate("e=>Number(getComputedStyle(e).opacity)>.99")
        start=time.monotonic();button(page,'收下报酬').click()
        page.locator('.work-stage').wait_for(state='detached')
        result['collectClosedMs']=round((time.monotonic()-start)*1000)
        assert result['collectClosedMs']<450,result
        page.locator('[data-juice=coinBurst] .juice-coin').first.wait_for()
        assert page.locator('[data-juice=coinBurst] .juice-coin').count()==8
        page.wait_for_function("document.querySelector('[data-hud=coins]').classList.contains('is-bouncing')",timeout=2500)
        page.wait_for_timeout(140)
        assert page.locator('[data-hud=coins]').get_attribute('class').find('is-bouncing')>=0
        assert_idle(page)
        result['coinBurst']={'count':8,'walletBounced':True,'cleanup':True}

        state=auto(page)['state'];state['bonding']['xp']=29;state['stats']['hunger']=50
        import_game(page,state)
        button(page,'投喂/背包').click();button(page,'投喂蓝莓鲸鱼蛋糕').click()
        page.locator('[data-juice=bondLevelUp]').wait_for()
        assert page.locator('[data-juice=bondLevelUp] .juice-confetti').count()==20
        assert page.locator('[data-juice=bondLevelUp] .juice-heart img[src$="icon_bond_heart.webp"]').count()==5
        assert_idle(page)
        result['bondLevelUp']={'confetti':20,'hearts':5,'cleanup':True}

        state=auto(page)['state'];state['focus']={'minutes':15,'endsAt':round(time.time()*1000)+1300}
        state['character'].update(mode='Focusing',pos={'x':3,'z':8},targetId='chair',path=[],actionLeft=0)
        state['character'].pop('intent',None);state['prefs']['speed']=0
        previous=state['coins'];import_game(page,state)
        page.locator('[data-juice=coinBurst]').wait_for()
        assert page.locator('[data-juice=coinBurst] .juice-coin').count()==6
        assert auto(page)['state']['coins']==previous+75
        assert_idle(page)
        result['focusReward']={'count':6,'coins':75,'naturalDeadline':True}

        state=auto(page)['state'];state['minutes']=23*60;state['prefs']['speed']=0
        import_game(page,state);assert_idle(page)
        page.locator('.world canvas[data-phase=night]').wait_for()
        snapshot(page,'playtest-night',mobile,out)
        button(page,'建造/布置').click()
        page.locator('.world canvas[data-mode=build]').wait_for()
        snapshot(page,'playtest-build-ribbon',mobile,out)
        assert page.evaluate('document.documentElement.scrollWidth')==viewport['width']
        result['juiceEvents']=page.evaluate('juiceAudit.map(e=>e.type)')
        assert all(kind in result['juiceEvents'] for kind in ['tapSparkle','purchase','stamp','coinBurst','bondLevelUp'])
        assert not errors,errors
        result['consoleErrors']=errors
        print('PASS',viewport,'storybook HUD/shop/build/title and all real juice triggers',flush=True)
        return result
    finally:
        context.close()

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('url',nargs='?',default='http://127.0.0.1:5186');args=parser.parse_args()
    report={'url':args.url,'time':datetime.now().astimezone().isoformat(),'version':'V3.3','screenshots':{}}
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel='chrome',args=['--enable-unsafe-swiftshader'])
        try:
            report['baselineDesktop']=baseline.exercise(browser,args.url,False,report)
            report['baselineMobile']=baseline.exercise(browser,args.url,True,report)
            report['desktop']=room_ui_and_juice(browser,args.url,False,report)
            report['mobile']=room_ui_and_juice(browser,args.url,True,report)
            report['passed']=True
            (QA/'v33-acceptance.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
            print(json.dumps(report,ensure_ascii=True),flush=True)
        finally:
            browser.close()

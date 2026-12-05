"""V3.1 acceptance through player controls and the supported JSON import UI."""
import argparse
import json
import time
from datetime import datetime
from pathlib import Path
from playwright.sync_api import sync_playwright

QA = Path(__file__).resolve().parents[2] / 'docs/qa'
AUTO = 'deep-blue-cabin.memory.autosave'

def button(page, name):
    dialogs=page.locator('dialog[open]')
    root=dialogs.last if dialogs.count() else page
    return root.get_by_role('button', name=name, exact=True)

def auto(page):
    return page.evaluate('key=>JSON.parse(localStorage.getItem(key))', AUTO)

def manual(page, slot):
    return page.evaluate("""id=>{const key='deep-blue-cabin.memory.slot.'+id;return JSON.parse(localStorage.getItem(key+'.'+localStorage.getItem(key)))}""", slot)

def raw_manual(page):
    return page.evaluate("""()=>[1,2,3,4].map(id=>{const key='deep-blue-cabin.memory.slot.'+id;return localStorage.getItem(key+'.'+localStorage.getItem(key))})""")

def shot(page, name, mobile, out):
    suffix = '-mobile' if mobile else ''
    file = name + suffix + '.jpg'
    data = page.screenshot(type='jpeg', quality=80, animations='allow', timeout=60000)
    assert len(data)<350000, (file,len(data))
    (QA/file).write_bytes(data)
    out['screenshots'][file] = {'bytes':len(data),'quality':80}

def choices(page):
    for _ in range(20):
        if page.locator('.story-choices button').count()==2:
            return
        page.locator('.story-next').click()
    raise AssertionError('Choices did not appear')

def end_story(page):
    button(page,'跳过本章').click()
    page.locator('.story-stage').wait_for(state='detached')

def save(page, slot):
    button(page,'存档').click()
    dialog=page.get_by_role('dialog',name='水镜记忆簿')
    button(page,'存入槽位 '+str(slot)).click()
    dialog.get_by_text('已保存到槽位 '+str(slot)+'。',exact=True).wait_for()
    return dialog

def import_game(page, state):
    button(page,'存档').click()
    dialog=page.get_by_role('dialog',name='水镜记忆簿')
    dialog.locator('input[type=file]').set_input_files({'name':'v31-qa.json','mimeType':'application/json','buffer':json.dumps(state,ensure_ascii=False).encode()})
    button(page,'导入槽位 4').click()
    if button(page,'确认覆盖槽位 4').count():
        button(page,'确认覆盖槽位 4').click()
    dialog.wait_for(state='detached')

def chat(page, text):
    button(page,'聊一聊').click()
    page.get_by_role('textbox',name='聊天内容').fill(text)
    button(page,'发送消息').click()
    page.locator('.thinking').wait_for(state='hidden')

def exercise(browser,url,mobile,out):
    viewport={'width':390,'height':844} if mobile else {'width':1280,'height':720}
    ctx=browser.new_context(viewport=viewport,has_touch=mobile,is_mobile=mobile,locale='zh-CN')
    page=ctx.new_page()
    page.set_default_timeout(22000)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
    result={'viewport':viewport}
    try:
        page.goto(url)
        page.locator('.world canvas[data-ready=true]').wait_for(timeout=60000)
        version=json.loads((QA.parents[1]/'package.json').read_text(encoding='utf-8'))['version']
        assert ('v'+version) in page.locator('.title-version').inner_text()
        page.locator('.title-primary').click()
        story=page.locator('.story-stage')
        story.wait_for()
        page.locator('.story-art-mesh[data-ready=true]').wait_for()
        page.wait_for_function("!document.querySelector('.story-stage').classList.contains('is-entering')")
        assert raw_manual(page)==[None]*4
        save(page,1)
        mid=manual(page,1)['story']
        button(page,'关闭存读档').click()
        choices(page)
        assert auto(page)['story']['index']==3 and auto(page)['story']['answer'] is None
        shot(page,'playtest-galgame-dialogue',mobile,out)
        save(page,2)
        assert page.locator('.memory-row').count()==5
        assert '昨晚上' in manual(page,2)['summary']
        assert page.locator('.save-load-modal [data-slot="4"]').evaluate("e=>e.getBoundingClientRect().bottom <= e.closest('dialog').getBoundingClientRect().bottom-12")
        shot(page,'playtest-manual-save',mobile,out)
        button(page,'关闭存读档').click()
        frozen=raw_manual(page)
        page.locator('.story-choices button').nth(0).click()
        button(page,'读档').click()
        button(page,'读取槽位 2').click()
        page.locator('.story-choices button').nth(1).wait_for()
        assert story.get_attribute('data-step')=='3'
        assert raw_manual(page)==frozen
        page.locator('.story-choices button').nth(1).click()
        save(page,3)
        assert manual(page,3)['story']['answer']==1
        button(page,'关闭存读档').click()
        end_story(page)
        button(page,'暂停').click()
        assert raw_manual(page)[:3]==frozen[:2]+[raw_manual(page)[2]]
        result['branchSaveLoad']={'midLine':mid,'choicesRestored':True,'secondChoice':1,'autoIsolated':True}
        print('PASS',viewport,'dialogue, SAVE/LOAD, AUTO isolation',flush=True)

        button(page,'返回主标题页').click()
        button(page,'回忆画廊').click()
        button(page,'重温剧情 初遇深蓝小屋').click()
        story.wait_for()
        page.locator('.world canvas[data-active=true][data-mode=story]').wait_for()
        page.wait_for_function("getComputedStyle(document.querySelector('.title-screen')).opacity==='0'")
        assert story.get_by_role('button',name='存档',exact=True).count()==0
        choices(page)
        shot(page,'playtest-gallery-replay-dialogue',mobile,out)
        end_story(page)
        button(page,'返回主菜单').click()
        page.locator('.title-primary').click()
        page.locator('.world canvas[data-active=true]').wait_for()
        assert auto(page)['state']['bonding']['seenStories']==['ch01_morning']
        result['galleryReplay']={'active3d':True,'rewardFree':True}

        state=auto(page)['state'];state['bonding']['xp']=20;state['stats']['energy']=84;state['stats']['hunger']=72
        state['prefs']['speed']=0
        import_game(page,state)
        button(page,'兼职').click()
        button(page,'接取海洋馆图鉴校对').click()
        work=page.locator('.work-stage')
        work.wait_for()
        minutes=page.locator('.time-readout time').inner_text()
        page.wait_for_timeout(950)
        assert page.locator('.time-readout time').inner_text()==minutes
        shot(page,'playtest-work-vignette',mobile,out)
        button(page,'快进结算').click()
        page.locator('.work-receipt').wait_for()
        page.wait_for_timeout(800)
        shot(page,'playtest-work-stamp',mobile,out)
        paid=auto(page)['state']
        assert paid['bonding']['jobsCompleted']==1 and paid['coins']>state['coins']
        assert abs(paid['stats']['energy']-(state['stats']['energy']-12))<.001
        assert paid['minutes']==state['minutes']+30
        button(page,'收下报酬').click()
        page.locator('.story-stage[data-story=ch02_desk_cocoa]').wait_for()
        end_story(page)
        result['work']={'coins':paid['coins']-state['coins'],'energyCost':12,'minutes':30,'chapterAfterCollect':True}
        print('PASS',viewport,'vignette, stamp, one-time pay, next chapter',flush=True)

        state=auto(page)['state'];state['minutes']=23*60;state['stats']['energy']=98;state['prefs']['speed']=3;state['prefs']['atmosphere']='auto'
        import_game(page,state)
        button(page,'兼职').click()
        assert page.get_by_text('🌙 夜深打烊啦（每日 06:00 – 21:00 开放委托，先去睡一觉吧～）',exact=True).count()==1
        assert button(page,'接取海洋馆图鉴校对').is_disabled()
        button(page,'关闭面板').click()
        page.locator('.world canvas[data-state=Sleeping]').wait_for()
        button(page,'暂停').click()
        button(page,'☀️ 睡到天亮').click()
        page.wait_for_function("document.querySelector('.time-readout time').textContent==='07:00'")
        assert auto(page)['state']['stats']['energy']==100
        result['night']={'closed':True,'fullEnergyStayedAsleep':True,'morning':'07:00'}

        state=auto(page)['state'];state['stats']['hunger']=96;state['prefs']['speed']=0
        import_game(page,state)
        before=auto(page)['state']['foods']['whale_cake']
        button(page,'投喂/背包').click()
        button(page,'投喂蓝莓鲸鱼蛋糕').click()
        assert auto(page)['state']['foods']['whale_cake']==before
        page.get_by_text('小肚子已经圆滚滚装不下啦，留着待会儿饿了再吃吧～',exact=True).wait_for()
        button(page,'关闭面板').click()

        state=auto(page)['state'];state['stats']['hunger']=60;state['inventory']['plant']=1;state['foods']['whale_cake']=1
        import_game(page,state)
        chat(page,'关灯，切夜晚，把多肉摆出来，吃蛋糕')
        page.locator('.chat-actions li[data-tool=have_snack]').wait_for()
        page.locator('.world canvas[data-state=Eating]').wait_for()
        changed=auto(page)['state']
        assert changed['prefs']['lamp']=='off' and changed['prefs']['atmosphere']=='night'
        assert changed['inventory']['plant']==0 and changed['foods']['whale_cake']==0
        assert page.locator('.chat-actions li').count()>=3
        page.locator('.toast').wait_for(state='hidden')
        shot(page,'playtest-ai-tools',mobile,out)
        assert page.evaluate('document.documentElement.scrollWidth')==viewport['width']
        result['offlineTools']={'chips':page.locator('.chat-actions li').count(),'realStateChanged':True}
        assert not errors,errors
        result['consoleErrors']=errors
        print('PASS',viewport,'night closure, morning, full belly, offline tools, 0 errors',flush=True)
        return result
    finally:
        ctx.close()

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('url',nargs='?',default='http://127.0.0.1:5186');args=parser.parse_args()
    out={'url':args.url,'time':datetime.now().astimezone().isoformat(),'screenshots':{}}
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel='chrome',args=['--enable-unsafe-swiftshader'])
        try:
            out['desktop']=exercise(browser,args.url,False,out)
            out['mobile']=exercise(browser,args.url,True,out)
            out['passed']=True
            (QA/'v31-acceptance.json').write_text(json.dumps(out,ensure_ascii=False,indent=2),encoding='utf-8')
            print(json.dumps(out,ensure_ascii=False),flush=True)
        finally:
            browser.close()

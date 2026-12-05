"""Exercise V3 through the game's own buttons and save-file import."""
import argparse
import json
import time
from datetime import datetime
from pathlib import Path

from playwright.sync_api import sync_playwright

OUT = Path(__file__).resolve().parents[2] / 'docs/qa'
FIRST = 'ch01_morning'
SECOND = 'ch02_desk_cocoa'
CHAPTERS = [FIRST, SECOND, 'ch03_payday_parfait', 'ch04_rainy_quilt', 'ch05_starlight_promise']
GALLERY = 'deep-blue-cabin.gallery.v1'


def button(page, name):
    return page.get_by_role('button', name=name, exact=True)


def state(page, slot=1):
    return page.evaluate("""id => {
      const key='deep-blue-cabin.memory.slot.'+id;
      return JSON.parse(localStorage.getItem(key+'.'+localStorage.getItem(key))).state;
    }""", slot)


def shot(page, name):
    data = page.screenshot(type='jpeg', quality=80, animations='allow', timeout=60000)
    assert len(data) < 350000, (name,len(data))
    filename = 'playtest-' + name + '.jpg'
    (OUT / filename).write_bytes(data)
    return {'file': filename, 'bytes': len(data), 'quality': 80}


def stage(page, story):
    panel = page.locator('.story-stage[data-story="' + story + '"]')
    panel.wait_for(timeout=20000)
    return panel


def read_chapter(page, story, option, pictures=None):
    panel = stage(page, story)
    choices = panel.locator('.story-choices button')
    for _ in range(25):
        if choices.count() == 2:
            break
        panel.locator('.story-next').click()
    assert choices.count() == 2
    if pictures is not None and story == FIRST:
        panel.locator('.story-art-mesh[data-ready=true]').wait_for()
        pictures['dialogue'] = shot(page,'galgame-dialogue')
        button(page,'回顾').click()
        assert panel.locator('.story-log li').count() >= 3
        button(page,'返回对话').click()
    answer = choices.nth(option).inner_text()
    choices.nth(option).click()
    for _ in range(22):
        if panel.get_attribute('data-phase') == 'cg':
            break
        panel.locator('.story-next').click()
    assert panel.get_attribute('data-phase') == 'cg'
    page.wait_for_function("document.querySelector('.story-cg')?.naturalWidth===1672")
    if pictures is not None:
        panel.locator('.story-collected').wait_for()
    if pictures is not None and story == SECOND:
        button(page,'赏图').click()
        button(page,'恢复剧情界面').wait_for()
        page.wait_for_timeout(1900)
        pictures['event'] = shot(page,'event-cg')
        button(page,'恢复剧情界面').click()
    for _ in range(12):
        if not panel.count():
            break
        panel.locator('.story-next').click()
    panel.wait_for(state='detached')
    return answer


def import_file(page, data, slot, overwrite):
    page.locator('input[type=file]').set_input_files({
        'name': 'v3-acceptance.json', 'mimeType':'application/json',
        'buffer':json.dumps(data, ensure_ascii=False).encode(),
    })
    button(page,'导入槽位 ' + str(slot)).click()
    if overwrite:
        button(page,'确认覆盖槽位 ' + str(slot)).click()
    page.get_by_text('小屋存档已导入',exact=True).wait_for()


def room_import(page, data):
    button(page,'设置').click()
    button(page,'记忆存档').click()
    import_file(page, data, 1, True)


def watch(browser, url, mobile, errors):
    context = browser.new_context(viewport={'width':390,'height':844} if mobile else {'width':1440,'height':900},
                                  is_mobile=mobile, has_touch=mobile, device_scale_factor=1, locale='zh-CN')
    page = context.new_page()
    page.set_default_timeout(14000)
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    page.on('console', lambda msg: errors.append(msg.text) if msg.type == 'error' else None)
    page.goto(url)
    page.locator('canvas[data-ready=true]').wait_for(timeout=60000)
    return context, page


def desktop(browser, url, out):
    context, page = watch(browser,url,False,out['consoleErrors'])
    pictures = out['screenshots']
    page.locator('.title-primary').click()
    start = time.monotonic()
    stage(page,FIRST)
    elapsed = time.monotonic()-start
    assert 1.5 < elapsed < 9, elapsed
    clock = page.locator('.time-readout time').inner_text()
    needs = page.locator('.needs progress').evaluate_all('(els)=>els.map(e=>e.value)')
    out['firstBranch'] = read_chapter(page,FIRST,0,pictures)
    assert page.locator('.time-readout time').inner_text()==clock
    after = page.locator('.needs progress').evaluate_all('(els)=>els.map(e=>e.value)')
    assert all(abs(needs[i]-after[i]) < .2 for i in (0,1)), (needs,after)
    assert state(page)['bonding']['seenStories']==[FIRST]
    print('PASS new game, automatic prologue, mesh, log, choices and paused needs',flush=True)
    button(page,'暂停').click()
    base = state(page)
    base['bonding']['xp'] = 20
    base['coinProgress'] = 1.0000003
    base['recent'] = ['归档'+str(i) for i in range(12)]
    base['prefs']['atmosphere'] = 'outdated-option'
    base['character']['path'] = [{'x':999,'z':999}]
    room_import(page,base)
    clean = state(page)
    assert clean['coinProgress']==1 and clean['recent']==base['recent'][-8:]
    assert clean['prefs']['atmosphere']=='auto' and clean['character']['mode']=='Roaming'
    button(page,'兼职').click()
    board = page.get_by_role('dialog',name='海风兼职')
    assert board.locator('[data-job]').count()==4 and page.locator('.action-dock button').count()==6
    assert button(page,'接取深海绘本插画约稿').is_disabled()
    assert button(page,'接取潮汐甜品屋试吃报告').is_disabled()
    page.locator('.toast').wait_for(state='hidden')
    pictures['work'] = shot(page,'work-panel')
    button(page,'接取海洋馆图鉴校对').click()
    button(page,'关闭面板').click()
    button(page,'查看当前委托').click()
    assert board.get_by_role('progressbar').count()==1
    button(page,'关闭面板').click()
    button(page,'三倍速度').click()
    page.locator('canvas[data-state=Working]').wait_for()
    stage(page,SECOND)
    paid=state(page)
    wage=paid['bonding']['jobEarnings']
    assert wage>45 and paid['coins']==clean['coins']+wage and paid['bonding']['jobsCompleted']==1
    assert paid['bonding']['xp']==30 and paid['bonding']['activeJob'] is None
    out['paidJob']={'coins':wage,'xp':paid['bonding']['xp'],'jobsCompleted':1}
    out['secondBranch']=read_chapter(page,SECOND,1,pictures)
    button(page,'暂停').click()
    end=state(page)
    assert end['foods']['cocoa']==paid['foods']['cocoa']+1
    button(page,'设置').click()
    page.get_by_label('剧情立绘表现').select_option('layered')
    button(page,'关闭面板').click()
    button(page,'羁绊手账').click()
    button(page,'重温剧情 深夜截稿与暖心可可').click()
    stage(page,SECOND).locator('[data-portrait=layered] img').first.wait_for()
    read_chapter(page,SECOND,0)
    assert state(page)['bonding']==end['bonding'] and state(page)['foods']==end['foods']
    button(page,'关闭面板').click()
    print('PASS compatible save repair, work, salary, automatic chapter and layered replay',flush=True)
    button(page,'返回主标题页').click()
    page.get_by_role('navigation', name='主菜单').get_by_role('button',name='读取记忆',exact=False).click()
    imported = json.loads(json.dumps(end))
    imported['bonding']={'xp':250,'jobsCompleted':6,'jobEarnings':400,'activeJob':None,
                         'seenStories':CHAPTERS[2:], 'unlockedCgs':['cg_04_rainy_quilt']}
    import_file(page,imported,2,False)
    button(page,'返回主菜单').click()
    button(page,'回忆画廊').click()
    assert page.locator('.gallery-picture').count()==5 and page.locator('.gallery-card.is-locked').count()==0
    page.locator('.toast').wait_for(state='hidden')
    page.wait_for_function("[...document.querySelectorAll('.gallery-picture img')].every(i=>i.naturalWidth>0)")
    page.wait_for_function('''() => {
      const nav=document.querySelector('.title-menu'), panel=document.querySelector('.title-gallery-panel');
      const r=nav.getBoundingClientRect(), p=panel.getBoundingClientRect();
      return getComputedStyle(nav).opacity > 0.98 && !nav.inert && r.right < p.left &&
        [...panel.querySelectorAll('.gallery-card')].every(card=>card.getBoundingClientRect().bottom <= p.bottom);
    }''')
    button(page,'回忆画廊').click(trial=True)
    pictures['gallery']=shot(page,'title-gallery')
    button(page,'全屏鉴赏 听雨夜的蓝鲸帐篷').click()
    button(page,'下一张回忆').click()
    assert page.locator('.cg-caption strong').inner_text()=='星海窗边的约定'
    button(page,'纯图鉴赏').click()
    assert not page.locator('.cg-caption').count()
    button(page,'显示鉴赏工具').click()
    page.keyboard.press('Escape')
    button(page,'设为标题背景 星海窗边的约定').click()
    assert page.evaluate("getComputedStyle(document.querySelector('.title-art-picture')).backgroundImage.includes('cg_05_starlight_promise')")
    same_slot = state(page,2)
    button(page,'重温剧情 星海窗边的约定').click()
    read_chapter(page,CHAPTERS[-1],0)
    assert state(page,2)==same_slot
    page.reload()
    button(page,'回忆画廊').click()
    assert page.locator('.gallery-picture').count()==5
    button(page,'恢复默认背景 星海窗边的约定').click()
    assert page.evaluate("getComputedStyle(document.querySelector('.title-art-picture')).backgroundImage.includes('main_menu_bg')")
    out['gallery']={'collected':5,'rewardFreeReplay':True,'wallpaperPersisted':True,'resetWallpaper':True}
    print('PASS imported slot union, full-screen CG, clean replay, persisted wallpaper, reset',flush=True)
    context.close()


def mobile(browser,url,out):
    context,page=watch(browser,url,True,out['consoleErrors'])
    page.locator('.title-primary').tap()
    stage(page,FIRST)
    button(page,'跳过本章').tap()
    labels=page.locator('.action-dock button').all_text_contents()
    boxes=page.locator('.action-dock button').evaluate_all('(els)=>els.map(el=>{const r=el.getBoundingClientRect();return [r.top,r.left,r.right]})')
    assert labels==['建造','商店','背包','兼职','专注','聊天'] and max(r[0] for r in boxes)-min(r[0] for r in boxes)<1
    assert boxes[0][1]>=0 and boxes[-1][2]<=390 and page.evaluate('document.documentElement.scrollWidth')==390
    button(page,'兼职').tap()
    assert page.locator('.job-entry').count()==4
    button(page,'接取海洋馆图鉴校对').tap()
    button(page,'关闭面板').tap()
    button(page,'建造/布置').tap()
    assert state(page)['bonding']['activeJob'] is None
    button(page,'退出建造').tap()
    button(page,'返回主标题页').tap()
    menu=page.locator('.title-menu')
    assert menu.get_by_role('button',name='继续陪伴',exact=False).count()==1
    for name in ['新的开始','读取记忆','系统设置','回忆画廊']:
        control=menu.get_by_role('button',name=name,exact=False)
        control.tap(trial=True)
    assert page.evaluate('document.documentElement.scrollWidth')==390
    button(page,'回忆画廊').tap()
    button(page,'全屏鉴赏 初遇深蓝小屋').tap()
    button(page,'关闭鉴赏').tap()
    out['mobile']={'viewport':[390,844],'dock':labels,'singleRow':True,'menuTouchTargets':5,'scrollWidth':390}
    print('PASS 390px touch, six dock controls, five menu entries, interrupted job and CG',flush=True)
    context.close()


if __name__=='__main__':
    parser=argparse.ArgumentParser(); parser.add_argument('url'); args=parser.parse_args()
    result={'url':args.url,'time':datetime.now().astimezone().isoformat(),'screenshots':{},'consoleErrors':[]}
    with sync_playwright() as p:
        browser=p.chromium.launch(channel='chrome',args=['--enable-unsafe-swiftshader'])
        try:
            desktop(browser,args.url,result)
            mobile(browser,args.url,result)
            assert not result['consoleErrors'],result['consoleErrors']
            result['passed']=True
        except Exception as exc:
            result['passed']=False; result['failure']=str(exc); raise
        finally:
            browser.close()
            (OUT/'v3-work-gallery.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')

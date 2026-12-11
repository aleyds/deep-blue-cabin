"""Run against a local Vite development URL: python tests/e2e/cabin_browser.py http://127.0.0.1:5173"""
import argparse
import json
from datetime import datetime
from pathlib import Path
import re
import sys
import time

import numpy as np
from PIL import Image
from playwright.sync_api import TimeoutError as PlaywrightTimeout, sync_playwright


ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'docs' / 'qa'
OUT.mkdir(parents=True, exist_ok=True)
AUTO = 'deep-blue-cabin.memory.autosave'


class BrowserCheck:
    def __init__(self, browser, url, mobile=False):
        self.mobile = mobile
        self.context = browser.new_context(
            viewport={'width': 390, 'height': 844} if mobile else {'width': 1440, 'height': 900},
            device_scale_factor=1, is_mobile=mobile, has_touch=mobile, locale='zh-CN',
        )
        self.page = self.context.new_page()
        self.page.set_default_timeout(15000)
        self.page.set_default_navigation_timeout(60000)
        self.issues = []
        self.resources = set()
        self.page.on('pageerror', lambda exc: self.issues.append(f'pageerror {exc}'))
        self.page.on('console', lambda msg: self.issues.append(msg.text) if msg.type == 'error' else None)
        self.page.on('response', self.response)
        self.url = url

    def response(self, response):
        if '/assets/models/' in response.url and response.status == 200 and response.request.method == 'GET':
            self.resources.add(response.url.rsplit('/', 1)[-1])
        if response.status >= 400 and '/assets/models/furniture/' not in response.url:
            self.issues.append(f'HTTP {response.status} {response.url.split("?")[0]}')

    def ready(self):
        self.page.wait_for_selector('canvas[data-ready="true"]', state='attached', timeout=60000)
        if self.page.locator('main[data-screen=title]').count():
            self.page.wait_for_selector('canvas[data-active=false]', state='attached')
            item = self.page.locator('.title-menu .title-primary')
            new_slot = '新的开始' in item.inner_text()
            item.tap() if self.mobile else item.click()
            if new_slot:
                self.page.locator('.story-stage[data-story=ch01_morning]').wait_for(timeout=20000)
                self.page.get_by_role('button', name='跳过本章', exact=True).click()
        self.page.wait_for_selector('main[data-screen=room] .room-interface:not([inert]) button[aria-label="暂停"]')
        self.page.wait_for_function('!!window.__cabinScene?.project("character")', timeout=30000)

    def button(self, label):
        return self.page.get_by_role('button', name=label, exact=True)

    def click(self, label):
        target = self.button(label)
        if self.mobile:
            target.tap()
        else:
            target.click()

    def mode(self, mode):
        self.page.wait_for_selector(f'main[data-mode="{mode}"] canvas[data-state="{mode}"]', timeout=18000)

    def simulate_pointer(self, pos):
        x, y = pos['x'], pos['y']
        element = self.page.evaluate('([x,y]) => document.elementFromPoint(x,y)?.tagName', [x, y])
        assert element == 'CANVAS', (element, pos)
        if self.mobile:
            self.page.touchscreen.tap(x, y)
        else:
            self.page.mouse.click(x, y)

    def point(self, name):
        return self.page.evaluate('name => window.__cabinScene.project(name)', name)

    def click_object(self, name):
        self.simulate_pointer(self.point(name))

    def saved(self):
        return self.page.evaluate('key => JSON.parse(localStorage.getItem(key)).state', AUTO)

    def placement(self, item):
        return self.page.evaluate('item => window.__cabinScene.projectPlacement(item)', item)

    def drag(self, a, b):
        if self.mobile:
            cdp = self.context.new_cdp_session(self.page)
            def event(kind,x,y): cdp.send('Input.dispatchTouchEvent', {'type':kind,'touchPoints':[] if kind=='touchEnd' else [{'x':x,'y':y,'id':1}]})
            event('touchStart', a['x'], a['y'])
            for i in range(1,9): event('touchMove',a['x']+(b['x']-a['x'])*i/8,a['y']+(b['y']-a['y'])*i/8)
            event('touchEnd',b['x'],b['y']); cdp.detach()
        else:
            self.page.mouse.move(a['x'],a['y']); self.page.mouse.down()
            self.page.mouse.move(b['x'],b['y'],steps=8); self.page.mouse.up()

    def inspect(self):
        return self.page.evaluate('window.__cabinScene.inspect()')

    def presentation(self, **expected):
        try:
            self.page.wait_for_function('''values => {
              const state = window.__cabinScene.inspect();
              return Object.entries(values).every(([key,value]) => state[key] === value)
            }''', arg=expected, timeout=12000)
        except PlaywrightTimeout as exc:
            actual = self.inspect()
            raise AssertionError((expected, {key:actual.get(key) for key in expected}, actual['mode'])) from exc

    def zoom_portrait(self, standing=False):
        self.click('切换陪伴近景')
        self.page.wait_for_selector('canvas[data-mode=close]')
        self.page.wait_for_timeout(1800)
        if standing:
            self.drag({'x':900, 'y':390}, {'x':935, 'y':345})
            self.page.wait_for_timeout(600)
        self.page.mouse.move(960, 370)
        self.page.mouse.wheel(0, -2700)
        self.page.mouse.move(1050, 120)
        self.page.wait_for_timeout(400)

    def screenshot(self, name):
        path = OUT / f'playtest-{name}.jpg'
        shot=self.page.screenshot(type='jpeg', quality=80, animations='allow', timeout=60000)
        assert len(shot) < 350000, (path.name,len(shot))
        path.write_bytes(shot)
        with Image.open(path) as frame:
            a = np.asarray(frame.convert('RGB').resize((192, 120))).astype(float)
        # Analyze the middle of the actual room, excluding edge HUD and most background.
        a = a[26:96,42:152]
        assert a.std() > 13 and np.unique(a.astype('uint8').reshape(-1, 3), axis=0).shape[0] > 300
        return {'file': path.name, 'bytes': path.stat().st_size, 'centerRgbStd': round(float(a.std()), 2)}

    def sky(self, label, phase):
        self.click('切换氛围')
        self.page.get_by_role('group', name='房间氛围').get_by_role('button', name=label, exact=True).click()
        self.page.wait_for_selector(f'main[data-phase="{phase}"] canvas[data-phase="{phase}"]')

    def close_drawer(self):
        self.click('关闭面板')

    def imported(self, data):
        self.click('设置')
        self.click('记忆存档')
        upload = self.page.locator('input[type=file]')
        upload.set_input_files({'name': 'qa-fixture.json', 'mimeType': 'application/json',
                                'buffer': json.dumps(data, ensure_ascii=False).encode()})
        overwrites_slot = self.page.locator('.memory-row.memory-filled[data-slot="1"]').count() == 1
        self.click('导入槽位 1')
        if overwrites_slot:
            self.click('确认覆盖槽位 1')
        self.page.get_by_text('小屋存档已导入', exact=True).wait_for()
        if self.page.get_by_role('dialog').count():
            self.close_drawer()


def boot(c):
    c.page.goto(c.url)
    c.ready()
    c.click('暂停')
    assert c.saved()['prefs']['speed'] == 0
    expected = {'dafeiyu.glb', 'whale_bed.glb', 'sleeping_quilt.glb', 'oak_desk.glb', 'cloud_chair.glb', 'oak_nightstand.glb', 'amber_lamp.glb'}
    assert expected <= c.resources, (expected - c.resources, c.resources)
    return {'loadedGlb': sorted(expected), 'objects': len(c.inspect()['objects'])}


def atmospheres(c):
    c.click('暂停')
    c.sky('晴昼', 'day')
    c.page.wait_for_timeout(1300)
    day = c.screenshot('day')
    roof_px = c.page.evaluate('window.__cabinScene.projectWorld(-.12,2.968,-.12).y')
    assert roof_px > 12, f'roof y={roof_px}'
    c.sky('深夜', 'night')
    c.page.wait_for_timeout(1700)
    night = c.screenshot('night')
    with Image.open(OUT / day['file']) as im1, Image.open(OUT / night['file']) as im2:
        a, b = [np.asarray(im.resize((256, 160))).astype(float)[28:125, 48:210, :3] for im in [im1, im2]]
        outside_day, outside_night = [float(np.asarray(im.crop((24,240,58,284)).convert('L')).mean()) for im in [im1, im2]]
    diff = float(np.abs(a - b).mean())
    assert diff > 8, diff
    assert outside_day - outside_night > 25, (outside_day, outside_night)
    c.sky('黄昏', 'dusk')
    c.sky('自动', 'day')
    before = c.inspect()['camera']
    c.click('切换陪伴近景')
    c.page.wait_for_selector('canvas[data-mode=close]')
    c.page.wait_for_timeout(2100)
    close = c.screenshot('close')
    assert np.linalg.norm(np.subtract(before, c.inspect()['camera'])) > .3
    c.click('切换房间全景')
    c.page.wait_for_timeout(1800)
    return {'day': day, 'night': night, 'close': close, 'dayNightMeanPixelDifference': round(diff, 2),
            'roofMarginPx': round(roof_px, 1), 'outsideLuminanceDay': round(outside_day, 1), 'outsideLuminanceNight': round(outside_night, 1)}


def character(c):
    c.click('正常速度')
    c.click_object('character')
    c.mode('Petting')
    c.presentation(expression='happy', gesture='nuzzle', snack=None)
    c.click_object('bed')
    c.mode('Sleeping')
    state = c.inspect()
    assert not state['standVisible'] and state['sleepTriangles'] > 0
    c.click('暂停')
    c.zoom_portrait()
    c.page.get_by_text('睡觉中…', exact=True).wait_for(timeout=25000)
    c.page.wait_for_function('''() => {const t=document.querySelector('.cabin-speech-bubble > span')?.getBoundingClientRect();return t && [...document.querySelectorAll('.cabin-dream-z')].some(el=>{const z=el.getBoundingClientRect();return Number(getComputedStyle(el).opacity)>.55 && z.left>t.right && z.bottom<t.top})}''')
    assert c.inspect()['crystalOpacity'] < .025
    c.presentation(sleepExpression='sleep', dreaming=False, pillowMap='DafeiyuFace/sleep')
    assert c.page.locator('.profile-identity > .mood + .wake').is_visible()
    sleep = c.screenshot('sleep')
    mood = c.saved()['stats']['mood']
    c.click_object('character')
    c.mode('Sleeping')
    assert c.saved()['stats']['mood'] > mood and any('尾巴再睡' in s for s in c.saved()['recent'])
    c.presentation(sleepExpression='happy', dreaming=True, gesture='dream', pillowMap='DafeiyuFace/happy')
    c.presentation(sleepExpression='sleep', dreaming=False, gesture='sleep')
    c.click('唤醒')
    c.mode('Roaming')
    c.click('切换房间全景');c.page.wait_for_timeout(1400)
    c.click('正常速度')
    c.click_object('desk')
    c.mode('Working')
    c.page.wait_for_selector('canvas[data-animation=Sit]')
    c.presentation(expression='focus', gesture='read')
    c.presentation(expression='focus', gesture='think')
    c.click('三倍速度')
    old_coins = c.saved()['coins']
    c.page.wait_for_function("v=>Number(document.querySelector('[title=金币]')?.textContent)>v", arg=old_coins)
    c.click('暂停')
    earned = c.saved()['coins'] - old_coins
    c.click('小憩')
    return {'sleepSurfaceTriangles': state['sleepTriangles'], 'standingMeshHidden': not state['standVisible'], 'sleepPetReturnedToSleep': True, 'wakeInline': True, 'earnedCoins': earned, 'sleep': sleep}


def shop(c):
    c.click('暂停')
    old = c.saved()
    c.click('商店')
    c.click('购买深海小鱼干')
    after = c.saved()
    assert after['coins'] == old['coins'] - 12 and after['foods']['dried_fish'] == old['foods']['dried_fish'] + 1
    c.close_drawer()
    c.click('投喂/背包')
    c.click('投喂深海小鱼干')
    c.mode('Eating')
    c.presentation(expression='happy', gesture='taste', clip='Idle', snack='dried_fish')
    fed = c.saved()
    assert fed['foods']['dried_fish'] == old['foods']['dried_fish'] and fed['stats']['hunger'] > old['stats']['hunger']
    return {'price': 12, 'hungerBefore': round(old['stats']['hunger'], 1), 'hungerAfter': round(fed['stats']['hunger'], 1)}


def focus(c):
    c.click('正常速度')
    c.click('番茄专注')
    c.click('15 分钟')
    c.click('开始专注')
    c.mode('Focusing')
    deadline = c.saved()['focus']['endsAt']
    c.close_drawer()
    c.page.reload()
    c.ready()
    c.mode('Focusing')
    c.click('番茄专注')
    c.page.wait_for_function("()=>Number(document.querySelector('.focus-dial output')?.textContent.split(':')[0])<15")
    actual_deadline = c.saved()['focus']['endsAt']
    display = c.page.locator('.focus-dial output').inner_text()
    remaining = max(0, (actual_deadline - c.page.evaluate('Date.now()')) / 1000)
    parts = display.split(':')
    assert actual_deadline == deadline, (deadline, actual_deadline)
    assert len(parts) == 2 and abs(60 * int(parts[0]) + int(parts[1]) - remaining) < 2.1, (display, remaining)
    c.click('结束本次专注')
    assert c.saved()['focus'] is None
    c.close_drawer()
    return {'durationMinutes': 15, 'wallClockDeadlineSurvivedReload': True, 'remainingAfterReload': display, 'cancelClearsTimer': True}


def chatbot(c):
    c.click('聊一聊')
    dialog = c.page.get_by_role('dialog', name='聊一聊')
    chat = dialog.locator('textarea, input:not([type=checkbox])').last
    chat.fill('今天的窗边暖暖的，你午后想做什么？')
    chat.press('Enter')
    reply = dialog.locator('[role=log] .assistant-line').last
    reply.wait_for()
    assert dialog.locator('.user-line').count() == 1
    assert dialog.get_by_text('本地陪伴', exact=True).is_visible()
    answer = reply.inner_text().strip()
    assert answer and answer != chat.input_value()
    c.close_drawer()
    return {'offlineReply': answer[:100]}


def construction(c):
    c.click('暂停')
    c.click('建造/布置')
    c.page.wait_for_selector('canvas[data-mode=build]')
    assert c.page.get_by_role('spinbutton').count()==0
    c.click('地面');c.click('选择暖木床头柜')
    original=next(p for p in c.saved()['room'] if p['id']=='nightstand')
    c.simulate_pointer(c.placement({**original,'x':1,'z':3}))
    assert c.button('确认放置').is_disabled()
    assert '已经有家具' in c.page.locator('.build-conflict').inner_text()
    c.simulate_pointer(c.placement({**original,'x':2,'z':6}))
    c.page.keyboard.press('r')
    assert next(p for p in c.saved()['room'] if p['id']=='nightstand') == original
    c.page.locator('.toast').wait_for(state='hidden')
    c.presentation(overheadVisible=False, crystalOpacity=0)
    assert not c.page.locator('.cabin-speech-bubble').is_visible()
    for label in ('旋转家具', '收回背包', '确认放置'):
        assert c.button(label).is_visible(), label
    dock=c.screenshot('build-ribbon')
    c.click('确认放置')
    p = next(p for p in c.saved()['room'] if p['id'] == 'nightstand')
    assert (p['x'], p['z'], p['rot']) == (2, 6, 2)
    c.click('退出建造')
    c.page.reload(); c.ready()
    after = c.saved()
    assert next(o for o in after['room'] if o['id'] == 'nightstand') == p
    assert next(o for o in after['room'] if o['id'] == 'lamp')['parentId'] == 'nightstand'
    c.click('建造/布置')
    visible = c.point('nightstand')
    dest = c.page.evaluate('window.__cabinScene.projectWorld(1.75,0,3.25)')
    c.drag(visible,dest)
    assert next(o for o in c.saved()['room'] if o['id']=='nightstand')==p
    c.click('确认放置')
    moved = next(o for o in c.saved()['room'] if o['id'] == 'nightstand')
    assert (moved['x'], moved['z']) == (3, 6), (visible, dest, moved)
    c.click('退出建造')
    return {'collisionRejected': True, 'reloadedPosition': p, 'draggedTo': [moved['x'], moved['z']], 'explicitCommit': True, 'overheadHidden': True, 'ribbon': dock}


def wall_and_surface(c):
    c.click('建造/布置')
    c.click('墙面');c.click('选择深海插画')
    old=next(p for p in c.saved()['room'] if p['id']=='poster-ocean')
    c.drag(c.point('poster-ocean'), c.placement({**old,'wall':'right','x':9,'z':3}))
    c.click('确认放置')
    poster = next(p for p in c.saved()['room'] if p['id']=='poster-ocean')
    assert poster['wall']=='right' and poster['x']==9
    c.click('桌面');c.click('选择小小海盐多肉')
    old=next(p for p in c.saved()['room'] if p['id']=='succulent')
    c.simulate_pointer(c.placement({**old,'parentId':'nightstand','slot':'top'}))
    assert c.button('确认放置').is_disabled() and '摆件' in c.page.locator('.build-conflict').inner_text()
    c.simulate_pointer(c.placement({**old,'parentId':'desk','slot':'left'}))
    c.click('确认放置')
    plant = next(p for p in c.saved()['room'] if p['id']=='succulent')
    assert plant['parentId']=='desk' and plant['slot']=='left'
    c.click('地面');c.click('选择浅橡木书桌')
    c.click('收回背包')
    saved = c.saved()
    assert not any(p['id'] in ('desk','computer','succulent') for p in saved['room'])
    assert saved['inventory']['oak_desk']==1 and saved['inventory']['computer']==1 and saved['inventory']['plant']==2
    c.click('退出建造')
    return {'wallSwitched': poster['wall'], 'occupiedSlotRejected': True, 'newSlot': 'desk.left', 'storedWithParent': ['computer','succulent']}


def fixtures(c):
    c.click('暂停')
    base = c.saved()
    guard = json.loads(json.dumps(base))
    window = next(p for p in guard['room'] if p['kind'] == 'window')
    bed = {'kind': 'whale_bed', 'id': 'bed', 'x': 0, 'z': 0, 'rot': 0}
    barriers = [{'id': f'block-{i}', 'kind': 'cloud_chair', 'rot': 0, 'x': x, 'z': z}
                for i,(x,z) in enumerate([(2,0),(2,1),(2,2),(2,3),(0,4)])]
    guard['room'] = [bed, window, *barriers]
    guard['inventory']['cloud_chair'] = 1
    guard['character'] = {'mode':'Roaming', 'pos':{'x':5,'z':5}, 'path':[], 'facing':0,'actionLeft':0,'roamIn':15}
    guard['focus'] = None
    c.imported(guard)
    c.click('建造/布置'); c.click('背包待摆'); c.click('地面');c.click('摆放云朵矮背椅')
    c.simulate_pointer(c.placement({'id':'draft','kind':'cloud_chair','rot':0,'x':1,'z':4}))
    reason = c.page.locator('.build-conflict').inner_text()
    assert '床边' in reason and c.button('确认放置').is_disabled(), reason
    guard_img = c.screenshot('build-guard')
    c.click('退出建造')
    focus_save = json.loads(json.dumps(base))
    focus_save['focus'] = {'endsAt': int(time.time()*1000) + 6500, 'minutes': 15}
    focus_save['character'] = {'mode': 'Focusing', 'pos':{'x':3,'z':8}, 'targetId':'chair','path':[], 'facing':0,'actionLeft':0,'roamIn':0}
    c.imported(focus_save)
    c.presentation(expression='focus', clip='Sit')
    c.page.wait_for_function('v=>Number(document.querySelector("[title=金币]")?.textContent)===v', arg=base['coins']+75)
    c.presentation(celebrating=True, expression='happy')
    c.click('聊一聊')
    praise = c.page.get_by_text(re.compile('这一段专注我都陪着你呢')).first
    praise.wait_for()
    c.close_drawer()
    c.page.reload(); c.ready()
    assert c.saved()['focus'] is None and c.saved()['coins'] == base['coins']+75
    return {'fixture': 'Imported normal JSON files through settings', 'blockedReason': reason, 'guard': guard_img, 'paidOnce': 75, 'focusPraise': True, 'celebration': True}


def expressions(c):
    base = c.saved()
    # Leave room for all four snacks while exercising their distinct held models.
    base['stats'].update(mood=95, hunger=36)
    base['character']['roamIn'] = 55
    c.imported(base)
    c.click('头顶棱晶')
    c.zoom_portrait(standing=True)
    c.presentation(expression='open', gesture='bossa')
    # With normal speed, catch an actual closed frame and the following reopening.
    c.click('正常速度')
    c.presentation(expression='sleep', blinking=True)
    c.presentation(expression='open', blinking=False)
    c.click('暂停')
    foods = [('dried_fish','深海小鱼干'), ('soda','星海波子汽水'), ('cocoa','暖心热可可'), ('whale_cake','蓝莓鲸鱼蛋糕')]
    for food_id, label in foods:
        c.click('投喂/背包')
        c.click('投喂' + label)
        c.presentation(expression='happy', gesture='taste', clip='Idle', snack=food_id,
                       faceMap='DafeiyuFace/happy', heldModel='Snack_' + food_id)
        assert re.sub(r'[._]', '', c.inspect()['heldBone']) == 'HandR'
    c.click('正常速度')
    c.page.wait_for_timeout(550)
    c.click('暂停')
    c.presentation(snack='whale_cake', expression='happy')
    shot = c.screenshot('happy-eat')
    c.click('建造/布置')
    c.presentation(overheadVisible=False, crystalOpacity=0)
    assert not c.page.locator('.cabin-speech-bubble').is_visible()
    c.click('退出建造')
    base = c.saved()
    base['character'].update(mode='Roaming', path=[], actionLeft=0, roamIn=30)
    for energy, hunger, gesture in [(27,80,'drowsy'), (80,27,'bossa')]:
        base['stats'].update(energy=energy, hunger=hunger, mood=90)
        c.imported(base)
        c.presentation(expression='tired', gesture=gesture, snack=None, faceMap='DafeiyuFace/tired', heldModel=None)
    return {'naturalBlink': True, 'lowEnergyAndHunger': True, 'highMoodSway': True,
            'foods': [food for food,_ in foods], 'happy': shot}


def touch(c):
    dimensions = c.page.evaluate('({view:innerWidth,doc:document.documentElement.scrollWidth, dock:document.querySelector("[aria-label=小屋操作]").getBoundingClientRect().toJSON()})')
    assert dimensions['doc'] == dimensions['view'] and dimensions['dock']['right'] <= dimensions['view']+1
    c.click('切换陪伴近景')
    c.page.wait_for_selector('canvas[data-mode=close]')
    c.page.wait_for_timeout(1700)
    c.click_object('character')
    c.mode('Petting')
    c.click('切换房间全景')
    c.page.wait_for_timeout(1700)
    shot = c.screenshot('mobile')
    c.click('建造/布置'); original=next(p for p in c.saved()['room'] if p['id']=='tea')
    c.drag(c.point('tea'),c.placement({**original,'x':8,'z':4}))
    assert next(p for p in c.saved()['room'] if p['id']=='tea')==original
    c.click('确认放置')
    c.page.wait_for_function("key => JSON.parse(localStorage.getItem(key)).state.room.find(p=>p.id==='tea')?.z===4",
                             arg=AUTO, timeout=4500)
    c.click('退出建造')
    c.click('投喂/背包'); c.click('投喂深海小鱼干')
    c.mode('Eating')
    c.click('正常速度'); c.click_object('bed'); c.mode('Sleeping')
    wake = c.page.locator('.profile-identity .wake')
    wake.tap(trial=True)
    assert wake.evaluate('''el => {
        const b=el.getBoundingClientRect(), row=el.parentElement.getBoundingClientRect();
        const needs=document.querySelector('.needs').getBoundingClientRect();
        return b.right<=innerWidth && b.left>=row.left && b.right<=row.right+1 &&
          (b.right<=needs.left || b.bottom<=needs.top || b.top>=needs.bottom)
    }''')
    wake.tap(); c.mode('Roaming')
    return {'touchPetAndFeed': True, 'touchDragAndCommit':True, 'wakeInsideAndTappable':True, 'viewport': dimensions['view'], 'scrollWidth': dimensions['doc'], 'mobile': shot}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('url')
    parser.add_argument('--only', choices=['desktop','fixtures','mobile','polish'])
    args = parser.parse_args()
    chrome = Path('C:/Program Files/Google/Chrome/Application/chrome.exe')
    output = {'url': args.url, 'generated': datetime.now().astimezone().isoformat(), 'checks': {}, 'consoleErrors': {},
              'evidence': 'Player actions via pointer, buttons or file import. The engine debug API is read-only.'}
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=str(chrome) if chrome.exists() else None, headless=True,
                                    args=['--enable-unsafe-swiftshader', '--disable-background-timer-throttling'])
        tests = {'desktop': [boot, atmospheres, character, shop, focus, chatbot, construction, wall_and_surface],
                 'fixtures': [boot, fixtures], 'mobile': [boot, touch], 'polish': [boot, expressions]}
        for group, suite in tests.items():
            if args.only and group != args.only:
                continue
            app = BrowserCheck(browser, args.url, group=='mobile')
            for test in suite:
                key = f'{group}.{test.__name__}'
                try:
                    data = test(app)
                    output['checks'][key] = {'passed': True, **data}
                    print('PASS', key, flush=True)
                except Exception as error:
                    message = str(error) or type(error).__name__
                    output['checks'][key] = {'passed': False, 'error': message[:1600]}
                    print('FAIL', key, message[:1200], flush=True)
                    if test is boot: break
                    try:
                        if app.page.get_by_role('dialog').count(): app.close_drawer()
                    except Exception:
                        pass
            output['consoleErrors'][group] = sorted(set(app.issues))
            app.context.close()
        browser.close()
    dest = OUT / ('browser-verification.json' if args.only is None else f'playtest-{args.only}-result.json')
    dest.write_text(json.dumps(output,ensure_ascii=False,indent=2),encoding='utf-8')
    if not args.only:
        for group in tests:
            previous = OUT / f'playtest-{group}-result.json'
            if previous.is_file():
                group_data={**output, 'checks':{key:value for key,value in output['checks'].items() if key.startswith(group+'.')},
                            'consoleErrors':{group:output['consoleErrors'][group]}}
                previous.write_text(json.dumps(group_data,ensure_ascii=False,indent=2),encoding='utf-8')
    print(dest)
    return int(any(not x['passed'] for x in output['checks'].values()) or any(output['consoleErrors'].values()))


if __name__ == '__main__':
    sys.exit(main())

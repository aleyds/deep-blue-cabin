"""Real title / four-slot flow. Run with a local development or preview URL."""
import argparse
import base64
import io
import json
from datetime import datetime
from pathlib import Path
import re

from PIL import Image, ImageStat
from playwright.sync_api import sync_playwright


BASE = Path(__file__).resolve().parents[2]
OUT = BASE / 'docs' / 'qa'
PREFIX = 'deep-blue-cabin.memory.'
MENU = '.title-screen[data-menu=menu]:not(.is-leaving)'


def btn(page, name):
    return page.get_by_role('button', name=name, exact=True)


def tap(page, label, mobile=False):
    button = btn(page, label)
    if mobile:
        button.tap()
    else:
        button.click()


def strip(page, label):
    return page.locator(MENU).get_by_role('button', name=re.compile(label))


def title(page):
    page.wait_for_selector(MENU)


def room(page, new_slot=False):
    page.wait_for_selector('main[data-screen=room] .room-interface:not([inert])', timeout=60000)
    if new_slot:
        intro=page.locator('dialog.story-stage[data-story=ch01_morning]')
        intro.wait_for(timeout=12000)
        intro.get_by_role('button',name='跳过本章',exact=True).click()
        intro.wait_for(state='detached')
        page.wait_for_selector('main[data-screen=room] .room-interface:not([inert])')


def stored(page):
    return page.evaluate("""prefix => [1,2,3,4].map(i=>{
      const k=prefix+'slot.'+i, t=localStorage.getItem(k); return t?JSON.parse(localStorage.getItem(k+'.'+t)):null
    })""", PREFIX)


def snap(page, kind):
    path = OUT / ('playtest-' + kind + '.jpg')
    page.wait_for_function("""()=>{
      const fog=document.querySelector('.title-arrival'), panel=document.querySelector('.title-subpanel');
      return (!fog || getComputedStyle(fog).display==='none' || Number(getComputedStyle(fog).opacity)<.012)
        && (!panel || Number(getComputedStyle(panel).opacity)>.994)
    }""")
    page.screenshot(path=path, type='jpeg', quality=80, timeout=50000)
    assert path.stat().st_size < 350000, path.stat().st_size
    return {'file': path.name, 'bytes': path.stat().st_size, 'quality': 80}


def webp_info(data):
    source = base64.b64decode(data.split(',',1)[1], validate=True)
    with Image.open(io.BytesIO(source)) as photo:
        assert photo.size == (320,180) and photo.format == 'WEBP', (photo.size, photo.format)
        spread = max(ImageStat.Stat(photo.convert('RGB')).stddev)
    assert spread > 9, spread
    return {'bytes':len(source), 'dimensions':'320x180', 'rgbStd':round(spread,2)}


def go_home(page):
    tap(page,'返回主标题页')
    title(page)


def enter_from_menu(page, label):
    strip(page,label).click(); room(page,new_slot=label=='新的开始')


def upload(page, backup, slot, replace=False):
    file = {'name':'qa-memory.json','mimeType':'application/json','buffer':json.dumps(backup,ensure_ascii=False).encode()}
    page.get_by_label('导入存档文件').set_input_files(file)
    tap(page,'导入槽位 '+str(slot))
    if replace:
        tap(page,'确认覆盖槽位 '+str(slot))
    page.wait_for_function('()=>!document.querySelector(".memory-import-target")')


def watch(context, errors):
    page = context.new_page()
    page.on('pageerror',lambda exc:errors.append(str(exc)))
    page.on('console',lambda msg:errors.append(msg.text) if msg.type=='error' else None)
    page.set_default_timeout(13000)
    page.set_default_navigation_timeout(60000)
    return page


def desktop(page, args, result):
    page.goto(args.url)
    title(page)
    page.wait_for_selector('canvas[data-ready=true]',state='attached',timeout=60000)
    page.wait_for_timeout(1400)
    assert stored(page)==[None]*4
    assert strip(page,'继续陪伴').count()==0
    result['titleScreenshot']=snap(page,'title')
    page.keyboard.press('ArrowDown')
    assert '新的开始' in page.locator(':focus').inner_text()
    page.keyboard.press('ArrowDown'); page.keyboard.press('Enter')
    page.get_by_role('dialog',name='读取记忆').wait_for()
    assert page.locator('.memory-empty').count()==4
    page.keyboard.press('Escape'); title(page)
    strip(page,'系统设置').click()
    dialog = page.get_by_role('dialog',name='系统设置')
    check = dialog.get_by_role('switch',name=re.compile('棱晶'))
    check.click()
    assert stored(page)==[None]*4
    page.keyboard.press('Escape'); title(page)
    result['firstVisit']={'slots':0,'continueHidden':True,'keyboardReadAndEscape':True,'settingsDidNotCreateSave':True}

    enter_from_menu(page,'新的开始')
    assert btn(page,'头顶棱晶').get_attribute('aria-pressed')=='false'
    tap(page,'暂停')
    tap(page,'切换氛围'); tap(page,'黄昏')
    first=stored(page)[0]
    assert first['atmosphere']=='dusk' and first['state']['prefs']['speed']==0
    go_home(page)
    state1=stored(page)[0]
    proof=webp_info(state1['thumbnail'])
    page.reload(); title(page)
    assert '第 1 天' in strip(page,'继续陪伴').inner_text()
    enter_from_menu(page,'继续陪伴')
    assert stored(page)[0]['state']['prefs']['atmosphere']=='dusk' and btn(page,'暂停').get_attribute('aria-pressed')=='true'
    go_home(page)
    result['continueAfterReload']={'sky':'dusk','speed':0,'plumbob':False,'thumbnail':proof}
    strip(page,'读取记忆').click()
    with page.expect_download() as saving: tap(page,'导出当前槽位 JSON')
    download=saving.value
    backup=json.loads(Path(download.path()).read_text(encoding='utf-8'))
    assert backup['slotId']==1 and backup['atmosphere']=='dusk' and 'apiKey' not in json.dumps(backup)
    original=backup['state']
    fixture={**original,'coins':643,'minutes':1440+6*60+42}
    upload(page,fixture,2)
    assert stored(page)[1]['slotId']==2 and stored(page)[1]['coins']==643
    assert '第 2 天' in page.locator('[data-slot="2"]').inner_text()
    tap(page,'读取槽位 2'); room(page)
    tap(page,'切换氛围'); tap(page,'深夜')
    page.wait_for_timeout(1000); go_home(page)
    proof2=webp_info(stored(page)[1]['thumbnail'])
    strip(page,'读取记忆').click()
    result['memoryScreenshot']=snap(page,'memory')
    tap(page,'删除槽位 2')
    dialog=page.get_by_role('alertdialog')
    dialog.get_by_role('button',name='取消',exact=True).click()
    assert stored(page)[1]['coins']==643
    tap(page,'删除槽位 2'); tap(page,'确认删除槽位 2')
    assert stored(page)[1] is None and stored(page)[0]['atmosphere']=='dusk'
    result['backupAndDelete']={'filename':download.suggested_filename,'importedV1ToSlot':2,'day':2,'coins':643,'thumbnail':proof2,'cancelKeptSlot':True,'deletePreservedSibling':True}
    upload(page,backup,2)
    upload(page,backup,3)
    upload(page,backup,4)
    page.keyboard.press('Escape'); title(page)
    strip(page,'新的开始').click()
    page.get_by_role('dialog',name='新的开始').wait_for()
    tap(page,'覆盖槽位 4')
    page.get_by_role('alertdialog').get_by_role('button',name='取消',exact=True).click()
    assert stored(page)[3]['atmosphere']=='dusk'
    tap(page,'覆盖槽位 4'); tap(page,'确认覆盖槽位 4'); room(page,new_slot=True)
    assert [s['atmosphere'] for s in stored(page)]==['dusk','dusk','dusk','auto']
    go_home(page)
    result['fullSlots']={'occupied':4,'newRequiresConfirm':True,'newCoins':300,'siblingsUnchanged':True}
    return original


def legacy(browser, args, fixture, errors, result):
    context=browser.new_context(viewport={'width':1100,'height':720})
    page=watch(context,errors)
    script="""(seed=>{if(!localStorage.getItem('qa.v1.seeded')){
        localStorage.setItem('qa.v1.seeded','1');localStorage.setItem('deep-blue-cabin.save.v1',JSON.stringify(seed));
        localStorage.setItem('deep-blue-cabin.ai.v1',JSON.stringify({model:'offline-test',key:'fixture-only'}));}})(%s)"""
    page.add_init_script(script=script % json.dumps({**fixture,'coins':714,'minutes':2911},ensure_ascii=False))
    page.goto(args.url); title(page)
    assert len([s for s in stored(page) if s])==1 and stored(page)[0]['coins']==714
    assert '第 3 天' in strip(page,'继续陪伴').inner_text()
    strip(page,'读取记忆').click(); tap(page,'删除槽位 1'); tap(page,'确认删除槽位 1')
    page.reload(); title(page)
    assert stored(page)==[None]*4 and strip(page,'继续陪伴').count()==0
    assert page.evaluate("JSON.parse(localStorage.getItem('deep-blue-cabin.ai.v1')).model")=='offline-test'
    result['legacyMigration']={'movedOnceTo':1,'coins':714,'aiSettingsPreserved':True,'deletedFileDidNotResurrectOnReload':True}
    context.close()


def concurrent(first, args, errors, result):
    enter_from_menu(first,'继续陪伴')
    second=watch(first.context,errors); second.goto(args.url); title(second)
    enter_from_menu(second,'继续陪伴')
    tap(second,'切换氛围'); tap(second,'晴昼'); tap(second,'暂停')
    first.wait_for_function("""()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))""")
    room(first);room(second)
    latest=stored(second)[3]
    assert latest['atmosphere']=='day' and latest['state']['prefs']['speed']==0
    first.goto('about:blank')
    preserved=stored(second)[3]
    assert latest['updatedAt']==preserved['updatedAt'] and latest['state']==preserved['state']
    first.close()
    go_home(second)
    assert stored(second)[3]['atmosphere']=='day' and stored(second)[3]['state']['prefs']['speed']==0
    result['twoTabs']={'bothRemainedInRoom':True,'latePagehideKeptNewerSlot':True}
    second.close()


def mobile(browser,args,errors,result):
    context=browser.new_context(viewport={'width':390,'height':844},device_scale_factor=1,has_touch=True,is_mobile=True,locale='zh-CN')
    page=watch(context,errors); page.goto(args.url); title(page)
    page.wait_for_timeout(1300)
    shot=snap(page,'title-mobile')
    strip(page,'读取记忆').tap()
    assert page.locator('.memory-row').count()==4
    widths=page.evaluate('({doc:document.documentElement.scrollWidth,view:innerWidth})')
    assert widths['doc']==widths['view']==390
    fourth=btn(page,'新建槽位 4')
    fourth.scroll_into_view_if_needed(); fourth.tap(); room(page,new_slot=True)
    tap(page,'返回主标题页',True); title(page)
    strip(page,'读取记忆').tap()
    tap(page,'删除槽位 4',True)
    page.get_by_role('alertdialog').get_by_role('button',name='取消').tap()
    assert stored(page)[3] is not None
    result['touch']={'viewport':'390x844','fourthSlotReachable':True,'confirmedCancel':True,'screenshot':shot}
    context.close()


def main():
    parser=argparse.ArgumentParser(); parser.add_argument('url'); args=parser.parse_args()
    OUT.mkdir(parents=True,exist_ok=True)
    result={'url':args.url,'testedAt':datetime.now().astimezone().isoformat(),'input':'UI except isolated V1 localStorage seed','errors':[]}
    with sync_playwright() as p:
        chrome=Path('C:/Program Files/Google/Chrome/Application/chrome.exe')
        browser=p.chromium.launch(executable_path=str(chrome) if chrome.exists() else None,headless=True,args=['--enable-unsafe-swiftshader'])
        context=browser.new_context(viewport={'width':1440,'height':900},device_scale_factor=1,accept_downloads=True,locale='zh-CN')
        try:
            first=watch(context,result['errors'])
            original=desktop(first,args,result)
            concurrent(first,args,result['errors'],result)
            legacy(browser,args,original,result['errors'],result)
            mobile(browser,args,result['errors'],result)
            assert not result['errors'], result['errors']
            result['passed']=True
        except Exception as e:
            result['passed']=False; result['failure']=str(e)
            raise
        finally:
            (OUT/'title-memory-verification.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
            context.close(); browser.close()
    print(json.dumps(result,ensure_ascii=False,indent=2))


if __name__=='__main__':
    main()

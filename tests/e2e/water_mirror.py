"""Exercise the rendered room HUD and shop, including narrow touch viewports."""
import argparse
import json
from pathlib import Path

from playwright.sync_api import sync_playwright
from memory_title import room

OUT = Path(__file__).resolve().parents[2] / 'docs' / 'qa'


def shot(page, name):
    target = OUT / ('playtest-' + name + '.jpg')
    page.screenshot(path=target, type='jpeg', quality=80)
    size = target.stat().st_size
    assert size < 350_000
    return {'file': target.name, 'bytes': size, 'quality': 80}


def verify(url):
    checks = []
    with sync_playwright() as play:
        chrome = play.chromium.launch(channel='chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        for width, height in [(1440, 900), (390, 844), (320, 698)]:
            context = chrome.new_context(viewport={'width': width, 'height': height}, has_touch=width < 700)
            page = context.new_page()
            issues = []
            page.on('pageerror', lambda err: issues.append(str(err)))
            page.on('console', lambda m: issues.append(m.text) if m.type == 'error' else None)
            page.goto(url)
            page.locator('canvas[data-ready=true]').wait_for(timeout=45000)
            page.locator('.title-primary').click()
            room(page,new_slot=True)
            page.get_by_role('button', name='暂停', exact=True).click()
            # This catches a missing stylesheet even if the associated control still exists in the DOM.
            hud = page.evaluate('''() => {
              const r = sel => document.querySelector(sel).getBoundingClientRect();
              const a=r('.clock'), b=r('.top-tools');
              return {clockGap:Math.round(b.left-a.right), tools:document.querySelectorAll('.top-tools > button').length,
                dockButtons:document.querySelectorAll('.action-dock > button').length,
                roomPosition:getComputedStyle(document.querySelector('.room-interface')).position,
                font:getComputedStyle(document.querySelector('.clock')).fontFamily,
                extraWidth:document.documentElement.scrollWidth-window.innerWidth};
            }''')
            assert hud['clockGap'] >= 0 and hud['tools'] == 5 and hud['dockButtons'] == 6, (width,hud)
            assert hud['roomPosition'] == 'absolute' and hud['extraWidth'] == 0 and 'Quicksand' in hud['font']
            def button(name):
                return page.get_by_role('button',name=name,exact=True)
            button('商店').click()
            first = button('购买深海小鱼干')
            first.wait_for()
            first.scroll_into_view_if_needed()
            first.click(trial=True)
            column_count = page.locator('.item-grid').evaluate('(el)=>getComputedStyle(el).gridTemplateColumns.trim().split(/ +/).length')
            assert column_count == 2 and page.locator('.item-card').count() == 4
            check={'viewport': [width,height], 'columns':column_count, 'hud':hud}
            if width == 1440:
                check['shop'] = shot(page,'shop')
            first.click()
            button('关闭面板').click()
            button('投喂/背包').click()
            button('投喂深海小鱼干').click()
            page.locator('main[data-mode=Eating]').wait_for()
            button('建造/布置').click()
            assert page.locator('input[type=number]').count()==0
            assert not issues, issues
            check['errors']=issues
            checks.append(check)
            context.close()
        chrome.close()
    return checks


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('url')
    checks=verify(parser.parse_args().url)
    OUT.mkdir(exist_ok=True)
    (OUT/'water-mirror-verification.json').write_text(json.dumps(checks,ensure_ascii=False,indent=2),encoding='utf-8')
    print('HUD, shop and food interactions passed for', [c['viewport'] for c in checks])

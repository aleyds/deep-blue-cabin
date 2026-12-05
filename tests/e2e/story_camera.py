"""Verify the actual WebGL background, story transitions and player camera through the UI."""
import argparse
import json
import math
from pathlib import Path

from playwright.sync_api import sync_playwright

QA = Path(__file__).resolve().parents[2] / 'docs/qa'
CHAPTER = '重温剧情 初遇深蓝小屋'


def button(page, name):
    return page.get_by_role('button', name=name, exact=True)


def snapshot(page):
    return page.evaluate('window.__cabinScene.inspect()')


def ready_story(page):
    page.locator('dialog.story-stage[open]').wait_for()
    page.wait_for_function("""() => {
      const canvas = document.querySelector('.world canvas');
      const aspect = canvas.clientWidth / canvas.clientHeight;
      const height = Math.max(8.65, 9.32 / aspect);
      const shot = window.__cabinScene.inspect();
      return canvas.dataset.active === 'true' && canvas.dataset.mode === 'story'
        && !shot.orbitEnabled && Math.abs(shot.zoom - Math.max(2.25, height/3.55, height*aspect/5.60)) < .00001
        && !document.querySelector('.story-stage.is-entering');
    }""")
    frame = snapshot(page)
    assert not any(frame[key] for key in ['standVisible', 'sleepVisible', 'overheadVisible'])
    corners = page.evaluate('window.__cabinScene.roomCorners()')
    assert len(corners) == 4
    for sample in corners:
        point = sample['point']
        assert sample['surface'] and point, corners
        assert -.14 <= point[0] <= 6.12 and -.14 <= point[2] <= 6.12 and -.04 <= point[1] < 3.0, sample
        assert sample['rgba'][3] == 255, sample
    assert len({tuple(c['rgba'][:3]) for c in corners}) >= 3, corners
    return corners


def choices(page):
    options = page.locator('.story-choices button')
    for _ in range(12):
        if options.count() == 2:
            break
        page.locator('.story-next').click()
    assert options.count() == 2
    assert page.evaluate("""() => {
      const art = document.querySelector('.story-actor').getBoundingClientRect();
      // Bounds of the eyes and mouth from the portrait mesh's UV masks.
      const face = {left:art.left+.31*art.width,right:art.left+.69*art.width,
                    top:art.top+.355*art.height,bottom:art.top+.565*art.height};
      return [...document.querySelectorAll('.story-choices button,.story-dialogue,.story-commands')]
        .map(e=>e.getBoundingClientRect()).every(r => r.right<face.left || r.left>face.right
          || r.bottom<face.top || r.top>face.bottom);
    }"""), 'Story controls cover the portrait face'


def shot(page, filename):
    data = page.screenshot(type='jpeg', quality=80, animations='allow', timeout=60000)
    assert len(data) < 350000, (filename, len(data))
    (QA / filename).write_bytes(data)
    return len(data)


def exit_story(page, method, reduced=False):
    page.evaluate("""() => {
      const stage = document.querySelector('.story-stage');
      window.exitAudit = {closing: null, detached: null};
      const observer = new MutationObserver(() => {
        if(stage.classList.contains('is-closing') && exitAudit.closing === null) exitAudit.closing = performance.now();
        if(!stage.isConnected){exitAudit.detached = performance.now(); observer.disconnect()}
      });
      observer.observe(stage, {attributes:true, attributeFilter:['class']});
      observer.observe(stage.parentNode, {childList:true});
    }""")
    if method == 'Escape':
        page.keyboard.press('Escape')
    else:
        button(page, method).click()
    page.locator('.story-stage').wait_for(state='detached')
    audit = page.evaluate('exitAudit')
    assert audit['detached'] is not None, audit
    if reduced:
        assert audit['closing'] is None, audit
    else:
        assert audit['closing'] is not None and audit['detached'] - audit['closing'] >= 215, audit


def orbit_and_replay(page, mode):
    canvas = page.locator('.world canvas')
    page.wait_for_function('window.__cabinScene.inspect().orbitEnabled')
    before = snapshot(page)
    page.mouse.move(690, 310)
    page.mouse.down()
    page.mouse.move(752, 323, steps=6)
    page.mouse.up()
    page.mouse.wheel(0, -310)
    # Wait for the player's drag damping to settle before recording the requested view.
    page.wait_for_function("""original => {
      const frame = window.__cabinScene.inspect(), last = window.lastOrbit;
      window.lastOrbit = frame.camera;
      return Math.abs(frame.zoom-original.zoom)>.02 && last &&
        Math.hypot(...frame.camera.map((v,i)=>v-original.camera[i]))>.1 &&
        Math.hypot(...frame.camera.map((v,i)=>v-last[i]))<.0001;
    }""", arg=before, timeout=40000)
    button(page, '羁绊手账').click()
    prior = snapshot(page)
    button(page, CHAPTER).click()
    ready_story(page)
    exit_story(page, 'Escape')
    page.wait_for_function('window.__cabinScene.inspect().orbitEnabled')
    restored = snapshot(page)
    assert math.dist(prior['camera'], restored['camera']) < .012, (prior['camera'], restored['camera'])
    assert abs(prior['zoom'] - restored['zoom']) < .001
    assert canvas.get_attribute('data-mode') == mode
    assert restored['standVisible'] == prior['standVisible'] and restored['sleepVisible'] == prior['sleepVisible']
    assert restored['overheadVisible']
    button(page, '关闭面板').click()
    return {'mode': mode, 'zoom': prior['zoom'], 'positionError': math.dist(prior['camera'], restored['camera'])}


def exercise(browser, url, mobile):
    viewport = {'width': 390, 'height': 844} if mobile else {'width': 1280, 'height': 720}
    context = browser.new_context(viewport=viewport, device_scale_factor=1, is_mobile=mobile, has_touch=mobile, locale='zh-CN')
    page = context.new_page()
    page.set_default_timeout(25000)
    errors, result = [], {'viewport': viewport}
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    page.on('console', lambda msg: errors.append(msg.text) if msg.type == 'error' else None)
    try:
        page.goto(url)
        page.locator('.world canvas[data-ready=true]').wait_for(timeout=60000)
        page.locator('.title-primary').click()
        result['roomCorners'] = ready_story(page)
        clock = page.locator('.time-readout time').inner_text()
        needs = page.locator('.needs progress').evaluate_all('list=>list.map(p=>p.value)')
        choices(page)
        assert page.locator('.room-interface').evaluate("e=>e.inert && !e.hidden && getComputedStyle(e).opacity==='0'")
        assert page.locator('.time-readout time').inner_text() == clock
        assert page.locator('.needs progress').evaluate_all('list=>list.map(p=>p.value)') == needs
        if not mobile:
            page.locator('.story-art-mesh[data-ready=true]').wait_for()
            result['roomJPEG'] = shot(page, 'playtest-galgame-dialogue.jpg')
        exit_story(page, '跳过本章')
        if not mobile:
            button(page, '暂停').click()
            result['wide'] = orbit_and_replay(page, 'wide')
            button(page, '三倍速度').click()
            bed = page.evaluate("window.__cabinScene.project('bed')")
            page.mouse.click(bed['x'], bed['y'])
            page.wait_for_function('window.__cabinScene.inspect().sleepVisible')
            button(page, '暂停').click()
            button(page, '切换陪伴近景').click()
            page.locator('.world canvas[data-mode=close]').wait_for()
            result['close'] = orbit_and_replay(page, 'close')
        button(page, '返回主标题页').click()
        page.locator('.world canvas[data-active=false]').wait_for()
        button(page, '回忆画廊').click()
        trigger = button(page, CHAPTER)
        trigger.click()
        result['galleryCorners'] = ready_story(page)
        assert page.locator('.title-screen').evaluate("e=>e.inert && e.dataset.menu==='gallery' && getComputedStyle(e).opacity==='0'")
        choices(page)
        if mobile:
            page.locator('.story-art-mesh[data-ready=true]').wait_for()
            result['galleryJPEG'] = shot(page, 'playtest-gallery-replay-dialogue.jpg')
        exit_story(page, 'Escape')
        page.locator('.world canvas[data-active=false]').wait_for()
        page.wait_for_function("getComputedStyle(document.querySelector('.title-screen')).opacity==='1'")
        assert trigger.is_visible()
        if mobile:
            page.emulate_media(reduced_motion='reduce')
            trigger.click()
            ready_story(page)
            assert page.locator('.story-light-pass').count() == 0
            exit_story(page, '跳过本章', reduced=True)
        assert not errors, errors
        result['consoleErrors'] = errors
        return result
    finally:
        context.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('url', nargs='?', default='http://127.0.0.1:5192')
    args = parser.parse_args()
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel='chrome', args=['--enable-unsafe-swiftshader'])
        try:
            for is_mobile in (False, True):
                print(json.dumps(exercise(browser, args.url, is_mobile), ensure_ascii=False), flush=True)
        finally:
            browser.close()

"""Browser acceptance for the title score, atmosphere changes and real local MP3 import."""
import argparse
import contextlib
import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import tempfile
import time
from urllib.request import build_opener, ProxyHandler
from playwright.sync_api import sync_playwright

# Passive taps on real browser audio output. No audio implementation is replaced.
METER = """() => {
  const original=AudioNode.prototype.connect;
  window.audioMeters=[];
  AudioNode.prototype.connect=function(destination,...args){
    if(destination instanceof AudioDestinationNode && this.context instanceof AudioContext){
      const a=this.context.createAnalyser(); a.fftSize=2048;
      original.call(this,a); window.audioMeters.push(a);
    }
    return original.call(this,destination,...args);
  };
  window.signal=()=>Math.max(0,...window.audioMeters.map(m=>{
    const f=new Float32Array(m.fftSize);m.getFloatTimeDomainData(f);
    return Math.sqrt(f.reduce((s,n)=>s+n*n,0)/f.length);
  }));
}"""


def button(page, name):
    return page.get_by_role('button', name=name, exact=True)


def track(page, name, timeout=7000):
    page.wait_for_function('t=>window.music.getSnapshot().track===t',arg=name,timeout=timeout)


def settings(page):
    button(page,'设置').click()
    button(page,'音频与 BGM').click()
    page.locator('select#cabin-audio-track').wait_for()


def level(page, label, percent):
    slider=page.get_by_role('slider',name=label)
    slider.focus()
    slider.press('Home')
    for _ in range(percent):
        slider.press('ArrowRight')


def media_probe(page, library_url, dev_url):
    page.goto(library_url,wait_until='load')
    module_url=dev_url.rstrip('/')+'/src/engine/audio/soundManager.ts'
    page.evaluate("""async url=>{const {soundManager:m}=await import(url);window.music=m;m.attach()}""",module_url)
    page.locator('#start').click()
    page.wait_for_function('music.getSnapshot().playing')

@contextlib.contextmanager
def temporary_library(root):
    project=Path(__file__).resolve().parents[2]
    folder=root/'public'/'assets'/'audio'
    folder.mkdir(parents=True)
    (root/'index.html').write_text('<!doctype html><html><body><button id="start">Play</button></body></html>',encoding='utf-8')
    vite=['node',str(project/'node_modules/vite/bin/vite.js')]
    fixture_config=root/'vite.config.mts'
    plugin_path=json.dumps((project/'server/audioLibrary.ts').as_posix())
    fixture_config.write_text('import {audioLibrary} from '+plugin_path+'; export default {plugins:[audioLibrary()]}',encoding='utf-8')
    config=['--config',str(fixture_config)]
    subprocess.run([*vite,'build',str(root),*config,'--logLevel','warn'],cwd=project,check=True)
    assert (root/'dist/assets/audio/manifest.json').read_text(encoding='utf-8')=='[]'
    with socket.socket() as sock:
        sock.bind(('127.0.0.1',0))
        port=sock.getsockname()[1]
    url='http://127.0.0.1:'+str(port)
    preview=subprocess.Popen([*vite,'preview',str(root),*config,'--host','127.0.0.1','--port',str(port),'--strictPort'],
                             cwd=project,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    opener=build_opener(ProxyHandler({}))
    try:
        for _ in range(80):
            if preview.poll() is not None: raise RuntimeError('Local music preview could not start')
            try:
                with opener.open(url+'/assets/audio/manifest.json',timeout=1) as result:
                    if result.read()==b'[]': break
            except OSError: time.sleep(.10)
        else: raise RuntimeError('Local music preview did not become ready')
        yield url,folder
    finally:
        preview.terminate()
        preview.wait(timeout=8)

def run(args):
    with tempfile.TemporaryDirectory() as tmp:
        mp3=Path(tmp)/'Sea glass.mp3'
        ffmpeg=os.environ.get('FFMPEG') or shutil.which('ffmpeg')
        if not ffmpeg:
            raise RuntimeError('Local MP3 test needs ffmpeg or the FFMPEG environment variable.')
        subprocess.run([ffmpeg,'-hide_banner','-loglevel','error','-f','lavfi','-i',
                        'sine=frequency=330:duration=2.5','-af','volume=0.6','-c:a','libmp3lame','-q:a','6',str(mp3)],check=True)
        ogg=Path(tmp)/'Sunset.ogg'
        subprocess.run([ffmpeg,'-hide_banner','-loglevel','error','-f','lavfi','-i',
                        'sine=frequency=440:duration=2.5','-af','volume=0.6','-c:a','libvorbis','-q:a','3',str(ogg)],check=True)
        with sync_playwright() as pw:
            browser=pw.chromium.launch(channel=args.channel,headless=True,args=['--no-proxy-server','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
            page=browser.new_page(viewport={'width':1080,'height':745},reduced_motion='reduce')
            page.add_init_script('('+METER+')()')
            errors=[]
            page.on('pageerror',lambda err:errors.append(str(err)))
            page.goto(args.url,wait_until='load')
            page.locator('.title-primary').wait_for()
            page.evaluate("""async()=>{const module=performance.getEntriesByType('resource').map(x=>x.name).find(s=>s.includes('/engine/audio/soundManager.ts'));window.music=(await import(module)).soundManager}""")
            assert not page.evaluate('music.getSnapshot().unlocked')
            page.locator('.title-whale-hotspot').click()
            page.wait_for_function('music.getSnapshot().playing && signal()>.0001',timeout=10000)
            page.evaluate('window.firstVoice=music.current;window.firstContext=music.ctx')
            page.locator('.title-primary').click()
            page.wait_for_selector('main[data-screen=room] .room-interface:not([inert])',timeout=60000)
            track(page,'morning')
            assert page.evaluate('music.current===firstVoice && music.ctx===firstContext')
            button(page,'跳过本章').click(timeout=20000)
            # The title continues for two phrases, then the day arrangement takes over.
            track(page,'day',45000)
            print('Title -> room preserved the voice and AudioContext; daytime score entered at its phrase deadline.',flush=True)
            button(page,'商店').click();track(page,'build');page.keyboard.press('Escape');track(page,'day')
            for sky,score in [('黄昏','dusk'),('深夜','night'),('晴昼','day')]:
                button(page,'切换氛围').click();button(page,sky).click();track(page,score)
                page.wait_for_function('signal()>.0001')
            settings(page)
            level(page,'背景音乐音量',31);level(page,'互动音效音量',74)
            page.locator('#cabin-audio-track').select_option('build');track(page,'build')
            button(page,'锁定单曲').click()
            snap=page.evaluate('music.getSnapshot()')
            assert snap['locked'] and snap['bgmVolume']==.31 and snap['sfxVolume']==.74,snap
            button(page,'关闭面板').click()
            button(page,'切换氛围').click();button(page,'黄昏').click();track(page,'build')
            settings(page);button(page,'已锁定单曲').click();track(page,'dusk')
            button(page.get_by_role('dialog'),'静音').click()
            page.wait_for_timeout(500)
            assert page.evaluate('music.getSnapshot().muted && signal()<.0002')
            button(page.get_by_role('dialog'),'静音').click();page.wait_for_function('signal()>.0002')
            page.get_by_label('本地音频文件').set_input_files(str(mp3))
            track(page,'local');page.wait_for_function("music.getSnapshot().source==='file' && music.current.deck?.audio.currentTime>.12")
            assert page.evaluate("music.getSnapshot().title==='Sea glass' && music.getSnapshot().locked")
            page.wait_for_function('signal()>.001')
            page.get_by_label('本地音频文件').set_input_files({'name':'broken.mp3','mimeType':'audio/mpeg','buffer':b'not audio'})
            page.get_by_text('浏览器无法播放这份音频。').wait_for()
            track(page,'local')
            button(page,'关闭面板').click();button(page,'返回主标题页').click()
            page.locator('.title-music-main').get_by_text('Sea glass',exact=False).wait_for()
            track(page,'local')
            page.locator('.title-next-music').click();track(page,'morning')
            page.evaluate('music.setBgmVolume(0)')
            page.wait_for_function('signal()<.0001')
            for effect in ['hover','click','panel','pet','enter']:
                page.evaluate('name=>music.play(name)',effect)
                page.wait_for_function('signal()>.0002',polling=10,timeout=1500)
                page.wait_for_timeout(780)
            assert not errors,errors
            print('Five scene scores and five audible effects, separate sliders, lock, mute, decoded MP3 and invalid-file recovery passed.',flush=True)
            page.close()

            with temporary_library(Path(tmp)/'preview-game') as (library,folder):
                bank=browser.new_page()
                bank.add_init_script('('+METER+')()')
                requests=[]
                bank.on('request',lambda r:requests.append(r.url) if r.url.endswith(('.mp3','.ogg')) else None)
                media_probe(bank,library,args.url)
                assert not requests and bank.evaluate("music.getSnapshot().source==='synth'")
                shutil.copyfile(mp3,folder/'bgm_future_bossa.mp3')
                shutil.copyfile(ogg,folder/'bgm_dusk_smile.ogg')
                media_probe(bank,library,args.url)
                bank.wait_for_function("music.getSnapshot().source==='file' && music.current.deck?.audio.currentTime>.1")
                assert all(url.endswith('bgm_future_bossa.mp3') for url in requests),requests
                bank.evaluate("window.first=music.current; music.setScene('day')")
                assert bank.evaluate('music.current===first && !first.deck.audio.paused')
                bank.evaluate("music.setScene('dusk')")
                bank.wait_for_function("music.getSnapshot().source==='file' && music.current!==first && music.current.deck?.audio.currentTime>.03")
                assert bank.evaluate('music.decks.length===2 && !first.deck.audio.paused && !music.current.deck.audio.paused')
                fade=bank.evaluate('first.end-music.ctx.currentTime')
                assert 0 < fade <=1.53,fade
                bank.wait_for_function('first.deck.audio.paused',timeout=3500)
                assert bank.evaluate('!music.current.deck.audio.paused && signal()>.0001')
                bank.close()
            print('A real preview discovered post-build MP3/Ogg files on refresh, fetched only the selected file and crossfaded both decks.',flush=True)
            browser.close()


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--url',default='http://127.0.0.1:5192')
    parser.add_argument('--channel',default='chrome')
    run(parser.parse_args())

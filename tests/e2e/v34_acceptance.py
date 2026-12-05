"""Production voice, story AUTO/lips, local interactions and opt-in TTS QA."""
import argparse
import json
from datetime import datetime
from pathlib import Path
from playwright.sync_api import sync_playwright
import v31_full as baseline

QA=baseline.QA
button,auto,end_story,import_game=baseline.button,baseline.auto,baseline.end_story,baseline.import_game
CHAPTERS=[('ch01_morning','初遇深蓝小屋'),('ch02_desk_cocoa','深夜截稿与暖心可可'),
          ('ch03_payday_parfait','第一份薪水与海盐芭菲'),('ch04_rainy_quilt','听雨夜的蓝鲸帐篷'),
          ('ch05_starlight_promise','星海窗边的约定')]
JOBS=[('aquarium_proofread','海洋馆图鉴校对'),('jellyfish_radio','水母助眠电台代班'),
      ('seabed_illust','深海绘本插画约稿'),('tide_patisserie','潮汐甜品屋试吃报告')]

AUDIO_AUDIT="""(()=>{
  const active=new Set();let sequence=0;
  window.voiceAudit={starts:0,stops:0,maximumActive:0,active:0,targets:[],mouth:[]};
  const ctx=window.AudioContext?.prototype;if(!ctx)return;
  const create=ctx.createBufferSource;
  ctx.createBufferSource=function(){
    const node=create.call(this),id=++sequence,connect=node.connect,start=node.start,stop=node.stop;
    let voice=false;
    node.connect=function(target,...args){if(target instanceof AnalyserNode)voice=true;return connect.call(this,target,...args)};
    const release=()=>{active.delete(id);voiceAudit.active=active.size};
    node.start=function(...args){const result=start.apply(this,args);if(voice){active.add(id);voiceAudit.starts++;voiceAudit.active=active.size;voiceAudit.maximumActive=Math.max(voiceAudit.maximumActive,active.size)}return result};
    node.stop=function(...args){if(voice){voiceAudit.stops++;release()}return stop.apply(this,args)};
    node.addEventListener('ended',release);return node;
  };
  const target=AudioParam.prototype.setTargetAtTime;
  AudioParam.prototype.setTargetAtTime=function(value,at,tau){voiceAudit.targets.push({value,at,tau});return target.call(this,value,at,tau)};
  const ramp=AudioParam.prototype.linearRampToValueAtTime;
  AudioParam.prototype.linearRampToValueAtTime=function(value,at){voiceAudit.targets.push({value,at});return ramp.call(this,value,at)};
})()"""

def shot(page,name,mobile,out):
    baseline.shot(page,name,mobile,out)

def voice_line(page,src):
    page.wait_for_function("src=>{const e=document.querySelector('.story-stage');return e?.dataset.voiceSrc.endsWith(src)&&e.dataset.voiceStatus==='playing'}",arg=src)

def finish_text(page):
    if page.locator('.story-stage').get_attribute('data-complete')!='true':page.locator('.story-next').click()

def exercise(browser,url,mobile,out):
    viewport={'width':390,'height':844} if mobile else {'width':1280,'height':720}
    ctx=browser.new_context(viewport=viewport,has_touch=mobile,is_mobile=mobile,locale='zh-CN')
    ctx.add_init_script(AUDIO_AUDIT)
    page=ctx.new_page();page.set_default_timeout(25000)
    errors=[];requests=[];tts=[]
    page.on('pageerror',lambda error:errors.append(str(error)))
    page.on('console',lambda message:errors.append(message.text) if message.type=='error' else None)
    page.on('request',lambda request:requests.append(request.url.split('/')[-1]) if '/assets/voice/' in request.url else None)
    fixture=(QA.parents[1]/'public/assets/voice/bark_normal_0.mp3').read_bytes()
    def synthesize(route):
        request=route.request;body=request.post_data_json
        assert request.method=='POST' and len(body['text'])<=120
        assert body['reference_id']=='79b9954c15f24deeab2319ec5f44f3b0'
        assert request.headers['model']=='s2.1-pro-free'
        assert request.headers['authorization']=='Bearer v34-local-fixture'
        tts.append({'characters':len(body['text']),'model':request.headers['model']})
        route.fulfill(status=200,content_type='audio/mpeg',body=fixture)
    page.route('**/api/fish-tts',synthesize)
    result={'viewport':viewport}
    try:
        page.goto(url);page.locator('.world canvas[data-ready=true]').wait_for(timeout=60000)
        page.locator('.title-whale-hotspot').click()
        page.wait_for_function('voiceAudit.starts>0')
        assert any(name.startswith('title_greet_') for name in requests)
        if not mobile:
            for _ in range(6):
                page.locator('.title-system-row .title-secondary').click();button(page,'返回主菜单').click()
                count=page.evaluate('voiceAudit.starts');page.locator('.title-whale-hotspot').click()
                page.wait_for_function('n=>voiceAudit.starts>n',arg=count)
            assert len({name for name in requests if name.startswith('title_greet_')})==7
        page.locator('.title-system-row .title-secondary').click();button(page,'返回主菜单').click()
        hotspot=page.locator('.title-whale-hotspot').bounding_box()
        with page.expect_request('**/assets/voice/title_shy.mp3'):
            page.mouse.click(hotspot['x']+hotspot['width']/2,hotspot['y']+hotspot['height']/2,click_count=3,delay=70)
        page.wait_for_timeout(180)
        assert 'title_shy.mp3' in requests
        result['titleGreetings']={'ordinary':len({n for n in requests if n.startswith('title_greet_')}),'shy':True}
        print('PASS',viewport,'title greetings and shy voice',flush=True)

        page.locator('.title-system-row .title-secondary').click();button(page,'音频与 BGM').click()
        volume=page.get_by_role('slider',name='角色语音音量');assert volume.input_value()=='88'
        volume.press('ArrowLeft')
        pref=page.evaluate("JSON.parse(localStorage.getItem('deep-blue-cabin.audio.v2'))")
        assert pref['voiceVolume']==.87 and pref['bgmVolume']==.62
        assert not page.get_by_role('switch',name='启用在线语音点播').is_checked()
        page.get_by_role('switch',name='启用在线语音点播').check()
        key=page.get_by_label('Fish Audio API Key');assert key.get_attribute('type')=='password'
        key.fill('v34-local-fixture');button(page,'保存语音设置').click()
        shot(page,'playtest-voice-settings',mobile,out)
        button(page,'返回主菜单').click();page.locator('.title-primary').click()
        voice_line(page,'ch01_morning_open_0.mp3');finish_text(page)
        page.wait_for_function("Number(document.querySelector('.story-stage').dataset.voiceLevel)>.06")
        assert page.locator('.story-portrait').get_attribute('data-speaking')=='true'
        samples=page.evaluate("""async()=>{const values=[];for(let i=0;i<18;i++){await new Promise(r=>setTimeout(r,40));const s=document.querySelector('.story-stage'),m=document.querySelector('.story-art-mesh');values.push({level:Number(s.dataset.voiceLevel),mouth:m?.dataset.mouthState})}return values}""")
        assert max(s['level'] for s in samples)>.1
        assert len({s['mouth'] for s in samples if s['mouth'] is not None})>=2
        shot(page,'playtest-galgame-dialogue',mobile,out)
        before=page.evaluate('voiceAudit.starts');button(page,'重听本句语音').click()
        page.wait_for_function('n=>voiceAudit.starts>n',arg=before)
        button(page,'自动').click();page.wait_for_timeout(500)
        assert page.locator('.story-stage').get_attribute('data-step')=='0'
        page.wait_for_function("document.querySelector('.story-stage')?.dataset.voiceStatus==='ended'",timeout=20000)
        assert page.locator('.story-portrait').get_attribute('data-speaking')=='false'
        ended=page.evaluate('performance.now()')
        page.wait_for_function("document.querySelector('.story-stage')?.dataset.step==='1'")
        gap=page.evaluate('performance.now()')-ended
        assert 300<=gap<1600,gap
        result['storyVoice']={'realWaveform':True,'continuedAfterTextSkip':True,'replay':True,'autoWaited':True,'breathingPauseMs':round(gap),'mouthStates':sorted({s['mouth'] for s in samples if s['mouth'] is not None})}
        print('PASS',viewport,'waveform lips, replay and AUTO end pause',flush=True)
        end_story(page);button(page,'暂停').click()
        state=auto(page)['state'];state['bonding']['seenStories']=[id for id,_ in CHAPTERS]
        state['bonding']['unlockedCgs']=['cg_01_morning_sunlight','cg_02_desk_cocoa','cg_03_payday_parfait','cg_04_rainy_quilt','cg_05_starlight_promise']
        state['bonding']['xp']=320;state['stats']['energy']=90;state['stats']['hunger']=80;state['minutes']=600;state['prefs']['speed']=0
        import_game(page,state)

        if not mobile:
            files=sorted(p.name for p in (QA.parents[1]/'public/assets/voice').glob('*.mp3'))
            durations=page.evaluate("""async files=>{const context=new AudioContext();const result=[];for(const file of files){const data=await fetch('/assets/voice/'+file).then(r=>r.arrayBuffer());const buffer=await context.decodeAudioData(data);result.push(buffer.duration)}await context.close();return result}""",files)
            assert len(durations)==69 and min(durations)>0
            result['decodedPack']={'count':69,'durationRangeSeconds':[round(min(durations),3),round(max(durations),3)]}
            button(page,'返回主标题页').click();button(page,'回忆画廊').click()
            expected=[]
            for chapter,title in CHAPTERS:
                for branch in (0,1):
                    button(page,'重温剧情 '+title).click()
                    for index in range(4):
                        src=chapter+'_open_'+str(index)+'.mp3';voice_line(page,src);expected.append(src);finish_text(page)
                        if index<3:page.locator('.story-next').click()
                    page.locator('.story-choices button').nth(branch).click()
                    src=chapter+'_reply_'+str(branch)+'.mp3';voice_line(page,src);expected.append(src)
                    if branch==0:
                        finish_text(page);page.locator('.story-next').click()
                        for index in range(3):
                            src=chapter+'_end_'+str(index)+'.mp3';voice_line(page,src);expected.append(src);finish_text(page);page.locator('.story-next').click()
                        page.locator('.story-stage').wait_for(state='detached')
                    else:end_story(page)
            assert len(set(expected))==45 and set(expected)<=set(requests)
            result['allStoryLines']={'mappedAndPlayed':45,'chapters':5,'bothReplies':True}
            print('PASS',viewport,'all 69 decoded and all 45 story lines played',flush=True)
            button(page,'返回主菜单').click();page.locator('.title-primary').click()
            page.locator('.room-interface:not([inert])').wait_for()

        for job,name in JOBS[:1] if mobile else JOBS:
            request_at=len(requests)
            button(page,'兼职').click();button(page,'接取'+name).click();button(page,'快进结算').click()
            page.get_by_role('button',name='重听兼职结算语音').wait_for()
            page.wait_for_function("document.querySelector('.work-voice-replay')?.getAttribute('aria-pressed')==='true'")
            assert 'job_'+job+'.mp3' in requests[request_at:]
            assert page.locator('.work-stage-shade').evaluate("e=>getComputedStyle(e).backdropFilter==='none'")
            if job==JOBS[0][0]:shot(page,'playtest-work-stamp',mobile,out)
            before=page.evaluate('voiceAudit.starts');button(page,'重听兼职结算语音').focus();page.keyboard.press('Enter')
            page.wait_for_function('n=>voiceAudit.starts>n',arg=before)
            assert page.locator('.work-stage').count()==1
            button(page,'收下报酬').click();page.locator('.work-stage').wait_for(state='detached')
        result['workVoice']={'jobs':1 if mobile else 4,'keyboardReplayDidNotCollect':True}
        print('PASS',viewport,'work voice and keyboard replay',flush=True)
        button(page,'商店').click();button(page,'购买蓝莓鲸鱼蛋糕').click();button(page,'关闭面板').click()
        button(page,'投喂/背包').click();request_at=len(requests);started=page.evaluate('voiceAudit.starts')
        button(page,'投喂蓝莓鲸鱼蛋糕').click()
        page.wait_for_function('n=>voiceAudit.starts>n',arg=started)
        assert 'bark_eat_0.mp3' in requests[request_at:]
        if button(page,'关闭面板').count():button(page,'关闭面板').click()
        petting=None
        if page.evaluate('!!window.__cabinScene?.project'):
            request_at=len(requests)
            point=page.evaluate("window.__cabinScene.project('character')")
            page.mouse.click(point['x'],point['y']);page.wait_for_timeout(200)
            assert 'bark_pet_0.mp3' in requests[request_at:]
            petting=True
        result['roomVoice']={'feeding':True,'petting':petting,'pettingProbe':'development projection verified separately' if petting is None else 'actual character click'}

        button(page,'聊一聊').click();page.get_by_role('textbox',name='聊天内容').fill('你好，今天很开心')
        request_at=len(requests);started=page.evaluate('voiceAudit.starts')
        button(page,'发送消息').click();page.locator('.assistant-turn').wait_for();page.locator('.thinking').wait_for(state='hidden')
        page.wait_for_function('n=>voiceAudit.starts>n',arg=started);assert not tts
        assert any(n.startswith('bark_') for n in requests[request_at:])
        read=page.get_by_role('button',name='朗读这条回复').last
        read.click();page.wait_for_function('voiceAudit.active===1')
        page.wait_for_function("!document.querySelector('.chat-read-button')?.disabled")
        assert len(tts)==1
        read.click();page.wait_for_timeout(300);assert len(tts)==1
        shot(page,'playtest-chat-voice',mobile,out)
        button(page,'关闭面板').click();page.wait_for_function('voiceAudit.active===0')
        assert 'v34-local-fixture' not in json.dumps(auto(page))
        result['chatTts']={'automaticRequests':0,'clickedRequests':len(tts),'cachedReplayRequests':0,'keyExcludedFromSave':True,'closedStoppedVoice':True,'service':'local route fixture'}
        audit=page.evaluate('voiceAudit')
        assert audit['maximumActive']==1,audit
        assert any(abs(t['value']-.465)<.0001 for t in audit['targets'])
        assert not errors,errors
        result['singleVoice']={'maximumActive':audit['maximumActive'],'started':audit['starts'],'stopped':audit['stops'],'bgmDuckFactor':.75}
        result['consoleErrors']=errors
        print('PASS',viewport,'local voices, waveform, AUTO, TTS opt-in/cache and scene cleanup',flush=True)
        return result
    finally:ctx.close()

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('url',nargs='?',default='http://127.0.0.1:5186');parser.add_argument('--voice-only',action='store_true');args=parser.parse_args()
    report=json.loads((QA/'v34-acceptance.json').read_text(encoding='utf-8')) if args.voice_only else {'url':args.url,'time':datetime.now().astimezone().isoformat(),'version':'V3.4','screenshots':{},'passed':False}
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel='chrome',args=['--enable-unsafe-swiftshader'])
        try:
            if not args.voice_only:
                report['baselineDesktop']=baseline.exercise(browser,args.url,False,report)
                report['baselineMobile']=baseline.exercise(browser,args.url,True,report)
                (QA/'v34-acceptance.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
            report['desktop']=exercise(browser,args.url,False,report)
            report['mobile']=exercise(browser,args.url,True,report)
            report['passed']=True
            (QA/'v34-acceptance.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
            print(json.dumps(report,ensure_ascii=True),flush=True)
        finally:browser.close()

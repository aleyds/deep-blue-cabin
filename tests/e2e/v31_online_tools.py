"""Browser Function Calling QA with synthetic provider responses, no external account."""
import argparse
import json
from datetime import datetime
from playwright.sync_api import sync_playwright
from v31_full import QA, auto, button, end_story, chat

def call(identity,name,args):
    return {'id':identity,'type':'function','function':{'name':name,'arguments':json.dumps(args)}}

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('url',nargs='?',default='http://127.0.0.1:5186');args=parser.parse_args()
    events=[];errors=[]
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel='chrome',args=['--enable-unsafe-swiftshader'])
        context=browser.new_context(viewport={'width':1280,'height':720},locale='zh-CN')
        page=context.new_page();page.set_default_timeout(22000)
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
        def provider(route):
            body=route.request.post_data_json
            events.append({'schemas':len(body.get('tools',[])),'roles':[m['role'] for m in body['messages']]})
            if len(events)==1:
                message={'content':None,'tool_calls':[
                    call('light','set_cabin_ambience',{'lamp':'off','atmosphere':'night'}),
                    call('decor','arrange_decor',{'kind':'plant'}),
                    call('snack','have_snack',{'food':'whale_cake'}),
                    call('music','control_cabin_music',{'muted':True})]}
            elif len(events)==2:
                message={'content':None,'tool_calls':[call('status','get_cabin_status',{})]}
            else:
                message={'content':json.dumps({'reply':'床头灯关好啦，多肉摆到了桌上，蛋糕正捧在手里。','moodDelta':3,'emotion':'happy'},ensure_ascii=False)}
            route.fulfill(status=200,content_type='application/json',body=json.dumps({'choices':[{'message':message}]},ensure_ascii=False))
        page.route('**/api/ai-proxy',provider)
        try:
            page.goto(args.url)
            page.locator('.world canvas[data-ready=true]').wait_for(timeout=60000)
            page.locator('.title-primary').click();page.locator('.story-stage').wait_for();end_story(page)
            button(page,'暂停').click()
            button(page,'设置').click();button(page,'AI 连接').click()
            page.get_by_label('Base URL',exact=True).fill('https://provider.invalid/v1')
            page.get_by_label('API Key',exact=True).fill('synthetic-browser-qa')
            page.get_by_label('Model Name',exact=True).fill('synthetic-tool-provider')
            button(page,'保存设置').click();button(page,'关闭面板').click()
            before=auto(page)['state']
            chat(page,'关灯，切夜晚，摆多肉，吃蛋糕，静音')
            page.locator('.chat-actions li[data-tool=have_snack]').wait_for()
            page.locator('.world canvas[data-state=Eating][data-phase=night]').wait_for()
            after=auto(page)['state']
            assert after['prefs']['lamp']=='off' and after['prefs']['atmosphere']=='night'
            assert after['foods']['whale_cake']==before['foods']['whale_cake']-1
            assert after['inventory']['plant']==before['inventory']['plant']-1
            assert page.locator('.chat-actions li').count()==4
            assert [e['schemas'] for e in events]==[7,7,0]
            assert events[1]['roles'].count('tool')==4 and events[2]['roles'].count('tool')==5
            assert not errors,errors
            report={'url':args.url,'time':datetime.now().astimezone().isoformat(),'provider':'synthetic browser route','rounds':events,'actionChips':4,'inventoryChangedOnce':True,'consoleErrors':errors,'passed':True}
            (QA/'v31-tool-protocol.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
            print(json.dumps(report,ensure_ascii=False),flush=True)
        finally:
            context.close();browser.close()

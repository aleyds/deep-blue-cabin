"""V3.2 visual acceptance plus the delivered V3.1 player-flow regression."""
import argparse
import json
from datetime import datetime
from playwright.sync_api import sync_playwright
import v31_full as baseline

TARGETS = {'playtest-work-vignette','playtest-work-stamp','playtest-manual-save'}
original_shot = baseline.shot

def shot(page,name,mobile,out):
    if name not in TARGETS:
        return
    suffix = '-mobile' if mobile else ''
    if name.startswith('playtest-work-'):
        art = page.locator('.work-stage-art')
        page.wait_for_function("document.querySelector('.work-stage-art')?.dataset.ready==='true'")
        assert art.get_attribute('data-work-renderer')=='mesh'
        assert page.locator('.work-bop,.work-illustration').count()==0
        assert page.locator('.work-particles').inner_text().strip()==''
        audit=page.locator('.work-theatre').evaluate("""e=>{
          const r=e.getBoundingClientRect(),s=getComputedStyle(e),a=document.querySelector('.work-stage-art').getBoundingClientRect();
          return {box:[r.x,r.y,r.width,r.height],border:s.borderWidth,art:[a.x,a.y,a.width,a.height]};
        }""")
        assert audit['box']==[0,0,page.viewport_size['width'],page.viewport_size['height']],audit
        assert audit['border']=='0px',audit
        if mobile:
            assert abs(audit['art'][2]/audit['art'][3]-1672/941)<.01,audit
        else:
            assert audit['art']==audit['box'],audit
        if name=='playtest-work-stamp':
            page.wait_for_function("Number(document.querySelector('.work-stage-art canvas').dataset.actionMix)>.995")
            style=page.locator('.work-receipt').evaluate("e=>({background:getComputedStyle(e).backgroundImage,blur:getComputedStyle(e).backdropFilter})")
            assert '0.62' in style['background'] and 'blur(22px)' in style['blur'],style
        out.setdefault('stageAudit',{})[name+suffix]=audit
    if name=='playtest-manual-save':
        style=page.locator('.save-load-modal').evaluate("e=>({background:getComputedStyle(e).backgroundImage,blur:getComputedStyle(e).backdropFilter})")
        assert '0.64' in style['background'] and 'blur(22px)' in style['blur'],style
    original_shot(page,name,mobile,out)

baseline.shot=shot

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('url',nargs='?',default='http://127.0.0.1:5186');args=parser.parse_args()
    report={'url':args.url,'time':datetime.now().astimezone().isoformat(),'screenshots':{},'version':'V3.2'}
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel='chrome',args=['--enable-unsafe-swiftshader'])
        try:
            report['desktop']=baseline.exercise(browser,args.url,False,report)
            report['mobile']=baseline.exercise(browser,args.url,True,report)
            report['passed']=True
            assert len(report['screenshots'])==6
            (baseline.QA/'v32-acceptance.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
            print(json.dumps(report,ensure_ascii=False),flush=True)
        finally:
            browser.close()

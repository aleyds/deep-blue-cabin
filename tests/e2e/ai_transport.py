"""Playwright integration with an ephemeral local OpenAI-compatible service. No account required."""
import argparse
import json
import secrets
import threading
import time
from http.client import HTTPConnection
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[2]
LONG_REPLY = (
    '刚才校对海洋馆图鉴时，我在书页里发现一张蓝色的小纸条。'
    '你看，窗外的小浪花今天也在跟海鸥捉迷藏；我把我们的椅子并排挪到了窗边。'
    '我还在桌上留了两杯热可可，等你忙完就来喝，一起聊聊那只躲进礁石后面的小海獭。'
) * 2 + '今晚读到这里，故事明天接着讲。'
SHORT_REPLY = '窗边有风，我把留给你的椅子挪好了。'


def proxy_request(app_url, base_url, token, host, origin, site='same-origin'):
    app = urlsplit(app_url)
    # Every socket goes to the loopback test app. Host and Origin model LAN browser headers.
    conn = HTTPConnection(app.hostname, app.port, timeout=32)
    try:
        conn.request('POST', '/api/ai-proxy', json.dumps({
            'model': 'cabin-test', 'messages': [{'role': 'user', 'content': 'fixture'}],
        }), {
            'Host': host, 'Origin': origin, 'Sec-Fetch-Site': site, 'Content-Type': 'application/json',
            'X-AI-Base-URL': base_url, 'Authorization': 'Bearer ' + token,
        })
        response = conn.getresponse()
        return response.status, json.loads(response.read())
    finally:
        conn.close()


def check_proxy_boundaries(origin, provider_url, token, events):
    port = urlsplit(origin).port
    statuses = {}
    for name in ['localhost', '127.0.0.1', '10.0.0.2', '172.16.0.1', '172.31.255.1', '192.168.1.2']:
        host = f'{name}:{port}'
        status, data = proxy_request(origin, provider_url, token, host, 'http://' + host)
        assert status == 200 and data['choices'], (name, status)
        statuses[name] = status
    host = f'127.0.0.1:{port}'
    denied = {}
    before = len(events)
    for name, authority, source, site in [
        ('different origin', host, 'http://example.test', 'same-origin'),
        ('cross-site fetch', host, 'http://' + host, 'cross-site'),
        ('public address', f'198.51.100.5:{port}', f'http://198.51.100.5:{port}', 'same-origin'),
    ]:
        status, _ = proxy_request(origin, provider_url, token, authority, source, site)
        assert status == 403, (name, status)
        denied[name] = status
    assert len(events) == before
    forwarded = []
    for code in [301, 307, 308]:
        offset = len(events)
        status, data = proxy_request(origin, provider_url.replace('/v1', f'/redirect-{code}'), token, host, 'http://' + host)
        requests = events[offset:]
        assert status == 200 and data['choices'], (code, status)
        assert [e['path'] for e in requests] == [f'/redirect-{code}/chat/completions', '/v1/chat/completions/']
        assert all(e['method'] == 'POST' and e['authorized'] and e['kind'] == 'http probe' for e in requests)
        forwarded.append({'status': code, 'completionStatus': status, 'method': 'POST', 'bodyAndAuthorizationPreserved': True})
    return {'sameOriginHosts': statuses, 'rejectedRequestStatus': denied, 'blockedRequestsReachedUpstream': 0, 'sameOriginRedirects': forwarded}


def verify(app_url):
    token = secrets.token_hex(20)
    events = []
    origin = app_url.rstrip('/')

    class Provider(BaseHTTPRequestHandler):
        def log_message(self, *_):
            pass

        def headers_for(self, status, location=None):
            self.send_response(status)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Access-Control-Allow-Origin', origin)
            self.send_header('Access-Control-Allow-Methods', 'POST, OPTIONS')
            self.send_header('Access-Control-Allow-Headers', 'content-type, authorization')
            if location:
                self.send_header('Location', location)
            self.end_headers()

        def do_OPTIONS(self):
            self.headers_for(204)

        def do_POST(self):
            body = json.loads(self.rfile.read(int(self.headers.get('Content-Length', 0))))
            authorized = self.headers.get('Authorization') == 'Bearer ' + token
            assert authorized
            assert body['model'] == 'cabin-test'
            messages = body['messages']
            content = messages[-1]['content']
            from_browser = self.headers.get('Origin') == origin
            request_kind = 'http probe' if content == 'fixture' else ('test' if len(messages) == 1 else 'chat')
            if request_kind == 'chat':
                prompt = messages[0]['content']
                assert all(k in prompt for k in ['时间', '氛围', '需求', '舒适度', '状态', '近况'])
            events.append({'mode': 'direct' if from_browser else 'proxy', 'kind': request_kind,
                           'path': self.path, 'method': self.command, 'authorized': authorized})
            redirects = {f'/redirect-{code}/chat/completions': code for code in [301, 307, 308]}
            if self.path in redirects:
                self.headers_for(redirects[self.path], '/v1/chat/completions/')
                return
            assert self.path in ['/v1/chat/completions', '/v1/chat/completions/']
            if content == '请慢慢写一封小屋的信':
                time.sleep(11.5)
            elif content == '模拟超时':
                time.sleep(34)
            reply = {'reply': LONG_REPLY if content == '请慢慢写一封小屋的信' else SHORT_REPLY,
                     'moodDelta': 6, 'emotion': 'happy', 'suggestedAction': 'work'}
            response = {'choices': [{'message': {'content': json.dumps(reply, ensure_ascii=False)}}]}
            try:
                self.headers_for(200)
                self.wfile.write(json.dumps(response).encode('utf-8'))
            except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
                pass

    service = ThreadingHTTPServer(('127.0.0.1', 0), Provider)
    threading.Thread(target=service.serve_forever, daemon=True).start()
    base_url = f'http://127.0.0.1:{service.server_port}/v1'
    checks = []
    try:
        boundaries = check_proxy_boundaries(origin, base_url, token, events)
        with TemporaryDirectory() as tmp, sync_playwright() as pw:
            browser = pw.chromium.launch(channel='chrome', headless=True, args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
            context = browser.new_context(viewport={'width': 1280, 'height': 820}, accept_downloads=True)
            page = context.new_page()
            errors = []
            page.on('pageerror', lambda e: errors.append(str(e)))
            page.goto(origin, wait_until='domcontentloaded')
            build = 'development server' if page.locator('script[src="/@vite/client"]').count() else 'production preview'
            page.locator('canvas[data-ready=true]').wait_for(timeout=45000)
            page.locator('.title-primary').click()
            page.locator('main[data-screen=room] .top-tools').wait_for()
            page.get_by_role('button', name='跳过本章', exact=True).click(timeout=25000)
            for mode in ['本地代理', '浏览器直连']:
                page.get_by_role('button', name='设置', exact=True).click()
                page.get_by_role('button', name='AI 连接', exact=True).click()
                page.get_by_label('Base URL', exact=True).fill(base_url)
                page.get_by_label('API Key', exact=True).fill(token)
                assert page.get_by_label('API Key', exact=True).get_attribute('type') == 'password'
                page.get_by_label('Model Name', exact=True).fill('cabin-test')
                page.get_by_role('button', name=mode, exact=True).click()
                page.get_by_role('button', name='测试连接', exact=True).click()
                page.get_by_text('连接成功', exact=True).wait_for()
                page.get_by_role('button', name='保存设置', exact=True).click()
                page.get_by_role('button', name='关闭面板', exact=True).click()
                page.get_by_role('button', name='聊一聊', exact=True).click()
                slow = mode == '本地代理'
                expected_reply = LONG_REPLY if slow else SHORT_REPLY
                page.get_by_label('聊天内容').fill('请慢慢写一封小屋的信' if slow else '直连测试')
                start = time.monotonic()
                page.get_by_role('button', name='发送消息', exact=True).click()
                expect(page.get_by_role('log').locator('.assistant-line').last).to_have_text(expected_reply, timeout=24000)
                elapsed = time.monotonic() - start
                expect(page.locator('.online-chip')).to_have_text('鲸语连线')
                expect(page.get_by_role('button', name='去工作', exact=True)).to_be_visible()
                if slow:
                    assert 11 <= elapsed < 24 and 60 < len(LONG_REPLY) <= 300
                    excerpt = LONG_REPLY[:57] + '…'
                    expect(page.locator('.cabin-speech-bubble span').first).to_have_text(excerpt, timeout=5000)
                    slow_stats = {'fixtureDelaySeconds': 11.5, 'observedSeconds': round(elapsed, 2),
                                  'fullReplyCharacters': len(expected_reply), 'bubbleCharacters': len(excerpt),
                                  'wholeReplyMatches': True, 'bubbleExcerptMatches': True}
                page.get_by_role('button', name='关闭面板', exact=True).click()
                checks.append(mode)
            page.get_by_role('button', name='设置', exact=True).click()
            page.get_by_role('button', name='记忆存档', exact=True).click()
            with page.expect_download() as event:
                page.get_by_role('button', name='导出当前槽位 JSON', exact=True).click()
            path = Path(tmp) / 'save.json'
            event.value.save_as(path)
            raw = path.read_text(encoding='utf-8-sig')
            data = json.loads(raw)
            assert token not in raw and base_url not in raw and data.get('state', data)['version'] == 1
            checks.append('游戏存档导出排除凭证')
            page.get_by_role('button', name='关闭面板', exact=True).click()
            page.get_by_role('button', name='聊一聊', exact=True).click()
            page.get_by_label('聊天内容').fill('模拟超时')
            start = time.monotonic()
            page.get_by_role('button', name='发送消息', exact=True).click()
            expect(page.locator('.online-chip')).to_have_text('正在想…')
            page.get_by_text('本地陪伴', exact=True).wait_for(timeout=36000)
            timeout_seconds = round(time.monotonic() - start, 1)
            assert 29 <= timeout_seconds <= 35 and not errors, (timeout_seconds, errors)
            offline = page.get_by_role('log').locator('.assistant-line').last.inner_text().strip()
            assert offline and offline not in [SHORT_REPLY, LONG_REPLY]
            checks.append('真实超时后离线回复')
            received = [e for e in events if e['kind'] != 'http probe']
            assert {(e['mode'],e['kind']) for e in received} == {('direct','test'),('proxy','test'),('direct','chat'),('proxy','chat')}
            browser.close()
        return {'build': build, 'service': 'loopback-only test fixtures', 'checks': checks, 'received': received,
                'longReply': slow_stats, 'timeoutSeconds': timeout_seconds, 'pageErrors': 0, **boundaries}
    finally:
        service.shutdown()
        service.server_close()


if __name__ == '__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('url')
    args=parser.parse_args()
    result=verify(args.url)
    out=ROOT/'docs/qa/ai-transport.json'
    out.write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
    print('Passed transport, credential isolation and timeout checks.', result['timeoutSeconds'], flush=True)

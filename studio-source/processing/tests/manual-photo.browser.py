"""No HTTP server: browser calls private Node fixture using Playwright IPC, real SQLite across process restarts."""
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright, expect
import base64,json,os,subprocess
here=Path(__file__).resolve().parent
module=lambda s:'data:text/javascript;base64,'+base64.b64encode(s.encode()).decode()
parent=(here.parent/'discovery-status.mjs').read_text()
view=(here.parent/'manual-photo-view.mjs').read_text().replace("'./discovery-status.mjs'",repr(module(parent)))
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE'),args=['--no-sandbox'])
    for width in (320,360,390,768,1440):
        with TemporaryDirectory() as td:
            db=str(Path(td)/'synthetic.sqlite')
            def rpc(action):
                out=subprocess.run(['node',str(here/'fixtures/manual-photo-rpc.mjs'),db],input=json.dumps({'action':action}),capture_output=True,text=True,check=True)
                return json.loads(out.stdout)
            page=browser.new_page(viewport={'width':width,'height':750},reduced_motion='reduce')
            external=[];errors=[];calls=[]
            page.on('request',lambda r: external.append(r.url) if r.url.startswith(('http:','https:','ws:','wss:')) else None)
            page.on('pageerror',lambda e:errors.append(str(e)))
            def bridge(action):
                assert action in ('read','request')
                calls.append(action);return rpc(action)
            page.expose_function('fixtureCall',bridge)
            page.set_content('<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><main><h1>Private event photos</h1><div id="guest"></div></main></html>')
            page.add_script_tag(type='module',content=view+"""
let lost=true;
window.attach=()=>mountManualDiscovery(document.querySelector('#guest'),{onRead:()=>fixtureCall('read'),onRequest:async()=>{let result=await fixtureCall('request');if(lost){lost=false;throw Error('fixture_private_response_lost')}return result}});
window.mountManualDiscovery=mountManualDiscovery;window.guestView=attach();window.guestView.update({state:'manual-only',reason:'processor-unavailable'});
""")
            manual=page.get_by_role('button',name='Ask the studio for my photos');manual.focus();page.keyboard.press('Enter')
            send=page.get_by_role('button',name='Send my request');expect(send).to_be_enabled();assert calls==['read']
            send.focus();page.keyboard.press('Enter')
            expect(page.get_by_text('We could not confirm the request status.',exact=False)).to_be_visible()
            check=page.get_by_role('button',name='Check request status');check.click()
            expect(page.get_by_text('Request received.',exact=False)).to_be_visible()
            rpc('ack')
            # New guest view after a fresh service process has accepted the desk acknowledgment.
            page.evaluate('guestView.dispose();window.guestView=attach()')
            manual.click();expect(page.get_by_text('The studio has seen your request.',exact=False)).to_be_visible()
            assert calls==['read','request','read','read']
            # Scope teardown suppresses a late private reply. Nothing is rendered for another guest.
            page.evaluate("""guestView.dispose();window.guestView=mountManualDiscovery(document.querySelector('#guest'),{
              onRead:()=>new Promise(done=>window.finishOld=done),onRequest:()=>{throw Error('must not submit')}
            });""");manual.click();page.wait_for_function("typeof finishOld==='function'")
            page.evaluate("""guestView.dispose();window.guestView=mountManualDiscovery(document.querySelector('#guest'),{
              onRead:()=>{throw Object.assign(Error('private diagnostic'),{code:'not_available'})},
              onRequest:()=>{throw Error('must not submit')}
            });finishOld({state:'acknowledged'});""")
            manual.click();expect(page.get_by_text('This private request is not available',exact=False)).to_be_visible()
            assert page.get_by_role('button',name='Send my request').count()==0
            assert page.get_by_text('The studio has seen your request.',exact=False).count()==0
            assert 'private diagnostic' not in page.locator('body').inner_text()
            assert 'fixture_private_' not in page.locator('body').inner_text()
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth') and not external and not errors
            print(f'PASS {width}px: no selfie, explicit send, lost reply, read-only retry, durable studio acknowledgment, zero external requests')
            page.close()
    browser.close()

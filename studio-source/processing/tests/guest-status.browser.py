"""Isolated chromium UI check. No server, network, stored data or active camera."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright
source = (Path(__file__).resolve().parents[1] / 'discovery-status.mjs').read_text()
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE'), args=['--no-sandbox'])
    for width in (320,360,390,768,1440):
        page=browser.new_page(viewport={'width':width,'height':700}, reduced_motion='reduce')
        net=[];errors=[]
        page.on('request', lambda req:net.append(req.url))
        page.on('pageerror', lambda e:errors.append(str(e)))
        page.set_content('<html lang="en"><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Private discovery status</title><main><h1>Event photos</h1><section id=status></section></main></html>')
        # Inline the same ES module; no network calls or ad hoc HTML snapshots.
        page.add_script_tag(type='module', content=source+"""
const state = { candidates:0, manual:0 };
window.counts=state;
window.update=mountGuestDiscoveryStatus(document.querySelector('#status'), {
  onManual:()=>state.manual++, onCheckAgain:()=>state.candidates++
});
""")
        page.wait_for_function("typeof update==='function'")
        manual=page.get_by_role('button', name='Ask the studio for my photos')
        retry=page.get_by_role('button',name='Check for an update')
        assert manual.is_visible() and not retry.is_visible()
        page.evaluate("update({state:'manual-only',reason:'processor-unavailable'})")
        assert 'not a no-match' in page.get_by_role('status').inner_text()
        retry.focus();page.keyboard.press('Enter')
        assert page.evaluate("counts.candidates") == 1
        page.evaluate("update({state:'candidate-review-only',candidateIds:['fixture-sensitive']})")
        assert not retry.is_visible() and manual.evaluate("el=>el===document.activeElement")
        assert 'fixture-sensitive' not in page.locator('body').inner_text()
        page.evaluate("update({state:'candidate-review-only',candidateIds:[]})")
        assert retry.is_visible() and 'More event photos may arrive' in page.get_by_role('status').inner_text()
        page.evaluate("update({state:'manual-only',reason:'consent-or-route-changed'})")
        manual.focus();page.keyboard.press('Enter')
        assert page.evaluate('counts.manual') == 1 and not retry.is_visible()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        assert net == [] and errors == []
        print(f'PASS {width}px: manual, outage, empty snapshot, review, withdrawal, keyboard, no requests')
        page.close()
    browser.close()

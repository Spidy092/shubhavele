"""Real Chromium, synthetic JPEGs only. No external services. Run: python gallery/browser_test.py"""
import base64,csv,io,hashlib,socketserver,threading,functools,os
from http.server import SimpleHTTPRequestHandler
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright,expect
root=Path(__file__).resolve().parent
harness="""<!DOCTYPE html><html lang="en"><head><title>Proof desk test</title><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/gallery.css"></head><body><div id="app"></div><script type="module">
import {mountGallery} from './index.mjs';
const db=await new Promise((ok,n)=>{const r=indexedDB.open('proof-harness',1);r.onupgradeneeded=()=>r.result.createObjectStore('rows');r.onsuccess=()=>ok(r.result);r.onerror=()=>n(r.error)});
function read(k){return new Promise((ok,n)=>{const r=db.transaction('rows').objectStore('rows').get(k);r.onsuccess=()=>ok(r.result||[]);r.onerror=()=>n(r.error)})}
function write(k,v){return new Promise((ok,n)=>{const tx=db.transaction('rows','readwrite');tx.objectStore('rows').put(v,k);tx.oncomplete=ok;tx.onerror=()=>n(tx.error)})}
window.ctx={project:{id:'T',title:'Wedding Proof'},load:(k,f)=>JSON.parse(localStorage.getItem(k)||'null')??f,save:(k,v)=>localStorage.setItem(k,JSON.stringify(v)),listPhotos:()=>read('photos'),setPhotos:async v=>{await write('photos',v);document.dispatchEvent(new Event('studio:photos'))},getApprovedPhotos:async()=>{const ids=await read('approved');return (await read('photos')).filter(p=>ids.includes(p.id))},setApprovedIds:async v=>{await write('approved',v); document.dispatchEvent(new Event('studio:approved'))},announce:()=>{}};
mountGallery(document.querySelector('#app'),ctx);
</script></body></html>"""
class Handler(SimpleHTTPRequestHandler):
 def log_message(self,*args): pass
 def do_GET(self):
  if self.path=='/':
   b=harness.encode();self.send_response(200);self.send_header('Content-Type','text/html');self.send_header('Content-Length',str(len(b)));self.end_headers();self.wfile.write(b)
  else:super().do_GET()
def jpg(color):
 f=io.BytesIO();im=Image.new('RGB',(255,180),color);im.save(f,format='JPEG');return f.getvalue()
with socketserver.ThreadingTCPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(root))) as srv:
 threading.Thread(target=srv.serve_forever,daemon=True).start();url='http://127.0.0.1:'+str(srv.server_address[1])
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),headless=True,args=['--no-sandbox'])
  for width in [320,393,1280]:
   def button(text):return p.get_by_role('button',name=text,exact=True)
   c=browser.new_context(viewport={'width':width,'height':820},accept_downloads=True);p=c.new_page();errors=[];p.on('pageerror',lambda err: errors.append(str(err)));p.goto(url)
   for ceremony,color in [('Mehendi','green'),('Reception','yellow')]:
    p.get_by_label('Import ceremony').fill(ceremony)
    p.get_by_label('Choose proof photos').set_input_files({'name':'IMG_0001.jpg','mimeType':'image/jpeg','buffer':jpg(color)})
    expect(p.get_by_role('status').filter(has_text='Imported 1 proof into '+ceremony+'.')).to_be_visible()
   p.get_by_label('Filter by ceremony').select_option('');expect(p.locator('.pg-card')).to_have_count(2)
   if width==320:
    ceremony=p.get_by_label('Filter by ceremony')
    ceremony.focus()
    p.keyboard.press('ArrowDown');expect(ceremony).to_have_value('Mehendi')
    assert ceremony.evaluate('(el)=>el===document.activeElement'),'ceremony filter lost native keyboard focus'
    p.keyboard.press('ArrowDown');expect(ceremony).to_have_value('Reception')
    p.keyboard.press('Home');expect(ceremony).to_have_value('')
    selection=p.get_by_label('Filter by selection');selection.focus()
    p.keyboard.press('ArrowDown');expect(selection).to_have_value('family')
    assert selection.evaluate('(el)=>el===document.activeElement'),'selection filter lost native keyboard focus'
    p.keyboard.press('Home');expect(selection).to_have_value('')
   cards=p.locator('.pg-card')
   cards.first.get_by_role('button',name='Compare IMG_0001.jpg',exact=False).click();cards.last.get_by_role('button',name='Compare IMG_0001.jpg',exact=False).click();button('Compare (2/2)').click()
   expect(p.get_by_role('dialog')).to_be_visible();p.get_by_role('button',name='Zoom in',exact=True).first.click();expect(p.get_by_role('button',name='Fit photo')).to_be_visible();p.keyboard.press('Escape');expect(p.get_by_role('dialog')).to_have_count(0)
   button('Family').click();cards.first.get_by_role('button',name='Suggest IMG_0001.jpg',exact=False).click();expect(p.get_by_role('status').filter(has_text='Family suggestion saved')).to_be_visible()
   button('Couple').click();expect(button('Review and approve')).to_be_disabled()
   cards.last.get_by_role('button',name='Select IMG_0001.jpg',exact=False).click();button('Review and approve').click();expect(p.get_by_role('dialog').get_by_text('Reception /',exact=False)).to_be_visible();button('Approve 1 proof').click()
   expect(button('Export v1 CSV')).to_be_visible();first=p.evaluate("async()=> (await ctx.getApprovedPhotos()).map(p=>[p.id,p.name,p.ceremony])");assert first[0][2]=='Reception' and len(first)==1
   with p.expect_download() as ev:button('Export v1 CSV').click()
   raw=Path(ev.value.path()).read_bytes();rows=list(csv.DictReader(io.StringIO(raw.decode())));assert rows[0]['source_sha256']==hashlib.sha256(jpg('yellow')).hexdigest();assert rows[0]['proof_id']==first[0][0]
   p.reload();expect(button('Export v1 CSV')).to_be_visible();button('Couple').click();expect(p.get_by_text('1 family suggestion',exact=True)).to_be_visible()
   cards.first.get_by_role('button',name='Select IMG_0001.jpg',exact=False).click();button('Review and approve').click();button('Approve 2 proofs').click();expect(button('Export v2 CSV')).to_be_visible()
   with p.expect_download() as ev:button('Export v1 CSV').click()
   assert raw==Path(ev.value.path()).read_bytes();assert len(p.evaluate('async()=>await ctx.getApprovedPhotos()'))==2
   button('Photographer').click();p.get_by_text('Set a selection target (optional)',exact=True).click()
   p.get_by_label('Requested final photo count').fill('3');button('Save target').click();expect(p.get_by_text('Selection target: 2 / 3 proofs')).to_be_visible()
   button('Couple').click();button('Review and approve').click();expect(p.get_by_role('status').filter(has_text='exactly 3')).to_be_visible();expect(p.get_by_role('dialog')).to_have_count(0)
   button('Photographer').click();p.get_by_text('Set a selection target (optional)',exact=True).click();p.get_by_label('Requested final photo count').fill('2');button('Save target').click()
   button('Couple').click();cards.last.get_by_role('button',name='Inspect IMG_0001.jpg',exact=False).click();p.get_by_label('Couple’s note for IMG_0001.jpg').fill('Keep the original framing.');button('Save note').click();expect(p.get_by_text('Note saved. Included when this proof is approved.')).to_be_visible();button('Close').click()
   button('Review and approve').click();button('Approve 2 proofs').click();expect(button('Export v3 CSV')).to_be_visible()
   with p.expect_download() as ev:button('Export v3 CSV').click()
   with Path(ev.value.path()).open() as staged:assert any(row['couple_note']=='Keep the original framing.' for row in csv.DictReader(staged))
   if width==320:
    # Use 51 tiny synthetic local proofs to exercise three actual pages.
    p.evaluate("""async (src)=>await ctx.setPhotos(Array.from({length:51},(_,i)=>({
       id:'gallery-fixture-'+i,name:'page-proof-'+i+'.jpg',ceremony:'Fixture',src
    })))""",'data:image/jpeg;base64,'+base64.b64encode(jpg('green')).decode())
    nav=p.get_by_role('navigation',name='Contact sheet pages')
    next_page=nav.get_by_role('button',name='Next',exact=True)
    previous=nav.get_by_role('button',name='Previous',exact=True)
    next_page.focus();p.keyboard.press('Enter')
    expect(nav.get_by_text('Page 2 of 3',exact=True)).to_be_visible();expect(next_page).to_be_focused()
    expect(p.get_by_role('status').filter(has_text='Page 2 of 3')).to_be_visible()
    p.keyboard.press('Enter');final_page=nav.get_by_text('Page 3 of 3',exact=True)
    expect(final_page).to_be_focused();expect(next_page).to_be_disabled()
    p.keyboard.press('Shift+Tab');expect(previous).to_be_focused()
    p.keyboard.press('Enter');expect(nav.get_by_text('Page 2 of 3',exact=True)).to_be_visible();expect(previous).to_be_focused()
   assert p.evaluate('document.documentElement.scrollWidth<=innerWidth'),p.evaluate("[...document.querySelectorAll('*')].filter(e=>e.getBoundingClientRect().right>innerWidth).map(e=>[e.tagName,e.className,e.clientWidth,innerWidth])");assert not errors,errors
   print(f'PASS {width}px import/reload IndexedDB, independent family suggestion, conflicting couple pick, immutable v1/v2, file digest/ID CSV, compare/zoom/Escape, optional exact target and notes, no overflow/errors');c.close()
  browser.close()

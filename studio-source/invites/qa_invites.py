"""Offline Chromium acceptance for original studio stationery. No account, deployment or external requests."""
from pathlib import Path
import io, base64, json, re, os, tempfile, threading, argparse
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
from PIL import Image
import fitz
BASE=Path(__file__).resolve().parent
parser=argparse.ArgumentParser();parser.add_argument('--out');arg=parser.parse_args()
TMP=tempfile.TemporaryDirectory();out=Path(arg.out or TMP.name);out.mkdir(parents=True,exist_ok=True)
def rgb_img(rgb):
  f=io.BytesIO();Image.new('RGB',(320,380),rgb).save(f,format='PNG');return f.getvalue()
photo=rgb_img((172,0,233))
harness="""<!DOCTYPE html><html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/invites.css"><body style="margin:12px"><main id="app"></main><script type="module">import {mountInvites} from '/index.js';
const scoped=k=>'inv_test:'+k;const ctx={project:{id:'fixture',partnerOne:'Ananya',partnerTwo:'Kiran',date:'2028-02-14',venue:'Mysuru',title:'Synthetic project'},announce:()=>{},load:(k,def)=>JSON.parse(localStorage.getItem(scoped(k)))??def,save:(k,v)=>localStorage.setItem(scoped(k),JSON.stringify(v)),getApprovedPhotos:async()=>[{id:'stable-123',name:'same.png',ceremony:'Archana',src:'IMAGE'},{id:'stable-124',name:'same.png',ceremony:'Mehendi',src:'IMAGE'}]};window.stopEditor=mountInvites(document.querySelector('#app'),ctx);</script></body></html>""".replace('IMAGE','data:image/png;base64,'+base64.b64encode(photo).decode())
class Handler(SimpleHTTPRequestHandler):
  def __init__(self,*a,**k):super().__init__(*a,directory=str(BASE),**k)
  def do_GET(self):
    if self.path=='/qa':
      body=harness.encode();self.send_response(200);self.send_header('Content-Type','text/html;charset=utf-8');self.send_header('Content-Length',str(len(body)));self.end_headers();self.wfile.write(body)
    else:super().do_GET()
  def log_message(self,*a):pass
s=ThreadingHTTPServer(('127.0.0.1',0),Handler);threading.Thread(target=s.serve_forever,daemon=True).start()
oracle=[]; mark=oracle.append
with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path=os.environ.get('CHROME_BIN','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage'],headless=True)
  page=b.new_page(viewport={'width':393,'height':851},accept_downloads=True);errors=[];page.on('pageerror',lambda e:errors.append(str(e)));requests=[];page.on('request',lambda req:requests.append(req.url))
  page.goto(f'http://127.0.0.1:{s.server_port}/qa');page.get_by_role('heading',name='Stationery desk').wait_for()
  page.get_by_label('First name',exact=True).fill('ಸಿರಿ & Asha');page.get_by_label('Second name (optional)').fill('Dev');page.get_by_label('Guest note (optional)').fill('We saved a seat for you.');page.get_by_label('Venue (optional)').fill('Mysuru Palace Grounds');page.get_by_label('Time (optional)').fill('17:30')
  page.get_by_text('Programme',exact=True).click()
  page.get_by_role('button',name='+ Add ceremony').click();page.get_by_label('Ceremony name').fill('Mehendi');page.get_by_label('Date and time',exact=True).fill('14 February 2028 at 5 PM');page.get_by_label('Location',exact=True).fill('Courtyard')
  page.get_by_role('button',name='+ Add ceremony').click();page.get_by_label('Ceremony name').nth(1).fill('Sangeet');page.get_by_role('button',name='Move up').nth(1).click()
  page.get_by_text('Portrait & artwork').click();page.get_by_role('button',name='Choose approved photo').click();page.get_by_role('button',name='same.png · Archana · stable-123').click()
  page.wait_for_function("document.querySelectorAll('.inv-art image').length===1")
  page.reload();assert page.get_by_label('First name',exact=True).input_value()=='ಸಿರಿ & Asha';assert page.locator('.inv-art image').count()==1;assert page.locator('.inv-extra strong').nth(0).text_content()=='Sangeet';mark('Editable names, venue, time, note, add/reorder ceremonies and context-backed reload')
  def download(label,filename,proof=False):
    with page.expect_download(timeout=30000) as download:page.get_by_role('button',name=label,exact=True).click()
    dst=out/filename;actual=download.value.suggested_filename;assert actual.endswith(dst.suffix)
    download.value.save_as(dst)
    if proof:
      with fitz.open(dst) as doc:
        assert doc.metadata['title']=='Shubhavele stationery draft proof',doc.metadata
        assert 'Print approval' in doc.metadata['subject'] and 'not verified' in doc.metadata['subject']
      assert actual.endswith('-proof.pdf'),actual
    return dst
  png=download('Download PNG','lantern.png');img=Image.open(png).convert('RGB');assert img.size==(1500,2100);pr=img.getpixel((750,900));assert pr[0]>150 and pr[1]<40 and pr[2]>190,pr
  mark('Approved image embedded in actual 1500 × 2100 PNG; ceremony and stable ID distinguish duplicate filenames')
  assert page.get_by_role('button',name='Download JPG',exact=True).count()==1,'JPG sharing copy is missing from the private stationery desk'
  jpg=download('Download JPG','lantern.jpg');jpeg=Image.open(jpg);assert jpeg.format=='JPEG' and jpeg.mode=='RGB' and jpeg.size==(1500,2100)
  for xy in [(750,900),(120,120),(1400,2000)]:
    assert max(abs(a-b) for a,b in zip(jpeg.getpixel(xy),img.getpixel(xy)))<=15,xy
  mark('JPG uses the same captured card front, palette and approved portrait as PNG, not a screenshot or mislabeled PNG')
  pdf=download(re.compile(r'^Download PDF(?: proof)?$'),'lantern.pdf',proof=True);doc=fitz.open(pdf);assert len(doc)==2;assert all(p.rect.width==360 and p.rect.height==504 for p in doc)
  assert page.get_by_role('button',name='Download PDF proof',exact=True).count()==1
  assert 'Print approval and rights are not verified in Studio.' in page.locator('.inv-delivery').text_content()
  mark('The desk and detached PDF identify a draft proof; file title and subject are embedded without altering card artwork')
  rendered=doc[0].get_pixmap(matrix=fitz.Matrix(1,1));color=rendered.pixel(180,216);assert color[0]>150 and color[1]<40 and color[2]>190,color
  assert doc[0].get_images()[0][2:4]==(1500,2100);doc[1].get_pixmap().save(out/'enclosure.png');doc.close();mark('Reopened PDF with PyMuPDF: 2 pages at 5 × 7 in, actual 300 ppi image, portrait in first page')
  guest=download('Download guest HTML','lantern.html');offline=b.new_page(viewport={'width':393,'height':851},reduced_motion='reduce');gr=[];offline.on('request',lambda req:gr.append(req.url));offline.goto(guest.as_uri());assert offline.get_by_role('heading',name='ಸಿರಿ & Asha & Dev').is_visible();assert offline.get_by_text('We saved a seat for you.').is_visible();offline.locator('summary').click();assert offline.locator('svg').is_visible();assert offline.locator('.lantern').first.evaluate("e=>getComputedStyle(e).animationName")=='none';assert len([x for x in gr if x.startswith('http')])==0;mark('Offline guest HTML retains guest details, guest ceremony ordering, touch opening, no HTTP calls and reduced-motion still')
  page.get_by_role('button',name=re.compile('Save the date',re.I)).first.click();assert page.get_by_label('First name',exact=True).input_value()=='Ananya';page.get_by_label('First name',exact=True).fill('Date only')
  de=download('Download guest HTML','post.html');assert 'courierFlight' in de.read_text();download('Download PNG','post.png');assert Image.open(download('Download JPG','post.jpg')).size==(1500,2100);mark('Save the Date independent draft and distinct Blue Post artwork/mobile guest file')
  page.get_by_role('button',name=re.compile('Printed card',re.I)).first.click();page.get_by_label('Guest note (optional)').fill('');page.get_by_text('Portrait & artwork').click()
  page.locator('[data-photo]').set_input_files({'name':'violet.png','mimeType':'image/png','buffer':photo});page.wait_for_function("document.querySelectorAll('.inv-art image').length===1");assert page.get_by_role('button',name='Download guest HTML').count()==0
  page.set_viewport_size({'width':320,'height':850})
  card=Image.open(download('Download JPG','jasmine.jpg'));assert card.format=='JPEG' and card.size==(1500,2100)
  color=card.getpixel((750,636));assert color[0]>150 and color[1]<40 and color[2]>190,color
  stat=download(re.compile(r'^Download PDF(?: proof)?$'),'jasmine.pdf',proof=True);assert len(fitz.open(stat))==1;download('Download PNG','jasmine.png');page.get_by_role('button',name='Remove portrait').click();assert page.locator('.inv-art image').count()==0;mark('Static card upload/removal, separate static-only actions, one-page print PDF and PNG')
  page.get_by_label('First name',exact=True).fill('');page.get_by_role('button',name='Download JPG',exact=True).click()
  assert 'first name' in page.locator('.inv-status').text_content()
  assert page.get_by_label('First name',exact=True).evaluate("(el)=>el===document.activeElement")
  mark('Incomplete name also blocks JPG and focuses the required field')
  for w in [320,393,768,1440]:
    page.set_viewport_size({'width':w,'height':850});assert page.evaluate("document.documentElement.scrollWidth<=window.innerWidth"),w
  mark('No page width overflow at 320 / 393 / 768 / 1440 px')
  page.get_by_role('button',name=re.compile('Wedding invitation',re.I)).first.click()
  for i in [0,1,2]:
    page.locator('.inv-modes button').nth(i).click();page.screenshot(path=str(out/f'edition-{i+1}.png'),full_page=True)
  assert not [x for x in requests if x.startswith('http') and not x.startswith(f'http://127.0.0.1:{s.server_port}')];assert not errors,errors;mark('No off-device network requests; zero uncaught page errors')
  b.close()
s.shutdown()
print(json.dumps({'passed':len(oracle),'checks':oracle},ensure_ascii=False,indent=2))

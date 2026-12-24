import {activeBoxes,activePages,FORMATS} from './model.mjs';

// Minimal PDF 1.4 writer: one RGB JPEG per A4-landscape viewing-proof page.
// No external font, image server, print driver, or third-party library.
export function pdfFromJpegs(pages,{labCandidate=false}={}) {
 if(!pages.length)throw Error('Cannot export an empty proof.');
 const bytes=s=>new TextEncoder().encode(s),chunks=[],offsets=[0];let length=0;
 const push=s=>{const a=typeof s==='string'?bytes(s):s;chunks.push(a);length+=a.length;};
 const obj=(n,run)=>{offsets[n]=length;push(n+' 0 obj\n');run();push('\nendobj\n');};
 push('%PDF-1.4\n%');push(new Uint8Array([0xf0,0xf0,0xf0,0xf0]));push('\n');
 obj(1,()=>push('<< /Type /Catalog /Pages 2 0 R >>'));obj(2,()=>push('<< /Type /Pages /Count '+pages.length+' /Kids ['+pages.map((_,i)=>(3+3*i)+' 0 R').join(' ')+'] >>'));
 pages.forEach(({width,height,jpeg,boxes},i)=>{const id=3+i*3,img=id+1,content=id+2;
  const media=labCandidate?boxes?.media:[0,0,841.89,595.28];
  const validBox=b=>Array.isArray(b)&&b.length===4&&b.every(Number.isFinite)&&b[0]>=0&&b[1]>=0&&b[2]>b[0]&&b[3]>b[1];
  if(labCandidate&&(!validBox(media)||media[0]!==0||media[1]!==0||!validBox(boxes.trim)||!validBox(boxes.bleed)||boxes.trim[0]<boxes.bleed[0]||boxes.trim[1]<boxes.bleed[1]||boxes.trim[2]>boxes.bleed[2]||boxes.trim[3]>boxes.bleed[3]||boxes.bleed[2]>media[2]||boxes.bleed[3]>media[3]))throw Error('Invalid print geometry.');
  const bounds='['+media.join(' ')+']'+(labCandidate?' /TrimBox ['+boxes.trim.join(' ')+'] /BleedBox ['+boxes.bleed.join(' ')+']':'');
  obj(id,()=>push('<< /Type /Page /Parent 2 0 R /MediaBox '+bounds+' /Resources << /XObject << /PhotoProof '+img+' 0 R >> >> /Contents '+content+' 0 R >>'));
  obj(img,()=>{push('<< /Type /XObject /Subtype /Image /Width '+width+' /Height '+height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+jpeg.length+' >>\nstream\n');push(jpeg);push('\nendstream');});
  const ops='q '+media[2]+' 0 0 '+media[3]+' 0 0 cm /PhotoProof Do Q';obj(content,()=>push('<< /Length '+ops.length+' >>\nstream\n'+ops+'\nendstream'));
 });
 const xref=length;push('xref\n0 '+offsets.length+'\n0000000000 65535 f \n');for(const x of offsets.slice(1))push(String(x).padStart(10,'0')+' 00000 n \n');
 push('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');return new Blob(chunks,{type:'application/pdf'});
}
const layoutFailure=()=>Error('Could not lay out this PDF proof. Reload the album and try again.');
function measureBook(book,imgs,ratio){
 // A missing or stale stylesheet can leave decoded images in ordinary
 // document flow. No successful download should be possible in that state.
 if(!book||!Number.isFinite(ratio)||getComputedStyle(book).display!=='grid')throw layoutFailure();
 const view=book.getBoundingClientRect();
 const usable=rect=>[rect.left,rect.top,rect.right,rect.bottom,rect.width,rect.height].every(Number.isFinite)&&rect.width>0&&rect.height>0;
 if(!usable(view)||Math.abs(view.width-view.height*ratio)>1)throw layoutFailure();
 const frames=imgs.map(img=>img.parentElement.getBoundingClientRect());
 if(frames.some(frame=>!usable(frame)||frame.left<view.left-1||frame.right>view.right+1||
   frame.top<view.top-1||frame.bottom>view.bottom+1))throw layoutFailure();
 return {view,frames};
}

export async function renderPages(proof,drawBook,proofBlobs) {
 // Capture the selected proof's blobs before any await. Changing the preview
 // revokes its URLs, but must not change the PDF being rendered.
 const frozen=Object.entries(proof.assets).map(([id,asset])=>{
  const blob=proofBlobs.get(id);
  if(!(blob instanceof Blob)||!blob.size)throw Error('A frozen image is unavailable. Restore it before exporting.');
  return [id,asset,blob];
 });
 const size=[1684,1191],pages=[],urls=[],photos=new Map(),staging=document.createElement('div');
 staging.className='al-host';staging.setAttribute('aria-hidden','true');staging.style.cssText='position:fixed;left:-12000px;top:0;pointer-events:none;width:800px;';
 try{
 for(const [id,asset,blob] of frozen){
  const src=URL.createObjectURL(blob);urls.push(src);photos.set(id,{...asset,src});
 }
 // The visible album host can redraw while an image or JPEG encoder is pending.
 document.body.append(staging);
 for(const [si,s] of proof.snapshot.spreads.entries()){
  staging.innerHTML=drawBook(s,photos);const book=staging.firstElementChild;
  if(!book)throw layoutFailure();
  const imgs=[...book.querySelectorAll('img')];
  const expected=activePages(s).reduce((n,side)=>n+activeBoxes(s[side]).length,0);
  if(imgs.length!==expected)throw Error('A frozen image is unavailable. Restore it before exporting.');
  await Promise.all(imgs.map(i=>i.decode()));
  const {view:r,frames}=measureBook(book,imgs,FORMATS[proof.snapshot.format]?.ratio);
  const c=document.createElement('canvas');[c.width,c.height]=size;const g=c.getContext('2d');g.fillStyle='white';g.fillRect(0,0,c.width,c.height);
  const factor=Math.min((c.width-112)/r.width,(c.height-206)/r.height),l=(c.width-r.width*factor)/2,t=101+(c.height-206-r.height*factor)/2;
  const fit=(text,x,y,max,font,color)=>{g.font=font;g.fillStyle=color;g.fillText(text,x,y,max);};fit(proof.snapshot.title,55,60,1180,'38px Georgia, serif','#29362e');fit('PROOF  '+String(proof.number).padStart(2,'0'),1410,55,210,'bold 23px sans-serif','#79513e');
  g.fillStyle='#fffdf8';g.fillRect(l,t,r.width*factor,r.height*factor);
  for(const [i,img] of imgs.entries()){
   const f=frames[i],{naturalWidth:w,naturalHeight:h}=img;
   const angle=Number(img.dataset.turn||0),zoom=Number(img.dataset.scale||100)/100;
   const fw=angle%180?f.height:f.width,fh=angle%180?f.width:f.height;
   const scale=Math.max(fw/w,fh/h),sw=fw/scale,sh=fh/scale;
   const pos=img.style.objectPosition.split(' ').map(x=>parseFloat(x)/100);
   // First apply cover and focus, then magnify around the centre of the visible crop.
   const x=(w-sw)*pos[0]+sw*(1-1/zoom)/2,y=(h-sh)*pos[1]+sh*(1-1/zoom)/2;
   g.save();
   g.translate(l+(f.x-r.x+f.width/2)*factor,t+(f.y-r.y+f.height/2)*factor);
   g.rotate(angle*Math.PI/180);
   g.drawImage(img,x,y,sw/zoom,sh/zoom,-fw*factor/2,-fh*factor/2,fw*factor,fh*factor);
   g.restore();
  }
  g.strokeStyle='#b8b2a5';g.lineWidth=1;g.strokeRect(l,t,r.width*factor,r.height*factor);
  fit('SPREAD '+(si+1)+' / '+proof.snapshot.spreads.length+'  ·  '+(s.title||'Untitled spread'),55,1130,1070,'bold 22px sans-serif','#3a493e');
  fit('A4 viewing proof  /  not a print-lab master',1095,1130,534,'19px sans-serif','#47584d');const blob=await new Promise((ok,no)=>c.toBlob(b=>b?ok(b):no(Error('Page export failed.')),'image/jpeg',.93));
  pages.push({width:c.width,height:c.height,jpeg:new Uint8Array(await blob.arrayBuffer())});
 }return pdfFromJpegs(pages);}finally{staging.remove();for(const url of urls)URL.revokeObjectURL(url);}
}

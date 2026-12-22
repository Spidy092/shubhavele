import {artwork,modes,esc,dateTitle} from './designs.js';
const utf=s=>new TextEncoder().encode(s);
export function bookletPages(d){
 const pages=[], ctx=document.createElement('canvas').getContext('2d');
 const span=(v,width,size)=>{
  ctx.font=size+'px Arial,sans-serif';
  const out=[];let current='';
  const fits=s=>ctx.measureText(s).width<=width;
  for(const word of String(v).split(/\s+/u).filter(Boolean)){
   const together=current?current+' '+word:word;
   if(fits(together)){current=together;continue}
   if(current){out.push(current);current=''}
   if(!fits(word)){for(const char of word){if(current&&!fits(current+char)){out.push(current);current=''}current+=char}}else current=word;
  }
  if(current)out.push(current);return out;
 };
 if(!d.message.trim()&&!d.events.some(e=>e.title.trim())&&d.venue.length<=48&&d.one.length<30&&d.two.length<30)return [];
 let rows=[],y=127;
 const finish=()=>{pages.push('<svg xmlns="http://www.w3.org/2000/svg" width="500" height="700" viewBox="0 0 500 700"><rect x="0" y="0" width="500" height="700" fill="#faf3e6"/><text x="38" y="48" fill="#78523f" font-family="Arial,sans-serif" font-size="11" letter-spacing="2">WEDDING STATIONERY  /  ENCLOSURE '+(pages.length+1)+'</text><text x="38" y="90" fill="#29382e" font-family="Georgia,serif" font-size="35">Guest details</text><path d="M38 104H462" stroke="#c5b49b"/>'+rows.join('')+'</svg>');rows=[];y=127};
 const add=(s,size,color='#29382e')=>{for(const l of span(s,414,size)){if(y>646)finish();rows.push('<text x="38" y="'+y+'" font-family="Arial,sans-serif" font-size="'+size+'" fill="'+color+'">'+esc(l)+'</text>');y+=size+7}};
 add([d.one,d.two].filter(Boolean).join(' & '),22);add([dateTitle(d.date),d.time,d.venue].filter(Boolean).join(' · '),16);y+=12;
 if(d.message.trim()){add(d.message,17);y+=12}
 for(const e of d.events.filter(e=>e.title.trim())){if(y>590)finish();add(e.title,20);add([e.when,e.where].filter(Boolean).join(' · '),15,'#645d52');y+=12}
 finish();return pages;
}
export const motionCSS=`
@keyframes lightlamps{0%{opacity:.35}42%{opacity:.95}60%{opacity:.8}100%{opacity:1}}
@keyframes courierFlight{from{transform:translate(-56px,17px)}to{transform:translate(0,0)}}
@media(prefers-reduced-motion:no-preference){.moving .lantern{animation:lightlamps 2.4s ease-out both}.moving .lantern-1,.moving .lantern-3{animation-delay:.12s}.moving .courier{animation:courierFlight 1.8s cubic-bezier(.15,.45,.3,1) both}}
`;
export function guestFile(d){
 const mode=modes[d.mode], title=[d.one,d.two].filter(Boolean).join(' & '), when=[dateTitle(d.date),d.time,d.venue].filter(Boolean).join(' · ');
 const items=d.events.filter(e=>e.title.trim()).map(e=>'<li><strong>'+esc(e.title)+'</strong><span>'+esc([e.when,e.where].filter(Boolean).join(' · '))+'</span></li>').join('');
 const card=artwork(d);
 return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="default-src &#39;none&#39;; img-src data:; style-src &#39;unsafe-inline&#39;; base-uri &#39;none&#39;; form-action &#39;none&#39;"><title>'+esc(title+' | '+mode.title)+'</title><style>*{box-sizing:border-box}body{margin:0;font:17px/1.55 Georgia,serif;background:#f7f1e5;color:#253d35}.guest{max-width:550px;margin:auto;padding:20px 16px 54px}summary{padding:14px 18px;background:#253d35;color:#ffefd1;border-radius:3px;cursor:pointer;margin:0 auto 14px;width:fit-content;font:600 15px/1.4 system-ui}summary:focus-visible{outline:3px solid #af6232;outline-offset:3px}svg{width:100%;height:auto;display:block}article{padding:24px 12px;overflow-wrap:anywhere}h1{font-size:clamp(30px,7vw,50px);letter-spacing:-.04em;line-height:1.12;margin:8px 0 12px}small{font:600 12px/1.4 system-ui;letter-spacing:.13em;text-transform:uppercase}ul{padding:0;list-style:none}li{padding:13px 0;border-top:1px solid #cabfae}li span{display:block;font-family:system-ui;font-size:.9rem}h2{font-size:1.4rem}.note{white-space:pre-line}@media print{summary{display:none}.guest{max-width:5in;padding:0}svg{break-after:page}}'+motionCSS+'</style><main class="guest">'+(d.motion?'<details><summary>'+esc(mode.action)+'</summary><div class="moving">'+card+'</div></details>':card)+'<article><small>'+esc(mode.title)+'</small><h1>'+esc(title)+'</h1><p>'+esc(when)+'</p>'+(d.message?'<p class="note">'+esc(d.message)+'</p>':'')+(items?'<h2>Programme</h2><ul>'+items+'</ul>':'')+'</article></main></html>';
}
export async function raster(svg,format='image/png',w=1500,h=2100){
 const url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml;charset=utf-8'}));
 try {const im=new Image();im.src=url;await im.decode();const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
 const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);ctx.drawImage(im,0,0,w,h);return await new Promise((resolve,reject)=>canvas.toBlob(b=>b?.type===format?resolve(b):reject(new Error('The requested image format could not be rendered.')),format,.94))}
 finally{URL.revokeObjectURL(url)}
}
// Standard PDF 1.4, 5 × 7 inch pages with embedded 300 ppi RGB JPEGs. Byte offsets
// are counted over actual Uint8Arrays; no remote conversion or print service.
export function pdfBook(images){
 const chunks=[];let len=0;const offsets=[0],add=b=>{b=typeof b==='string'?utf(b):b;chunks.push(b);len+=b.length};
 add('%PDF-1.4\n%');add(new Uint8Array([226,227,207,211,10]));
 const obj=(n,content)=>{offsets[n]=len;add(n+' 0 obj\n');content();add('\nendobj\n')};
 obj(1,()=>add('<< /Type /Catalog /Pages 2 0 R /ViewerPreferences << /DisplayDocTitle true >> >>'));
 obj(2,()=>add('<< /Type /Pages /Count '+images.length+' /Kids ['+images.map((_,i)=>(3+3*i)+' 0 R').join(' ')+'] >>'));
 images.forEach((bytes,i)=>{let n=3+3*i;obj(n,()=>add('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 360 504] /Resources << /XObject << /Im '+(n+1)+' 0 R >> >> /Contents '+(n+2)+' 0 R >>'));
 obj(n+1,()=>{add('<< /Type /XObject /Subtype /Image /Width 1500 /Height 2100 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+bytes.length+' >>\nstream\n');add(bytes);add('\nendstream')});
 const ops='q 360 0 0 504 0 0 cm /Im Do Q\n';obj(n+2,()=>add('<< /Length '+ops.length+' >>\nstream\n'+ops+'endstream'))});
 // Mark the detached file without altering the artwork or adding a page.
 const info=3+images.length*3;
 obj(info,()=>add('<< /Title (Shubhavele stationery draft proof) /Subject (Print approval and rights are not verified in Studio. Confirm lab requirements before printing.) >>'));
 const start=len;add('xref\n0 '+offsets.length+'\n0000000000 65535 f \n');
 offsets.slice(1).forEach(x=>add(String(x).padStart(10,'0')+' 00000 n \n'));add('trailer\n<< /Size '+offsets.length+' /Root 1 0 R /Info '+info+' 0 R >>\nstartxref\n'+start+'\n%%EOF\n');
 return new Blob(chunks,{type:'application/pdf'});
}
export async function createExport(d,type){
 if(type==='html')return new Blob([guestFile(d)],{type:'text/html;charset=utf-8'});
 const svg=artwork(d);if(type==='png')return raster(svg);
 if(type==='jpg')return raster(svg,'image/jpeg');
 if(type!=='pdf')throw new Error('Unknown file type.');
 const imgs=[];for(const page of [svg,...bookletPages(d)])imgs.push(new Uint8Array(await (await raster(page,'image/jpeg')).arrayBuffer()));
 return pdfBook(imgs);
}

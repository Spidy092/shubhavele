import {activeBoxes,activePages,FORMATS} from './model.mjs';
import {pdfFromJpegs} from './pdf.mjs';

// These are defensive resource bounds, NOT defaults for any printing lab.
const EPS=.02,MAX_PIXELS=24_000_000,MAX_BYTES=96*1024*1024,sha=/^[a-f0-9]{64}$/;
const mm=(o,k,min,max)=>{const raw=o[k];if((typeof raw!=='number'&&typeof raw!=='string')||String(raw).trim()===''||!Number.isFinite(Number(raw))||Number(raw)<min||Number(raw)>max)throw Error('Check '+k+'.');return Number(raw)};
export function labProfile(o,format){
 const name=String(o.name||'').trim(),colour=String(o.colour||'').trim();
 if(!name||name.length>100||!colour||colour.length>100)throw Error('Enter the actual lab/profile name and required colour space.');
 if(colour.toLowerCase()!=='srgb')throw Error('This export supports a browser-rendered sRGB candidate only, without embedded ICC. Ask the lab for its directed colour-managed workflow.');
 const width=mm(o,'width',30,1000),height=mm(o,'height',30,1000),bleed=mm(o,'bleed',0,30),inside=mm(o,'inside',0,30),margin=mm(o,'margin',0,100),gutter=mm(o,'gutter',0,100),ppi=mm(o,'ppi',72,600),output=o.output;
 if(!['spreads','pages'].includes(output)||!Number.isInteger(ppi)||o.acknowledged!==true)throw Error('Choose pages or spreads, integer output PPI, and confirm the ICC limitation.');
 if(margin*2+gutter>=width||margin*2>=height||bleed>=Math.min(width,height)/2||inside>=width/2||output==='spreads'&&inside!==0)
   throw Error('Trim, bleed, safe margin or binding specification is incompatible with this output.');
 if(!FORMATS[format]||Math.abs(2*width/height-FORMATS[format].ratio)>.005)throw Error('Lab trim proportions do not match the saved album format.');
 const spec={name,colour:'sRGB',width,height,bleed,inside,margin,gutter,ppi,output,acknowledged:true};
 for(const r of printRegions(spec))if(r.pixelWidth*r.pixelHeight>MAX_PIXELS)throw Error('A print page exceeds this device renderer’s 24-megapixel limit. Use individual pages or a smaller supported lab specification.');
 return spec;
}
export function printRegions(spec){
 const {width:w,height:h,bleed:b,inside:i,output,ppi}=spec;
 return (output==='spreads'?[{side:'spread',x:0,w:2*w,left:b,right:b}]:
 [{side:'left',x:0,w,left:b,right:i},{side:'right',x:w,w,left:i,right:b}]).map(r=>{
  const mediaWidth=r.w+r.left+r.right,mediaHeight=h+2*b;
  return {...r,y:0,h,top:b,bottom:b,mediaWidth,mediaHeight,pixelWidth:Math.ceil(mediaWidth*ppi/25.4),pixelHeight:Math.ceil(mediaHeight*ppi/25.4)};
 });
}
export function approvalPin(evidence,head,offer){
 if(!evidence?.isOwner||!evidence.isCurrent||evidence.decision!=='approved'||!head?.isCurrent||
   !offer?.current||offer.decision!=='approved'||evidence.revision!==head.revision||
   !sha.test(evidence.layoutSha256||'')||!sha.test(evidence.pdfSha256||'')||
   evidence.layoutSha256!==head.layoutSha256||evidence.pdfSha256!==offer.digest||
   JSON.stringify(head.layout)!==JSON.stringify(evidence.layout)||
   !Array.isArray(evidence.layout?.spreads)||!evidence.layout.spreads.length||!Array.isArray(evidence.events))
   throw Error('A current, exact named-client-approved layout and proof is required.');
 for(const spread of evidence.layout.spreads){
  const verdict=evidence.events.filter(e=>e.spreadId===spread.id&&['approved','changes'].includes(e.decision)).at(-1);
  if(verdict?.decision!=='approved')throw Error('Every spread must have a current approval.');
 }
 return {proofId:offer.id,proofEdition:offer.edition,layoutRevision:head.revision,layoutSha256:head.layoutSha256,proofPdfSha256:offer.digest,layout:evidence.layout};
}
const positive=n=>Number.isFinite(n)&&n>0;
const inv=(x,y,angle)=>angle===90?[y,-x]:angle===180?[-x,-y]:angle===270?[-y,x]:[x,y];
export function framePlan(spec,region,f){
 const {x,y,w,h,pixelsX,pixelsY,rotation,zoom,focusX,focusY}=f;
 if(![w,h,pixelsX,pixelsY,zoom].every(positive)||![x,y,focusX,focusY].every(Number.isFinite)||zoom<100||zoom>300||![0,90,180,270].includes(rotation)||focusX<0||focusX>100||focusY<0||focusY>100)throw Error('Could not validate frame geometry.');
 const x0=Math.max(x,region.x),x1=Math.min(x+w,region.x+region.w),y0=Math.max(y,0),y1=Math.min(y+h,region.h);
 if(x1-x0<EPS||y1-y0<EPS)return null;
 // Only a frame reaching a trim edge is extended. No mirrored/stretch pixels or
 // adjacent-page image substitution. Off-page continuation comes from the same original.
 const l=x0-region.x<EPS?region.x-region.left:x0,r=region.x+region.w-x1<EPS?region.x+region.w+region.right:x1;
 const t=y0<EPS?-region.top:y0,b=region.h-y1<EPS?region.h+region.bottom:y1;
 const sideways=rotation%180!==0,fw=sideways?h:w,fh=sideways?w:h;
 const base=Math.max(fw/pixelsX,fh/pixelsY),sw=fw/base,sh=fh/base,scale=base*zoom/100;
 const ox=(pixelsX-sw)*focusX/100+sw*(1-100/zoom)/2;
 const oy=(pixelsY-sh)*focusY/100+sh*(1-100/zoom)/2;
 const cx=x+w/2,cy=y+h/2,dx=-fw/2-ox*scale,dy=-fh/2-oy*scale;
 const corners=[[l,t],[l,b],[r,t],[r,b]].map(([a,z])=>inv(a-cx,z-cy,rotation));
 const coverage=corners.every(([a,z])=>a>=dx-EPS&&a<=dx+pixelsX*scale+EPS&&z>=dy-EPS&&z<=dy+pixelsY*scale+EPS);
 const safeLeft=region.side==='right'?region.x+spec.margin+spec.gutter:region.x+spec.margin;
 const safeRight=region.side==='left'?region.x+region.w-spec.margin-spec.gutter:region.x+region.w-spec.margin;
 const gutter=region.side==='spread'&&spec.gutter>0&&x0<spec.width+spec.gutter&&x1>spec.width-spec.gutter;
 const safeWarning=x0<safeLeft-EPS||x1>safeRight+EPS||y0<spec.margin-EPS||y1>region.h-spec.margin+EPS||gutter;
 return {l,r,t,b,cx,cy,dx,dy,scale,rotation,coverage,ppi:Math.floor(25.4/scale+1e-8),safeWarning};
}
const asPt=n=>Math.round(n*72/25.4*1000)/1000;
export function pageBoxes(region){
 const media=[0,0,asPt(region.mediaWidth),asPt(region.mediaHeight)];
 return {media,trim:[asPt(region.left),asPt(region.bottom),asPt(region.left+region.w),asPt(region.bottom+region.h)],bleed:media};
}
function safeBounds(book,ratio){
 if(!book||getComputedStyle(book).display!=='grid')throw Error('Album renderer stylesheet unavailable.');
 const rect=book.getBoundingClientRect();
 if(!positive(rect.width)||!positive(rect.height)||Math.abs(rect.width-rect.height*ratio)>1)throw Error('Could not measure the exact album layout.');
 return rect;
}
export async function renderLabCandidate(pin,spec,originals,drawBook,{progress=()=>{},signal=()=>false}={}){
 const snapshot=pin.layout;
 if(!snapshot?.spreads?.length||snapshot.spreads.length>120)throw Error('Invalid approved album.');
 spec=labProfile(spec,snapshot.format);
 const required=new Set(snapshot.spreads.flatMap(s=>activePages(s).flatMap(p=>activeBoxes(s[p]).map(b=>b.id))));
 const photos=new Map(),urls=[],pages=[],warnings=[],errors=[],staging=document.createElement('div');
 staging.className='al-host';staging.setAttribute('aria-hidden','true');staging.style.cssText='position:fixed;left:-12000px;top:0;width:800px;pointer-events:none;';
 let bytes=0;
 try{
  for(const id of required){
   const blob=originals.get(id);
   if(!/^sha256:[a-f0-9]{64}$/.test(id)||!(blob instanceof Blob)||!blob.size)throw Error('Match all approved originals before exporting.');
   const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join('');
   if(id!=='sha256:'+digest)throw Error('Original content does not match the approved source.');
   const src=URL.createObjectURL(blob);urls.push(src);photos.set(id,{id,src,name:'Approved original'});
  }
  document.body.append(staging);
  for(const [si,s] of snapshot.spreads.entries()){
   if(signal())throw Error('Print preparation cancelled.');
   progress('Checking spread '+(si+1)+' of '+snapshot.spreads.length+'…');
   staging.innerHTML=drawBook(s,photos,{ratio:FORMATS[snapshot.format].ratio});const book=staging.firstElementChild;
   const imgs=[...book.querySelectorAll('.al-frame img')];
   const ids=activePages(s).flatMap(p=>activeBoxes(s[p]).map(b=>b.id));
   if(imgs.length!==ids.length)throw Error('Approved frame is missing an original.');
   await Promise.all(imgs.map(i=>i.decode()));
   const rect=safeBounds(book,FORMATS[snapshot.format].ratio);
   const frames=imgs.map((img,index)=>{
     const r=img.parentElement.getBoundingClientRect(),pos=img.style.objectPosition.split(' ').map(parseFloat);
     if(r.left<rect.left-1||r.right>rect.right+1||r.top<rect.top-1||r.bottom>rect.bottom+1)throw Error('Frame falls outside saved composition.');
     const f={x:(r.left-rect.left)/rect.width*2*spec.width,y:(r.top-rect.top)/rect.height*spec.height,w:r.width/rect.width*2*spec.width,h:r.height/rect.height*spec.height,pixelsX:img.naturalWidth,pixelsY:img.naturalHeight,rotation:Number(img.dataset.turn||0),zoom:Number(img.dataset.scale||100),focusX:pos[0],focusY:pos[1]};
     return {img,f,index,id:ids[index]};
   });
   for(const region of printRegions(spec)){
    const moves=frames.map(x=>({...x,p:framePlan(spec,region,x.f)})).filter(x=>x.p);
    for(const m of moves){
     const label='Spread '+(si+1)+' · '+region.side+' · frame '+(m.index+1);
     if(!m.p.coverage)errors.push(label+': source crop cannot extend to the lab bleed. Do not stretch or substitute pixels; revise the crop and request approval again.');
     if(m.p.ppi<spec.ppi)errors.push(label+': '+m.p.ppi+' effective PPI, below required '+spec.ppi+'.');
     if(m.p.safeWarning)warnings.push(label+': check important content near trim or binding (not facial detection).');
    }
    if(errors.length)continue;
    const c=document.createElement('canvas');c.width=region.pixelWidth;c.height=region.pixelHeight;
    const g=c.getContext('2d',{colorSpace:'srgb',alpha:false});if(!g)throw Error('Print renderer unavailable.');
    try{
     // Physical mm mapping; no proof border, crease shadow, heading or caption.
     g.scale(c.width/region.mediaWidth,c.height/region.mediaHeight);g.translate(region.left-region.x,region.top);
     g.fillStyle='#fffdf8';g.fillRect(region.x-region.left,-region.top,region.mediaWidth,region.mediaHeight);
     for(const {img,p} of moves){
      g.save();g.beginPath();g.rect(p.l,p.t,p.r-p.l,p.b-p.t);g.clip();g.translate(p.cx,p.cy);g.rotate(p.rotation*Math.PI/180);
      g.drawImage(img,p.dx,p.dy,img.naturalWidth*p.scale,img.naturalHeight*p.scale);g.restore();
     }
     const jpeg=await new Promise((ok,no)=>c.toBlob(v=>v?ok(v):no(Error('Print page encoding failed.')),'image/jpeg',.98));
     const data=new Uint8Array(await jpeg.arrayBuffer());bytes+=data.length;
     if(bytes>MAX_BYTES)throw Error('Print candidate exceeds the 96 MiB device export budget. Use a smaller supported job.');
     pages.push({width:c.width,height:c.height,jpeg:data,boxes:pageBoxes(region)});
    }finally{c.width=1;c.height=1;}
   }
  }
  if(errors.length)return {errors,warnings,pdf:null,manifest:null};
  if(signal())throw Error('Print preparation cancelled.');
  if(pages.length!==snapshot.spreads.length*(spec.output==='pages'?2:1))throw Error('Print pages incomplete.');
  const pdf=pdfFromJpegs(pages,{labCandidate:true});
  const pdfSha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await pdf.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join('');
  const {layout,...approval}=pin;
  return {errors,warnings,pdf,manifest:{kind:'shubhavele.album.lab-candidate.1',approval,profile:spec,pages:pages.map(p=>({width:p.width,height:p.height,boxes:p.boxes})),pdfSha256,
   colour:'Browser-rendered DeviceRGB; no embedded lab ICC or PDF/X output intent.',review:'Geometry and approved-source metadata checked; PDF pixel-equivalence and lab colour/trim verification are not certified.',warnings}};
 }finally{staging.remove();for(const url of urls)URL.revokeObjectURL(url);}
}

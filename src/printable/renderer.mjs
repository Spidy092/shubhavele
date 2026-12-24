import {designById} from './catalog.mjs';
export const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const limits={title:72,one:64,two:64,date:10,time:5,venue:116,note:100};
export const SAMPLE=Object.freeze({title:'Wedding invitation',one:'Ananya',two:'Kiran',date:'2027-02-14',time:'10:30',venue:'A fictional courtyard, Bengaluru',note:'Together with our families',photo:null,focusX:50,focusY:50,zoom:100});
const families={display:'ShvDisplay, ShvKannada, serif',serif:'ShvDisplay, ShvKannada, serif',ui:'ShvUI, ShvKannada, sans-serif'};
export function cleanDraft(raw={}){
 const v={};
 for(const [k,lim] of Object.entries(limits)){
  const value=typeof raw[k]==='string'?raw[k]:'';
  if(Array.from(value).length>lim||/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(value))throw Error('Check '+k+' length and characters.');
  v[k]=value.trim();
 }
 const date=v.date?new Date(v.date+'T12:00:00Z'):null;
 if(!date||!/^\d{4}-\d{2}-\d{2}$/.test(v.date)||v.date.startsWith('0000')||Number.isNaN(+date)||date.toISOString().slice(0,10)!==v.date)throw Error('Choose a valid date.');
 if(v.time&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(v.time))throw Error('Choose a valid time.');
 if(!v.one||!v.title)throw Error('Enter the event title and first name.');
 v.focusX=Number(raw.focusX??50);v.focusY=Number(raw.focusY??50);v.zoom=Number(raw.zoom??100);
 if(![v.focusX,v.focusY,v.zoom].every(Number.isFinite)||v.focusX<0||v.focusX>100||v.focusY<0||v.focusY>100||v.zoom<100||v.zoom>200)throw Error('Check the portrait crop.');
 v.photo=null;
 if(raw.photo!==null&&raw.photo!==undefined){
  const p=raw.photo;
  if(!p||typeof p.url!=='string'||p.url.length>5_000_000||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/i.test(p.url)||
    !Number.isInteger(p.width)||!Number.isInteger(p.height)||Math.min(p.width,p.height)<1||Math.max(p.width,p.height)>2400)throw Error('Choose a valid locally prepared portrait.');
  v.photo={url:p.url,width:p.width,height:p.height};
 }
 return v;
}
const dateText=s=>new Intl.DateTimeFormat('en-GB',{dateStyle:'long',timeZone:'UTC'}).format(new Date(s+'T12:00:00Z'));
const timeText=s=>s?new Intl.DateTimeFormat('en-IN',{hour:'numeric',minute:'2-digit',hour12:true,timeZone:'UTC'}).format(new Date('2000-01-01T'+s+':00Z')):'';
function graphemes(s){return typeof Intl.Segmenter==='function'?[...new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(s)].map(a=>a.segment):Array.from(s);}
function wrap(s,width,measure){
 let rows=[],current='';
 for(const word of s.split(/\s+/u)){
  const joined=current?current+' '+word:word;
  if(measure(joined)<=width){current=joined;continue;}
  if(current){rows.push(current);current='';}
  if(measure(word)<=width){current=word;continue;}
  for(const ch of graphemes(word)){if(current&&measure(current+ch)>width){rows.push(current);current='';}current+=ch;}
 }
 if(current)rows.push(current);return rows;
}
let ctx;
export function makeMeasure(){
 ctx??=document.createElement('canvas').getContext('2d');
 const metrics=(s,size,family,weight)=>{ctx.font=`${weight} ${size}px ${family}`;return ctx.measureText(s);};
 const measure=(s,size,family,weight)=>metrics(s,size,family,weight).width;
 measure.metrics=metrics;return measure;
}
function fitted(text,x,y,w,{size,min,rows=1,slot=Infinity,family=families.display,weight=400,color,spacing=0,anchor='middle',top=-Infinity,bottom=Infinity},measure,field,errors){
 if(!text)return '';
 let chosen=null;
 for(let n=size;n>=min;n-=1){
  const width=s=>measure(s,n,family,weight)+Math.max(0,graphemes(s).length-1)*spacing;
  const lines=wrap(text,w,width),height=lines.length*n*1.02;
  const firstBaseline=y-(lines.length-1)*n*.51;
  const within=lines.every((line,i)=>{const box=measure.metrics?.(line,n,family,weight);const baseline=firstBaseline+i*n*1.02;return baseline-Math.max(box?.actualBoundingBoxAscent??n*.86,box?.fontBoundingBoxAscent??0)>=top&&baseline+Math.max(box?.actualBoundingBoxDescent??n*.23,box?.fontBoundingBoxDescent??0)<=bottom;});
  if(lines.length<=rows&&height<=slot&&within&&lines.every(s=>width(s)<=w+.1)){chosen={lines,n};break;}
 }
 if(!chosen){errors.push(field+' is too long for this layout. Shorten it or choose another design.');return '';}
 const {lines,n}=chosen;
 return `<text x="${x}" y="${y-(lines.length-1)*n*.51}" text-anchor="${anchor}" fill="${color}" font-family="${family}" font-size="${n}" font-weight="${weight}" letter-spacing="${spacing}" data-card-field="${field}">${lines.map((v,i)=>`<tspan x="${x}" dy="${i?n*1.02:0}">${esc(v)}</tspan>`).join('')}</text>`;
}
export function printGeometry(bleed=0){
 if(typeof bleed!=='number'||!Number.isFinite(bleed)||bleed<0||bleed>5)throw Error('Enter outer bleed between 0 and 5 mm; use the printer’s required spec.');
 const b=bleed/25.4*100,mmWidth=127+2*bleed,mmHeight=177.8+2*bleed,toPt=x=>Math.round(x/25.4*72*1000)/1000;
 return {bleed,b,mmWidth,mmHeight,pixelWidth:Math.ceil(mmWidth/25.4*300-1e-7),pixelHeight:Math.ceil(mmHeight/25.4*300-1e-7),media:[0,0,toPt(mmWidth),toPt(mmHeight)],trim:[toPt(bleed),toPt(bleed),toPt(127+bleed),toPt(177.8+bleed)]};
}
const bytes64=buf=>{let s='';const a=new Uint8Array(buf);for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(s);};
const fontFamilies=['ShvDisplay','ShvUI','ShvKannada'];
export async function loadCardFonts(urls){
 if(!Array.isArray(urls)||urls.length!==fontFamilies.length)throw Error('Three local approved font files are required.');
 const styles=[];
 for(let i=0;i<urls.length;i++){
  const url=new URL(urls[i],location.href);
  if(url.origin!==location.origin||!/^https?:$/.test(url.protocol))throw Error('Font must be a local approved asset.');
  const r=await fetch(url.href,{cache:'force-cache',credentials:'same-origin'});if(!r.ok)throw Error('Could not load the card fonts.');
  const b=await r.arrayBuffer();if(b.byteLength<20||b.byteLength>300000||String.fromCharCode(...new Uint8Array(b).slice(0,4))!=='wOF2')throw Error('Invalid approved font file.');
  const src='url(data:font/woff2;base64,'+bytes64(b)+') format("woff2")',weight=i===2?'400':'300 700';
  const face=new FontFace(fontFamilies[i],src,{weight});await face.load();document.fonts.add(face);
  styles.push(`@font-face{font-family:${fontFamilies[i]};src:${src};font-weight:${weight};font-display:block;}`);
 }
 await document.fonts.ready;return styles.join('');
}
function photoMarkup(d,design,errors,warnings,measure){
 const [x,y,w,h]=design.layout.photo;
 if(!d.photo){
  const init=[d.one,d.two].filter(Boolean).map(s=>graphemes(s)[0]||'').join(' · ');
  return `<rect x="${x+3}" y="${y+3}" width="${w-6}" height="${h-6}" rx="${Math.min(25,w/4)}" fill="none" stroke="${design.accent}" stroke-opacity=".75"/>`+fitted(init,x+w/2,y+h/2+7,w-15,{size:28,min:13,rows:1,family:families.display,color:design.accent,top:y+6,bottom:y+h-6},measure,'Monogram',[]);
 }
 const scale=Math.max(w/d.photo.width,h/d.photo.height)*d.zoom/100,iw=d.photo.width*scale,ih=d.photo.height*scale;
 const ix=x+(w-iw)*d.focusX/100,iy=y+(h-ih)*d.focusY/100;
 const ppi=Math.floor(100/scale+1e-8);if(ppi<300)warnings.push('Portrait approximately '+ppi+' effective PPI at print size. Replace it or use less zoom for physical printing.');
 return `<defs><clipPath id="portrait-clip"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${Math.min(18,w/4)}"/></clipPath></defs><image href="${d.photo.url}" x="${ix}" y="${iy}" width="${iw}" height="${ih}" clip-path="url(#portrait-clip)"/><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${Math.min(18,w/4)}" fill="none" stroke="${design.accent}" stroke-width="1.6"/>`;
}
// Single SVG source for editable live DOM preview, sharing art and proof raster.
// Font CSS is generated only by loadCardFonts; caller keeps it in memory.
export function renderCard({designId,draft,bleed=0,fontCss='',measure=makeMeasure()}){
 const design=designById(designId);if(!design)throw Error('Unknown stationery edition.');
 const d=cleanDraft(draft),g=printGeometry(bleed),l=design.layout,errors=[],warnings=[];
 const anchor=l.anchor||'middle';
 const title=fitted(d.title,l.x,l.titleY,l.w,{size:18,min:13,rows:2,slot:29,family:families.ui,weight:500,color:design.accent,spacing:.8,anchor,bottom:l.photo[1]-6},measure,'Event title',errors);
 const photo=photoMarkup(d,design,errors,warnings,measure);
 const afterPhoto=l.photo[1]+l.photo[3]+7;
 const name=(s,y,field,x=l.x,width=l.nameWidth||l.w,align=anchor,size=52,top=afterPhoto,bottom=l.ampY-28)=>fitted(s,x,y,width,{size,min:20,rows:2,slot:55,family:families[design.font],weight:500,color:design.ink,anchor:align,top,bottom},measure,field,errors);
 const amp=(x,y,align='middle')=>`<text x="${x}" y="${y}" text-anchor="${align}" fill="${design.accent}" font-family="${families.display}" font-size="28" data-card-field="Separator">&amp;</text>`;
 let names;
 if(!d.two)names=name(d.one,(l.namesY+l.secondY)/2,'First name',l.x,l.nameWidth||l.w,anchor,52,afterPhoto,l.dateY-26);
 else if(l.namesStyle==='duet')names=name(d.one,356,'First name',137,156,'middle',46,afterPhoto,l.dateY-26)+amp(250,356)+name(d.two,356,'Second name',363,156,'middle',46,afterPhoto,l.dateY-26);
 else if(l.namesStyle==='paired')names=name(d.one+' & '+d.two,355,'Names',250,l.w,'middle',50,afterPhoto,l.dateY-26);
 else if(l.namesStyle==='staggered')names=name(d.one,l.namesY,'First name',62,348,'start')+amp(250,l.ampY)+name(d.two,l.secondY,'Second name',438,348,'end',52,l.ampY+10,l.dateY-28);
 else names=name(d.one,l.namesY,'First name')+amp(l.x,l.ampY,anchor)+name(d.two,l.secondY,'Second name',l.x,l.nameWidth||l.w,anchor,52,l.ampY+10,l.dateY-28);
 const when=[dateText(d.date),timeText(d.time)].filter(Boolean).join(' · ');
 const date=fitted(when,l.x,l.dateY,l.w,{size:23,min:16,rows:1,family:families.ui,color:design.ink,anchor},measure,'Date and time',errors);
 const venue=fitted(d.venue,l.x,l.venueY,l.w,{size:17,min:13,rows:2,slot:34,family:families.ui,color:design.ink,anchor},measure,'Venue',errors);
 const note=fitted(d.note,l.x,l.noteY,l.w,{size:17,min:13,rows:2,slot:34,family:families.display,color:design.accent,anchor},measure,'Note',errors);
 const b=g.b,view=[-b,-b,500+2*b,700+2*b].map(n=>n.toFixed(6)).join(' ');
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${g.pixelWidth}" height="${g.pixelHeight}" viewBox="${view}" preserveAspectRatio="none" role="img" aria-label="${esc(design.name+' invitation for '+d.one+(d.two?' and '+d.two:''))}"><title>${esc(design.name+' · '+d.title)}</title>${fontCss?'<defs><style>'+fontCss+'</style></defs>':''}<rect x="${-b}" y="${-b}" width="${500+2*b}" height="${700+2*b}" fill="${design.bg}"/>${design.art()}${title}${photo}${names}${date}${venue}${note}</svg>`;
 return {svg,errors,warnings,geometry:g,draft:d};
}
export async function preparePortrait(file){
 if(!(file instanceof Blob)||!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size<1||file.size>20*1024*1024)throw Error('Choose a valid JPEG, PNG or WebP up to 20 MiB.');
 const sig=new Uint8Array(await file.slice(0,16).arrayBuffer()),ascii=(a,b)=>String.fromCharCode(...sig.slice(a,b));
 const matches=file.type==='image/png'?sig.length>=8&&[137,80,78,71,13,10,26,10].every((n,i)=>sig[i]===n):file.type==='image/jpeg'?sig[0]===255&&sig[1]===216&&sig[2]===255:ascii(0,4)==='RIFF'&&ascii(8,12)==='WEBP';
 if(!matches)throw Error('File content does not match the selected image format.');
 const url=URL.createObjectURL(file),img=new Image();
 try{img.src=url;await img.decode();const w=img.naturalWidth,h=img.naturalHeight;if(!w||!h||w*h>60_000_000)throw Error('Image too large to prepare safely.');
   const s=Math.min(1,2400/Math.max(w,h));const c=document.createElement('canvas');c.width=Math.max(1,Math.round(w*s));c.height=Math.max(1,Math.round(h*s));
   const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(img,0,0,c.width,c.height);
   const data=c.toDataURL('image/jpeg',.92);if(!/^data:image\/jpeg;base64,/.test(data)||data.length>5_000_000)throw Error('Photo preparation exceeded the device limit.');
   return {url:data,width:c.width,height:c.height};
 }finally{URL.revokeObjectURL(url);}
}

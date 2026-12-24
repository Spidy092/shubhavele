import {renderCard} from './renderer.mjs';
const enc=new TextEncoder();
// A self-contained lab-review RGB proof, NOT PDF/X or ICC-certified; exact
// trim, media and bleed boxes. No dependency on a remote conversion service.
export function pdfProof(jpeg,geometry){
 const {media,trim,pixelWidth:w,pixelHeight:h}=geometry;
 if(!(jpeg instanceof Uint8Array)||jpeg.length<4||jpeg[0]!==255||jpeg[1]!==216||jpeg.at(-2)!==255||jpeg.at(-1)!==217||w<1||h<1||w*h>5_000_000||media.length!==4||trim.length!==4||
   ![...media,...trim].every(Number.isFinite)||media[0]!==0||media[1]!==0||trim[0]<0||trim[1]<0||trim[2]>media[2]||trim[3]>media[3]||trim[2]<=trim[0]||trim[3]<=trim[1])throw Error('Invalid proof raster or geometry.');
 const chunks=[],offsets=[0];let length=0;
 const put=x=>{const a=typeof x==='string'?enc.encode(x):x;chunks.push(a);length+=a.byteLength;};
 const object=(n,body)=>{offsets[n]=length;put(n+' 0 obj\n');body();put('\nendobj\n');};
 put('%PDF-1.4\n%');put(Uint8Array.of(226,227,207,211,10));
 object(1,()=>put('<< /Type /Catalog /Pages 2 0 R >>'));
 object(2,()=>put('<< /Type /Pages /Count 1 /Kids [3 0 R] >>'));
 object(3,()=>put('<< /Type /Page /Parent 2 0 R /MediaBox ['+media.join(' ')+'] /TrimBox ['+trim.join(' ')+'] /BleedBox ['+media.join(' ')+'] /Resources << /XObject << /Art 4 0 R >> >> /Contents 5 0 R >>'));
 object(4,()=>{put('<< /Type /XObject /Subtype /Image /Width '+w+' /Height '+h+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+jpeg.length+' >>\nstream\n');put(jpeg);put('\nendstream');});
 const ops='q '+media[2]+' 0 0 '+media[3]+' 0 0 cm /Art Do Q';
 object(5,()=>put('<< /Length '+enc.encode(ops).length+' >>\nstream\n'+ops+'\nendstream'));
 object(6,()=>put('<< /Title (Shubhavele printable invitation draft proof) /Subject (Browser RGB candidate. No embedded lab ICC or physical print approval.) >>'));
 const start=length;put('xref\n0 7\n0000000000 65535 f \n');for(let i=1;i<=6;i++)put(String(offsets[i]).padStart(10,'0')+' 00000 n \n');
 put('trailer\n<< /Size 7 /Root 1 0 R /Info 6 0 R >>\nstartxref\n'+start+'\n%%EOF\n');
 return new Blob(chunks,{type:'application/pdf'});
}
async function raster(svg,geom,type){
 const url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml;charset=utf-8'})),img=new Image();
 try{
  img.src=url;await img.decode();const c=document.createElement('canvas');c.width=geom.pixelWidth;c.height=geom.pixelHeight;
  if(c.width*c.height>5_000_000)throw Error('Proof size exceeds the local export limit.');
  const g=c.getContext('2d',{colorSpace:'srgb',alpha:false});if(!g)throw Error('Image encoder unavailable.');
  g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(img,0,0,c.width,c.height);
  return await new Promise((resolve,reject)=>c.toBlob(value=>value?.type===type?resolve(value):reject(Error('Requested proof format could not be encoded.')),type,.97));
 }finally{URL.revokeObjectURL(url);}
}
const digest=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await b.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join('');
export async function exportCard({designId,draft,type,bleed=0,fontCss,measure}){
 if(!['pdf','png','jpg'].includes(type)||typeof fontCss!=='string'||!fontCss.includes('@font-face'))throw Error('Select a supported proof format and load the approved local fonts.');
 // Sharing copies are trim-only; optional calibrated outer bleed belongs to PDF proof.
 const card=renderCard({designId,draft,bleed:type==='pdf'?bleed:0,fontCss,measure});
 if(card.errors.length)throw Error(card.errors.join(' '));
 if(card.draft.photo){const original=new Image();original.src=card.draft.photo.url;await original.decode();if(original.naturalWidth!==card.draft.photo.width||original.naturalHeight!==card.draft.photo.height)throw Error('Prepared portrait does not match its declared dimensions. Choose it again.');}
 const image=await raster(card.svg,card.geometry,type==='png'?'image/png':'image/jpeg');
 const blob=type==='pdf'?pdfProof(new Uint8Array(await image.arrayBuffer()),card.geometry):image;
 return {blob,sha256:await digest(blob),geometry:card.geometry,warnings:card.warnings};
}

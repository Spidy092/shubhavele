/* The three pieces are drawn separately, not recolorings of one layout. */
export const modes = {
  invitation:{title:'Wedding invitation',edition:'01',name:'Lantern Courtyard',line:'An evening invitation under a canopy of light.',label:'Wedding invitation',action:'Light the courtyard',bg:'#132e2a',accent:'#ffe1a6'},
  date:{title:'Save the date',edition:'02',name:'Blue Post',line:'A date carried in a blue airmail letter.',label:'Save the date',action:'Unfold the letter',bg:'#efe6ca',accent:'#173d68'},
  card:{title:'Printed card',edition:'03',name:'Jasmine Imprint',line:'A cut-paper botanical on warm stationery.',label:'Together with our families',action:'Open the card',bg:'#fee9d6',accent:'#522731'}
};
export const esc = s => String(s??'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));
const trim=(v,max)=>Array.from(String(v??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'')).slice(0,max).join('');
export function safePhoto(v){return typeof v==='string'&&v.length<=2100000&&/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/i.test(v)?v:''}
export function makeDraft(project={},key='invitation') {
 if(!Object.hasOwn(modes,key))key='invitation';
 return {mode:key,one:trim(project.partnerOne,64),two:trim(project.partnerTwo,64),date:trim(project.date,10),venue:trim(project.venue,110),time:'',message:'',photo:'',motion:key!=='card',events:[]};
}
export function sanitize(raw={},project={},key='invitation'){
 raw=raw&&typeof raw==='object'?raw:{};
 const d=makeDraft(project,key);
 for(const [f,n] of Object.entries({one:64,two:64,date:10,venue:110,time:5,message:240}))d[f]=trim(raw[f]??d[f],n);
 if(d.date&&!/^\d{4}-\d{2}-\d{2}$/.test(d.date))d.date='';
 if(d.time&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(d.time))d.time='';
 d.photo=safePhoto(raw.photo);d.motion=d.mode!=='card'&&raw.motion!==false;
 d.events=Array.isArray(raw.events)?raw.events.slice(0,60).map(e=>({title:trim(e?.title,75),when:trim(e?.when,80),where:trim(e?.where,100)})):[];
 return d;
}
export function dateTitle(s){
 if(!s)return '';
 const date=new Date(s+'T12:00:00Z');if(isNaN(+date)||date.toISOString().slice(0,10)!==s)return '';
 return date.toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
}
const label=(v,x,y,size,fill,anchor='middle',space=0,extra='')=>'<text x="'+x+'" y="'+y+'" font-size="'+size+'" fill="'+fill+'" text-anchor="'+anchor+'" letter-spacing="'+space+'" '+extra+'>'+esc(v)+'</text>';
// Fit to width using measured glyph advances (when in a browser), not a character count.
let mc;
function fit(v,lim,base,fam='Georgia,serif'){if(!v)return base; if(typeof document==='undefined')return Math.min(base,lim/Math.max(1,[...v].length*.6));mc??=document.createElement('canvas').getContext('2d');mc.font=base+'px '+fam;const w=mc.measureText(v).width;return Math.min(base,lim*base/Math.max(1,w))}
const line=(v,x,y,limit,base,c,a='middle',fam='Georgia,serif')=>label(v,x,y,fit(v,limit,base,fam).toFixed(2),c,a,0,'font-family="'+fam+'"');
function wrap(v,limit,base,maxLines=9){
 const result=[];let rest='';const fam='Arial,sans-serif';
 for(const w of v.trim().split(/\s+/u)){
  let test=rest?rest+' '+w:w;
  if(rest&&fit(test,limit,base,fam)<base-.01){result.push(rest);rest=w}else rest=test;
 }
 if(rest)result.push(rest);return result.slice(0,maxLines);
}
const embedded=(p,x,y,w,h,key)=>p?'<defs><clipPath id="'+key+'"><rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="1"/></clipPath></defs><image x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" preserveAspectRatio="xMidYMid slice" clip-path="url(#'+key+')" href="'+p+'" xlink:href="'+p+'"/>':'';
const box=(x,y,w,h,c,o=1)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+c+'" opacity="'+o+'"/>';
const sprig=(x,y,scale,rot,c,l)=>'<g transform="translate('+x+' '+y+') rotate('+rot+') scale('+scale+')" fill="'+c+'"><path d="M0 0Q12 -44 1 -85" fill="none" stroke="'+c+'" stroke-width="2"/><path d="M3 -12Q-16 -13 -18 -31Q0 -28 3 -12ZM7 -25Q27 -27 28 -47Q10 -43 7 -25ZM7 -43Q-10 -47 -12 -65Q4 -59 7 -43ZM5 -58Q22 -64 22 -79Q8 -75 5 -58Z"/><g fill="'+l+'"><ellipse cx="1" cy="-86" rx="5" ry="13" transform="rotate(-8 1 -86)"/><ellipse cx="-4" cy="-82" rx="5" ry="10" transform="rotate(-35 -4 -82)"/><ellipse cx="7" cy="-83" rx="5" ry="10" transform="rotate(30 7 -83)"/></g></g>';
function courtyard(d) {
 const paper='#f9e8c5',c='#eebf72'; let a='<defs><linearGradient id="evening" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#071f25"/><stop offset="1" stop-color="#26554a"/></linearGradient><radialGradient id="halo"><stop stop-color="#fac269" stop-opacity=".72"/><stop offset="1" stop-color="#ffc77c" stop-opacity="0"/></radialGradient></defs><rect width="500" height="700" fill="url(#evening)"/>';
 a+='<path d="M0 0H500V240L480 225V150Q431 136 419 91Q330 95 297 60Q257 51 250 29Q226 53 201 60Q170 93 80 91Q64 137 20 150V225L0 240Z" fill="#092426"/><path d="M12 181Q61 164 84 111Q175 112 208 78Q242 68 250 49Q265 70 291 78Q331 111 415 111Q437 162 488 181" fill="none" stroke="#d1a960" stroke-width="1.7"/>';
 for(const [i,[x,length,r]] of [[57,175,10],[107,135,7],[351,123,6],[424,173,10],[454,202,6]].entries()){
  a+='<g class="lantern lantern-'+i+'"><path d="M'+x+' 0V'+length+'" stroke="#af976c"/><ellipse cx="'+x+'" cy="'+(length+9)+'" rx="'+r*3.4+'" ry="'+r*3.8+'" fill="url(#halo)"/><path d="M'+(x-r)+' '+length+'q'+r+' -5 '+2*r+' 0l-3 '+r+'q-'+(r-3)+' 7 -'+(2*r-6)+' 0Z" fill="'+c+'"/><ellipse cx="'+x+'" cy="'+length+'" rx="'+(r*.55)+'" ry="'+(r*.68)+'" fill="#ffeab3"/></g>';
 }
 a+=label('T H E   W E D D I N G   O F',250,224,12,c);
 if(d.photo){a+=embedded(d.photo,202,249,96,100,'lanternPortrait')}
 else{a+='<path d="M250 276v36m-18-18h36m-30-12l24 24m-24 0l24-24" stroke="#c69d60"/><circle cx="250" cy="294" r="9" stroke="#c69d60" fill="none"/>'}
 a+=line(d.one,250,d.two?406:458,410,60,paper)+(d.one&&d.two?label('&',250,447,27,c):'')+line(d.two,250,513,410,60,paper);
 a+='<path d="M118 550H221m58 0h103" stroke="#a38c65"/><path d="M250 544l6 6-6 6-6-6z" fill="'+c+'"/>';
 a+=line(dateTitle(d.date),250,591,412,25,paper)+line([d.time,d.venue].filter(Boolean).join(' · '),250,624,404,15,paper,'middle','Arial,sans-serif');
 a+='<path d="M0 660q48 0 75 40H0zm500 0q-48 0-75 40h75z" fill="#0c2d2e"/>'+sprig(10,692,.94,43,'#628572','#e0b875')+sprig(494,701,1.15,-39,'#597a68','#e0b875');return a;
}
function bluepost(d) {
 const ink='#193b64',red='#ad4c35';let a=box(0,0,500,700,'#f3ecd9');
 for(let x=-9;x<540;x+=41){a+='<path d="M'+x+' 0h16l-10 13h-16z" fill="'+ink+'"/><path d="M'+(x+20)+' 0h16l-10 13h-16z" fill="'+red+'"/>'}
 a+=label('PAR AVION   /   AIR LETTER',32,56,11,ink,'start',1.7);
 a+='<path d="M34 77H466" stroke="'+ink+'"/><rect x="381" y="92" width="84" height="104" rx="1" fill="none" stroke="'+ink+'" stroke-dasharray="3 3"/><rect x="389" y="100" width="68" height="88" fill="#c2d6d9"/>';
 if(d.photo)a+=embedded(d.photo,390,101,66,86,'bluePhoto');
 else a+='<g fill="none" stroke="'+ink+'" stroke-width="1.9"><circle cx="425" cy="130" r="11"/><path d="M390 169l19-22 9 10 11-15 27 33m-66 2l21-17 8 6 12-11 25 23"/></g>';
 a+=label('SAVE',30,207,88,ink,'start',-5,'font-family="Georgia,serif"')+label('the date',37,265,59,red,'start',-2,'font-style="italic" font-family="Georgia,serif"');
 a+='<path d="M-10 363C67 385 109 318 198 323S317 361 418 281" fill="none" stroke="'+ink+'" stroke-dasharray="4 5" opacity=".5"/><g class="courier" fill="'+ink+'"><path d="M323 317q20-12 34-30-2 13-8 21 18-10 32-11-11 11-28 17-11 9-23 7l-10 4 7-6-7-1z"/></g><path d="M34 389H468m-434 156h434" stroke="'+ink+'" stroke-dasharray="2 3"/>';
 a+=label('ADDRESSED TO OUR FAVOURITE PEOPLE',37,416,10,ink,'start',1.6)+line(d.one,37,467,429,44,ink,'start')+line((d.one&&d.two?'& ':'')+d.two,37,516,428,42,ink,'start');
 a+=line(dateTitle(d.date),37,598,425,33,ink,'start')+line([d.time,d.venue].filter(Boolean).join(' · '),37,636,425,16,ink,'start','Arial,sans-serif')+label('PERSONAL CORRESPONDENCE    /    BLUE POST',37,676,9,ink,'start',1.4);return a;
}
function jasmine(d){
 let a=box(0,0,500,700,'#faebdb');const red='#873e43',ink='#3a312a',leaf='#38584c',cream='#fff4d9';
 a+='<path d="M0 0H500V67Q356 102 287 58T0 103Z" fill="#e8b39c"/><path d="M0 70Q128 23 258 61t242-12v-8Q355 83 256 48T0 58Z" fill="'+red+'"/>';
 a+='<path d="M0 575Q124 547 250 634T500 617V700H0Z" fill="#e6b8a9"/>'+sprig(52,265,1.8,-5,leaf,cream)+sprig(55,162,.86,53,leaf,cream)+sprig(452,670,2.0,-27,leaf,cream)+sprig(420,647,1.2,31,leaf,cream);
 a+=label('W E D D I N G   C A R D',248,124,11,red);
 if(d.photo){a+=embedded(d.photo,175,153,150,119,'jasminePhoto')}
 else{a+='<ellipse cx="250" cy="208" rx="57" ry="61" stroke="'+red+'" fill="none"/><ellipse cx="250" cy="208" rx="49" ry="54" stroke="'+red+'" fill="none" stroke-width=".6"/>'+sprig(239,240,.72,20,leaf,'#d39276')}
 a+=label('Together with our families',250,306,16,red, 'middle',.2,'font-style="italic" font-family="Georgia,serif"')+line(d.one,250,d.two?367:415,399,53,ink)+(d.one&&d.two?label('&',250,406,25,red):'')+line(d.two,250,467,399,53,ink);
 a+='<path d="M162 498h70m36 0h70" stroke="'+red+'"/><circle cx="250" cy="498" r="3" fill="'+red+'"/>';
 a+=line(dateTitle(d.date),250,541,380,28,ink)+line([d.time,d.venue].filter(Boolean).join(' · '),250,572,375,15,ink,'middle','Arial,sans-serif');return a;
}
export function artwork(d){
 const body=({invitation:courtyard,date:bluepost,card:jasmine})[d.mode](d);
 return '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" role="img" aria-label="'+esc(modes[d.mode].title+': '+[d.one,d.two].filter(Boolean).join(' and '))+'" width="500" height="700" viewBox="0 0 500 700" font-family="Arial,sans-serif">'+body+'</svg>';
}
export function missing(d){return !d.one.trim()?'Enter a first name before exporting.':!dateTitle(d.date)?'Choose a valid date before exporting.':''}
export function noteLines(d){return wrap(d.message,420,18)}

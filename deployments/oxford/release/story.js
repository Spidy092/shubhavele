const $=s=>document.querySelector(s),m=$('main'),d=$('dialog'),names=['Annual Day','A little note','The classroom','Catch the stars','Talent rehearsal','Our scrapbook','Behind the curtain','Invitation','Programme highlights','Your souvenir','Oxford × Shubhavele'],bg=['school','desk','scene0','scene1','scene2','desk','scene3','scene3','scene3','desk','school']
let audio,on=false,current=0,page=0,timer,art='',found=new Set,seq=[]
const reduced=matchMedia('(prefers-reduced-motion:reduce)').matches
function tone(freq=660,delay=0,len=.8){
 if(!on)return

 let o=audio.createOscillator(),g=audio.createGain(),t=audio.currentTime+delay
 o.frequency.value=freq;o.connect(g);g.connect(output);g.gain.setValueAtTime(.001,t);g.gain.exponentialRampToValueAtTime(.13,t+.012);g.gain.exponentialRampToValueAtTime(.001,t+len);o.start(t);o.stop(t+len)
}
function tune(a){a.forEach((f,i)=>tone(f,i*.18))}
function volume(){if(current===4&&$('#music'))$('#music').textContent=on?'Tap the keys to play.':'Turn sound on to hear the keys.';sound.innerHTML='<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M3 9H7L13 4V20L7 15H3Z"/><path d="'+(on?'M16 8Q20 12 16 16M19 5Q25 12 19 19':'M16 9l6 6m0-6-6 6')+'"/></svg><span>Sound '+(on?'on':'off')+'</span>';sound.setAttribute('aria-pressed',on)}
let output,beatTimer,beat=0,nextBeat,started=false
const melody=[76,79,81,0,79,76,74,0,72,76,79,0,76,74,72,0,69,72,76,79,81,0,79,76,74,71,67,0,69,71,74,0,76,79,84,0,83,81,79,0,81,79,76,0,74,72,69,0,71,74,79,0,76,74,71,0,72,0,76,0,72,0,0,0]
function pluck(n,t,level){
 const o=audio.createOscillator(),g=audio.createGain()
 o.frequency.value=440*2**((n-69)/12)
 o.connect(g);g.connect(output)
 g.gain.setValueAtTime(.0001,t)
 g.gain.exponentialRampToValueAtTime(level,t+.035)
 g.gain.exponentialRampToValueAtTime(.0001,t+1.85)
 o.start(t);o.stop(t+1.9)
}
function scoreMusic(){
 if(nextBeat<audio.currentTime)nextBeat=audio.currentTime+.03
 while(nextBeat<audio.currentTime+.25){
 const root=[48,45,41,43,48,41,43,48][Math.floor(beat/8)]
 if(beat%2===0)pluck(root+[0,7,12,7][beat%8/2],nextBeat,.045)
 if(melody[beat])pluck(melody[beat],nextBeat,.035)
 beat=(beat+1)%melody.length;nextBeat+=.365
 }
}
function enableMusic(enabled){
 clearInterval(beatTimer)
 if(output){output.disconnect();output=null}
 on=false
 if(enabled){
 try{
 audio??=new (window.AudioContext||window.webkitAudioContext)()
 audio.resume().catch(()=>{if(audio.state!=='running')enableMusic(false)})
 output=audio.createGain();output.connect(audio.destination)
 on=true;nextBeat=audio.currentTime+.45;beatTimer=setInterval(scoreMusic,120)
 }catch{on=false}
 }
 volume()
}
sound.onclick=()=>{started=true;enableMusic(!on)};volume()
document.addEventListener('visibilitychange',()=>{if(audio){if(document.hidden)audio.suspend();else if(on)audio.resume().catch(()=>enableMusic(false))}})
function directInvite(){
 if(m.classList.contains('automatic')||m.classList.contains('opened')){d.close();return}
 go(6,true)
}
home.onclick=()=>go(0);skip.onclick=directInvite;menu.onclick=()=>d.showModal();closeBtn.onclick=()=>d.close()
$('nav').innerHTML=names.map((n,i)=>'<button data-go="'+i+'"'+(i===7?' data-direct-invite="1"':'')+'>'+n+'</button>').join('')
const next=(s,i=current+1)=>'<button class="gold" data-go="'+i+'">'+s+'</button>'
function party(){if(reduced)return;for(let i=0;i<55;i++){let c=document.createElement('i');c.className='conf';c.style.cssText='width:8px;height:16px;left:'+Math.random()*99+'%;background:'+['#ffb822','#ff695c','#55c4be','#fff5a5'][i%4]+';animation-delay:'+Math.random()+'s';m.append(c);setTimeout(()=>c.remove(),3500)}}
function fly(b){tone(980);if(!reduced)b.animate([{transform:'translate(0)'},{transform:'translate(35vw,-16vh) rotate(12deg)'},{transform:'translate(110vw,-22vh)'}],{duration:1400,easing:'ease-in'})}
function ring(){if(!started){started=true;if(!on)enableMusic(true)}$('.intro [data-act=ring]').disabled=true;tune([988,1480,988]);if(!reduced)$('.intro svg').animate([{rotate:'-30deg'},{rotate:'30deg'},{rotate:'0deg'}],{duration:300,iterations:2});fly($('.flight'));clearTimeout(timer);timer=setTimeout(()=>go(1),reduced?0:920)}
function go(i,automatic=false){
 if(m.contains(skip))menu.before(skip)
 if(i!==0)document.body.classList.remove('waiting')
 document.body.dataset.scene=i
 m.removeAttribute('aria-label')
 if(i!==current)m.focus({preventScroll:true})

clearTimeout(timer);d.close();current=i;scrollTo(0,0);m.className=i?'':'hero';m.style.setProperty('--bg','url('+bg[i]+'.webp)')
let content='',style=''
switch(i){
case 0:m.innerHTML=`<div class=title><svg class=ribbon viewBox="0 0 320 68"><path fill="#bc3428" d="M0 16L60 21V60L2 68L16 39ZM320 16L260 21V60L318 68L304 39Z"/><path fill="#752321" d="M32 53L60 60V42H32M288 53L260 60V42H288"/><path fill="#de4835" d="M32 9Q160 -8 288 9V53Q160 36 32 53Z"/><path id=curve d="M34 39Q160 22 286 39" fill="none"/><text font-family="Body" font-size="18" letter-spacing="2" fill="#fff7db"><textPath href="#curve" startOffset="50%" text-anchor="middle">36TH ANNUAL DAY</textPath></text></svg><h1>Crescendo 2027</h1><p class=hand>Celebrating Every Beat of Brilliance</p><div class="date">Sunday, 3 January 2027 &nbsp; · &nbsp; 3:30 pm</div></div>
<button aria-label="Launch the paper plane" class=flight data-act="fly"><svg viewBox="0 0 300 160"><path fill=none stroke="#34536b" stroke-width="2.5" stroke-dasharray="7 7" d="M0 142C113 166 161 24 100 66S165 160 215 68"/><path fill="#fdfbf0" stroke="#203953" stroke-width="3" stroke-linejoin="round" d="M178 41L290 6L236 99L216 64L196 85L198 55Z"/><path fill="#97bacd" stroke="#203953" stroke-width="2" d="M198 55L290 6L216 64L196 85Z"/></svg></button>
<div class=intro><button class=gold data-act="ring"><svg width="26" height="27" viewBox="0 0 26 28" stroke="currentColor" stroke-width="2.1" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19Q6 16 6 10A7 7 0 0 1 20 10Q20 16 23 19V21H3V19ZM10 24Q13 28 16 24M13 1V3"/></svg>Ring the bell</button></div>`;$('.intro').prepend(skip);return
case 1:content=`<div class=label>Dear families,</div><h2>We saved you a seat.</h2><p>We’ve been keeping a secret between the pages of our notebooks. Follow our paper plane to see what we’ve been practising.</p>`+next('Open the classroom');break
case 2:style='board';content=`<h2 style="font-family:Pen">Leave us a chalk doodle</h2><p>Draw a little good-luck wish for the stage.</p><canvas id=chalk width=960 height=390 aria-label="Drawing board"></canvas><div class=row>${['White','Gold','Pink','Eraser','Clear'].map((v,k)=>'<button data-ink="'+k+'">'+v+'</button>').join('')}</div>`+next('Go to the playground');break
case 3:m.innerHTML=`<div class=sky><h2>Catch the stars</h2><p id=score aria-live=polite></p><div class=field></div>${next('Visit rehearsal')}</div>`;stars();return
case 4:content=`<h2>Our first melody</h2><p>We start with three notes. Try playing Do, Mi, Sol.</p><div class=keys>${['Do','Re','Mi','Fa','Sol','La','Ti'].map((k,j)=>'<button style="background:hsl('+j*40+' 84% 77%)" data-note="'+j+'">'+k+'</button>').join('')}</div><p id=music aria-live=polite>${on?'Tap the keys to play.':'Turn sound on to hear the keys.'}</p>`+next('Open our scrapbook');break
case 5:content=`<h2>Our school year</h2><div id=album></div><div class=row><button data-flip="-1">Previous</button><button data-flip="1">Next page</button></div>`+next('Go backstage');break
case 6:
 if(automatic){
  m.classList.add('automatic');m.setAttribute('aria-label','Opening the invitation')
  m.innerHTML='<div class="drape" aria-hidden="true"></div><div class="drape right" aria-hidden="true"></div><section class="show"><button class="gold" data-act="reveal">Open the curtains</button></section>'
  timer=setTimeout(reveal,2500)
  return
 }
 m.innerHTML=`<div class=drape></div><div class="drape right"></div><section class=show><h2>It’s almost time.</h2><p>Our families are here. The lights are on.<br>Pull the curtains apart for our big moment.</p><button class=gold data-act="reveal">Open the curtains</button></section>`;document.querySelectorAll('.drape').forEach(b=>{b.onpointerdown=e=>{b.setPointerCapture(e.pointerId);let x=e.clientX;b.onpointermove=v=>{if(Math.abs(v.clientX-x)>42)reveal()}};b.onlostpointercapture=()=>b.onpointermove=null});return
case 7:style='ticket';content=`<img class=seal src="crest.jpeg" alt="Oxford Education Society"><small>Oxford Group of Educational Institutions</small><h3>Oxford School &amp; College</h3><p>Oxford family solicits your gracious presence on the occasion of the</p><div class=label>36th Annual Day Celebration</div><h2>Crescendo 2027</h2><p>Celebrating Every Beat of Brilliance</p><strong>Sunday, 3 January 2027 · 3:30 pm</strong><br>School campus · Srinivasapura, Kogilu Road, Yelahanka<div class=row><a href="https://www.google.com/maps/search/?api=1&query=Oxford+School+and+College+Srinivasapura+Kogilu+Road+Yelahanka" target="_blank" rel="noopener">Find on Maps</a></div><details><summary>Chief guest and guests of honour</summary><p>Chief guest<br><b>Smt. V.T. Rajyashree</b><br>Deputy Secretary, Department of Higher Education (Universities)</p><h3>Guests of honour</h3>
<p>Smt. Shaila. R.N<br>Block Education Officer</p><p>Mr. Markandaiah<br>Former President CMC</p><p>Mr. K.N. Nagendra Kumar<br>General Secretary Congress</p><p>Mr. K.N. Rajendra Kumar<br>Esteemed Patron</p><p>Kum. Savitha Karthik<br>National &amp; International Bharatanatyam Artist</p><p>Rev. Abednego John Puneeth<br>Former IT Leader – Asia, Europe &amp; US / Discipleship Evangelist</p><p>Mrs. Blessy R<br>Treasurer, Home of hope</p><p>Lion L. Devraj, mjf<br>Former Regional Chairperson R-VIII</p></details>
<div class=row><a href="tel:9900178560">9900178560</a><a href="invitation.jpeg" target=_blank>Original card</a><button data-act="shareInvite">Share invitation</button></div><div id=notice aria-live=polite></div><div class=ticketActions>${next('View programme',8)}${next('Create a souvenir',9)}</div><small>Management, Staff &amp; Students</small><small>“This is the day that the Lord has made, let us Rejoice &amp; be Glad in it.”</small>`;break
case 8:content=`<div class=label>Crescendo 2027</div><h2>Programme highlights</h2><div class=schedule>${['Welcome Address','Prelude to the Celebration – Inaugural Performance','Felicitation of the Esteemed Dignitaries','Celebrating Excellence & the Pinnacles of Achievement','A Note of Gratitude','A Tapestry of Talent – Cultural Extravaganza','National Anthem'].map(t=>'<div>'+t+'</div>').join('')}</div>${next('Create a souvenir')}<p><button data-go="7">Back to invitation</button></p>`;break
case 9:content=`<h2>Your keepsake</h2><p>Choose a frame and add a name if you like.</p><input placeholder="First name (optional)" aria-label="First name" maxlength=18 id="firstName"><div class=row><button data-frame="#183c58">Navy</button><button data-frame="#236557">Jade</button><button data-frame="#973828">Red</button></div><canvas id=card width=960 height=840></canvas><div class=row><button data-act="saveCard">Save PNG</button><button data-act="shareCard">Share souvenir</button></div><small id=statusMsg aria-live=polite>Made on this device</small><br>`+next('See the credits');break
case 10:content=`<div class=label>Digital invitation by Shubhavele</div><h2><img class=seal src="crest.jpeg" alt="Oxford Education Society"><br>Oxford School &amp; College<br>×<br><img class=creditLogo src=logo-transparent.webp alt="Shubhavele"></h2><p>From that first bell to the final bow, thank you for cheering us on.</p><a class=dark href="https://shubhavele.life/" target=_blank rel=noopener>Create your own invitation</a><p><button data-act="restart">Play again</button></p>`;break
}
m.innerHTML='<section class="sheet '+style+'">'+content+'</section>'
if(i===2)board();if(i===5)flip(0);if(i===9){
 drawCard()
 Promise.allSettled([document.fonts.load('32px Book'),document.fonts.load('56px Pen'),document.fonts.load('34px Body'),$('footer img').decode()]).then(()=>drawCard())
}
}
let color=0
function ink(k,b){if(k===4){chalk.getContext('2d').clearRect(0,0,960,390);art='';return}color=k;document.querySelectorAll('.board .row button').forEach(el=>el.setAttribute('aria-pressed',el===b))}
function board(){
 let c=$('#chalk'),ctx=c.getContext('2d'),down=false
 if(art)ctx.putImageData(art,0,0);ink(color,document.querySelectorAll('.board .row button')[color])
 function paint(e,start=false){const r=c.getBoundingClientRect(),x=(e.clientX-r.left)*960/r.width,y=(e.clientY-r.top)*390/r.height
 ctx.lineCap='round';ctx.lineJoin='round';ctx.lineWidth=color===3?40:6;ctx.strokeStyle=['white','#ffcf36','#ffacbe','black'][color];ctx.globalCompositeOperation=color===3?'destination-out':'source-over'
 if(start){ctx.beginPath();ctx.moveTo(x-.1,y)}ctx.lineTo(x,y);ctx.stroke();ctx.beginPath();ctx.moveTo(x,y)}
 c.onpointerdown=e=>{down=true;c.setPointerCapture(e.pointerId);paint(e,true)};c.onpointermove=e=>{if(down)paint(e)};c.onlostpointercapture=()=>{down=false;art=ctx.getImageData(0,0,960,390)}
}
function stars(){
 let values=['Knowledge','Creativity','Achievement','Friendship','Kindness']
 $('#score').textContent=found.size===5?'All five stars are yours!':found.size+' of 5 · Tap a star to discover its meaning'
 values.forEach((v,j)=>{if(found.has(j))return;let b=document.createElement('button');b.className='star';b.style.cssText='left:'+j*20+'%;top:'+ [22,57,4,66,24][j]+'%;animation-delay:-'+j+'s';b.ariaLabel='Collect star '+(j+1);b.innerHTML='<svg viewBox="0 0 100 100" width="100%"><path d="M50 6L64 34L95 39L72 61L78 93L50 78L22 93L28 61L5 39L36 34Z" fill="#ffcd30" stroke="#fff7d4" stroke-width="6" stroke-linejoin="round"/></svg>';$('.field').append(b);b.onclick=()=>{found.add(j);b.remove();tone(530+j*75);$('#score').textContent=v+' · '+found.size+' of 5'+(found.size===5?' · You found them all!':'');if(found.size===5)party()}})
}
function note(j){let keys=['Do','Re','Mi','Fa','Sol','La','Ti'];tone([262,294,330,349,392,440,494][j]);seq=[...seq.slice(-2),j];let ok=seq.join()==='0,2,4';$('#music').textContent=seq.map(v=>keys[v]).join(' · ')+(ok?' — Bravo!':'');if(ok)party()}
function flip(n){page=(page+n+4)%4;$('#album').innerHTML='<img class=photo alt="Illustrated school memory" src="'+['school','scene0','scene1','scene2'][page]+'.webp"><div class=label>'+['The day we walked in together','The desk where we became friends','One more turn before the bell','Our very first rehearsal'][page]+'</div><small>'+(page+1)+' of 4</small>';tone(420,0,.2)}
function reveal(){if(current!==6||m.classList.contains('opened'))return;clearTimeout(timer);$('.show button').disabled=true;m.classList.add('opened');tune([392,523,659,784]);timer=setTimeout(()=>{go(7);party()},reduced?0:1480)}
let frame='#183c58',pic=new Image();pic.onload=()=>drawCard()
function drawCard(f){if(current!==9)return;if(f)frame=f;document.querySelectorAll('[data-frame]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.frame===frame));if(!pic.src)pic.src='school.webp';let c=$('#card'),x=c.getContext('2d');x.fillStyle=frame;x.fillRect(0,0,960,840);x.fillStyle='#fff6de';x.fillRect(24,24,912,792);if(pic.naturalWidth)x.drawImage(pic,44,44,872,485);x.textAlign='center';x.fillStyle=frame;x.font='80px Book';x.fillText('Crescendo 2027',480,145);x.font='56px Pen';x.fillText(($('input').value.trim()||'I')+' ♥ Oxford',480,624,850);x.font='34px Body';x.fillText('Oxford School & College · 3 January 2027',480,698);const logo=document.querySelector('footer img');x.font='32px Book'
 const credit='Invitation by Shubhavele.life'
 const width=x.measureText(credit).width
 const icon=49,gap=20
 const left=(c.width-icon-gap-width)/2
 if(logo.naturalWidth)x.drawImage(logo,left,727,icon,55)
 x.textAlign='left'
 x.fillText(credit,left+icon+gap,766)}
async function makePNG(){
 const c=$('#card')
 if(!pic.src)pic.src='school.webp'
 await Promise.all([pic.decode(),document.fonts.ready,$('footer img').decode()])
 if(!c?.isConnected)return
 drawCard()
 return new Promise(resolve=>c.toBlob(resolve,'image/png'))
}
function offerPNG(blob){
 const a=document.createElement('a')
 a.download='Oxford-Crescendo-2027.png'
 a.href=URL.createObjectURL(blob)
 a.textContent='Open PNG'
 a.target='_blank'
 $('#statusMsg').replaceChildren(a)
 a.click()
 a.removeAttribute('download')
 setTimeout(()=>{if(!a.isConnected)URL.revokeObjectURL(a.href)},60000)
}
async function exportCard(share){
 const status=$('#statusMsg')
 status.textContent='Preparing your keepsake…'
 try{
 const blob=await makePNG()
 if(!status.isConnected)return
 if(!blob)throw Error('No image')
 if(share){
 const files=[new File([blob],'Oxford-Crescendo-2027.png',{type:'image/png'})]
 try{
 if(navigator.canShare?.({files})){await navigator.share({files});status.textContent='Made on this device';return}
 }catch(e){if(e.name==='AbortError'){status.textContent='Sharing cancelled.';return}}
 }
 if(!status.isConnected)return
 offerPNG(blob)
 status.prepend(share?'Share the PNG from your device. ':'If the download didn’t start, use ')
 }catch{status.textContent='The image could not load. Please try again.'}
}
function saveCard(){return exportCard(false)}
function shareCard(){return exportCard(true)}
function restart(){color=0;frame="#183c58";found.clear();art='';seq=[];page=0;go(0)}
document.addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b)return
 const v=b.dataset
 if('go'in v){if(v.directInvite==='1')directInvite();else go(Number(v.go))}
 else if('flip'in v)flip(Number(v.flip))
 else if('ink'in v)ink(Number(v.ink),b)
 else if('note'in v)note(Number(v.note))
 else if(v.frame)drawCard(v.frame)
 else if(v.act)({ring,reveal,shareInvite,shareCard,saveCard,restart,fly})[v.act](b)
})
m.addEventListener('input',e=>{if(e.target.id==='firstName')drawCard()})
document.body.classList.add('waiting')
$('header').hidden=false
const cover=new Image()
cover.src=matchMedia('(orientation:portrait)').matches?'mobile.webp':'school.webp'
const delay=ms=>new Promise(done=>setTimeout(done,ms))
const ready=Promise.allSettled([cover.decode(),...Array.from(document.querySelectorAll('#opening img'),el=>el.decode()),document.fonts.ready])
Promise.race([Promise.all([ready,delay(reduced?0:1450)]),delay(4000)]).then(()=>{
 if(document.body.classList.contains('waiting'))go(0)
 document.body.classList.remove('waiting')
 $('#opening').remove()
})
async function shareInvite(){
 const text='Crescendo 2027 · 36th Annual Day Celebration, Oxford School & College. Sunday, 3 January 2027 at 3:30 pm. School campus, Srinivasapura, Kogilu Road, Yelahanka. Ph. 9900178560.\n\nOpen the invitation by Shubhavele.life\n'+location.origin+location.pathname
 try{if(navigator.share){await navigator.share({title:'Crescendo 2027',text});return}await navigator.clipboard.writeText(text);if(current===7)$('#notice').textContent='Invitation and link copied.'}catch(e){if(e.name!=='AbortError'&&current===7)$('#notice').textContent=text}
}

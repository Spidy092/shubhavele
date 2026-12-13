import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';

// Record the ceremony through the album at the original Chrome frame timings.
const url = 'http://127.0.0.1:4322/invitations/bengaluru-in-bloom/';
const movie = fileURLToPath(new URL('./walkthrough.mp4', import.meta.url));
const browser = await chromium.launch({channel:'chrome'});
try {
  const page = await browser.newPage({viewport:{width:1440,height:900}});
  await page.goto(url);
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map(el => {el.loading='eager';return el.decode()}));
  });
  const cdp = await page.context().newCDPSession(page);
  const frames = [];
  cdp.on('Page.screencastFrame', ({data,sessionId,metadata}) => {
    void cdp.send('Page.screencastFrameAck',{sessionId});
    frames.push({time:metadata.timestamp, image:Buffer.from(data,'base64')});
  });
  await page.locator('#details').evaluate(el=>el.scrollIntoView({behavior:'instant'}));
  await page.mouse.move(12, 18);
  await page.waitForTimeout(320);
  await cdp.send('Page.startScreencast',{format:'jpeg',quality:90,maxWidth:1152,maxHeight:720});
  await page.waitForTimeout(950);
  for(const [target,ms,rest] of [
    ['.bloom-story',3400,1200],['#programme',1300,620],
    ['.bloom-event:nth-child(3)',1780,420],['.bloom-album',2200,1450],
  ]) {
    await page.evaluate(([selector,duration]) => new Promise(resolve => {
      const y = window.scrollY;
      const el = document.querySelector(selector);
      const rect = el.getBoundingClientRect();
      const distance = rect.top - (el.matches('.bloom-event') ? (innerHeight - rect.height)/2 : 0);
      const start = performance.now();
      function next(t) {
        const p = Math.max(0,Math.min(1,(t-start)/duration));
        scrollTo({top:y+distance*(1-Math.cos(p*Math.PI))/2,behavior:'instant'});
        if (p===1) resolve();
        else requestAnimationFrame(next);
      }
      requestAnimationFrame(next);
    }), [target,ms]);
    await page.waitForTimeout(rest);
  }
  await page.locator('.bloom-photos a').nth(1).click();
  await page.waitForTimeout(1050);
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(1350);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(800);
  await cdp.send('Page.stopScreencast');
  const seconds = Date.now()/1000 - frames[0].time;
  console.log(frames.length, 'frames over', seconds, 'seconds');
  if(seconds<10 || seconds>50) throw new Error('Unexpected recording duration');
  const ffmpeg = spawn('ffmpeg', ['-v','error','-y','-f','image2pipe','-vcodec','mjpeg','-framerate','30','-i','-',
    '-c:v','libx264','-preset','fast','-crf','18','-pix_fmt','yuv420p','-movflags','+faststart',movie],{stdio:['pipe','ignore','inherit']});
  let index=0;
  for(let i=0;i<seconds*30;i++){
    while(frames[index+1] && frames[index+1].time <= frames[0].time+i/30)index++;
    if(!ffmpeg.stdin.write(frames[index].image))await once(ffmpeg.stdin,'drain');
  }
  ffmpeg.stdin.end();
  const [status]=await once(ffmpeg,'exit');
  if(status)throw new Error('Encoding failed');
} finally {await browser.close()}

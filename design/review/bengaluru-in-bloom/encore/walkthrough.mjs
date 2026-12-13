import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';

// Capture actual Chrome frames at their original timings, including one tap
// on the seal and a reading pass through the page with natural scroll deltas.
const url = 'http://127.0.0.1:4322/invitations/bengaluru-in-bloom/';
const movie = fileURLToPath(new URL('./walkthrough.mp4', import.meta.url));
const browser = await chromium.launch({channel:'chrome'});
try {
  const page = await browser.newPage({
    viewport:{width:390,height:844}, deviceScaleFactor:2, isMobile:true, hasTouch:true,
  });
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
  await cdp.send('Page.startScreencast',{format:'jpeg',quality:93,maxWidth:780,maxHeight:1688});
  await page.reload();
  await page.waitForTimeout(2550);
  await page.locator('[data-bloom-open]').tap();
  await page.locator('#details:focus').waitFor({timeout:4200});
  await page.waitForTimeout(1580);
  for(const [target,ms,rest] of [
    ['.bloom-story',1540,1350],['#programme',1440,1120],
    ['.bloom-event:nth-child(2)',2350,820],['.bloom-event:nth-child(3)',1300,700],
    ['.bloom-event:nth-child(4)',1300,650],['.bloom-finale',1530,1540],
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

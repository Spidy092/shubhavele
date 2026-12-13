import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';

// Record the gate, garden and programme with Chrome scroll input.
const url = 'http://127.0.0.1:4322/invitations/bengaluru-in-bloom/';
const phone = process.argv.includes('--phone');
const viewport = phone ? {width:390,height:844} : {width:1440,height:900};
const movie = fileURLToPath(new URL(phone ? './phone.mp4' : './walkthrough.mp4', import.meta.url));
const browser = await chromium.launch({channel:'chrome'});
try {
  const page = await browser.newPage({viewport});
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
  await cdp.send('Page.startScreencast', {format:'jpeg', quality:88, maxWidth:960, maxHeight:phone ? 844 : 600});
  await page.waitForTimeout(1450);
  async function scrollTo(destination, speed) {
    const distance = typeof destination === 'number' ? destination :
      await page.locator(destination).evaluate(el => el.getBoundingClientRect().top);
    await cdp.send('Input.synthesizeScrollGesture', {
      x: viewport.width / 2, y: 420, yDistance: -Math.round(distance), speed,
      gestureSourceType: 'mouse', preventFling: true,
    });
  }
  if (phone) {
    await scrollTo(510, 350);
    await page.waitForTimeout(380);
    await scrollTo(-510, 450);
    await page.waitForTimeout(440);
    await scrollTo(844, 345);
  } else {
    await page.locator('[data-bloom-open]').click();
    await page.locator('#details:focus').waitFor();
  }
  await page.waitForTimeout(650);
  await scrollTo('.bloom-postcard', 590);
  await page.waitForTimeout(760);
  await scrollTo('#programme', 880);
  await page.waitForTimeout(860);
  await scrollTo('#function-dinner', 620);
  await page.waitForTimeout(600);
  await scrollTo('#function-wedding', 580);
  await page.waitForTimeout(1160);
  await scrollTo('.bloom-finale', 810);
  await page.waitForTimeout(1100);
  await cdp.send('Page.stopScreencast');
  const seconds = Date.now()/1000 - frames[0].time;
  console.log(frames.length, 'frames over', seconds, 'seconds');
  if(seconds<7 || seconds>50) throw new Error('Unexpected recording duration');
  const ffmpeg = spawn('ffmpeg', ['-v','error','-y','-f','image2pipe','-vcodec','mjpeg','-framerate','30','-i','-',
    '-c:v','libx264','-preset','fast','-crf','23','-pix_fmt','yuv420p','-movflags','+faststart',movie],{stdio:['pipe','ignore','inherit']});
  let index=0;
  for(let i=0;i<seconds*30;i++){
    while(frames[index+1] && frames[index+1].time <= frames[0].time+i/30)index++;
    if(!ffmpeg.stdin.write(frames[index].image))await once(ffmpeg.stdin,'drain');
  }
  ffmpeg.stdin.end();
  const [status]=await once(ffmpeg,'exit');
  if(status)throw new Error('Encoding failed');
} finally {await browser.close()}

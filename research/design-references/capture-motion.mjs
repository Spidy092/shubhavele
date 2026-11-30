import {chromium} from 'playwright';
import {mkdir, writeFile} from 'node:fs/promises';

const folder = 'research/design-references/competitor-screenshots/motion';
const demos = [
  {id:'invitara', url:'https://invitara.co.in/demo/chandan-baag/', opener:'#cb-seal'},
  {id:'dil-se-invite', url:'https://dilseinvite.in/demo/arjun-meera/', opener:'#enter'},
];
const sizes = [[1440,900],[768,1024],[390,844],[360,780]];
const browser = await chromium.launch();
await mkdir(folder,{recursive:true});

async function run(demo, [width,height]) {
  const viewport = {width,height};
  const context = await browser.newContext({viewport, ...(width===390 ? {recordVideo:{dir:folder,size:viewport}} : {})});
  const page = await context.newPage();
  const video = page.video();
  const prefix = demo.id+'-'+width;
  const evidence = {source:demo.url,capturedOn:'2026-11-30',viewport,images:[]};
  const snap = async (id, options = {}) => {
    const path = prefix+'-'+id+'.jpg';
    await page.screenshot({path:folder+'/'+path,quality:77,timeout:7000,...options});
    evidence.images.push(path);
  };
  try {
    const response = await page.goto(demo.url,{waitUntil:'domcontentloaded',timeout:12000});
    evidence.status = response?.status();
    const opener = page.locator(demo.opener);
    await opener.waitFor({timeout:4500});
    await snap('before');
    await opener.click({timeout:4500});
    await snap('after-click');
    await page.waitForTimeout(450);
    await snap('during');
    await page.waitForTimeout(1250);
    await snap('settled');
    const headings = await page.getByRole('heading').allTextContents();
    evidence.headings = headings.map(line=>line.trim().replace(/\s+/g,' ')).filter(Boolean).slice(0,50);
    for (const [part,query] of [
      ['details', /schedule|our wedding day|the wedding|venue|where and when|celebrations|five days of joy|ganesh sthapana/i],
      ['gallery',/gallery|photo|glimpse|lookbook|moments/i],
      ['rsvp',/rsvp|répondez|join us|will you come/i],
    ]) {
      const match = page.getByRole('heading',{name:query}).first();
      if (!await match.isVisible()) continue;
      await match.scrollIntoViewIfNeeded({timeout:3500});
      await snap(part);
    }
    await page.evaluate(()=>window.scrollTo({top:document.body.scrollHeight,behavior:'instant'}));
    await snap('closing');
    await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
    if (await page.evaluate(()=>document.documentElement.scrollHeight) <= 16000) await snap('full',{fullPage:true});
  } catch(error) {
    evidence.error=String(error).split('\n')[0];
  } finally {
    await context.close();
  }
  if(video) {
    const {rename} = await import('node:fs/promises');
    const file=prefix+'.webm';
    await rename(await video.path(),folder+'/'+file);
    evidence.video=file;
  }
  console.log(prefix,evidence.images.length,evidence.error??'');
  return evidence;
}

try {
  const evidence=await Promise.all(demos.flatMap(demo=>sizes.map(size=>run(demo,size))));
  await writeFile(folder+'/capture-index.json',JSON.stringify(evidence,null,2)+'\n');
} finally {await browser.close();}

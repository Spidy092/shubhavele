import {chromium} from 'playwright';
import {mkdir, readFile, writeFile} from 'node:fs/promises';

const root = 'research/design-references';
const mode = process.argv[2];
const output = mode === 'local' ? 'design/review/house-lights' : root + '/competitor-screenshots';
const database = JSON.parse(await readFile('research/competitors/competitor-database.json', 'utf8'));
const widths = [[1440, 900], [768, 1024], [390, 844], [360, 780]];
const knownDemos = {
  'invitara.co.in': 'https://invitara.co.in/demo/chandan-baag/',
  'dilseinvite.in': 'https://dilseinvite.in/demo/arjun-meera/',
  'www.utsavelle.com': 'https://www.utsavelle.com/i/ever-after/common',
};
const origin = process.env.SHUBHAVELE_PREVIEW_URL || 'http://127.0.0.1:4321';
const browser = await chromium.launch();
await mkdir(output, {recursive:true});

async function capture(entry, url, kind, [width,height]) {
  const id = entry.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-$/, '');
  const target = await browser.newContext({viewport:{width,height}, reducedMotion:kind === 'demo' ? 'no-preference' : 'reduce'});
  const result = {name:entry.name, kind, width, height, source:url, capturedOn:'2026-11-30', images:[]};
  const page = await target.newPage();
  const prefix = id + '-' + kind + '-' + width;
  const snap = async (role, options = {}) => {
    const file = prefix + '-' + role + '.jpg';
    await page.screenshot({path:output + '/' + file, quality:69, timeout:6500, ...options});
    result.images.push({role,file});
  };
  try {
    const response = await page.goto(url, {waitUntil:'domcontentloaded', timeout:12000});
    result.status = response?.status();
    result.resolved = page.url();
    if (!response?.ok()) throw new Error('HTTP ' + (response?.status() ?? 'unknown'));
    await page.evaluate(async () => {
      await Promise.race([document.fonts.ready, new Promise(resolve => setTimeout(resolve, 900))]);
    });
    result.measurements = await page.evaluate(() => {
      const visible = node => {
        const rect = node.getBoundingClientRect();
        const css = getComputedStyle(node);
        return rect.width > 0 && rect.height > 0 && css.visibility !== 'hidden';
      };
      const sample = selector => [...document.querySelectorAll(selector)].filter(visible).slice(0, 2).map(node => {
        const css = getComputedStyle(node);
        const rect = node.getBoundingClientRect();
        return {text:node.textContent?.trim().replace(/\s+/g,' ').slice(0,105), font:css.fontFamily, size:css.fontSize, leading:css.lineHeight, color:css.color, bg:css.backgroundColor, width:Math.round(rect.width), x:Math.round(rect.x), y:Math.round(rect.y)};
      });
      return {title:document.title, overflow:document.documentElement.scrollWidth-innerWidth, headings:sample('h1'), body:sample('main p'), nav:sample('header nav, nav'), buttons:sample('main button, main a[role=button]')};
    });
    const ids = await page.locator('a[href]').evaluateAll(links => links.slice(0, 600).map(link => ({href:link.href, text:link.textContent?.trim().slice(0,70)})));
    if (kind === 'home' && width === 1440) {
      result.demoLinks = ids.filter(link => /\/demo(?:\/|[-_])|\/examples?\/|\/sample\//i.test(link.href)
        && /preview|demo|sample|open invite|view invite/i.test(link.text ?? '')).slice(0, 4);
    }
    await snap('initial');
    if (kind === 'demo') {
      const opener = page.getByRole('button', {name:/^(open( (the|our|your))? (invitation|invite|envelope)|press (the )?(seal|sandalwood seal)|enter (the )?(invitation|courtyard)|tap( to)? open( invitation)?|view invitation|reveal( invitation)?)$/i}).first();
      if (await opener.isVisible()) {
        result.opening = (await opener.innerText()).trim();
        if (width === 1440 || width === 390) await opener.screenshot({path:output+'/'+prefix+'-opening-control.jpg',quality:69,timeout:5000}).then(() => result.images.push({role:'opening-control',file:prefix+'-opening-control.jpg'})).catch(() => {});
        await opener.click({timeout:2500});
        await snap('after-trigger');
        await page.waitForTimeout(1150);
        await snap('opened');
      }
      for (const [part, label] of [['event-details', /^(event details|schedule|venue|the ceremony|wedding details)$/i],['gallery', /^(gallery|photos|our gallery)$/i],['rsvp', /^rsvp$/i]]) {
        const head = page.getByRole('heading', {name:label}).first();
        if (await head.isVisible()) {
          await head.scrollIntoViewIfNeeded({timeout:3000}).catch(() => {});
          await snap(part);
        }
      }
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await snap('closing');
    } else if (width === 1440 || width === 390) {
      const section = page.locator('main section').nth(1);
      if (await section.isVisible()) {
        await section.scrollIntoViewIfNeeded({timeout:2500}).catch(() => {});
        await snap('second-section');
      }
    }
    // Capture the whole document. Keep unusually long captures to 16k pixels.
    await page.evaluate(() => window.scrollTo(0, 0));
    const length = await page.evaluate(() => document.documentElement.scrollHeight);
    result.documentHeight = length;
    if (length <= 16000) await snap('full', {fullPage:true});
    else {
      result.fullPageLimit = 'Document exceeds 16000px; retained viewport and section evidence.';
      await snap('long-page-top');
    }
  } catch (error) {
    result.error = String(error).split('\n')[0];
  } finally {
    await target.close();
  }
  console.log([entry.name, kind, width, result.status ?? '-', result.images.length, result.error ?? ''].join(' | '));
  return result;
}

try {
  if (mode === 'local') {
    const local = await Promise.all(widths.map(view => capture({name:'Shubhavele'},origin+'/', 'local',view)));
    await writeFile(output+'/captures.json', JSON.stringify(local,null,2)+'\n');
  } else {
    const result = [];
    for (let i=0; i<database.length; i+=2) {
      const batch = database.slice(i,i+2);
      const captured = await Promise.all(batch.map(async entry => {
        const desktop = await capture(entry,entry.source,'home', widths[0]);
        if (desktop.status >= 400 || desktop.status === undefined) return [desktop];
        const host = new URL(entry.source).hostname;
        const demo = knownDemos[host] || entry.demo || desktop.demoLinks?.[0]?.href;
        const home = await Promise.all(widths.slice(1).map(view => capture(entry,entry.source,'home',view)));
        const demos = demo ? await Promise.all(widths.map(view => capture(entry,demo,'demo',view))) : [];
        return [desktop,...home,...demos];
      }));
      result.push(...captured.flat());
      await writeFile(root+'/capture-index.json',JSON.stringify(result,null,2)+'\n');
    }
  }
} finally { await browser.close(); }

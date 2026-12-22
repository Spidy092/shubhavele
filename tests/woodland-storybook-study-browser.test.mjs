import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { chromium, expect } from '@playwright/test';
import { compatibleRevisionPins, currentTemplatePins } from '../workers/application/template-version.mjs';
import { renderInvitationHtml } from '../workers/shared/invitations.mjs';
import { freezeWoodlandStudyDraft, renderWoodlandStorybookStudy } from '../src/studio/woodland-storybook-study.mjs';

const example = () => ({
  templateId: 'woodland-birthday',
  title: 'ನಮ್ಮ ಕಾಡಿನ ಹುಟ್ಟುಹಬ್ಬ · A little birthday in the woods',
  celebrants: 'ಅನನ್ಯ',
  description: 'Follow a trail of leaves to a picnic.',
  eventDate: '2028-02-29',
  eventTime: '15:30',
  venue: 'Fictional Oak Garden',
  address: 'The north gate',
  sections: [
    { id: 'trail', type: 'text', enabled: true, title: 'Fox trail', text: 'Meet under the old fig tree.' },
    { id: 'cake', type: 'text', enabled: true, title: 'Cake at the clearing', text: 'Bring a picnic blanket.' },
    { id: 'notes', type: 'text', enabled: false, title: 'Private family note', text: 'Never shown to a guest.' },
  ],
});

test('Woodland study snapshots preserve chapters, reject unsupported changes, and leave shipped v1 pinned', () => {
  const draft = example();
  const currentPins = currentTemplatePins('woodland-birthday');
  assert.deepEqual(currentPins, { schema: 1, template: 1, renderer: 1 });
  assert.equal(compatibleRevisionPins({ ...draft, _versions: currentPins }), true);
  const v1 = renderInvitationHtml(draft);
  const fixture = freezeWoodlandStudyDraft(draft);
  const published = renderWoodlandStorybookStudy(fixture);
  const preview = renderWoodlandStorybookStudy(fixture, { preview: true });
  assert.equal(preview.replace('<p class="note">Private invitation preview</p>', ''), published);
  assert.equal(compatibleRevisionPins(fixture), false, 'this study is not enabled by the customer Worker');
  assert.doesNotMatch(v1, /data-woodland-study/);
  assert.match(v1, /data-template="woodland-birthday" data-layout="storybook"/);
  assert.doesNotMatch(published, /Never shown to a guest|Private family note|Tara|Cubbon Park|<img|<audio|<script|src=/u);
  const original = draft.title;
  draft.title = 'Edited after snapshot';
  draft.sections.reverse();
  draft.sections[1].title = 'Changed later';
  assert.equal(renderWoodlandStorybookStudy(fixture), published);
  assert.ok(published.includes(original));
  assert.ok(published.indexOf('Fox trail') < published.indexOf('Cake at the clearing'));
  assert.throws(() => renderWoodlandStorybookStudy({ ...fixture, _versions: currentPins }), /exact Woodland/);
  assert.throws(() => freezeWoodlandStudyDraft({ ...draft, templateId: 'naadu' }), /does not match/);
  assert.throws(() => freezeWoodlandStudyDraft({ ...draft, eventDate: '' }), /party date/);
  assert.throws(() => freezeWoodlandStudyDraft({ ...draft, coverImageAssetId: 'unknown-exported-asset' }), /optional text chapters/);
  const text = 'A <b>few</b> synthetic letters';
  const escaped = renderWoodlandStorybookStudy(freezeWoodlandStudyDraft({ ...example(), title: text }));
  assert.ok(escaped.includes('A &lt;b&gt;few&lt;/b&gt; synthetic letters'));
  assert.doesNotMatch(escaped, /<b>few<\/b>/);
});

test('private local woodland study: native reveal, chapter navigation, same frozen preview and offline guest HTML', { timeout: 45_000 }, async t => {
  const snapshot = freezeWoodlandStudyDraft(example());
  const server = http.createServer((req, res) => {
    if (req.url !== '/local-study/woodland/preview' && req.url !== '/local-study/woodland/frozen') return res.writeHead(404).end();
    const html = renderWoodlandStorybookStudy(snapshot, { preview: req.url.endsWith('/preview') });
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }).end(html);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
  const browser = await chromium.launch(executablePath ? { executablePath, args: ['--no-sandbox', '--disable-dev-shm-usage'] } : {});
  t.after(() => browser.close());
  for (const { width, height, reducedMotion } of [
    { width: 320, height: 568, reducedMotion: 'reduce' },
    { width: 390, height: 844, reducedMotion: 'no-preference' },
    { width: 1440, height: 900, reducedMotion: 'reduce' },
  ]) {
    const context = await browser.newContext({ viewport: { width, height }, reducedMotion, javaScriptEnabled: false });
    const external = [];
    await context.route('**/*', route => {
      if (new URL(route.request().url()).origin === origin) return route.continue();
      external.push(route.request().url());
      return route.abort('blockedbyclient');
    });
    try {
      const page = await context.newPage();
      const target = origin + '/local-study/woodland/';
      await page.goto(target + 'preview');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(example().title);
      await expect(page.getByText('Private invitation preview')).toBeVisible();
      await expect(page.getByRole('img', { name: /orange fox/ })).toBeVisible();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      await page.keyboard.press('Tab');
      await expect(page.getByRole('link', { name: 'Skip to party details' })).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page.locator('#party')).toBeFocused();
      await expect(page.getByRole('heading', { name: 'Party details' })).toBeInViewport();
      await expect(page.getByText('Fictional Oak Garden', { exact: false })).toBeVisible();

      await page.goto(target + 'frozen');
      await expect(page.getByText('Private invitation preview')).toHaveCount(0);
      const leaf = page.locator('summary', { hasText: 'Lift the leaf' });
      const clue = page.getByText('Follow the fox past', { exact: false });
      await expect(clue).toBeHidden();
      await leaf.focus();
      await page.keyboard.press('Enter');
      await expect(clue).toBeVisible();
      const turn = page.getByRole('link', { name: 'Turn the page to party details' });
      assert.ok((await turn.boundingBox()).height >= 44);
      await turn.focus();
      await page.keyboard.press('Enter');
      await expect(page.locator('#party')).toBeFocused();
      await expect(page.getByRole('heading', { name: 'Fox trail' })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Cake at the clearing' })).toBeVisible();
      await expect(page.getByText('Never shown to a guest.')).toHaveCount(0);
      await expect(page.locator('time[datetime="2028-02-29"]')).toBeVisible();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      assert.deepEqual(external, []);
    } finally {
      await context.close();
    }
  }
});

import { expect, test } from '@playwright/test';

// First-party catalogue snapshot, 9 December 2026.
const liveSlugs = [
  'blush-minimal', 'chandni-mahal-3d', 'cinematic-night', 'classic-ivory', 'deepa-muhurtham',
  'deepotsav', 'emerald-arch', 'ivory-editorial', 'kalyanam', 'kankotri', 'little-moon',
  'lotus-lights', 'mallige-morning', 'marigold-courtyard', 'mysuru-royal', 'naadu', 'nam-mane',
  'panna', 'peacock-hall-3d', 'petal-post', 'rajdwar', 'royal-nikah-emerald', 'sealed-in-gold',
  'silk-and-kolam', 'temple-doors', 'thiruvathira', 'woodland-birthday',
];
const restored = [
  { id: 'kankotri', start: '20270221T033000Z', venue: 'The Heritage Pol Courtyard, Ahmedabad', events: [['Garba', '7:00'], ['Wedding', '9:00'], ['Reception', '7:00']] },
  { id: 'panna', start: '20270314T133000Z', venue: 'The Emerald Court, Panna', events: [['Haldi', '10:00'], ['Wedding', '7:00'], ['Reception', '8:30']] },
  { id: 'thiruvathira', start: '20270117T050000Z', venue: 'The Kasavu Courtyard, Thrissur', events: [['Engagement', '6:00'], ['Muhurtham', '10:30'], ['Sadhya', '12:30']] },
];

const expectedSlugs = [...liveSlugs, 'bengaluru-in-bloom', 'midnight-groove'].sort();

test('homepage and sitemap retain all 27 verified live invitations, Bengaluru in Bloom and Midnight Groove', async ({ page, request }) => {
  await page.goto('/');
  const routes = await page.locator('section#collection a[href^="/invitations/"]').evaluateAll(
    (links) => [...new Set(links.map((a) => a.getAttribute('href')?.split('/')[2]))].sort(),
  );
  expect(routes).toEqual(expectedSlugs);
  const sitemap = await request.get('/sitemap.xml');
  const entries = [...(await sitemap.text()).matchAll(/\/invitations\/([^/]+)\/<\/loc>/g)]
    .map((m) => m[1]).sort();
  expect(entries).toEqual(expectedSlugs);
});

for (const { id, start, venue, events } of restored) {
  test(`${id} preserves the event programme and calendar time from the live invitation`, async ({ page, request }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(`/invitations/${id}/`);
    for (const [event, time] of events) {
      const article = page.locator('#details article, #details li, #panna-programme li, #thv-welcome li').filter({ has: page.getByRole('heading', { name: event, exact: true }) });
      await expect(article).toHaveCount(1);
      await expect(article).toContainText(time);
    }
    await expect(page.locator('main')).toContainText(venue.split(',')[0]);
    const calendar = await request.get(`/invitations/${id}.ics`);
    expect(calendar.ok()).toBeTruthy();
    const ics = await calendar.text();
    expect(ics).toContain(`DTSTART:${start}`);
    expect(ics).toContain(`LOCATION:${venue.replace(',', '\\,')}`);
  });
}

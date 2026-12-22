import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

const invitations = [
  {
    id: 'little-moon', name: 'For Nila & Dev', start: '20270404T103000Z', shownTime: 'Sunday, 4 April 2027 · 4:00 pm IST',
    dateTime: '2027-04-04T16:00:00+05:30', section: 'Counting Down to Tea', venue: 'Lalbagh Botanical Garden\\, Bengaluru',
    description: 'Join us for tea to celebrate the baby on the way.', copies: 3, width: 320, height: 568,
  },
  {
    id: 'nam-mane', name: 'Ananya & Kiran', start: '20270321T053000Z', shownTime: 'Sunday, 21 March 2027 · 11:00 am IST',
    dateTime: '2027-03-21T11:00:00+05:30', section: 'Countdown to the Threshold', venue: 'Jayanagar\\, Bengaluru',
    description: 'Come through our new doorway for coffee\\, lunch and a long afternoon together.', copies: 2, width: 390, height: 844,
  },
  {
    id: 'woodland-birthday', name: 'Tara turns seven', start: '20270307T093000Z', shownTime: 'Sunday, 7 March 2027 · 3:00 pm IST',
    dateTime: '2027-03-07T15:00:00+05:30', section: 'Counting Down to Cake', venue: 'Cubbon Park\\, Bengaluru',
    description: 'Join us for woodland games and cake as Tara turns seven.', copies: 3, width: 390, height: 844,
  },
] as const;

for (const { id, name, start, shownTime, dateTime, section, venue, description, copies, width, height } of invitations) {
  test(`${id} downloads the advertised calendar from the guest page without scripts`, async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width, height }, isMobile: true, hasTouch: true, javaScriptEnabled: false, acceptDownloads: true,
    });
    try {
      const page = await context.newPage();
      await page.goto(`/invitations/${id}/`);
      const links = page.getByRole('link', { name: 'Add to calendar', exact: true });
      await expect(links).toHaveCount(copies);
      const href = `/invitations/${id}.ics`;
      for (const link of await links.all()) await expect(link).toHaveAttribute('href', href);

      const countdown = page.getByRole('region', { name: section, exact: true });
      await countdown.getByText('Reveal the date', { exact: true }).press('Enter');
      const onPageDate = countdown.locator('time');
      await expect(onPageDate).toBeVisible();
      await expect(onPageDate).toHaveAttribute('datetime', dateTime);
      await expect(onPageDate).toHaveText(shownTime);

      const calendar = await page.request.get(href);
      expect(calendar.status(), 'static guest calendar response status').toBe(200);
      expect(calendar.headers()['content-type']).toMatch(/^text\/calendar\b/);
      const response = await calendar.text();
      const lines = response.replace(/\r\n[ \t]/g, '').split('\r\n');
      expect(lines).toEqual(expect.arrayContaining([
        'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Shubhavele//Invitation//EN',
        'BEGIN:VEVENT', `UID:${id}@shubhavele`, `DTSTART:${start}`,
        `SUMMARY:${name}`, `DESCRIPTION:${description}`, `LOCATION:${venue}`, 'END:VEVENT', 'END:VCALENDAR',
      ]));
      expect(lines.filter((line) => line.startsWith('SUMMARY:'))).toHaveLength(1);
      expect(lines.some((line) => /^(DTEND|DURATION):/.test(line))).toBe(false);

      const dateLink = countdown.getByRole('link', { name: 'Add to calendar', exact: true });
      await expect(dateLink).toBeVisible();
      const [download] = await Promise.all([page.waitForEvent('download'), width === 320 ? dateLink.press('Enter') : dateLink.tap()]);
      expect(download.suggestedFilename()).toBe(`${id}.ics`);
      const localPath = await download.path();
      expect(await readFile(localPath, 'utf8')).toBe(response);
    } finally {
      await context.close();
    }
  });
}

test('existing wedding and specialized demo calendars are still served', async ({ request }) => {
  const existing = [
    ['temple-doors.ics', 'SUMMARY:Saanvi & Aditya wedding'],
    ['midnight-groove.ics', 'DTEND:20261231T200000Z'],
    ['bengaluru-in-bloom/wedding.ics', 'BEGIN:VEVENT'],
    ['mallige-morning/event-1.ics', 'BEGIN:VEVENT'],
  ] as const;
  for (const [path, expectedLine] of existing) {
    const response = await request.get(`/invitations/${path}`);
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toMatch(/^text\/calendar\b/);
    expect((await response.text()).split('\r\n')).toContain(expectedLine);
  }
});

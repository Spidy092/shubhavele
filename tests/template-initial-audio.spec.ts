import {expect, test} from '@playwright/test';

for (const template of ['blush-minimal', 'ivory-editorial', 'cinematic-night',
  'rajdwar', 'deepotsav', 'petal-post']) {
  test(template + ' does not request audio on initial load', async ({page}) => {
    const audioRequests: string[] = [];
    await page.route('**/audio/**', route => {
      audioRequests.push(route.request().url());
      return route.abort();
    });
    await page.goto('/invitations/' + template + '/');
    const audio = page.locator('audio[data-audio]');
    await expect(audio).toHaveAttribute('preload', 'none');
    await expect(audio).not.toHaveAttribute('data-music-autoplay');
    await expect(audio).toHaveJSProperty('paused', true);
    expect(audioRequests).toEqual([]);
  });
}

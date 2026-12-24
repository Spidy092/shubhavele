import {expect, test} from '@playwright/test';

for (const [path, link] of [
  ['/app/', 'Availability'],
  ['/invitations/woodland-birthday/', 'Add to calendar'],
  ['/invitations/little-moon/', 'Add to calendar'],
  ['/invitations/nam-mane/', 'Add to calendar'],
]) {
  test(path + ' has a 24px utility link target', async ({page}) => {
    await page.setViewportSize({width:390,height:844});
    await page.goto(path);
    const target = page.getByRole('link', {name:link, exact:true}).first();
    await expect(target).toBeVisible();
    const box = await target.boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(24);
    expect(box?.height).toBeGreaterThanOrEqual(24);
  });
}

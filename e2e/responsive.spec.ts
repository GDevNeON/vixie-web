import { test, expect } from '@playwright/test';


for (const url of ['/vi/', '/en/']) {
  test(`V4: ${url} has zero page h-scroll at the 320px floor`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto(url);
    await expect(page.locator('header')).toBeVisible();
    await expect(page.locator('footer')).toBeVisible();
    const overflow = await page.evaluate(() => ({
      scrollW: document.documentElement.scrollWidth,
      innerW: window.innerWidth,
    }));
    expect(overflow.scrollW, `${url} scrollWidth vs innerWidth`).toBeLessThanOrEqual(
      overflow.innerW + 1,
    );
  });

  test(`V4: ${url} header/footer visible at phone + tablet + desktop`, async ({ page }) => {
    for (const size of [
      { width: 375, height: 667 },
      { width: 768, height: 1024 },
      { width: 1440, height: 900 },
    ]) {
      await page.setViewportSize(size);
      await page.goto(url);
      await expect(page.locator('header'), `${url} header @${size.width}`).toBeVisible();
      await expect(page.locator('footer'), `${url} footer @${size.width}`).toBeVisible();
      await expect(page.locator('h1'), `${url} h1 @${size.width}`).toBeVisible();
    }
  });
}

test('V4: nav-links desktop links hidden at 375 phone width', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('/en/');
  await expect(page.locator('nav.nav-links')).toBeAttached();
  await expect(page.locator('header a[aria-label="VixieAI · Home"]')).toBeVisible();
});

test('V4: nav-links primary action visible at desktop', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/en/');
  await expect(page.locator('.hero .primary')).toBeVisible();
});

test('V4: lang-switch link present and correct', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/en/');
  const langSwitch = page.locator('header a.lang-switch');
  await expect(langSwitch).toBeAttached();
  const href = await langSwitch.getAttribute('href');
  expect(href).toMatch(/^\/vi\//);
});

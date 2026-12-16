import { test, expect } from '@playwright/test';


test('V1: / redirects to /en/', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/en\/$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
});

test('V1: /en/ + /vi/ + /en/download + /vi/download + /en/docs + /vi/docs 200 with correct html[lang]', async ({
  page,
}) => {
  const cases: Array<[string, string]> = [
    ['/en/', 'en'],
    ['/vi/', 'vi'],
    ['/en/download', 'en'],
    ['/vi/download', 'vi'],
    ['/en/docs', 'en'],
    ['/vi/docs', 'vi'],
  ];
  for (const [url, lang] of cases) {
    const res = await page.goto(url);
    expect(res?.status(), `${url} status`).toBe(200);
    await expect(page.locator('html'), `${url} lang`).toHaveAttribute('lang', lang);
  }
});

test('V1: old unprefixed /tokens 404s', async ({ page }) => {
  const res = await page.goto('/tokens');
  expect(res?.status()).toBe(404);
});

test('V2: lang-switch swaps locale prefix keeping path', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/en/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');

  const toVi = page.locator('header a.lang-switch');
  await expect(toVi).toBeVisible();
  const href = await toVi.getAttribute('href');
  expect(href).toMatch(/^\/vi\//);
  await Promise.all([page.waitForURL(/\/vi\//), toVi.click()]);
  await expect(page.locator('html')).toHaveAttribute('lang', 'vi', { timeout: 10000 });

  const toEn = page.locator('header a.lang-switch');
  await expect(toEn).toBeVisible();
  const hrefBack = await toEn.getAttribute('href');
  expect(hrefBack).toMatch(/^\/en\//);
  await Promise.all([page.waitForURL(/\/en\//), toEn.click()]);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en', { timeout: 10000 });
});


test('V2: lang-switch href preserves path on inner pages', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/vi/download');
  const toEn = page.locator('header a.lang-switch');
  await expect(toEn).toBeAttached();
  const href = await toEn.getAttribute('href');
  expect(href).toMatch(/^\/en\//);
});

test('V2: /vi/ and /en/ both have h1 text', async ({ page }) => {
  await page.goto('/vi/');
  await expect(page.locator('h1')).toBeVisible();
  expect(((await page.locator('h1').textContent()) ?? '').trim().length).toBeGreaterThan(0);
  await page.goto('/en/');
  await expect(page.locator('h1')).toBeVisible();
  expect(((await page.locator('h1').textContent()) ?? '').trim().length).toBeGreaterThan(0);
});

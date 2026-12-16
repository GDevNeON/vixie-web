import { test, expect } from '@playwright/test';


test('/tokens is excluded from the build', async ({ page }) => {
  expect((await page.goto('/en/tokens'))?.status()).toBe(404);
  await expect(page.locator('header')).toBeVisible();
  await expect(page.locator('footer')).toBeVisible();
  await expect(page.locator('h1')).toContainText('Page not found');
});

test('/docs renders Help in shared shell', async ({ page }) => {
  await page.goto('/en/docs');
  await expect(page.locator('header')).toBeVisible();
  await expect(page.locator('footer')).toBeVisible();
  await expect(page.locator('h1')).toContainText('Help');
});

test('unknown route serves 404 with live home link', async ({ page }) => {
  const res = await page.goto('/duong-dan-khong-ton-tai-xyz');
  expect(res?.status()).toBe(404);
  await expect(page.locator('h1')).toContainText('Page not found');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('a:has-text("Back to home")')).toBeVisible();
});

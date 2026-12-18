import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const SAMPLES = ['/en/', '/vi/', '/en/download', '/vi/download', '/en/docs', '/vi/docs', '/en/404', '/vi/404'];

for (const url of SAMPLES) {
  test(`V8: axe wcag2a+wcag2aa ${url} → 0 critical/serious`, async ({ page }) => {
    await page.goto(url);

    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze();
    const blocking = results.violations.filter(
      (v) => v.impact === 'critical' || v.impact === 'serious',
    );
    const advisory = results.violations.filter(
      (v) => v.impact !== 'critical' && v.impact !== 'serious',
    );
    if (advisory.length > 0) {
      console.log(
        `[axe advisory] ${url}: ` +
          advisory.map((v) => `${v.impact}:${v.id}`).join(', '),
      );
    }
    expect(
      blocking.map((v) => `${v.impact}:${v.id} (${v.nodes.length} nodes)`),
      `axe critical/serious on ${url}`,
    ).toEqual([]);
  });
}

test('V7: skip-link (.skip) is first Tab stop and moves focus to #main', async ({ page }) => {
  await page.goto('/en/');
  await page.waitForFunction(() => !document.querySelector('.skip')?.hasAttribute('inert'), { timeout: 15000 });
  const skip = page.locator('.skip');
  await expect(skip).toHaveAttribute('href', '#main');

  await page.keyboard.press('Tab');
  await expect(skip).toBeFocused();

  await page.keyboard.press('Enter');
  expect(await page.evaluate(() => document.activeElement?.id)).toBe('main');
  await expect(page.locator('#main')).toBeFocused();
});

test('V8: the live named sheet passes axe and restores the same keyboard opener', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await page.goto('/vi/docs/');
  const opener = page.locator('#actions-menu');
  await expect(opener).toHaveAccessibleName('Mở menu');
  await opener.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Menu', exact: true });
  const close = dialog.getByRole('button', { name: 'Đóng menu', exact: true });
  await expect(dialog).toBeVisible();
  await expect(close).toBeFocused();
  await expect(dialog.getByRole('group', { name: 'Giao diện', exact: true }).getByRole('radio')).toHaveCount(3);
  await expect(dialog.getByRole('checkbox', { name: 'Giảm chuyển động', exact: true }))
    .toHaveAccessibleDescription('Khi tắt, trang dùng cài đặt của thiết bị.');
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(results.violations.filter(v => v.impact === 'critical' || v.impact === 'serious')
    .map(v => ({ rule: v.id, targets: v.nodes.map(node => node.target) }))).toEqual([]);

  await page.keyboard.press('Shift+Tab');
  await expect(dialog.getByRole('link', { name: 'English', exact: true })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(close).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();
});

test('V8: forced colors at 320px and 200% preserve keyboard exits, dock focus and the selection cue', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  await page.goto('/vi/404/?platform=android');
  await page.evaluate(async () => {
    document.documentElement.style.fontSize = '200%';
    await document.fonts.ready;
  });
  await expect(page.locator('html')).toHaveCSS('font-size', '32px');
  expect(await page.evaluate(() => matchMedia('(forced-colors: active)').matches)).toBe(true);
  await page.keyboard.press('Tab');
  await expect(page.locator('.skip')).toBeFocused();
  await page.keyboard.press('Enter');
  const main = page.getByRole('main');
  await expect(main).toBeFocused();
  const exits = main.locator('.release-actions a');
  await expect(exits).toHaveCount(3);
  await expect(exits.nth(0)).toHaveAttribute('href', '/vi/docs/?platform=android');
  await expect(exits.nth(1)).toHaveAttribute('href', '/vi/?platform=android');
  await expect(exits.nth(2)).toHaveAttribute('href', '/vi/download/?platform=android');
  for (const exit of await exits.all()) {
    await page.keyboard.press('Tab');
    await expect(exit).toBeFocused();
    await expect.poll(() => exit.evaluate(el => {
      const style = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      const halo = parseFloat(style.outlineOffset) + parseFloat(style.outlineWidth);
      const edge = document.querySelector('.action-bar.docked')?.getBoundingClientRect().top ?? innerHeight;
      const center = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      return el.contains(center) && style.outlineStyle !== 'none' && halo >= 6 &&
        rect.left - halo >= -1 && rect.right + halo <= innerWidth + 1 &&
        rect.top - halo >= -1 && rect.bottom + halo <= edge + 1;
    }), { message: 'Recovery exit and its focus ring clear the dock' }).toBe(true);
  }

  await page.keyboard.press('End');
  await expect(page.locator('.action-bar')).toHaveClass(/\bdocked\b/);
  const opener = page.locator('#actions-menu');
  await opener.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Menu', exact: true });
  await expect(dialog.locator('#sheet-close')).toBeFocused();
  const selected = dialog.locator('.appearance label:has(input[name=theme]:checked)');
  await expect(selected.locator('input')).toBeChecked();
  const unselected = dialog.locator('.appearance label:has(input[name=theme]:not(:checked))').first();
  const check = (label: typeof selected) => label.evaluate(el => {
    const style = getComputedStyle(el, '::after');
    const matrix = new DOMMatrixReadOnly(style.transform === 'none' ? undefined : style.transform);
    return style.content !== 'none' && style.content !== 'normal' &&
      parseFloat(style.width) > 0 && parseFloat(style.height) > 0 &&
      style.borderRightStyle === 'solid' && style.borderBottomStyle === 'solid' &&
      parseFloat(style.borderRightWidth) >= 2 && parseFloat(style.borderBottomWidth) >= 2 &&
      Math.abs(matrix.m12) >= .4 && Math.hypot(matrix.m11, matrix.m12) >= .8;
  });
  await expect.poll(() => check(selected)).toBe(true);
  await expect.poll(() => check(unselected)).toBe(false);
  await page.keyboard.press('Shift+Tab');
  const language = dialog.getByRole('link', { name: 'English', exact: true });
  await expect(language).toBeFocused();
  await expect(language).toBeInViewport({ ratio: .99 });
  await expect(language).toHaveCSS('outline-style', 'solid');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();
  await expect(opener).toBeInViewport({ ratio: .99 });
  await expect(opener).toHaveCSS('outline-style', 'solid');
});

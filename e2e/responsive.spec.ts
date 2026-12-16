import { expect, test, type Page } from '@playwright/test';
import { en, vi } from '../src/i18n/phase';
import { languages } from '../src/i18n/ui';

const copy = { en, vi };
const sizes: Record<string, Array<[number, number]>> = {
  'chromium-phone': [[320, 568], [375, 667], [390, 844], [500, 850], [501, 850]],
  'chromium-tablet': [[760, 1024], [761, 1024], [768, 1024], [820, 1180], [1023, 1366]],
  'chromium-desktop': [[1024, 768], [1280, 900], [1440, 900]],
};
const shellLanguage = ':is(.mast,#wallpaper_intro .action-bar) [data-language]:visible';
const shellMenu = ':is(.mast,#wallpaper_intro .action-bar) [data-menu]:visible';

async function topGeometry(page: Page) {
  const problems = await page.evaluate(() => {
    const errors: string[] = [];
    const root = document.documentElement;
    if (root.scrollWidth > innerWidth + 1) errors.push('document overflow: ' + root.scrollWidth + '/' + innerWidth);
    const row = document.querySelector('#wallpaper_intro .action-bar')!;
    const top = document.querySelector('.mast')!;
    for (const group of [row, top]) {
      const controls = Array.from(group.querySelectorAll<HTMLElement>('a[href],button'))
        .filter(el => el.getClientRects().length && getComputedStyle(el).visibility === 'visible');
      for (const [index, node] of controls.entries()) {
        const id = node.id || node.textContent?.trim() || node.className;
        const box = node.getBoundingClientRect();
        if (box.width < 47.9 || box.height < 47.9) errors.push(id + ' target under 48px');
        if (box.left < -1 || box.right > innerWidth + 1 || node.scrollWidth > node.clientWidth + 1) {
          errors.push(id + ' clipped');
        }
        for (const next of controls.slice(index + 1)) {
          const b = next.getBoundingClientRect();
          if (Math.min(box.right, b.right) - Math.max(box.left, b.left) > 1 &&
              Math.min(box.bottom, b.bottom) - Math.max(box.top, b.top) > 1) {
            errors.push(id + ' overlaps ' + (next.id || next.textContent?.trim()));
          }
        }
      }
    }
    return errors;
  });
  expect(problems).toEqual([]);
}

test.use({ reducedMotion: 'reduce' });

for (const lang of ['vi', 'en'] as const) {
  test('V4: ' + lang + ' Home keeps distinct named tasks through this project’s widths', async ({ page }, info) => {
    const viewports = sizes[info.project.name] ?? sizes['chromium-phone'];
    const other = lang === 'vi' ? 'en' : 'vi';
    const t = copy[lang];
    await page.setViewportSize({ width: viewports[0][0], height: viewports[0][1] });
    expect((await page.goto('/' + lang + '/?platform=android'))?.status()).toBe(200);
    await page.evaluate(() => document.fonts.ready.then(() => undefined));

    for (const [width, height] of viewports) {
      await test.step(width + '×' + height, async () => {
        const compact = width <= 760;
        await page.setViewportSize({ width, height });
        await expect(page.getByRole('banner')).toBeVisible();
        await expect(page.getByRole('contentinfo')).toBeVisible();
        await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toBeVisible();
        await expect(page.getByRole('banner').getByRole('link', { name: 'VixieAI · ' + t['phase.home'] }))
          .toHaveAttribute('href', '/' + lang + '/?platform=android');

        const nav = page.locator('.mast nav.nav-links');
        if (compact) await expect(nav).toBeHidden();
        else {
          await expect(nav.getByRole('link', { name: t['phase.try'], exact: true })).toBeVisible();
          await expect(nav.getByRole('link', { name: t['phase.help'], exact: true })).toBeVisible();
        }
        const langLink = page.locator(shellLanguage);
        const menu = page.locator(shellMenu);
        await expect(langLink).toHaveCount(1);
        await expect(langLink).toHaveId(compact ? 'actions-language' : 'mast-language');
        await expect(langLink).toHaveAccessibleName(languages[other]);
        await expect(langLink).toHaveAttribute('lang', other);
        await expect(langLink).toHaveAttribute('href', '/' + other + '/?platform=android');
        await expect(menu).toHaveCount(1);
        await expect(menu).toHaveId(compact ? 'actions-menu' : 'mast-menu');
        const download = page.locator('#wallpaper_intro .action-bar > a[data-download]');
        await expect(download).toHaveAccessibleName(t['phase.download'] + ' · Android');
        await expect(download).toHaveAttribute('href', '/' + lang + '/download/?platform=android');
        await topGeometry(page);
      });
    }
    const trigger = page.locator(shellMenu);
    await trigger.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Menu', exact: true });
    await expect(dialog).toBeVisible();
    await expect(page.locator('#sheet-close')).toBeFocused();
    await expect(dialog.getByRole('link', { name: t['phase.help'], exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
    await page.locator(shellLanguage).press('Enter');
    await expect(page).toHaveURL(url => url.pathname === '/' + other + '/' && url.searchParams.get('platform') === 'android' &&
      !url.searchParams.has('resume'));
    await expect(page.locator('html')).toHaveAttribute('lang', other);
  });
}

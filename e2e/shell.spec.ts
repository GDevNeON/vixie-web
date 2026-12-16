import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { en, vi } from '../src/i18n/phase';

const copy = { en, vi };

test('Visible shell landmarks are unique, with named logo, Download and real modal controls', async ({ page }) => {
  for (const lang of ['en', 'vi'] as const) {
    const t = copy[lang];
    await page.goto('/' + lang + '/?platform=android');
    for (const role of ['banner', 'main', 'contentinfo'] as const) {
      const region = page.getByRole(role);
      await expect(region).toHaveCount(1);
      await expect(region).toBeVisible();
    }
    await expect(page.getByRole('banner').getByRole('link', { name: 'VixieAI · ' + t['phase.home'] })).toBeVisible();
    const nav = page.locator('.mast nav.nav-links');
    if (page.viewportSize()!.width <= 760) {
      await expect(nav).toBeHidden();
    } else {
      await expect(nav.getByRole('link', { name: t['phase.help'], exact: true })).toBeVisible();
    }
    const primary = page.locator('#wallpaper_intro .action-bar > a[data-download]');
    await expect(primary).toHaveAccessibleName(t['phase.download'] + ' · Android');
    await expect(primary).toHaveAttribute('href', '/' + lang + '/download/?platform=android');

    const opener = page.locator(':is(.mast,#wallpaper_intro .action-bar) [data-menu]:visible');
    await expect(opener).toHaveCount(1);
    await opener.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Menu', exact: true });
    await expect(dialog.getByRole('link', { name: t['phase.help'], exact: true }))
      .toHaveAttribute('href', '/' + lang + '/docs/?platform=android');
    await expect(dialog.locator('#sheet-close')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(opener).toBeFocused();
  }
});

test('Wheel and keyboard scroll the actual page without a blocking loader', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/en/?platform=android');
  await expect(page.locator('.page-loader,main[inert]')).toHaveCount(0);
  const before = await page.evaluate(() => scrollY);
  const view = page.viewportSize()!;
  await page.mouse.move(view.width / 2, view.height / 2);
  await page.mouse.wheel(0, 1200);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(before + 200);
  await page.keyboard.press('End');
  await expect.poll(() => page.evaluate(() => {
    const root = document.scrollingElement!;
    return root.scrollHeight - root.clientHeight - root.scrollTop;
  })).toBeLessThanOrEqual(2);
  const language = page.locator('#footer-language');
  await expect(language).toHaveAccessibleName('Tiếng Việt');
  await expect(language).toBeInViewport({ ratio: .99 });
  if (view.width <= 760) {
    const dock = page.locator('#wallpaper_intro .action-bar.docked');
    await expect(dock).toBeVisible();
    const end = (await language.boundingBox())!;
    expect(end.y + end.height).toBeLessThanOrEqual((await dock.boundingBox())!.y + 1);
  }
});

for (const lang of ['en', 'vi'] as const) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test('A05/A21: one trusted End clears the cold phone footer · ' + lang + ' ' + colorScheme, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      // Normal motion is intentional: native End can travel toward the old
      // maximum before the first fixed dock reserves its own height.
      await page.emulateMedia({ colorScheme, reducedMotion: 'no-preference' });
      expect((await page.goto('/' + lang + '/?platform=android'))?.status()).toBe(200);
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      const root = page.locator('html');
      await expect(root).toHaveAttribute('data-shell-ready', '');
      await expect(root).toHaveAttribute('data-motion', 'normal');
      if (colorScheme === 'dark') await expect(root).toHaveClass(/\bdark\b/);
      else await expect(root).not.toHaveClass(/\bdark\b/);

      const dock = page.locator('#wallpaper_intro .action-bar.docked');
      await expect(dock).toHaveCount(0);
      const before = await page.evaluate(() => {
        const scroller = document.scrollingElement!;
        const seen: KeyboardEvent[] = [];
        Reflect.set(window, '__testColdEnd', seen);
        window.addEventListener('keydown', event => {
          if (event.key === 'End') seen.push(event);
        }, { passive: true });
        return { scroll: scroller.scrollTop, max: scroller.scrollHeight - scroller.clientHeight };
      });
      expect(before.scroll).toBe(0);
      expect(before.max).toBeGreaterThan(844);

      // One actual key, with no preparatory wheel or focus/scroll helper.
      await page.keyboard.press('End');
      await expect(dock).toBeVisible();
      await expect.poll(() => page.evaluate(oldMax => {
        const scroller = document.scrollingElement!;
        const max = scroller.scrollHeight - scroller.clientHeight;
        const bar = document.querySelector('#wallpaper_intro .action-bar.docked')?.getBoundingClientRect();
        const mark = document.querySelector('#site_footer .signature svg.wordmark')?.getBoundingClientRect();
        const link = document.querySelector('#footer-language')?.getBoundingClientRect();
        const halo = 6; // Space for the 2px keyboard outline plus its 4px offset.
        return {
          reserved: max > oldMax,
          atBottom: Math.abs(max - scroller.scrollTop) <= 2,
          completeWordmark: Boolean(bar && mark && mark.width > 0 && mark.height > 0 &&
            mark.top >= -1 && mark.bottom <= bar.top + 1),
          languageHaloClear: Boolean(bar && link && link.width > 0 && link.height > 0 &&
            link.left - halo >= -1 && link.right + halo <= innerWidth + 1 &&
            link.top - halo >= -1 && link.bottom + halo <= bar.top + 1),
        };
      }, before.max)).toEqual({
        reserved: true, atBottom: true, completeWordmark: true, languageHaloClear: true,
      });
      const keys = await page.evaluate(() => (Reflect.get(window, '__testColdEnd') as KeyboardEvent[])
        .map(event => ({ trusted: event.isTrusted, canceled: event.defaultPrevented })));
      expect(keys).toEqual([{ trusted: true, canceled: false }]);
    });
  }
}

test('Two localized font preloads complete locally; no remote or unrequested heavy transfer', async ({ page, baseURL }) => {
  const site = new URL(baseURL!).origin;
  const remote = new Set<string>();
  const requested = new Set<string>();
  const finished = new Set<string>();
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== site) {
      remote.add(url.href);
      return route.abort();
    }
    return route.continue();
  });
  page.on('request', request => { requested.add(request.url()); });
  page.on('requestfinished', request => { finished.add(request.url()); });
  for (const [lang, subset] of [['en', 'latin'], ['vi', 'vietnamese']] as const) {
    await page.goto('/' + lang + '/?platform=android');
    const preloads = page.locator('link[rel=preload][as=font]');
    await expect(preloads).toHaveCount(2);
    const expected = [400, 600].map(weight =>
      new URL('/fonts/ibm-plex-sans-' + subset + '-' + weight + '-normal.woff2', site).href);
    expect(await preloads.evaluateAll(nodes => nodes.map(el => (el as HTMLLinkElement).href))).toEqual(expected);
    await expect.poll(() => expected.filter(url => !finished.has(url))).toEqual([]);
    const optional = await page.locator('img[data-full-android],img[data-full-windows]').evaluateAll(images =>
      images.flatMap(el => ['data-full-android', 'data-full-windows'].flatMap(attr => {
        const source = el.getAttribute(attr);
        return source ? [new URL(source, location.href).href] : [];
      }))
    );
    expect(optional.filter(url => requested.has(url))).toEqual([]);
    expect([...remote]).toEqual([]);
    expect(await page.content()).not.toMatch(/googleapis|gstatic|googletagmanager|gtag\.js|partytown/i);
  }
});

test('built HTML carries zero analytics strings (F14, V10)', async () => {
  const dist = join(process.cwd(), 'dist');
  const files = [
    'index.html',
    '404.html',
    'en/index.html',
    'vi/index.html',
    'en/download/index.html',
    'vi/download/index.html',
    'en/docs/index.html',
    'vi/docs/index.html',
    'en/404/index.html',
    'vi/404/index.html',
  ];
  const re =
    /googleapis|gstatic|googletagmanager|gtag\.js|google-analytics|analytics\.js|partytown|plausible|umami|hotjar|segment\.io|mixpanel/i;
  for (const f of files) {
    const html = readFileSync(join(dist, f), 'utf8');
    expect(html, `${f} must ship zero analytics strings`).not.toMatch(re);
  }
});

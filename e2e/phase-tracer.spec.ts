import { statSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { en, vi } from '../src/i18n/phase';

test.use({ reducedMotion: 'reduce', launchOptions: { args: ['--disable-webgl'] } });

const androidStatus = '/vi/download/?platform=android';
const opening = '#wallpaper_intro';
const primary = opening + ' .action-slot > .action-bar a[data-download]';
const feedPath = '/release-news.json';
const installer = /\.(?:apk|aab|exe|msi|msix(?:bundle)?|appinstaller|zip)(?:[?#]|$)/i;

async function expectFrame(page: Page, lang: 'en' | 'vi', os: 'android' | 'windows') {
  const copy = lang === 'vi' ? vi : en;
  await expect(page.locator('html')).toHaveAttribute('lang', lang);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /\bnoindex\b/);
  await expect(page.locator('a.skip[href="#main"]')).toHaveAccessibleName(copy['phase.skip']);
  await expect(page.locator('header .mast .logo')).toBeVisible();
  await expect(page.locator('footer#site_footer .signature')).toBeVisible();
  expect(await page.locator('main#main > section').evaluateAll(nodes => nodes.map(node => node.id)))
    .toEqual(['wallpaper_intro', 'companion_response', 'device_comparison', 'wallpaper_setup', 'cost_and_download']);
  await expect(page.locator('h1')).toHaveAccessibleName(copy[os === 'android' ? 'phase.androidTitle' : 'phase.windowsTitle']);
  await expect(page.locator('#companion_response h2')).toHaveAccessibleName(copy['phase.response']);
  await expect(page.locator('#device_comparison h2')).toHaveAccessibleName(copy['phase.compare']);
  await expect(page.locator('#wallpaper_setup h2')).toHaveAccessibleName(/\S/);
  await expect(page.locator('#cost_and_download h2')).toHaveAccessibleName(copy['phase.price']);
  await expect(page.locator(opening + ' .lead')).toHaveText(copy['phase.intro']);
  await expect(page.locator(opening + ' a[data-download]')).toHaveCount(1);
  await expect(page.locator(primary)).toBeVisible();
  await expect(page.locator(primary)).toHaveAttribute('href', '/' + lang + '/download/?platform=' + os);
}

async function expectStatus(page: Page, os: 'android' | 'windows') {
  await expect(page.locator('h1')).toHaveAccessibleName(vi['phase.downloadTitle']);
  await expect(page.locator('input[name="download"]:checked')).toHaveValue(os);
  for (const device of ['Android', 'Windows']) {
    const fact = page.locator('[data-status="' + device.toLowerCase() + '"]');
    await expect(fact).toBeVisible();
    await expect(fact).toHaveText(vi['phase.unverified'].replace('{os}', device));
  }
  await expect(page.locator('a[download]')).toHaveCount(0);
  const destinations = await page.locator('a[href]').evaluateAll(links => links.map(link => new URL(link.getAttribute('href')!, document.baseURI).href));
  expect(destinations.filter(url => installer.test(url))).toEqual([]);
}

test('Cold root to VI to Android status and back without WebGL, optional media or installers', async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'languages', { value: ['fr', 'vi-VN', 'en-US'] });
  });
  const feed = new URL(feedPath, baseURL);
  const requested = new Set<string>();
  const unexpected: string[] = [];
  page.on('pageerror', error => unexpected.push(error.message));
  page.on('download', download => unexpected.push(download.url()));
  page.on('request', request => {
    const url = new URL(request.url());
    if (!/^https?:$/.test(url.protocol)) return;
    requested.add(url.origin + url.pathname);
    const type = request.resourceType();
    if (url.origin !== feed.origin || installer.test(url.pathname) || type === 'media' ||
      /\.(?:moc3|model3\.json|motion3\.json|glb|gltf|vrm|wasm|mp4|webm|mp3|wav)$/i.test(url.pathname) ||
      (['fetch', 'xhr'].includes(type) && url.pathname !== feedPath)) {
      unexpected.push(request.url());
    }
  });

  // Observe real responses from both documents; do not intercept the happy path.
  const [homeFeed] = await Promise.all([
    page.waitForResponse(feed.href),
    page.goto('/', { waitUntil: 'commit' }),
  ]);
  expect(homeFeed.ok()).toBe(true);
  await expect(page).toHaveURL('/vi/');
  expect(await page.evaluate(() => ['webgl', 'webgl2'].every(
    kind => document.createElement('canvas').getContext(kind) === null,
  ))).toBe(true);
  await expectFrame(page, 'vi', 'windows');
  const optional = await page.locator('[data-full-android], [data-full-windows]').evaluateAll(nodes =>
    nodes.flatMap(node => ['data-full-android', 'data-full-windows'].flatMap(key => {
      const src = node.getAttribute(key);
      return src ? [new URL(src, document.baseURI).pathname] : [];
    })),
  );
  const intro = page.locator(opening);
  await expect(intro.getByRole('radio', { name: /Windows/ })).toBeChecked();
  const storedOS = () => page.evaluate(() => localStorage.getItem('vixie.platform'));
  expect(await storedOS()).toBeNull();
  await intro.getByRole('radio', { name: /Android/ }).check();
  await expect(page).toHaveURL('/vi/?platform=android');
  expect(await storedOS()).toBe('android');
  const download = page.locator(primary);
  await expect(download).toHaveAccessibleName(vi['phase.download'] + ' · Android');
  await expect(download).toHaveAttribute('href', androidStatus);
  await expect(page.locator('#cost_and_download a[data-download]')).toHaveAttribute('href', androidStatus);
  const [statusFeed] = await Promise.all([page.waitForResponse(feed.href), download.click()]);
  await expect(page).toHaveURL(androidStatus);
  expect(statusFeed.ok()).toBe(true);
  expect(statusFeed.request().method()).toBe('GET');
  expect(await statusFeed.json()).toMatchObject({ platforms: { android: 'unverified', windows: 'unverified' } });
  await expectStatus(page, 'android');
  await page.reload();
  await expect(page).toHaveURL(androidStatus);
  await expectStatus(page, 'android');
  await page.goBack();
  await expect(page).toHaveURL('/vi/?platform=android');
  await expectFrame(page, 'vi', 'android');
  await expect(intro.getByRole('radio', { name: /Android/ })).toBeChecked();

  await page.goto('/vi/download/?platform=windows');
  await expectStatus(page, 'windows');
  expect(await storedOS()).toBe('android');
  await page.goto('/vi/download/');
  await expectStatus(page, 'android');
  expect(optional.filter(path => requested.has(feed.origin + path))).toEqual([]);
  expect(unexpected).toEqual([]);
});

test('C.loading: Android Download works while the opening bitmap and status feed are pending', async ({ page }) => {
  const gate = Promise.withResolvers<void>();
  const held = new Set<string>();
  await page.route(url => url.pathname === feedPath || /\.webp$/i.test(url.pathname), async route => {
    held.add(route.request().url());
    await gate.promise;
    await route.continue();
  });
  try {
    await page.goto('/vi/?platform=android', { waitUntil: 'domcontentloaded' });
    const intro = page.locator(opening);
    const localReview = process.env.VIXIE_REVIEW === '1' &&
      process.env.VIXIE_PUBLIC !== '1' && process.env.VERCEL !== '1' && !Object.hasOwn(process.env, 'VERCEL_URL');
    const androidHero = localReview
      ? statSync(new URL('../src/assets/phase-01/android_wallpaper_dozing.webp', import.meta.url), { throwIfNoEntry: false })
      : undefined;
    const expectBitmap = !!androidHero?.isFile() && androidHero.size > 0;
    const picture = intro.locator('img.wallpaper[data-android]:not([data-android=""])');
    if (expectBitmap || await picture.count()) {
      await expect(picture, 'An eligible Android hero must make a bitmap request in local review').toHaveCount(1);
      const bitmap = await picture.evaluate(img => (img as HTMLImageElement).src);
      await expect.poll(() => held.has(bitmap)).toBe(true);
      await expect(picture).toHaveJSProperty('complete', false);
    } else {
      // A safe public build can omit uncleared art, never the fallback or actions.
      await expect(intro.locator('.image-fallback')).toBeVisible();
    }
    await expect.poll(() => held.has(new URL(feedPath, page.url()).href)).toBe(true);
    for (const device of ['Android', 'Windows']) {
      await expect(intro.getByRole('radio', { name: new RegExp(device) })).toBeEnabled();
    }
    await expect(page.locator('#availability')).toHaveText(vi['phase.pending'].replace('{os}', 'Android'), { useInnerText: true });
    await expect(page.locator('a[download]')).toHaveCount(0);
    await expect(page.locator(primary)).toHaveAttribute('href', androidStatus);
    await Promise.all([
      page.waitForURL(androidStatus, { waitUntil: 'commit' }),
      page.locator(primary).click({ noWaitAfter: true }),
    ]);
  } finally {
    gate.resolve();
    await page.unrouteAll({ behavior: 'wait' });
  }
  await expectStatus(page, 'android');
});

test('Invalid URL, saved platform and theme fall back to local defaults and same-origin links', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.addInitScript(() => {
    localStorage.setItem('vixie.platform', 'constructor');
    localStorage.setItem('vixie.theme', 'invalid');
  });
  await page.goto('/en/?platform=%2F%2Fevil.invalid%2Ffake.apk');
  const os = page.viewportSize()!.width <= 760 ? 'android' : 'windows';
  await expectFrame(page, 'en', os);
  await expect(page.locator('input[name="intro"]:checked')).toHaveValue(os);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'system');
  await expect(page.locator('input[name="theme"]:checked')).toHaveValue('system');
  await expect(page.locator('html')).toHaveClass(/\bdark\b/);
  const urls = await page.locator('a[data-download], a[data-language]').evaluateAll(links =>
    links.map(link => new URL(link.getAttribute('href')!, document.baseURI)).map(url => [url.origin, url.searchParams.getAll('platform')]),
  );
  for (const link of urls) expect(link).toEqual([new URL(page.url()).origin, [os]]);
});

test('Denied localStorage still carries the chosen Android platform across navigation and reload', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() { throw new DOMException('Storage access denied', 'SecurityError'); },
    });
  });
  await page.goto('/vi/?platform=windows');
  await expect(page.locator('input[name="intro"]:checked')).toHaveValue('windows');
  await page.locator(opening).getByRole('radio', { name: /Android/ }).check();
  await expect(page.locator(primary)).toHaveAttribute('href', androidStatus);
  await page.locator(primary).click();
  await expect(page).toHaveURL(androidStatus);
  await expectStatus(page, 'android');
  await page.reload();
  await expectStatus(page, 'android');
});

import assert from 'node:assert/strict';
import { expect, test, type Page } from '@playwright/test';
import { en, vi } from '../src/i18n/phase';
import { languages, ui } from '../src/i18n/ui';
import { getLangFromUrl, useTranslations, type UIDict } from '../src/i18n/utils';

type Locale = keyof typeof languages;
const localeStrings = { en, vi };
const rawKey = /\bphase\.[a-z][\w-]*\b/i;

test.use({ reducedMotion: 'reduce' });

async function languageLink(page: Page, locale: Locale) {
  const home = /^\/(?:en|vi)\/?$/.test(new URL(page.url()).pathname);
  const compact = await page.evaluate(() => matchMedia('(max-width: 760px)').matches);
  const expected = home
    ? compact ? '.hero .action-bar #actions-language' : '.mast .utilities #mast-language'
    : '.site-nav.inside .action-bar #actions-language';

  // Count all visible candidates first, so an unlabeled duplicate still fails.
  const visible = page.locator(':is(.mast,.hero .action-bar) [data-language]:visible');
  await expect(visible).toHaveCount(1);
  const link = visible.and(page.getByRole('link', { name: languages[locale], exact: true }));
  await expect(link.and(page.locator(expected))).toHaveCount(1);
  await expect(link).toHaveText(languages[locale]);
  await expect(link).toHaveAttribute('lang', locale);
  return link;
}

async function switchLanguage(page: Page, locale: Locale, path: string, hash?: string) {
  const link = await languageLink(page, locale);
  // Wait for the phase script to carry the selected platform into the URL
  // before clicking, so this exercises the preference write, not the HTML fallback.
  await expect(link).toHaveAttribute('href', new RegExp('^' + path + '\\?[^#]*\\bplatform=android(?:&|#|$)'));
  await Promise.all([
    page.waitForURL(url => url.pathname === path &&
      url.searchParams.get('platform') === 'android' &&
      !url.searchParams.has('resume') &&
      (hash === undefined || url.hash === hash)),
    link.click(),
  ]);
  await expect(page.locator('html')).toHaveAttribute('lang', locale);
  await expect(page.locator('html')).toHaveAttribute('data-os', 'android');
}

const rootCases = [
  { name: 'first supported regional tag', list: ['fr', 'vi-VN', 'en-US'], saved: null, target: 'vi' },
  { name: 'mixed-case base tag in browser order', list: ['fr', 'eN-gb', 'vI'], saved: null, target: 'en' },
  { name: 'unsupported-only list', list: ['fr-CA', 'ja'], saved: null, target: 'en' },
  { name: 'empty list', list: [], saved: null, target: 'en' },
  { name: 'missing language list', list: null, saved: null, target: 'vi' },
  { name: 'invalid stored locale', list: ['fr', 'vI-vN', 'en-US'], saved: 'EN', target: 'vi' },
  { name: 'valid saved locale outranks browser order', list: ['en-US', 'vi-VN'], saved: 'vi', target: 'vi' },
] as const;

for (const { name, list, saved, target } of rootCases) {
  test('LANG-01: root respects ' + name + ' and keeps query/hash', async ({ page }) => {
    await page.addInitScript(({ list, saved }) => {
      Object.defineProperties(navigator, {
        languages: { value: list ?? undefined },
        language: { value: 'vi-VN' },
      });
      if (saved !== null && location.pathname === '/') {
        localStorage.setItem('vixie.locale', saved);
      }
    }, { list, saved });

    const suffix = '?platform=android&campaign=A%20B&tag=one&tag=two#device_comparison';
    await page.goto('/' + suffix, { waitUntil: 'commit' });
    await expect(page).toHaveURL('/' + target + '/' + suffix);
    await expect(page.locator('html')).toHaveAttribute('lang', target);
    await expect(page.locator('#device_comparison')).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('vixie.locale'))).toBe(saved);
  });
}

test('LANG-02: manual English survives a shared Vietnamese URL and wins at root', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'languages', { value: ['vi-VN', 'en-US'] });
  });
  const saved = () => page.evaluate(() => localStorage.getItem('vixie.locale'));

  await page.goto('/vi/?platform=android');
  expect(await saved()).toBeNull();
  await switchLanguage(page, 'en', '/en/');
  expect(await saved()).toBe('en');

  const shared = '/vi/download/?platform=android#releases';
  await page.goto(shared);
  await expect(page).toHaveURL(shared);
  await expect(page.locator('html')).toHaveAttribute('lang', 'vi');
  await expect(page.locator('h1')).toHaveAccessibleName(vi['phase.downloadTitle']);
  await expect(page.locator('input[name="download"]:checked')).toHaveValue('android');
  expect(await saved()).toBe('en');

  await page.goto('/', { waitUntil: 'commit' });
  await expect(page).toHaveURL('/en/');
  expect(await saved()).toBe('en');
});

for (const [from, to] of [['vi', 'en'], ['en', 'vi']] as const) {
  test('LANG-02: slashless /' + from + ' switches Home without a 404', async ({ page }) => {
    expect((await page.goto('/' + from + '?platform=android'))?.status()).toBe(200);
    await switchLanguage(page, to, '/' + to + '/');
    await expect(page.locator('h1')).toHaveAccessibleName(localeStrings[to]['phase.androidTitle']);
  });
}

test('LANG-02: slashless Download and Docs URLs retain their locale', async ({ page }) => {
  for (const locale of ['en', 'vi'] as const) {
    for (const [route, h1] of [['download', 'phase.downloadTitle'], ['docs', 'phase.help']] as const) {
      const url = '/' + locale + '/' + route;
      await test.step(url, async () => {
        expect((await page.goto(url))?.status()).toBe(200);
        await expect(page.locator('html')).toHaveAttribute('lang', locale);
        await expect(page.locator('h1')).toHaveAccessibleName(localeStrings[locale][h1]);
      });
    }
  }
});

test('LANG-02: slashless Vietnamese Download switches to the English Download route', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  expect((await page.goto('/vi/download?platform=android'))?.status()).toBe(200);
  const link = await languageLink(page, 'en');
  await expect(link).toHaveAttribute('href', /^\/en\/download\/?\?platform=android$/);
  await Promise.all([
    page.waitForURL(url => /^\/en\/download\/?$/.test(url.pathname) &&
      url.searchParams.get('platform') === 'android' && !url.searchParams.has('resume')),
    link.click(),
  ]);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('h1')).toHaveAccessibleName(en['phase.downloadTitle']);
});

test('LANG-02: language switch retains the opening and Download release anchors', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/en/?platform=android#wallpaper_intro');
  await switchLanguage(page, 'vi', '/vi/', '#wallpaper_intro');
  await expect(page.locator('#wallpaper_intro > .hero-copy > h1')).toHaveAccessibleName(vi['phase.androidTitle']);

  await page.goto('/vi/download/?platform=android#releases');
  await switchLanguage(page, 'en', '/en/download/', '#releases');
  await expect(page.locator('#releases')).toHaveText(en['phase.updates']);
  await expect(page.locator('input[name="download"]:checked')).toHaveValue('android');
});

test('L.loading: direct Vietnamese HTML is localized while CSS waits and art fails', async ({ page }) => {
  const cssGate = Promise.withResolvers<void>();
  let heldStyles = 0;
  await page.route('**/*', async route => {
    const type = route.request().resourceType();
    if (type === 'image') {
      await route.abort();
      return;
    }
    if (type === 'stylesheet') {
      heldStyles++;
      await cssGate.promise;
    }
    await route.continue();
  });

  try {
    const response = await page.goto('/vi/?platform=android', { waitUntil: 'commit' });
    expect(response?.status()).toBe(200);
    const html = await response!.text();
    await expect.poll(() => heldStyles).toBeGreaterThan(0);
    expect(html).toContain('<html lang="vi"');
    expect(html).toContain(vi['phase.androidTitle']);
    expect(html).not.toContain(en['phase.androidTitle']);
    cssGate.resolve();
    await expect(page.locator('html')).toHaveAttribute('lang', 'vi');
    await expect(page.locator('h1')).toHaveAccessibleName(vi['phase.androidTitle']);
    await expect(page.locator('#wallpaper_intro .primary[data-download]')).toBeVisible();
    await expect(page.locator('a.skip')).toHaveAttribute('href', '#main');
  } finally {
    cssGate.resolve();
    await page.unrouteAll({ behavior: 'wait' });
  }
});

test('L.error: denied reads fall back to browser order and keep Android on language switch', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'languages', { value: ['fr', 'vi-VN', 'en-US'] });
    if (location.pathname === '/') localStorage.setItem('vixie.locale', 'en');
    const getItem = Storage.prototype.getItem;
    Storage.prototype.getItem = function (this: Storage, key: string) {
      if (this === localStorage && key.startsWith('vixie.')) throw new DOMException('Denied read', 'SecurityError');
      return getItem.call(this, key);
    };
  });

  await page.goto('/?platform=android#wallpaper_intro', { waitUntil: 'commit' });
  await expect(page).toHaveURL('/vi/?platform=android#wallpaper_intro');
  await expect(page.locator('input[name="intro"]:checked')).toHaveValue('android');
  await switchLanguage(page, 'en', '/en/', '#wallpaper_intro');
});

test('L.error: denied writes do not block language navigation or change Android', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'languages', { value: ['en-US'] });
    if (!localStorage.getItem('vixie.locale')) localStorage.setItem('vixie.locale', 'vi');
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (this: Storage, key: string, value: string) {
      if (this === localStorage && key.startsWith('vixie.')) throw new DOMException('Denied write', 'SecurityError');
      setItem.call(this, key, value);
    };
  });

  await page.goto('/vi/download/?platform=android#releases');
  await switchLanguage(page, 'en', '/en/download/', '#releases');
  await expect(page.locator('input[name="download"]:checked')).toHaveValue('android');
  expect(await page.evaluate(() => localStorage.getItem('vixie.locale'))).toBe('vi');

  await page.goto('/', { waitUntil: 'commit' });
  await expect(page).toHaveURL('/vi/');
});

test.describe('No scripting', () => {
  test.use({ javaScriptEnabled: false });

  test('L.loading: root exposes both locale and Download destinations without a redirect', async ({ page }) => {
    expect((await page.goto('/'))?.status()).toBe(200);
    await expect(page).toHaveURL('/');
    for (const lang of ['vi', 'en'] as const) {
      await expect(page.getByRole('link', { name: languages[lang], exact: true })).toHaveAttribute('href', '/' + lang + '/');
      await expect(page.locator('main a[href="/' + lang + '/download/"]')).toBeVisible();
    }

    await page.getByRole('link', { name: languages.vi, exact: true }).click();
    await expect(page).toHaveURL('/vi/');
    await expect(page.locator('h1')).toHaveAccessibleName(vi['phase.androidTitle']);
    const statuses = page.locator('.plain-nav');
    for (const os of ['android', 'windows']) {
      await expect(statuses.locator('a[href="/vi/download/?platform=' + os + '"]')).toBeVisible();
    }
    await statuses.locator('a[href="/vi/download/?platform=android"]').click();
    await expect(page).toHaveURL('/vi/download/?platform=android');
    await expect(page.locator('h1')).toHaveAccessibleName(vi['phase.downloadTitle']);
    await expect(page.locator('a[download]')).toHaveCount(0);
    const fallback = page.locator('footer').getByRole('link', { name: languages.en, exact: true });
    await fallback.click();
    await expect(page).toHaveURL(/\/en\/download\/?(?:[?#].*)?$/);
    await expect(page.locator('h1')).toHaveAccessibleName(en['phase.downloadTitle']);
  });
});

const publicRoutes = [
  { path: '/', titleKey: 'phase.landing', h1Key: 'phase.androidTitle' },
  { path: '/download/', titleKey: 'phase.downloadTitle', h1Key: 'phase.downloadTitle' },
  { path: '/docs/', titleKey: 'phase.help', h1Key: 'phase.help' },
] as const;

for (const locale of ['en', 'vi'] as const) {
  test('LANG-02: ' + locale + ' Home, Download and Help keep localized metadata and usable landmarks', async ({ page }) => {
    const copy = localeStrings[locale];
    const other = locale === 'en' ? 'vi' : 'en';
    for (const { path, titleKey, h1Key } of publicRoutes) {
      await test.step(path, async () => {
        expect((await page.goto('/' + locale + path + '?platform=android'))?.status()).toBe(200);
        await expect(page.locator('html')).toHaveAttribute('lang', locale);
        await expect(page).toHaveTitle(path === '/' ? 'VixieAI | ' + copy[titleKey] : copy[titleKey] + ' | VixieAI');
        await expect(page.locator('h1')).toHaveCount(1);
        await expect(page.locator('h1')).toHaveAccessibleName(copy[h1Key]);
        await expect(page.locator('a.skip[href="#main"]')).toHaveAccessibleName(copy['phase.skip']);
        await expect(page.locator('main#main')).toBeVisible();
        await languageLink(page, other);
        await expect(page.locator('footer').getByRole('link', { name: languages[other], exact: true })).toHaveAttribute('lang', other);
        for (const tag of ['en', 'vi', 'x-default']) {
          const alt = page.locator('link[rel="alternate"][hreflang="' + tag + '"]');
          await expect(alt).toHaveCount(1);
          const url = new URL((await alt.getAttribute('href'))!);
          expect(url.pathname.replace(/\/?$/, '/')).toBe('/' + (tag === 'x-default' ? 'en' : tag) + path);
          expect(url.search + url.hash).toBe('');
        }
        expect(await page.locator('body').innerText()).not.toMatch(rawKey);
        const localizedAttrs = await page.locator('[aria-label], [alt], meta[name="description"]').evaluateAll(nodes =>
          nodes.flatMap(node => ['aria-label', 'alt', 'content'].map(key => node.getAttribute(key) ?? '')),
        );
        for (const value of localizedAttrs) expect(value).not.toMatch(rawKey);
        await expect(page.locator('.page-loader, main[inert], script[src$="/loading.js"]')).toHaveCount(0);
      });
    }
  });
}

test('Legacy unprefixed /tokens is still a 404', async ({ page }) => {
  expect((await page.goto('/tokens'))?.status()).toBe(404);
});

const slots = (value: string) => [...value.matchAll(/\{([^{}]+)\}/g)].map(match => match[1]).sort();

function expectLocaleParity(a: Record<string, string>, b: Record<string, string>) {
  assert.deepEqual(Object.keys(a).sort(), Object.keys(b).sort(), 'key sets match in both directions');
  for (const key of Object.keys(a)) {
    for (const text of [a[key], b[key]]) {
      assert.ok(text.trim(), key + ' must contain copy');
      assert.ok(!rawKey.test(text) && !text.includes('\uFFFD'), key + ' must not be raw or garbled');
    }
    assert.deepEqual(slots(a[key]), slots(b[key]), key + ' placeholder multisets');
  }
}

test('Locale dictionaries have matching keys and placeholders; in-memory negatives fail', () => {
  expectLocaleParity(en, vi);
  expectLocaleParity(ui.en, ui.vi);
  expect(() => expectLocaleParity(en, { ...vi, 'phase.unmapped': 'unexpected key' })).toThrow(/key sets/);
  for (const fallback of ['Missing slot', 'Duplicate {os} {os}']) {
    expect(() => expectLocaleParity(en, { ...vi, 'phase.pending': fallback })).toThrow(/placeholder multisets/);
  }
  // Recheck the unchanged originals after the deliberately broken fixtures.
  expectLocaleParity(en, vi);
});

test('Locale lookup ignores inherited names and substitutes literal text once', () => {
  for (const [path, expected] of [
    ['/vi/', 'vi'], ['/en/docs/', 'en'], ['/zz/', 'en'],
    ['/constructor/', 'en'], ['/__proto__/', 'en'], ['/toString/', 'en'],
  ]) {
    expect(getLangFromUrl(new URL(path, 'https://vixie.test'))).toBe(expected);
  }

  for (const locale of ['en', 'vi'] as const) {
    const t = useTranslations(locale);
    for (const key of ['phase.unmapped', 'constructor', '__proto__', 'toString']) {
      expect(() => t(key as keyof UIDict)).toThrow(/Missing translation/);
    }
    expect(() => t('phase.pending')).toThrow(/Missing placeholder/);
    expect(() => t('phase.pending', Object.create({ os: 'Android' }))).toThrow(/Missing placeholder/);
    const literal = '$& {os}';
    expect(t('phase.pending', { os: literal })).toBe(localeStrings[locale]['phase.pending'].replace('{os}', () => literal));
  }
});

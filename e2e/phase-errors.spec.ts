import { expect, test as base, type Page } from '@playwright/test';
import { en, vi } from '../src/i18n/phase';

const copy = { en, vi };
type Locale = keyof typeof copy;
type Kind = 'android' | 'unknown';
const locales = ['vi', 'en'] as const;
const androidMiss = (lang: Locale) => '/' + lang + '/docs/android/missing/';
const template = (lang: Locale, kind: Kind) => '/' + lang + '/404/' + (kind === 'android' ? 'android/' : '');
const recovery = 'main#main [data-error-document]';
const reasons = (lang: Locale) => '.error-reason[lang="' + lang + '"]';

// Observe real preview requests. Never fulfill a navigation with a synthetic 404.
const test = base.extend({
  page: async ({ page, baseURL }, use) => {
    const errors: string[] = [];
    const origin = new URL(baseURL!).origin;
    page.on('pageerror', error => errors.push(error.message));
    page.on('download', item => errors.push(item.url()));
    page.on('request', request => {
      const url = new URL(request.url());
      if (url.origin !== origin || /\.(apk|aab|exe|msi|msix|zip)$/i.test(url.pathname)) errors.push(url.href);
    });
    await use(page);
    expect(errors).toEqual([]);
  },
});
test.use({ reducedMotion: 'reduce' });

async function open(page: Page, path: string, status: 200 | 404 = 404) {
  const response = await page.goto(path);
  expect(response?.status()).toBe(status);
  expect(response?.request().redirectedFrom()).toBeNull();
  expect(response?.headers()['content-type']).toMatch(/^text\/html\b/i);
  await expect(page).toHaveURL(path);
}

async function checkDocument(page: Page, lang: Locale, kind: Kind, bilingual = false) {
  const heading = copy[lang][kind === 'android' ? 'phase.androidMissing' : 'phase.notFound'];
  await expect(page.locator('html')).toHaveAttribute('lang', lang);
  await expect(page).toHaveTitle(heading + ' | VixieAI');
  await expect(page.getByRole('main')).toHaveCount(1);
  await expect(page.locator('h1')).toHaveCount(1);
  const section = page.locator(recovery);
  await expect(section).toHaveAttribute('data-error-document', lang);
  await expect(section).toHaveAttribute('data-error-kind', kind);
  await expect(section.getByRole('heading', { level: 1 })).toHaveText(heading);
  await expect(section.locator('.error-reason')).toHaveCount(bilingual ? 2 : 1);
  const os = await page.locator('html').getAttribute('data-os');
  if (os !== null) expect(['android', 'windows']).toContain(os);
  for (const locale of bilingual ? locales : [lang]) {
    const t = copy[locale];
    const block = section.locator(reasons(locale));
    const reason = block.locator('[data-error-reason]');
    await expect(reason).toBeVisible();
    await expect(reason).toHaveText(t[kind === 'android' ? 'phase.androidMissingBody' : 'phase.missing']);
    const links = block.getByRole('link');
    await expect(links).toHaveCount(3);
    const labels = [t['phase.openHelp'], t['phase.back'], t['phase.download']];
    for (const [i, suffix] of ['docs/', '', 'download/'].entries()) {
      const link = links.nth(i);
      await expect(link).toBeVisible();
      await expect(link).toHaveText(labels[i]);
      if (i !== 2) await expect(link).toHaveAccessibleName(labels[i]);
      const query = os ? '?platform=' + os : i === 2 ? '?platform=android' : '';
      await expect(link).toHaveAttribute('href', '/' + locale + '/' + suffix + query);
    }
  }
  await expect(section.locator('[download], [target="_blank"], button')).toHaveCount(0);
}

// Capture before the deferred module runs. A rejected translation must not
// leave the original shell half-initialized, or bootstrap it twice.
async function watch(page: Page) {
  const requests: string[] = [];
  page.on('request', request => {
    if (request.resourceType() === 'fetch') requests.push(request.url());
  });
  await page.addInitScript(() => {
    document.addEventListener('vixie:ready', () => performance.mark('shell-ready'), true);
  });
  return async (path: string, expected?: string) => {
    await expect.poll(() => page.evaluate(() => performance.getEntriesByName('shell-ready').length)).toBe(1);
    await expect(page).toHaveURL(path);
    expect(requests).toEqual(expected ? [new URL(expected, page.url()).href] : []);
  };
}

for (const lang of locales) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(lang + ' cold Android miss: real 404, Help first, ' + colorScheme, async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      const ready = await watch(page);
      const path = androidMiss(lang);
      await open(page, path);
      await ready(path, template(lang, 'android'));
      await checkDocument(page, lang, 'android');
      expect(await page.locator('html').evaluate(root => root.classList.contains('dark'))).toBe(colorScheme === 'dark');
      expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
      await page.locator(recovery).getByRole('link').first().click();
      await expect(page).toHaveURL(url => url.pathname === '/' + lang + '/docs/');
      await expect(page.locator('body')).toHaveAttribute('data-page', 'docs');
    });
  }
}

test.describe('Static preview without JavaScript or optional media', () => {
  test.use({ javaScriptEnabled: false });
  test.beforeEach(async ({ page }) => {
    await page.route(/\.(png|jpe?g|webp|avif|svg|woff2|glb)(\?|$)/i, route => route.abort());
  });
  for (const lang of locales) {
    for (const kind of ['android', 'unknown'] as const) {
      test(lang + ' ' + kind + ' template is an addressable document', async ({ page }) => {
        await open(page, template(lang, kind), 200);
        await checkDocument(page, lang, kind);
      });
    }

    test(lang + ' missing route: preview returns bilingual HTML at status 404', async ({ page }) => {
      await open(page, androidMiss(lang));
      await checkDocument(page, 'en', 'unknown', true);
      await page.locator(reasons(lang)).getByRole('link').first().click();
      await expect(page).toHaveURL('/' + lang + '/docs/');
      await expect(page.locator('body')).toHaveAttribute('data-page', 'docs');
    });
  }
});

for (const path of [
  '/en/unknown/',
  '/fr/docs/android/missing/',
  '/en/docs/androidish/missing/',
  '/en/unknown/?platform=android&guide=/docs/android/missing/#android',
  '/vi/unknown/',
  '/vi/unknown/?platform=%E0%A4%A&lang=fr&topic=android',
]) {
  test('Only confirmed path segments choose locale and guide: ' + path, async ({ page }) => {
    const ready = await watch(page);
    const lang = path.startsWith('/vi/') ? 'vi' : 'en';
    await open(page, path);
    await ready(path, lang === 'vi' ? template('vi', 'unknown') : undefined);
    await checkDocument(page, lang, 'unknown', lang === 'en');
  });
}

test('A long miss stays private and readable without storage', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { get() { throw new Error('Unavailable'); } });
  });
  const ready = await watch(page);
  const path = '/vi/link-sentinel-' + 'x'.repeat(1200) + '/?platform=windows';
  await open(page, path);
  await ready(path, template('vi', 'unknown'));
  await checkDocument(page, 'vi', 'unknown');
  await expect(page.locator('html')).toHaveAttribute('data-os', 'windows');
  await expect(page.locator('body')).not.toContainText('link-sentinel');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

const translated = template('vi', 'android');
for (const problem of ['network', 'status', 'type', 'language', 'marker', 'kind'] as const) {
  test('Rejected translation keeps bilingual exits: ' + problem, async ({ page }) => {
    const ready = await watch(page);
    await page.route(translated, async route => {
      if (route.request().resourceType() !== 'fetch') return route.continue();
      if (problem === 'network') return route.abort();
      const response = await route.fetch({ maxRedirects: 0 });
      if (problem === 'status') return route.fulfill({ response, status: 503 });
      if (problem === 'type') return route.fulfill({ response, contentType: 'text/plain' });
      const html = await response.text();
      const body = problem === 'language' ? html.replace(/(<html\b[^>]*\blang=")vi"/, '$1en"')
        : problem === 'marker' ? html.replace('data-error-document="vi"', 'data-error-document="en"')
        : html.replace('data-error-kind="android"', 'data-error-kind="unknown"');
      expect(body).not.toBe(html);
      await route.fulfill({ response, body });
    });
    const path = androidMiss('vi');
    await open(page, path);
    await ready(path, translated);
    await checkDocument(page, 'en', 'unknown', true);
  });
}

test('Late translation cannot replace the link a visitor already focused', async ({ page }) => {
  const ready = await watch(page);
  let release!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  await page.route(translated, async route => {
    if (route.request().resourceType() !== 'fetch') return route.continue();
    await hold;
    await route.continue();
  });
  const path = androidMiss('vi');
  const request = page.waitForRequest(translated);
  const response = page.waitForResponse(translated);
  const help = page.locator(reasons('vi')).getByRole('link').first();
  try {
    const original = await page.goto(path, { waitUntil: 'commit' });
    expect(original?.status()).toBe(404);
    await request;
    await help.focus();
    await expect(help).toBeFocused();
  } finally {
    release();
  }
  expect((await response).status()).toBe(200);
  await ready(path, translated);
  await checkDocument(page, 'en', 'unknown', true);
  await expect(help).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(url => url.pathname === '/vi/docs/');
});

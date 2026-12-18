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

async function checkDocument(page: Page, lang: Locale, kind: Kind, bilingual = false, localTitle?: { locale: Locale; kind: Kind }) {
  const heading = copy[localTitle?.locale ?? lang][(localTitle?.kind ?? kind) === 'android' ? 'phase.androidMissing' : 'phase.notFound'];
  // A parser-localized known VI root is still the original bilingual en/unknown template.
  await expect(page.locator('html')).toHaveAttribute('lang', localTitle?.locale ?? lang);
  await expect(page).toHaveTitle(heading + ' | VixieAI');
  await expect(page.getByRole('main')).toHaveCount(1);
  await expect(page.locator('h1')).toHaveCount(1);
  const section = page.locator(recovery);
  await expect(section).toHaveAttribute('data-error-document', lang);
  await expect(section).toHaveAttribute('data-error-kind', kind);
  await expect(section.getByRole('heading', { level: 1 })).toHaveText(heading);
  if (localTitle) await expect(section.locator('h1')).toHaveAttribute('lang', localTitle.locale);
  await expect(section.locator('.error-reason')).toHaveCount(bilingual ? 2 : 1);
  const os = await page.locator('html').getAttribute('data-os');
  if (os !== null) expect(['android', 'windows']).toContain(os);
  for (const locale of bilingual ? locales : [lang]) {
    const t = copy[locale];
    const block = section.locator(reasons(locale));
    const reason = block.locator('[data-error-reason]');
    await expect(reason).toBeVisible();
    const reasonKind = localTitle?.locale === locale ? localTitle.kind : kind;
    await expect(reason).toHaveText(t[reasonKind === 'android' ? 'phase.androidMissingBody' : 'phase.missing']);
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
    test('E.error: ' + lang + ' cold Android miss: real 404, Help first, ' + colorScheme, async ({ page }) => {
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
      test('E.loading: ' + lang + ' ' + kind + ' template is an addressable document', async ({ page }) => {
        await open(page, template(lang, kind), 200);
        await checkDocument(page, lang, kind);
      });
    }

    test('E.loading: ' + lang + ' missing route: preview returns bilingual HTML at status 404', async ({ page }) => {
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
  test('E.error: Only confirmed path segments choose locale and guide: ' + path, async ({ page }) => {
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
  test('E.error: Rejected translation keeps bilingual exits: ' + problem, async ({ page }) => {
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
    await checkDocument(page, 'en', 'unknown', true, { locale: 'vi', kind: 'android' });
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
  await checkDocument(page, 'en', 'unknown', true, { locale: 'vi', kind: 'android' });
  await expect(help).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(url => url.pathname === '/vi/docs/');
});

for (const [kind, missing] of [['android', androidMiss('vi')], ['unknown', '/vi/docs/androidish/missing/']] as const) {
  test('E.loading: first visible VI ' + kind + ' heading is local even while enhancement is held', async ({ page, baseURL }) => {
    const title = copy.vi[kind === 'android' ? 'phase.androidMissing' : 'phase.notFound'];
    const path = missing + '?platform=windows';
    const actual = new URL(template('vi', kind), baseURL!).href;
    const ready = await watch(page);
    type VisibleTitle = { at: number; text: string; count: number; title: string; lang: string; lines: number; duplicate: boolean };
    await page.addInitScript(() => {
      const visible: VisibleTitle[] = [];
      Reflect.set(window, '__firstNativeRecoveryTitle', visible);
      let count = 0;
      const read = () => {
        if (++count <= 420) requestAnimationFrame(read);
        const h1 = document.querySelector<HTMLElement>('#main [data-error-document] > h1');
        if (!h1 || visible.length >= 120 || getComputedStyle(h1).visibility !== 'visible' ||
            Number(getComputedStyle(h1).opacity) <= 0) return;
        const range = document.createRange();
        range.selectNodeContents(h1);
        const ink = [...range.getClientRects()].filter(r => r.width > 0 && r.height > 0 &&
          r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight);
        if (!ink.length) return;
        const text = h1.innerText.trim();
        const h2 = h1.parentElement?.querySelector<HTMLElement>(':scope > .error-reason[lang="vi"] > h2');
        const duplicate = !!h2 && h2.textContent?.trim() === text && h2.getClientRects().length > 0 &&
          getComputedStyle(h2).visibility === 'visible' && Number(getComputedStyle(h2).opacity) > 0;
        visible.push({ at: performance.now(), text, count: document.querySelectorAll('h1').length,
          title: document.title, lang: h1.closest('[lang]')?.getAttribute('lang') ?? '', lines: ink.length, duplicate });
      };
      requestAnimationFrame(read);
    });
    let release!: () => void;
    const held = new Promise<void>(resolve => { release = resolve; });
    await page.route(actual, async route => {
      if (route.request().resourceType() !== 'fetch') return route.continue();
      await held;
      await route.continue();
    });
    const navigations: number[] = [];
    page.on('response', response => {
      if (response.request().isNavigationRequest() && response.url() === new URL(path, baseURL!).href)
        navigations.push(response.status());
    });
    const request = page.waitForRequest(req => req.resourceType() === 'fetch' && req.url() === actual);
    const enhancement = page.waitForResponse(res => res.url() === actual);
    const samples = () => page.evaluate(() => Reflect.get(window, '__firstNativeRecoveryTitle') as VisibleTitle[]);
    const assertPaint = (label: string, rows: VisibleTitle[]) => {
      expect(rows.length, label + ': no native title ink frame').toBeGreaterThan(0);
      expect(rows.filter(f => f.text !== title || f.count !== 1 || f.title !== title + ' | VixieAI' ||
        f.lang !== 'vi' || f.lines <= 0 || f.duplicate), label + ': raw mismatched native ink frames').toEqual([]);
    };
    try {
      const original = await page.goto(path, { waitUntil: 'commit' });
      expect(original?.status()).toBe(404);
      expect(original?.request().redirectedFrom()).toBeNull();
      expect(original?.headers()['content-type']).toMatch(/^text\/html\b/i);
      await expect(page).toHaveURL(path);
      await request;
      await expect.poll(async () => (await samples()).length, { message: 'native parser text must produce an actual visible ink frame' })
        .toBeGreaterThan(0);
      assertPaint('localized fetch held: ' + kind, await samples());
      await expect(page.locator('html')).toHaveAttribute('lang', 'vi');
      await expect(page.locator(recovery)).toHaveAttribute('data-error-document', 'en');
      await expect(page.locator(recovery)).toHaveAttribute('data-error-kind', 'unknown');
      await expect(page.locator(recovery)).toHaveAttribute('data-recovery-local-heading', kind === 'android' ? 'vi-android' : 'vi-generic');
      await expect(page.locator(recovery + ' .error-reason')).toHaveCount(2);
      await expect(page.locator(recovery + ' > h1')).toBeVisible();
      const localSubheading = page.locator(recovery).locator(reasons('vi')).locator(':scope > h2');
      await expect(localSubheading).toHaveCount(1);
      await expect(localSubheading).toHaveText(vi['phase.notFound']);
      if (kind === 'unknown') await expect(localSubheading).toBeHidden();
      else await expect(localSubheading).toBeVisible();
      for (const locale of locales) {
        const block = page.locator(recovery).locator(reasons(locale));
        await expect(block.locator('[data-error-reason]')).toBeVisible();
        const links = block.getByRole('link');
        await expect(links).toHaveCount(3);
        for (const [i, suffix] of ['docs/', '', 'download/'].entries()) {
          await expect(links.nth(i)).toBeVisible();
          expect(await links.nth(i).evaluate(el => new URL((el as HTMLAnchorElement).href).pathname)).toBe('/' + locale + '/' + suffix);
        }
      }
      expect(navigations).toEqual([404]);
    } finally {
      release();
    }
    expect((await enhancement).status()).toBe(200);
    await ready(path, template('vi', kind));
    await checkDocument(page, 'vi', kind);
    expect(navigations).toEqual([404]);
    assertPaint('through real localized commit: ' + kind, await samples());
    const help = page.locator(recovery).getByRole('link', { name: copy.vi['phase.openHelp'], exact: true });
    await expectRecoveryNavigation(page, '/vi/docs/?platform=windows', 'docs', () => help.click());
  });
}

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test('E.loading: trusted first VI recovery exit while the localized document is held (' + reducedMotion + ')',
    async ({ page, baseURL }, info) => {
      const compact = info.project.name === 'chromium-phone';
      await page.setViewportSize(compact ? { width: 390, height: 844 } : { width: 1440, height: 900 });
      await page.emulateMedia({ reducedMotion });
      const path = androidMiss('vi') + '?platform=windows';
      const missing = new URL(path, baseURL!).href;
      const localization = new URL(translated, baseURL!).href;
      const docs = new URL('/vi/docs/?platform=windows', baseURL!).href;
      let opened = false, fetchAnswered = false, fetchFailed = false;
      let release!: () => void;
      const hold = new Promise<void>(resolve => { release = () => { opened = true; resolve(); }; });
      page.on('response', response => { if (response.url() === localization) fetchAnswered = true; });
      page.on('requestfailed', request => { if (request.url() === localization) fetchFailed = true; });
      await page.route(localization, async route => {
        if (route.request().resourceType() !== 'fetch') return route.continue();
        await hold;
        await route.continue().catch(() => { /* Native navigation can cancel this old document. */ });
      });
      let receipt: unknown;
      await page.exposeBinding('__heldVIEndReceipt', (_source, value: unknown) => { receipt = value; });
      await page.addInitScript(() => {
        const keys: Array<{ event: KeyboardEvent; tag: string; id: string; lang: string; href: string }> = [];
        window.addEventListener('keydown', event => {
          if (event.key !== 'Tab' && event.key !== 'Enter') return;
          const target = document.activeElement;
          keys.push({ event, tag: target?.tagName ?? '', id: target?.id ?? '',
            lang: target?.closest('[lang]')?.getAttribute('lang') ?? '', href: target?.getAttribute('href') ?? '' });
        }, { capture: true, passive: true });
        window.addEventListener('keydown', event => {
          const entry = keys.at(-1);
          if (entry?.event !== event || event.key !== 'Enter' || entry.href !== '/vi/docs/?platform=windows') return;
          const send = Reflect.get(window, '__heldVIEndReceipt') as (value: unknown) => Promise<void>;
          void send(keys.map(({ event, ...row }) => ({
            ...row, key: event.key, trusted: event.isTrusted, prevented: event.defaultPrevented,
          })));
        }, { passive: true });
      });
      const pending = page.waitForRequest(request => request.url() === localization && request.resourceType() === 'fetch');
      const statuses: Array<{ url: string; status: number }> = [];
      page.on('response', response => {
        if (response.request().isNavigationRequest()) statuses.push({ url: response.url(), status: response.status() });
      });
      try {
        const original = await page.goto(path, { waitUntil: 'commit' });
        expect(original?.status()).toBe(404);
        expect(original?.request().redirectedFrom()).toBeNull();
        await pending;
        const [first] = await Promise.all([page.evaluate(() => {
          const root = document.querySelector<HTMLElement>('main#main [data-error-document]')!;
          const h1 = root.querySelector<HTMLElement>(':scope > h1')!;
          const visible = (el: Element | null | undefined) => !!el?.getClientRects().length &&
            getComputedStyle(el).visibility === 'visible' && Number(getComputedStyle(el).opacity) > 0;
          const skip = document.querySelector<HTMLAnchorElement>('body > a.skip[href="#main"]');
          const mast = document.querySelector<HTMLElement>('body > header.site-nav');
          const mastHelp = mast?.querySelector<HTMLAnchorElement>('.nav-links a[href^="/vi/docs/"]');
          const groups = [...root.querySelectorAll<HTMLElement>(':scope > .error-reason')].map(group => ({
            lang: group.lang, label: group.querySelector('[data-recovery-alt-heading]')?.textContent?.trim() ?? '',
            labelVisible: visible(group.querySelector('[data-recovery-alt-heading]')),
            reason: group.querySelector('[data-error-reason]')?.textContent?.trim() ?? '',
            visible: visible(group.querySelector('[data-error-reason]')),
            links: [...group.querySelectorAll<HTMLAnchorElement>('a[href]')].map(link => ({
              path: new URL(link.href).pathname, name: link.innerText.trim(), visible: visible(link),
            })),
          }));
          return {
            html: document.documentElement.lang, heading: h1.innerText.trim(), headingLang: h1.lang,
            h1Count: document.querySelectorAll('h1').length, title: document.title,
            marker: root.dataset.errorDocument, kind: root.dataset.errorKind, localMarker: root.dataset.recoveryLocalHeading, root: document.body.hasAttribute('data-root-error'),
            skip: skip && { href: skip.getAttribute('href'), name: skip.innerText.trim() },
            mastHelp: mastHelp && { href: mastHelp.getAttribute('href'), name: mastHelp.innerText.trim(), lang: mastHelp.lang, visible: visible(mastHelp) },
            mast: mast?.lang, sheet: document.querySelector<HTMLElement>('body > dialog#sheet')?.lang,
            footer: document.querySelector<HTMLElement>('body > footer#site_footer')?.lang,
            firstGroup: root.querySelector(':scope > .error-reason')?.getAttribute('lang'), groups,
          };
        }), expectWholeRecoveryWords(page, 'visible')]);
        await page.keyboard.press('Tab');
        const skipFocused = await page.evaluate(() => document.activeElement?.matches('a.skip[href="#main"]'));
        await page.keyboard.press('Enter');
        const mainFocused = await page.evaluate(() => document.activeElement?.id === 'main');
        await page.keyboard.press('Tab');
        const current = await page.evaluate(() => {
          const link = document.activeElement as HTMLAnchorElement;
          return { html: document.documentElement.lang, root: document.body.hasAttribute('data-root-error'),
            href: link.getAttribute('href'), text: link.innerText.trim(), tag: link.tagName,
            lang: link.closest('.error-reason')?.getAttribute('lang'), first: link === document.querySelector('main .error-reason a[href]') };
        });
        expect({ opened, fetchAnswered, fetchFailed }).toEqual({ opened: false, fetchAnswered: false, fetchFailed: false });
        expect(skipFocused).toBe(true);
        expect(mainFocused).toBe(true);
        expect(current).toEqual({ html: 'vi', root: true, href: '/vi/docs/?platform=windows',
          text: vi['phase.openHelp'], tag: 'A', lang: 'vi', first: true });
        const nativeNav = page.waitForResponse(response => response.request().isNavigationRequest() && response.url() === docs);
        await page.keyboard.press('Enter');
        const response = await nativeNav;
        expect(response.status()).toBe(200);
        expect(response.request().redirectedFrom()).toBeNull();
        await expect(page).toHaveURL(docs);
        await expect(page.locator('body')).toHaveAttribute('data-page', 'docs');
        expect(opened).toBe(false);
        expect(fetchAnswered).toBe(false);
        expect(statuses).toEqual([{ url: missing, status: 404 }, { url: docs, status: 200 }]);
        await expect.poll(() => receipt).toEqual([
          { tag: 'BODY', id: '', lang: 'vi', href: '', key: 'Tab', trusted: true, prevented: false },
          { tag: 'A', id: '', lang: 'vi', href: '#main', key: 'Enter', trusted: true, prevented: false },
          { tag: 'MAIN', id: 'main', lang: 'vi', href: '', key: 'Tab', trusted: true, prevented: false },
          { tag: 'A', id: '', lang: 'vi', href: '/vi/docs/?platform=windows', key: 'Enter', trusted: true, prevented: false },
        ]);
        expect(first).toMatchObject({
          html: 'vi', root: true, marker: 'en', kind: 'unknown', localMarker: 'vi-android', firstGroup: 'vi',
          heading: vi['phase.androidMissing'], headingLang: 'vi', h1Count: 1, title: vi['phase.androidMissing'] + ' | VixieAI',
          skip: { href: '#main', name: vi['phase.skip'] }, mast: 'en', sheet: 'en', footer: 'en',
          mastHelp: { href: '/vi/docs/?platform=windows', name: vi['phase.help'], lang: 'vi' },
        });
        if (!compact) expect(first.mastHelp?.visible).toBe(true);
        expect(first.groups.map(g => g.lang)).toEqual(['vi', 'en']);
        expect(first.groups[1]).toMatchObject({ label: 'English', labelVisible: true });
        for (const [i, locale] of (['vi', 'en'] as const).entries()) {
          const original = first.groups[i];
          expect(original).toMatchObject({ visible: true, reason: copy[locale][locale === 'vi' ? 'phase.androidMissingBody' : 'phase.missing'] });
          expect(original.links).toEqual(['docs/', '', 'download/'].map((suffix, index) => ({
            path: '/' + locale + '/' + suffix, name: copy[locale][(['phase.openHelp', 'phase.back', 'phase.download'] as const)[index]], visible: true,
          })));
        }
      } finally {
        release();
      }
    });
}

const narrowRecovery = { width: 320, height: 568 };
const landscapeRecovery = { width: 1024, height: 768 };
const longRecovery = '/link-sentinel-' + 'x'.repeat(1200) + '/?platform=windows';
const recoveryCases = [
  { path: longRecovery, locale: 'en', kind: 'unknown', status: 404, bilingual: true },
  ...locales.flatMap(locale => (['unknown', 'android'] as const).map(kind => ({
    path: template(locale, kind) + '?platform=windows', locale, kind, status: 200 as const, bilingual: false,
  }))),
] as const;

async function recoveryAt200(page: Page, path: string, status: 200 | 404) {
  const ready = await watch(page);
  await page.addInitScript(() => {
    const zoom = () => { document.documentElement.style.fontSize = '200%'; };
    if (document.documentElement) zoom();
    else {
      const root = new MutationObserver(() => {
        if (!document.documentElement) return;
        root.disconnect();
        zoom();
      });
      root.observe(document, { childList: true });
    }
  });
  await open(page, path, status);
  await ready(path);
  await page.evaluate(async () => { await document.fonts.ready; });
  await expect(page.locator('html')).toHaveCSS('font-size', '32px');
  await expect(page.locator('html')).toHaveAttribute('data-os', 'windows');
}

async function expectWholeRecoveryWords(page: Page, englishAlternative?: 'hidden' | 'visible') {
  const recoveryScope = page.locator(recovery);
  const { violations, skippedNativeAlternatives } = await recoveryScope.evaluate(section => {
    const issues: string[] = [];
    let skipped = 0;
    const width = document.documentElement.clientWidth;
    const fitsInline = (rect: DOMRect, host: DOMRect) =>
      rect.left >= Math.max(0, host.left) - 1 && rect.right <= Math.min(width, host.right) + 1;
    if (document.documentElement.scrollWidth > width + 1) issues.push('document wider than viewport');
    for (const text of section.querySelectorAll('h1, h2, [data-error-reason], .release-actions a')) {
      if (text.matches('h2[data-recovery-alt-heading][hidden]') &&
          text.parentElement?.matches('.error-reason[lang="en"]') && text.textContent?.trim() === 'English' &&
          getComputedStyle(text).display === 'none' && !text.getClientRects().length) {
        skipped++;
        continue;
      }
      const box = text.getBoundingClientRect();
      const walker = document.createTreeWalker(text, NodeFilter.SHOW_TEXT);
      let count = 0;
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        for (const word of (node.textContent ?? '').matchAll(/\S+/gu)) {
          const range = document.createRange();
          range.setStart(node, word.index!);
          range.setEnd(node, word.index! + word[0].length);
          const rects = [...range.getClientRects()].filter(rect => rect.width > 0);
          const first = rects[0];
          if (!first || rects.some(rect => !fitsInline(rect, box) ||
              Math.min(first.bottom, rect.bottom) <= Math.max(first.top, rect.top))) {
            issues.push('clipped or split word: ' + word[0]);
          }
          count++;
        }
      }
      if (!count) issues.push('missing recovery text: ' + text.tagName);
      for (const glyph of text.querySelectorAll('.glyph')) {
        const rect = glyph.getBoundingClientRect();
        if (!rect.width || !rect.height || !fitsInline(rect, box)) issues.push('clipped exit glyph');
      }
    }
    return { violations: issues, skippedNativeAlternatives: skipped };
  });
  expect(violations).toEqual([]);
  expect(skippedNativeAlternatives).toBe(englishAlternative === 'hidden' ? 1 : 0);
  const english = recoveryScope.getByRole('heading', { name: 'English', exact: true });
  if (englishAlternative === 'hidden') {
    await expect(english).toHaveCount(0);
    const groups = recoveryScope.locator(':scope > .error-reason');
    expect(await groups.evaluateAll(nodes => nodes.map(node => node.getAttribute('lang')))).toEqual(['en', 'vi']);
    for (const group of await groups.all()) {
      await expect(group.locator('[data-error-reason]')).toBeVisible();
      await expect(group.getByRole('link')).toHaveCount(3);
      for (const link of await group.getByRole('link').all()) await expect(link).toBeVisible();
    }
  } else if (englishAlternative === 'visible') {
    await expect(english).toHaveCount(1);
    await expect(english).toBeVisible();
  }
}

async function expectExitHitTarget(link: ReturnType<Page['locator']>, keyboard: boolean) {
  await expect.poll(() => link.evaluate((el, keyboard) => {
    const rect = el.getBoundingClientRect();
    const width = document.documentElement.clientWidth;
    const styles = getComputedStyle(el);
    const outline = parseFloat(styles.outlineWidth);
    const halo = keyboard ? outline + parseFloat(styles.outlineOffset) : 0;
    const dock = document.querySelector('.action-bar.docked')?.getBoundingClientRect();
    const issues: string[] = [];
    if (rect.width < 48 || rect.height < 48) issues.push('target below 48px square');
    if (keyboard && (document.activeElement !== el || !el.matches(':focus-visible') ||
        ['none', 'hidden'].includes(styles.outlineStyle) || outline < 2 || halo < 6 ||
        styles.outlineColor === 'rgba(0, 0, 0, 0)')) issues.push('no complete visible focus outline');
    if (rect.top - halo < -1 || rect.left - halo < -1 || rect.right + halo > width + 1 ||
        rect.bottom + halo > (dock?.top ?? innerHeight) + 1) {
      issues.push('target or outline clipped by viewport or dock');
    }
    for (let parent = el.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
      const style = getComputedStyle(parent);
      const bounds = parent.getBoundingClientRect();
      if ((style.overflowX !== 'visible' && (rect.left - halo < bounds.left - 1 || rect.right + halo > bounds.right + 1)) ||
          (style.overflowY !== 'visible' && (rect.top - halo < bounds.top - 1 || rect.bottom + halo > bounds.bottom + 1))) {
        issues.push('target or outline clipped by ancestor');
      }
    }
    for (const fraction of [.25, .5, .75]) {
      const hit = document.elementFromPoint(rect.left + rect.width * fraction, rect.top + rect.height / 2);
      if (!el.contains(hit)) issues.push('another element intercepts the target');
    }
    return issues;
  }, keyboard)).toEqual([]);
}

async function expectRecoveryNavigation(page: Page, destination: string, entry: 'docs' | 'home' | 'download',
  activate: () => Promise<void>) {
  const address = new URL(destination, page.url()).href;
  const navigation = page.waitForResponse(response => response.request().isNavigationRequest() && response.url() === address);
  await activate();
  const response = await navigation;
  expect(response.status()).toBe(200);
  expect(response.request().redirectedFrom()).toBeNull();
  await expect(page).toHaveURL(address);
  await expect(page.locator('body')).toHaveAttribute('data-page', entry);
}

for (const sample of recoveryCases) {
  test('E.overflow E.long-text A02 A19: 200% recovery for ' +
    (sample.bilingual ? 'long bilingual fallback' : sample.locale + ' ' + sample.kind),
  async ({ page }, info) => {
    const narrow = info.project.name === 'chromium-phone';
    if (narrow) await page.setViewportSize(narrowRecovery);
    if (info.project.name === 'chromium-tablet') await page.setViewportSize(landscapeRecovery);
    await recoveryAt200(page, sample.path, sample.status);
    await checkDocument(page, sample.locale, sample.kind, sample.bilingual);
    await expectWholeRecoveryWords(page, sample.bilingual ? 'hidden' : undefined);
    if (sample.bilingual) await expect(page.locator('body')).not.toContainText('link-sentinel');

    const section = page.locator(recovery);
    const exits = section.getByRole('link');
    if (narrow) {
      for (const group of await section.locator('.error-reason').all()) {
        const rows = await group.getByRole('link').evaluateAll(links => links.map(link => {
          const { top, bottom } = link.getBoundingClientRect();
          return { top, bottom };
        }));
        for (let i = 1; i < rows.length; i++) {
          expect(rows[i].top).toBeGreaterThanOrEqual(rows[i - 1].bottom - 1);
        }
      }
    }

    // Native keyboard order, including the skip landmark and both sets of
    // bilingual exits. No helper focuses a link or scrolls it around the dock.
    await page.keyboard.press('Tab');
    await expect(page.locator('.skip')).toBeFocused();
    await expect(page.locator('.skip')).toHaveAttribute('href', '#main');
    await page.keyboard.press('Enter');
    await expect(page.locator('main#main')).toBeFocused();
    await expect(page).toHaveURL(sample.path + '#main');
    await expect(section).toHaveAttribute('data-motion-owner', 'A19');

    for (const lang of sample.bilingual ? ['en', 'vi'] as const : [sample.locale]) {
      const reason = section.locator(reasons(lang));
      const idleBorder = await reason.evaluate(el => getComputedStyle(el).borderBlockStartColor);
      await expect(reason).toHaveCSS('border-block-start-width', '1px');
      const group = reason.getByRole('link');
      for (const [index, name] of [
        copy[lang]['phase.openHelp'], copy[lang]['phase.back'], copy[lang]['phase.download'] + ' \u00b7 Windows',
      ].entries()) {
        const link = group.nth(index);
        await page.keyboard.press('Tab');
        await expect(link).toBeFocused();
        await expect(link).toHaveAccessibleName(name);
        await expectRecoveryFocus(link, index === 0 ? 'glyph' : 'chevron');
        await expect.poll(() => reason.evaluate((el, idle) => {
          const style = getComputedStyle(el);
          const color = document.createElement('canvas').getContext('2d')!;
          color.fillStyle = style.getPropertyValue('--color-accent-text').trim();
          const accent = color.fillStyle;
          color.fillStyle = style.borderBlockStartColor;
          return style.borderBlockStartColor !== idle && color.fillStyle === accent;
        }, idleBorder)).toBe(true);
        await expectExitHitTarget(link, true);
      }
    }
    if (narrow && sample.bilingual) {
      await expect(page.locator('.action-bar')).toHaveCSS('position', 'fixed');
      // Re-read after the measured dock stabilizes; an earlier check may
      // have completed before the bar became fixed.
      await expectExitHitTarget(exits.last(), true);
    }
    if (!narrow) await expect(page.locator('.action-bar.docked')).toHaveCount(0);
    const lastLocale = sample.bilingual ? 'vi' : sample.locale;
    await expectRecoveryNavigation(page, '/' + lastLocale + '/download/?platform=windows', 'download',
      () => page.keyboard.press('Enter'));
  });
}

test.describe('Touch recovery', () => {
  test.use({ hasTouch: true, isMobile: true });

  test('E.overflow: tap the intended local exit at 200% text', async ({ page }, info) => {
    const project = info.project.name;
    const narrow = project === 'chromium-phone';
    if (narrow) await page.setViewportSize(narrowRecovery);
    if (project === 'chromium-tablet') await page.setViewportSize(landscapeRecovery);
    const lang = narrow || project === 'chromium-tablet' ? 'vi' : 'en';
    const path = narrow ? longRecovery : template(lang, 'android') + '?platform=windows';
    const entry = narrow ? 'download' : lang === 'vi' ? 'docs' : 'home';
    const suffix = entry === 'home' ? '' : entry + '/';
    const index = entry === 'download' ? 2 : entry === 'docs' ? 0 : 1;
    await recoveryAt200(page, path, narrow ? 404 : 200);
    const link = page.locator(recovery).locator(reasons(lang)).getByRole('link').nth(index);
    // Model normal scrolling to the control, then use a real touchscreen
    // tap without force or a synthetic click.
    await link.evaluate(el => el.scrollIntoView({ block: 'center' }));
    await expectExitHitTarget(link, false);
    await expectRecoveryNavigation(page, '/' + lang + '/' + suffix + '?platform=windows', entry, () => link.tap());
  });
});

test('A20: Android recovery opens native Help and leaves through Downloads', async ({ page }, info) => {
  if (info.project.name === 'chromium-phone') await page.setViewportSize(narrowRecovery);
  if (info.project.name === 'chromium-tablet') await page.setViewportSize(landscapeRecovery);
  const path = androidMiss('vi') + '?platform=windows';
  const ready = await watch(page);
  await open(page, path);
  await ready(path, template('vi', 'android'));
  await page.keyboard.press('Tab');
  await expect(page.locator('.skip')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('main#main')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator(recovery).getByRole('link').first()).toBeFocused();
  await expectRecoveryNavigation(page, '/vi/docs/?platform=windows', 'docs', () => page.keyboard.press('Enter'));

  await page.keyboard.press('Tab');
  await expect(page.locator('.skip')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('main#main')).toBeFocused();
  for (const link of await page.locator('#guides').getByRole('link').all()) {
    await page.keyboard.press('Tab');
    await expect(link).toBeFocused();
  }
  const disclosures = page.locator('#troubleshooting details');
  await expect(disclosures).toHaveCount(2);
  for (const disclosure of await disclosures.all()) {
    await expect(disclosure).toHaveJSProperty('open', false);
    await page.keyboard.press('Tab');
    await expect(disclosure.locator('summary')).toBeFocused();
  }
  const download = disclosures.last();
  const summary = download.locator('summary');
  const original = await summary.evaluateHandle(el => el);
  const glyph = summary.locator('.glyph');
  await expect(summary).toHaveAccessibleName(vi['phase.noDownload']);
  await expect(glyph).toHaveCSS('transform', 'none');
  await page.keyboard.press('Space');
  await expect(download).toHaveJSProperty('open', true);
  await expect(summary).toBeFocused();
  expect(await summary.evaluate((el, before) => el === before, original)).toBe(true);
  await original.dispose();
  await expect.poll(() => glyph.evaluate(el => {
    const matrix = new DOMMatrixReadOnly(getComputedStyle(el).transform);
    return Math.abs(matrix.a + 1) < .001 && Math.abs(matrix.d + 1) < .001 &&
      Math.abs(matrix.b) < .001 && Math.abs(matrix.c) < .001;
  })).toBe(true);
  await expect(download.getByText(vi['phase.noDownloadBody'])).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(download.getByRole('link')).toBeFocused();
  await expectRecoveryNavigation(page, '/vi/download/?platform=windows', 'download', () => page.keyboard.press('Enter'));
});

async function expectRecoveryFocus(link: ReturnType<Page['locator']>, cue: 'glyph' | 'chevron' = 'glyph') {
  await expect(link).toHaveCSS('text-decoration-line', 'none');
  await expect(link).toHaveCSS('outline-style', 'solid');
  await expect(link).toHaveCSS('outline-width', '2px');
  await expect(link).toHaveCSS('outline-offset', '4px');
  const issues = await link.evaluate((el, cue) => {
    const host = getComputedStyle(el);
    const before = getComputedStyle(el, '::before');
    const after = getComputedStyle(el, '::after');
    const absent = (content: string) => content === 'none' || content === 'normal';
    const issues: string[] = [];
    if (!el.matches('a.secondary[href]') || el.getAttribute('aria-current') === 'page') {
      issues.push('not a non-current native recovery link');
    }
    if (!absent(before.content)) issues.push('unexpected leading generated paint');
    if (host.borderBlockEndWidth !== '0px') issues.push('unexpected link baseline');
    const glyphs = el.querySelectorAll('.glyph');
    if (cue === 'glyph') {
      const wrappers = el.querySelectorAll(':scope > span[data-recovery-affordance]');
      const glyph = wrappers[0]?.querySelector(':scope > .glyph[aria-hidden="true"]');
      if (wrappers.length !== 1 || glyphs.length !== 1 || !glyph || glyph !== glyphs[0] || !absent(after.content)) {
        issues.push('expected only the existing Help glyph inside its visual wrapper');
      }
      return issues;
    }

    // Only the empty, trailing two-stroke chevron may be generated.
    if (glyphs.length || after.content !== '""' || !['flex', 'inline-flex'].includes(host.display) ||
        host.flexDirection !== 'row' || host.alignItems !== 'center' ||
        !(parseFloat(host.columnGap) > 0) || after.position !== 'static' ||
        after.order !== '0' || after.flexGrow !== '0' || after.flexShrink !== '0' ||
        after.flexBasis !== 'auto' || after.display === 'none' ||
        after.visibility !== 'visible' || after.opacity !== '1') {
      issues.push('expected a visible, trailing in-flow chevron');
    }
    const em = parseFloat(host.fontSize);
    const square = (value: string) => Math.abs(parseFloat(value) - .4 * em) < .1;
    if (!square(after.inlineSize) || !square(after.blockSize)) {
      issues.push('chevron is not the intended .4em square');
    }
    const stroke = parseFloat(after.borderBlockStartWidth);
    if (!(stroke >= 1 && stroke <= 1.5) ||
        after.borderInlineEndWidth !== after.borderBlockStartWidth ||
        after.borderBlockStartStyle !== 'solid' || after.borderInlineEndStyle !== 'solid' ||
        after.color !== host.color || after.borderBlockStartColor !== host.color ||
        after.borderInlineEndColor !== host.color ||
        after.borderInlineStartWidth !== '0px' || after.borderBlockEndWidth !== '0px') {
      issues.push('chevron must have only two equal current-color strokes');
    }
    const matrix = new DOMMatrixReadOnly(after.transform);
    const near = (a: number, b: number) => Math.abs(a - b) < .001;
    if (!matrix.is2D || !near(matrix.a, Math.SQRT1_2) || !near(matrix.b, Math.SQRT1_2) ||
        !near(matrix.c, -Math.SQRT1_2) || !near(matrix.d, Math.SQRT1_2) ||
        !near(matrix.e, 0) || !near(matrix.f, 0) ||
        after.translate !== 'none' || after.rotate !== 'none' || after.scale !== 'none') {
      issues.push('chevron must be a pure 45° rotation');
    }
    if (after.backgroundColor !== 'rgba(0, 0, 0, 0)' || after.backgroundImage !== 'none' ||
        after.borderImageSource !== 'none' || after.boxShadow !== 'none' ||
        after.outlineStyle !== 'none' || after.clipPath !== 'none' || after.maskImage !== 'none' ||
        after.padding !== '0px' || after.margin !== '0px' || after.borderRadius !== '0px') {
      issues.push('unexpected chevron fill, stroke, clipping or displacement');
    }
    return issues;
  }, cue);
  expect(issues).toEqual([]);
}

type RecoveryBox = [number, number, number, number];
type RecoveryHelp = {
  x:number; y:number; opacity:number; active:boolean; name:string; href:string; lang:string;
  link:RecoveryBox; ink:RecoveryBox[]; label:RecoveryBox; glyph:RecoveryBox; fit:boolean; hit:boolean; stationary:boolean; activeCount:number;
};
type RecoveryReason = {
  x:number; y:number; sx:number; sy:number; opacity:number; lang:string; text:string; active:boolean; activeCount:number;
  box:RecoveryBox; ink:RecoveryBox[]; layout:number[]; fits:boolean; clear:boolean;
};
type RecoveryTitleGeometry = { words: RecoveryBox[][]; band: RecoveryBox; fit: boolean; clear: boolean;
  layout: number[]; controls: RecoveryBox[] };
type RecoveryFrame = {
  t:number; x:number; y:number; scaleX:number; scaleY:number; opacity:number; text:string;
  h1Count:number; lang:string; intact:boolean; painted:boolean; geometry:RecoveryTitleGeometry;
  reason:RecoveryReason | null; help:RecoveryHelp | null;
};
type RecoveryCue = { start:number; end:number|null; frames:RecoveryFrame[] };
type RecoveryKey = { at:number; key:string; trusted:boolean; prevented:boolean; live:boolean; active:boolean; y:number };

async function observeRecoveryTitle(page: Page, cancelOnHelp = false) {
  await page.addInitScript(cancelOnHelp => {
    const entries: RecoveryCue[] = [];
    Reflect.set(window, '__testUtilityHeading', entries);
    const active = new Map<HTMLElement, RecoveryCue>();
    let raf = 0;
    let asked = false;
    let key: { event: KeyboardEvent; live: boolean; active: boolean; y: number; at: number } | undefined;
    const values = (css:string) => css === 'none' ? [] : css.split(/\s+/).map(x => parseFloat(x));
    const rect = (r: DOMRect): RecoveryBox => [r.left, r.top, r.right, r.bottom];
    const ink = (node: HTMLElement) => {
      const range = document.createRange();
      range.selectNodeContents(node);
      return [...range.getClientRects()].filter(r => r.width > 0 && r.height > 0);
    };
    const sampleHelp = (h1: HTMLElement): RecoveryHelp | null => {
      const section = h1.parentElement;
      if (!section) return null;
      const lang = h1.lang === 'en' || h1.lang === 'vi' ? h1.lang : section.dataset.errorDocument ?? '';
      const targets = section.querySelectorAll<HTMLElement>(
        ':scope > .error-reason[lang="' + lang + '"] > .release-actions > a.secondary[href] > span[data-recovery-affordance]');
      if (targets.length !== 1) return null;
      const label = targets[0], link = label.parentElement as HTMLAnchorElement;
      const glyph = label.querySelector<HTMLElement>(':scope > .glyph');
      if (!glyph) return null;
      const ariaClear = !link.closest('[inert],[aria-hidden="true"],[hidden]') && link.tagName === 'A';
      const styles = getComputedStyle(label), outer = getComputedStyle(link);
      const [x = 0, y = 0] = values(styles.translate);
      const hit = link.getBoundingClientRect(), tag = label.getBoundingClientRect(), arrow = glyph.getBoundingClientRect();
      const words = ink(label);
      const dockTop = document.querySelector('.action-bar.docked')?.getBoundingClientRect().top ?? innerHeight;
      const mast = document.querySelector('.site-nav--persistent');
      const mastBottom = mast && getComputedStyle(mast).position === 'sticky' ? mast.getBoundingClientRect().bottom : 0;
      const inside = (r: DOMRect) => r.width > 0 && r.height > 0 && r.left >= Math.max(0, hit.left) - 1 &&
        r.right <= Math.min(innerWidth, hit.right) + 1 && r.top >= Math.max(mastBottom, hit.top, 0) - 1 &&
        r.bottom <= Math.min(innerHeight, dockTop, hit.bottom) + 1;
      return { x, y, opacity: Number(styles.opacity), active: label.hasAttribute('data-recovery-affordance-active'),
        name: label.innerText.trim(), href: link.getAttribute('href') ?? '', lang, link: rect(hit),
        ink: words.map(rect), label: rect(tag), glyph: rect(arrow),
        fit: ariaClear && styles.visibility === 'visible' && words.length > 0 && [tag, arrow, ...words].every(inside),
        hit: hit.width >= 48 && hit.height >= 48 && [.25, .5, .75].every(f =>
          link.contains(document.elementFromPoint(hit.left + f * hit.width, (hit.top + hit.bottom) / 2))),
        stationary: outer.translate === 'none' && outer.scale === 'none' && outer.transform === 'none',
        activeCount: section.querySelectorAll('[data-recovery-affordance-active]').length };
    };
    const sampleReason = (h1: HTMLElement): RecoveryReason | null => {
      const section = h1.parentElement;
      if (!section) return null;
      const lang = h1.lang === 'en' || h1.lang === 'vi' ? h1.lang : section.dataset.errorDocument ?? '';
      const reason = section.querySelector<HTMLElement>(
        ':scope > .error-reason[lang="' + lang + '"] > p[data-error-reason]');
      if (!reason) return null;
      const style = getComputedStyle(reason), box = reason.getBoundingClientRect();
      const [x = 0, y = 0] = values(style.translate);
      const [sx = 1, sy = sx] = values(style.scale);
      const mast = document.querySelector('.site-nav--persistent');
      const top = mast && getComputedStyle(mast).position === 'sticky' ? Math.max(0, mast.getBoundingClientRect().bottom) : 0;
      const bottom = Math.min(innerHeight, document.querySelector('.action-bar.docked')?.getBoundingClientRect().top ?? innerHeight);
      const lines = ink(reason);
      const inside = (r: DOMRect) => r.width > 0 && r.height > 0 && r.left >= -1 && r.right <= innerWidth + 1 &&
        r.top >= top - 1 && r.bottom <= bottom + 1;
      const hit = (a: DOMRect, b: DOMRect) =>
        Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
        Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
      const otherInk = [...section.querySelectorAll<HTMLElement>(':scope > h1, .error-reason > h2, .error-reason > p[data-error-reason]')]
        .filter(el => el !== reason && getComputedStyle(el).visibility === 'visible').flatMap(ink);
      const controls = [...section.querySelectorAll('a[href]')].map(el => el.getBoundingClientRect());
      return { x, y, sx, sy, opacity: Number(style.opacity), lang, text: reason.innerText.trim(),
        active: reason.hasAttribute('data-recovery-reason-active'),
        activeCount: section.querySelectorAll('[data-recovery-reason-active]').length,
        box: rect(box), ink: lines.map(rect), layout: [reason.offsetLeft, reason.offsetTop, reason.offsetWidth, reason.offsetHeight],
        fits: style.visibility === 'visible' && lines.length > 0 && [box, ...lines].every(inside),
        clear: !otherInk.some(line => lines.some(r => hit(r, line))) && !controls.some(control => hit(box, control)),
      };
    };
    if (cancelOnHelp) {
      window.addEventListener('keydown', event => {
        if (event.key !== 'Tab' || key) return;
        const h1 = document.querySelector<HTMLElement>('main .error-recovery > h1[data-anime-type="utility"]');
        const help = h1 ? sampleHelp(h1) : null;
        key = { event, live: !!h1, active: help?.active ?? false, y: help?.y ?? 0, at: performance.now() };
      }, { capture:true, passive:true });
      Reflect.set(window, '__testRecoveryKey', (): RecoveryKey | undefined => {
        if (!key) return undefined;
        const { event, ...rest } = key;
        return { ...rest, key: event.key, trusted: event.isTrusted, prevented: event.defaultPrevented };
      });
    }
    const titleGeometry = (node: HTMLElement): RecoveryTitleGeometry => {
      const section = node.parentElement;
      const mast = document.querySelector('.site-nav--persistent')?.getBoundingClientRect();
      const dock = document.querySelector('.action-bar.docked')?.getBoundingClientRect();
      let top = mast && mast.width > 0 && mast.height > 0 && mast.top < innerHeight ? Math.max(0, mast.bottom) : 0;
      let bottom = Math.min(innerHeight - 48, (dock?.top ?? innerHeight) - 2);
      let left = 0, right = document.documentElement.clientWidth;
      for (let ancestor = section; ancestor && ancestor !== document.body; ancestor = ancestor.parentElement) {
        const style = getComputedStyle(ancestor), r = ancestor.getBoundingClientRect();
        if (/^(clip|hidden|auto|scroll)$/.test(style.overflowX)) {
          left = Math.max(left, r.left + ancestor.clientLeft);
          right = Math.min(right, r.left + ancestor.clientLeft + ancestor.clientWidth);
        }
        if (/^(clip|hidden|auto|scroll)$/.test(style.overflowY)) {
          top = Math.max(top, r.top + ancestor.clientTop);
          bottom = Math.min(bottom, r.top + ancestor.clientTop + ancestor.clientHeight);
        }
      }
      const words: DOMRect[][] = [];
      const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
      for (let token = walker.nextNode(); token; token = walker.nextNode()) {
        const content = token.textContent ?? '';
        for (const word of content.matchAll(/\S+/g)) {
          const range = document.createRange();
          range.setStart(token, word.index);
          range.setEnd(token, word.index + word[0].length);
          words.push([...range.getClientRects()].filter(r => r.width > 0 && r.height > 0));
        }
      }
      const individual = words.flat();
      const controls = [...section?.querySelectorAll('a[href]') ?? []].map(link => link.getBoundingClientRect());
      const others = [...section?.querySelectorAll<HTMLElement>('.error-reason > h2, .error-reason > p[data-error-reason]') ?? []]
        .filter(el => getComputedStyle(el).visibility === 'visible').flatMap(ink);
      const intersects = (a: DOMRect, b: DOMRect) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
        Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
      return { words: words.map(group => group.map(rect)), band: [left, top, right, bottom],
        fit: words.length > 0 && words.every(group => group.length > 0) &&
          individual.every(r => r.left >= left - 1 && r.right <= right + 1 && r.top >= top - 1 && r.bottom <= bottom + 1),
        clear: ![...controls, ...others].some(b => individual.some(a => intersects(a, b))),
        layout: [node.offsetLeft, node.offsetTop, node.offsetWidth, node.offsetHeight],
        controls: controls.map(rect),
      };
    };
    const sample = (node:HTMLElement, cue:RecoveryCue, final = false, painted = false) => {
      const style = getComputedStyle(node);
      const [x = 0, y = 0] = values(style.translate);
      const [scaleX = 1, scaleY = scaleX] = values(style.scale);
      const help = sampleHelp(node);
      const h1Ink = ink(node);
      if (cue.frames.length < 60 || final) cue.frames.push({
        t:performance.now(), x, y, scaleX, scaleY, opacity:Number(style.opacity), text:node.textContent!.trim(),
        h1Count: document.querySelectorAll('h1').length, lang: node.closest('[lang]')?.getAttribute('lang') ?? '',
        intact: h1Ink.length > 0 && h1Ink.every(r => r.left >= -1 && r.right <= innerWidth + 1),
        painted, geometry: titleGeometry(node), reason: sampleReason(node), help,
      });
      if (cancelOnHelp && !asked && !final && help?.active && help.fit && Math.abs(help.y) >= 3) {
        asked = true;
        const send = Reflect.get(window, '__testRecoverySendTab') as () => Promise<void>;
        void send();
      }
    };
    const frame = () => {
      raf = 0;
      for (const [node, cue] of active) sample(node, cue, false, true);
      if (active.size) raf = requestAnimationFrame(frame);
    };
    const selector = 'main .error-recovery > h1[data-anime-type="utility"]';
    new MutationObserver(records => {
      for (const [node, cue] of active) {
        if (node.isConnected && node.matches(selector)) continue;
        cue.end = performance.now();
        sample(node, cue, true);
        active.delete(node);
      }
      for (const node of new Set(records.map(record => record.target))) {
        if (!(node instanceof HTMLElement) || !node.isConnected || !node.matches(selector) || active.has(node)) continue;
        const cue = {start:performance.now(),end:null,frames:[]};
        entries.push(cue);
        active.set(node, cue);
        sample(node, cue);
      }
      if (active.size && !raf) raf = requestAnimationFrame(frame);
    }).observe(document, {subtree:true, attributes:true, attributeFilter:['data-anime-type']});
  }, cancelOnHelp);
  return () => page.evaluate(() => Reflect.get(window, '__testUtilityHeading') as RecoveryCue[]);
}

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test('A19: ' + reducedMotion + ' recovery title aligns only on entry', async ({ page }, info) => {
    await page.setViewportSize(info.project.name === 'chromium-phone'
      ? { width: 390, height: 844 } : { width: 1440, height: 900 });
    await page.emulateMedia({ reducedMotion });
    const observe = await observeRecoveryTitle(page);
    const ready = await watch(page);
    const path = androidMiss('vi') + '?platform=windows';
    await open(page, path);
    await ready(path, template('vi', 'android'));
    if (reducedMotion === 'no-preference') {
      await expect.poll(async () => (await observe()).filter(cue => cue.end !== null).length).toBe(1);
    } else {
      await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    }
    const expected = await observe();
    expect(expected).toHaveLength(reducedMotion === 'reduce' ? 0 : 1);
    if (reducedMotion === 'no-preference') {
      const [cue] = expected;
      const first = cue.frames.reduce((a,b) => a.scaleX < b.scaleX ? a : b);
      const last = cue.frames.at(-1)!;
      expect(cue.end! - cue.start).toBeGreaterThanOrEqual(370);
      expect(cue.end! - cue.start).toBeLessThanOrEqual(560);
      expect(first.scaleX).toBeGreaterThanOrEqual(.889);
      expect(first.scaleX).toBeLessThanOrEqual(.925);
      expect(cue.frames.some(frame => frame.t > first.t && frame.scaleX > first.scaleX + .004 && frame.scaleX < .998)).toBe(true);
      expect(last.x).toBe(0);
      expect(last.y).toBe(0);
      expect(last.scaleX).toBe(1);
      expect(cue.frames.every(frame => frame.h1Count === 1 && frame.lang === 'vi' && frame.intact)).toBe(true);
      const actual = cue.frames.filter(frame => frame.painted);
      expect(actual.length).toBeGreaterThan(2);
      const lifted = actual.reduce((a, b) => a.y < b.y ? a : b);
      expect(lifted.y, 'standard profile paints the prescribed upper entry, not horizontal or static').toBeGreaterThanOrEqual(-38.01);
      expect(lifted.y).toBeLessThanOrEqual(-31);
      const leadingY = (f: RecoveryFrame) => Math.min(...f.geometry.words.flat().map(r => r[1]));
      expect(actual.some(f => f.t > lifted.t && leadingY(f) - leadingY(lifted) >= 26 &&
        f.y > lifted.y && f.y <= .01), 'real H1 words travel down at least 26px across native paints').toBe(true);
      expect(actual.some(f => f.t > lifted.t && f.y > lifted.y + 4 && f.y < -6), 'an intermediate descent actually paints').toBe(true);
      for (const frame of cue.frames) {
        const sample = frame.geometry;
        expect(sample.fit, 'whole heading ink remains in the physical mast/dock/ancestor band').toBe(true);
        expect(sample.clear, 'heading ink never covers reason, label, or native exit').toBe(true);
        expect(sample.layout).toEqual(last.geometry.layout);
        expect(sample.words.map(word => word.length)).toEqual(last.geometry.words.map(word => word.length));
        expect(Math.abs(leadingY(frame) - leadingY(last) - frame.y)).toBeLessThanOrEqual(1);
        expect(sample.controls).toHaveLength(last.geometry.controls.length);
        for (const [i, native] of sample.controls.entries()) {
          native.forEach((v, j) => expect(Math.abs(v - last.geometry.controls[i][j]), 'every native exit stays fixed').toBeLessThanOrEqual(1));
        }
      }
      const helpFrames = cue.frames.map(f => ({ t: f.t, help: f.help! }));
      expect(helpFrames.every(({ help }) => !!help)).toBe(true);
      const moving = helpFrames.filter(({ help }) => help.active && Math.abs(help.y) >= 1);
      expect(moving.length, 'actual Help content paints intermediate positions after the H1 pickup').toBeGreaterThan(2);
      expect(moving[0].t - cue.start).toBeGreaterThanOrEqual(230);
      const reasons = cue.frames.map(f => ({ t: f.t, reason: f.reason! }));
      expect(reasons.every(f => !!f.reason), 'same timeline observes the real native reason paragraph').toBe(true);
      const reasonTravel = (r: RecoveryReason) => Math.hypot(r.x, r.y);
      const change = reasons.filter(f => f.reason.active && reasonTravel(f.reason) >= 1);
      expect(change.length, 'real local reason moves before Help: ' + JSON.stringify(reasons.map(f => ({
        t: f.t - cue.start, x: f.reason.x, y: f.reason.y, active: f.reason.active, fits: f.reason.fits, clear: f.reason.clear,
      })))).toBeGreaterThan(2);
      expect(change[0].t - cue.start).toBeGreaterThanOrEqual(90);
      expect(change[0].t).toBeLessThan(moving[0].t);
      const reasonPeak = change.reduce((a,b) => reasonTravel(a.reason) > reasonTravel(b.reason) ? a : b);
      expect(reasonPeak.t).toBeLessThan(moving[0].t);
      expect(reasonTravel(reasonPeak.reason)).toBeGreaterThanOrEqual(18);
      expect(change.some(f => f.t > reasonPeak.t && reasonTravel(f.reason) < reasonTravel(reasonPeak.reason) - 1)).toBe(true);
      expect(reasons.filter((f, i) => f.reason.active && !reasons[i - 1]?.reason.active)).toHaveLength(1);
      const restReason = last.reason!;
      expect(restReason).toMatchObject({ x: 0, y: 0, sx: 1, sy: 1, active: false, activeCount: 0 });
      expect(reasons[0].reason).toMatchObject({ x: 0, y: 0, active: false });
      for (const { reason } of reasons) {
        expect(reason).toMatchObject({ lang: 'vi', text: vi['phase.androidMissingBody'], opacity: 1, fits: true, clear: true });
        expect(reasonTravel(reason)).toBeLessThanOrEqual(24.01);
        expect(reason.sx).toBeGreaterThanOrEqual(.96);
        expect(reason.sx).toBeLessThanOrEqual(1);
        expect(reason.sy).toBe(1);
        expect(reason.activeCount).toBe(reason.active ? 1 : 0);
        expect(reason.layout).toEqual(restReason.layout);
        expect(reason.ink).toHaveLength(restReason.ink.length);
        expect(Math.abs(reason.box[0] - restReason.box[0] - reason.x)).toBeLessThanOrEqual(1);
        expect(Math.abs(reason.box[1] - restReason.box[1] - reason.y)).toBeLessThanOrEqual(1);
        reason.ink.forEach((line, i) => {
          const expectedX = restReason.box[0] + (restReason.ink[i][0] - restReason.box[0]) * reason.sx + reason.x;
          expect(Math.abs(line[0] - expectedX), 'real reason glyphs travel without rewriting or wrapping').toBeLessThanOrEqual(1);
          expect(Math.abs(line[1] - restReason.ink[i][1] - reason.y)).toBeLessThanOrEqual(1);
        });
      }
      const peak = moving.reduce((a,b) => Math.abs(a.help.y) > Math.abs(b.help.y) ? a : b);
      expect(Math.abs(peak.help.y)).toBeGreaterThanOrEqual(10);
      expect(peak.t - cue.start).toBeLessThanOrEqual(420);
      expect(moving.some(f => f.t > peak.t && Math.abs(f.help.y) < Math.abs(peak.help.y) - 1)).toBe(true);
      expect(helpFrames[0].help).toMatchObject({ x: 0, y: 0, active: false });
      expect(last.help).toMatchObject({ x: 0, y: 0, active: false, activeCount: 0 });
      for (const { help } of helpFrames) {
        expect(help).toMatchObject({ opacity: 1, lang: 'vi', name: vi['phase.openHelp'],
          href: '/vi/docs/?platform=windows', fit: true, hit: true, stationary: true });
        expect(Math.abs(help.x)).toBeLessThanOrEqual(4.01);
        expect(Math.abs(help.y)).toBeLessThanOrEqual(14.01);
        expect(help.activeCount).toBe(help.active ? 1 : 0);
        help.link.forEach((v, i) => expect(Math.abs(v - last.help!.link[i]), 'native Help anchor stays fixed throughout').toBeLessThanOrEqual(1));
        expect(Math.abs(help.label[1] - last.help!.label[1] - help.y), 'measured ink moves with the actual visual wrapper').toBeLessThanOrEqual(1);
      }
      for (const frame of cue.frames) {
        expect(frame.x).toBe(0);
        expect(frame.y).toBeGreaterThanOrEqual(-38.01);
        expect(frame.y).toBeLessThanOrEqual(.01);
        expect(frame.scaleY).toBe(1);
        expect(frame.opacity).toBe(1);
        expect(frame.text).toBe(vi['phase.androidMissing']);
      }
    }
    await page.keyboard.press('Tab');
    await expect(page.locator('.skip')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('main#main')).toBeFocused();
    await page.keyboard.press('Tab');
    const help = page.locator(recovery).getByRole('link').first();
    await expect(help).toBeFocused();
    await expectRecoveryFocus(help);
    await expect(help.locator('[data-recovery-affordance]')).toBeVisible();
    await expect(page.locator('[data-recovery-affordance-active],[data-recovery-reason-active]')).toHaveCount(0);
    await expect(help.locator('[data-recovery-affordance]')).toHaveCSS('translate', 'none');
    expect(await observe()).toEqual(expected);
    if (reducedMotion === 'no-preference') {
      // New document with a deep landmark: the consumer resumes reading
      // instead of re-running the fresh-arrival title alignment.
      await open(page, template('vi', 'android') + '?platform=windows#main', 200);
      await expect.poll(() => page.evaluate(() => performance.getEntriesByName('shell-ready').length)).toBe(1);
      await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
      expect(await observe()).toEqual([]);
      await expect(page.locator('[data-recovery-affordance-active],[data-recovery-reason-active]')).toHaveCount(0);
    }
  });
}

test('A19: 320px at 200% retains the safe original H1 track when no vertical ink sweep fits', async ({ page }) => {
  await page.setViewportSize(narrowRecovery);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const observe = await observeRecoveryTitle(page);
  const path = template('vi', 'android') + '?platform=windows';
  await recoveryAt200(page, path, 200);
  await expect.poll(async () => (await observe()).filter(cue => cue.end !== null).length).toBe(1);
  const records = await observe();
  expect(records).toHaveLength(1);
  const [cue] = records;
  const rest = cue.frames.at(-1)!;
  const [left, top, right, bottom] = rest.geometry.band;
  const realWords = rest.geometry.words.flat();
  expect(realWords.length).toBeGreaterThan(0);
  // Real upper and settled word bounds must both fit. Font size alone
  // is not proof that a 26–38px title sweep was unavailable.
  const fitting = Array.from({ length: 13 }, (_, i) => i + 26).filter(lift =>
    realWords.every(r => r[0] >= left - 1 && r[2] <= right + 1 && r[1] - lift >= top && r[3] <= bottom));
  expect(fitting, 'native full H1 ink has no usable vertical path: ' + JSON.stringify({ band: rest.geometry.band, realWords }))
    .toEqual([]);
  expect(cue.end! - cue.start).toBeGreaterThanOrEqual(370);
  expect(cue.end! - cue.start).toBeLessThanOrEqual(560);
  const first = Math.min(...cue.frames.map(f => f.scaleX));
  expect(first).toBeGreaterThanOrEqual(.889);
  expect(first).toBeLessThanOrEqual(.925);
  expect(cue.frames.some(f => f.painted && f.scaleX > first + .004 && f.scaleX < .998)).toBe(true);
  for (const frame of cue.frames) {
    expect(frame).toMatchObject({ text: vi['phase.androidMissing'], lang: 'vi', h1Count: 1, intact: true, opacity: 1, y: 0, scaleY: 1 });
    expect(frame.x).toBeGreaterThanOrEqual(-24);
    expect(frame.x).toBeLessThanOrEqual(.01);
    expect(frame.geometry.layout).toEqual(rest.geometry.layout);
    expect(frame.geometry.words.map(w => w.length)).toEqual(rest.geometry.words.map(w => w.length));
  }
  expect(rest).toMatchObject({ x: 0, y: 0, scaleX: 1, scaleY: 1 });
  await expect(page.locator(recovery).getByRole('heading', { level: 1 })).toHaveAccessibleName(vi['phase.androidMissing']);
  await page.keyboard.press('Tab');
  await expect(page.locator('.skip')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('main#main')).toBeFocused();
  await page.keyboard.press('Tab');
  const help = page.locator(recovery).getByRole('link', { name: vi['phase.openHelp'], exact: true });
  await expect(help).toBeFocused();
  await expectExitHitTarget(help, true);
  expect(await observe()).toEqual(records);
});

test('A19: a real Tab interrupts the visible Help handoff and preserves native focus', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  let tab: Promise<void> | undefined;
  await page.exposeBinding('__testRecoverySendTab', () => {
    tab ??= page.keyboard.press('Tab');
    return tab;
  });
  const observe = await observeRecoveryTitle(page, true);
  const ready = await watch(page);
  const path = androidMiss('vi') + '?platform=windows';
  await open(page, path);
  await ready(path, template('vi', 'android'));
  await expect.poll(() => !!tab, { message: 'actual delayed Help movement requests exactly one trusted Tab' }).toBe(true);
  await tab;
  const receipt = await page.evaluate(() => (Reflect.get(window, '__testRecoveryKey') as () => RecoveryKey | undefined)());
  expect(receipt).toMatchObject({ key:'Tab', trusted:true, prevented:false, live:true, active:true });
  expect(Math.abs(receipt!.y)).toBeGreaterThan(0);
  await expect(page.locator('.skip')).toBeFocused();
  await expect(page.locator('[data-recovery-affordance-active],[data-recovery-reason-active],main .error-recovery > h1[data-anime-type="utility"]')).toHaveCount(0);
  await expect.poll(async () => (await observe()).filter(cue => cue.end !== null).length).toBe(1);
  const played = await observe();
  expect(played).toHaveLength(1);
  const [cue] = played;
  expect(receipt!.at).toBeLessThanOrEqual(cue.end!);
  expect(cue.frames.at(-1)?.help).toMatchObject({ x:0, y:0, active:false });
  expect(cue.frames.at(-1)?.reason).toMatchObject({ x:0, y:0, sx:1, sy:1, active:false });
  await page.keyboard.press('Enter');
  await expect(page.locator('main#main')).toBeFocused();
  await page.keyboard.press('Tab');
  const help = page.locator(recovery).locator(reasons('vi')).getByRole('link', { name: vi['phase.openHelp'], exact:true });
  await expect(help).toBeFocused();
  await expectRecoveryFocus(help);
  expect(await observe()).toEqual(played);
});

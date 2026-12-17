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

async function expectWholeRecoveryWords(page: Page) {
  const violations = await page.locator(recovery).evaluate(section => {
    const issues: string[] = [];
    const width = document.documentElement.clientWidth;
    const fitsInline = (rect: DOMRect, host: DOMRect) =>
      rect.left >= Math.max(0, host.left) - 1 && rect.right <= Math.min(width, host.right) + 1;
    if (document.documentElement.scrollWidth > width + 1) issues.push('document wider than viewport');
    for (const text of section.querySelectorAll('h1, h2, [data-error-reason], .release-actions a')) {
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
    return issues;
  });
  expect(violations).toEqual([]);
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
    await expectWholeRecoveryWords(page);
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
        await expect(link).toHaveCSS('text-decoration-line', 'underline');
        await expect(link).toHaveCSS('text-decoration-thickness', '2px');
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

async function observeRecoveryTitle(page: Page) {
  await page.addInitScript(() => {
    const entries: Animation[] = [];
    Object.defineProperty(window, '__testUtilityHeading', { value: entries });
    const animate = Element.prototype.animate;
    Element.prototype.animate = function(...args: Parameters<typeof animate>) {
      const animation = animate.apply(this, args);
      if (this.matches('main .utility h1')) queueMicrotask(() => {
        if (animation.id === 'vixie:bold-utility-title') entries.push(animation);
      });
      return animation;
    };
  });
  return () => page.evaluate(() => {
    const animations = (window as unknown as { __testUtilityHeading: Animation[] }).__testUtilityHeading;
    return animations.map(animation => {
      const effect = animation.effect as KeyframeEffect;
      const samples = effect.getKeyframes().map(frame => {
        const transform = String(frame.transform ?? 'none');
        const matrix = transform === 'none' ? new DOMMatrixReadOnly() : new DOMMatrixReadOnly(transform);
        return { travel: Math.hypot(matrix.m41, matrix.m42), scaleX: matrix.m11, opacity: frame.opacity ?? null };
      });
      return { duration: Number(effect.getTiming().duration), samples };
    });
  });
}

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test('A19: ' + reducedMotion + ' recovery title aligns only on entry', async ({ page }) => {
    await page.emulateMedia({ reducedMotion });
    const observe = await observeRecoveryTitle(page);
    const ready = await watch(page);
    const path = androidMiss('vi') + '?platform=windows';
    await open(page, path);
    await ready(path, template('vi', 'android'));
    await expect.poll(async () => (await observe()).length).toBe(reducedMotion === 'reduce' ? 0 : 1);
    const expected = await observe();
    if (reducedMotion === 'no-preference') {
      const [cue] = expected;
      expect(cue.duration).toBe(520);
      expect(cue.samples).toHaveLength(2);
      expect(cue.samples[0].scaleX).toBeCloseTo(.93, 3);
      expect(cue.samples[0].travel).toBeGreaterThanOrEqual(0);
      expect(cue.samples[0].travel).toBeLessThanOrEqual(12);
      expect(cue.samples[1]).toEqual({ travel: 0, scaleX: 1, opacity: null });
      expect(cue.samples[0].opacity).toBeNull();
    }
    await page.keyboard.press('Tab');
    await expect(page.locator('.skip')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('main#main')).toBeFocused();
    await page.keyboard.press('Tab');
    const help = page.locator(recovery).getByRole('link').first();
    await expect(help).toBeFocused();
    await expect(help).toHaveCSS('text-decoration-thickness', '2px');
    expect(await observe()).toEqual(expected);
    if (reducedMotion === 'no-preference') {
      // New document with a deep landmark: the consumer resumes reading
      // instead of re-running the fresh-arrival title alignment.
      await open(page, template('vi', 'android') + '?platform=windows#main', 200);
      await expect.poll(() => page.evaluate(() => performance.getEntriesByName('shell-ready').length)).toBe(1);
      expect(await observe()).toEqual([]);
    }
  });
}

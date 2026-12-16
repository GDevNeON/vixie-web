import { expect, test, type Locator, type Page } from '@playwright/test';
import { en, vi } from '../src/i18n/phase';
import { languages } from '../src/i18n/ui';

const copy = { en, vi };
type Locale = keyof typeof copy;
type Platform = 'android' | 'windows';
const transient = ['resume', 'menu', 'offset', 'expanded', 'parent', 'read', 'readY'];
const reading = '/docs/reading/';
const review = process.env.VIXIE_REVIEW === '1' && process.env.VIXIE_PUBLIC !== '1' &&
  process.env.VERCEL !== '1' && !Object.hasOwn(process.env, 'VERCEL_URL');
const pathFor = (lang: Locale, route: string) => '/' + lang + route;
const awake = (page: Page) => page.evaluate(async () => {
  await document.fonts.ready;
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
});
const saved = (page: Page, key: string) => page.evaluate(key => localStorage.getItem('vixie.' + key), key);

test.use({ reducedMotion: 'reduce' });

async function goto(page: Page, path: string) {
  expect((await page.goto(path))?.status()).toBe(200);
  await awake(page);
}

async function zoom(page: Page) {
  // Install the same 200% text setting before both source and destination
  // layout, so the test never changes geometry after restoration.
  await page.addInitScript(() => {
    const set = () => { document.documentElement.style.fontSize = '200%'; };
    if (document.documentElement) set();
    else {
      const ready = new MutationObserver(() => {
        if (document.documentElement) {
          ready.disconnect();
          set();
        }
      });
      ready.observe(document, { childList: true });
    }
  });
}

async function arrived(page: Page, lang: Locale, route: string, os: Platform, hash?: string) {
  await expect(page).toHaveURL(url => url.pathname === pathFor(lang, route) &&
    url.searchParams.get('platform') === os &&
    transient.every(key => !url.searchParams.has(key)) &&
    (hash === undefined || url.hash === hash));
  await expect(page.locator('html')).toHaveAttribute('lang', lang);
  await expect(page.locator('html')).toHaveAttribute('data-os', os);
  await awake(page);
}

async function switchTo(page: Page, link: Locator, lang: Locale, route: string, os: Platform, hash?: string) {
  await expect(link).toHaveAccessibleName(languages[lang]);
  await expect(link).toHaveAttribute('lang', lang);
  const origin = await link.getAttribute('id');
  const requested = page.waitForRequest(req => req.isNavigationRequest() &&
    new URL(req.url()).pathname === pathFor(lang, route));
  await link.press('Enter');
  const url = new URL((await requested).url());
  expect(origin).toMatch(/^(sheet|actions|mast|footer)-language$/);
  expect(url.searchParams.get('resume')).toBe(origin);
  expect(url.searchParams.get('platform')).toBe(os);
  expect(url.searchParams.has('read') || url.searchParams.has('readY')).toBe(false);
  await arrived(page, lang, route, os, hash);
  return url;
}

async function documentCopy(page: Page, title: string) {
  const expected = title + ' | VixieAI';
  const heading = page.locator('main h1');
  await expect(heading).toHaveAccessibleName(title);
  // A discretionary typographic break must not alter the canonical title.
  await expect.poll(async () => (await heading.textContent())?.replaceAll('\u00ad', '').trim()).toBe(title);
  await expect(page).toHaveTitle(expected);
  await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', expected);
  await expect(page.locator('meta[property="og:description"]')).toHaveAttribute('content', expected);
}

async function latestBottom(page: Page) {
  for (let i = 0; i < 2; i++) {
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    await awake(page);
  }
}

async function middle(page: Page, selector: string) {
  // Deep in the source paragraph rather than on its first line.
  await page.locator(selector).evaluate(el => {
    const box = el.getBoundingClientRect();
    scrollTo(0, scrollY + box.top + Math.min(74, Math.floor(box.height / 2)));
  });
  await awake(page);
  await expect(page.locator('.action-bar')).toHaveClass(/\bdocked\b/);
}

async function paragraphStart(paragraph: Locator) {
  await expect.poll(() => paragraph.evaluate(el => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const first = Array.from(range.getClientRects()).find(rect => rect.width > 0);
    const box = el.getBoundingClientRect();
    const bar = document.querySelector('.action-bar.docked')?.getBoundingClientRect();
    if (!first) return false;
    const scroller = document.scrollingElement!;
    const naturalLimit = scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop <= 1;
    return first.top >= -1 && (box.top <= 48 || naturalLimit) &&
      first.bottom <= (bar?.top ?? innerHeight) + 1;
  })).toBe(true);
}

async function readingIds(page: Page) {
  const parts = Array.from({ length: 5 }, (_, i) => 'part-' + i);
  const steps = Array.from({ length: 5 }, (_, i) => 'step-' + i);
  const paragraphs = parts.flatMap((_, i) => ['paragraph-' + i + '-0', 'paragraph-' + i + '-1']);
  for (const [selector, expected] of [
    ['main .reading section', parts], ['main .reading section h2', steps], ['main .reading section p', paragraphs],
  ] as const) {
    expect(await page.locator(selector).evaluateAll(nodes => nodes.map(el => el.id))).toEqual(expected);
  }
}

test('L.overflow: translate middle reading position and restore the open sheet and its language focus', async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 320, height: 620 });
  await zoom(page);
  const route = review ? reading : '/docs/';
  const hash = review ? '#paragraph-2-0' : '#troubleshooting';
  const section = review ? '#part-2' : '#troubleshooting';
  await goto(page, pathFor('en', route) + '?platform=windows' + hash);
  await expect(page.locator('html')).toHaveCSS('font-size', '32px');
  if (review) {
    await readingIds(page);
  } else {
    for (const summary of await page.locator('#troubleshooting summary').all()) await summary.press('Enter');
  }
  await middle(page, hash);
  const opener = page.locator('#actions-menu');
  await opener.press('Enter');
  const sheet = page.locator('#sheet:modal');
  await expect(sheet).toBeVisible();
  await expect(page.locator('#sheet-close')).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  const link = page.locator('#sheet-language');
  await expect(link).toBeFocused();
  const offset = await sheet.evaluate(el => el.scrollTop);
  expect(offset).toBeGreaterThan(0);
  const outgoing = await switchTo(page, link, 'vi', route, 'windows', hash);
  expect(outgoing.searchParams.get('resume')).toBe('sheet-language');
  expect(outgoing.searchParams.get('menu')).toBe('actions-menu');
  expect(outgoing.searchParams.get('offset')).toBe(String(Math.round(offset)));
  expect(outgoing.searchParams.get('parent')).toBe(review ? 'part-2' : null);
  if (review) {
    await readingIds(page);
    await documentCopy(page, vi['phase.articleTitle']);
    await expect(page.locator(hash)).toHaveText(vi['phase.articlePathsBody']);
  } else {
    expect(outgoing.searchParams.get('expanded')).toBe('0,1');
    await documentCopy(page, vi['phase.help']);
    await expect(page.locator(section + ' details[open]')).toHaveCount(2);
    await expect(page.locator(section + ' summary').first()).toHaveText(vi['phase.previewHelp']);
  }
  await expect(sheet).toBeVisible();
  await expect(link).toHaveAccessibleName(languages.en);
  await expect(link).toBeFocused();
  await expect(link).toBeInViewport({ ratio: .99 });
  await expect.poll(() => sheet.evaluate((el, offset) =>
    Math.abs(el.scrollTop - Math.min(offset, el.scrollHeight - el.clientHeight)), offset)).toBeLessThanOrEqual(2);
  if (review) await paragraphStart(page.locator(hash));
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(opener).toBeFocused();
  if (review) await paragraphStart(page.locator(hash));
  await expect(page.locator(':is(.mast,.action-bar) [data-language]:visible')).toHaveCount(1);
  expect(await saved(page, 'locale')).toBe('vi');
  await page.reload();
  await arrived(page, 'vi', route, 'windows', hash);
  await expect(page.locator('#sheet')).toBeHidden();
});

test('L.overflow: dock and footer keep a translated reading target without reopening a closed sheet', async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 390, height: 720 });
  const route = review ? reading : '/docs/';
  const middleHash = review ? '#paragraph-2-0' : '#troubleshooting';
  await goto(page, pathFor('vi', route) + '?platform=android' + middleHash);
  if (!review) await page.locator('#troubleshooting summary').first().press('Enter');
  await middle(page, middleHash);
  const dock = page.locator('#actions-language');
  const fromDock = await switchTo(page, dock, 'en', route, 'android', middleHash);
  expect(fromDock.searchParams.has('menu')).toBe(false);
  await expect(page.locator('#sheet')).toBeHidden();
  await expect(dock).toBeFocused();
  if (review) {
    await expect(page.locator(middleHash)).toHaveText(en['phase.articlePathsBody']);
    await paragraphStart(page.locator(middleHash));
  } else {
    await expect(page.locator('#troubleshooting details[open]')).toHaveCount(1);
  }

  await latestBottom(page);
  const footer = page.locator('#footer-language');
  await expect(footer).toHaveAttribute('lang', 'vi');
  await expect(footer).toBeInViewport({ ratio: .99 });
  const fromFooter = await switchTo(page, footer, 'vi', route, 'android',
    review ? '#paragraph-4-1' : '#troubleshooting');
  expect(fromFooter.searchParams.get('resume')).toBe('footer-language');
  expect(fromFooter.searchParams.has('menu')).toBe(false);
  await expect(page.locator('#sheet')).toBeHidden();
  if (review) {
    await paragraphStart(page.locator('#paragraph-4-1'));
    // The undecided N20 action stays undecided: do not insert a new CTA at
    // the end of the internal sample or publish it through footer links.
    await expect(page.locator('.reading #part-4 a, .reading #part-4 button')).toHaveCount(0);
    await expect(page.locator('#site_footer a[href*="/docs/reading/"]:not([data-language])')).toHaveCount(0);
  } else {
    await documentCopy(page, vi['phase.help']);
    await expect(page.locator('#troubleshooting details[open]')).toHaveCount(1);
  }
  expect(await saved(page, 'locale')).toBe('vi');
});

test('L.fallback: missing translated ID uses its section, unrelated parent uses main', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 720 });
  const route = review ? reading : '/docs/';
  const invalid = '#paragraph-2-99';
  const base = pathFor('vi', route) + '?platform=windows&resume=actions-language';
  await goto(page, base + '&parent=part-2' + invalid);
  await arrived(page, 'vi', route, 'windows', review ? '#part-2' : '#main');
  await expect(page.locator(review ? '#step-2' : '#main')).toBeInViewport();
  await expect(page.locator('#sheet')).toBeHidden();
  expect(await saved(page, 'locale')).toBeNull();

  await goto(page, base + '&parent=' + (review ? 'part-4' : 'troubleshooting') + invalid);
  await arrived(page, 'vi', route, 'windows', '#main');
  await expect(page.locator('main')).toBeInViewport();
  await expect(page.locator('#sheet')).toBeHidden();
  expect(await saved(page, 'locale')).toBeNull();
});

test('L.fallback: resume metadata and disclosures are consumed once; only valid topics survive', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 720 });
  await goto(page, '/vi/docs/?platform=windows&resume=wrong-language&menu=unknown-menu&offset=NaN&expanded=9,1.5&parent=unknown&read=7200&readY=11000#missing');
  await arrived(page, 'vi', '/docs/', 'windows');
  await expect(page.locator('#sheet')).toBeHidden();
  await expect(page.locator('#troubleshooting details[open]')).toHaveCount(0);
  expect(await saved(page, 'locale')).toBeNull();

  await goto(page, '/vi/coming-soon/?platform=windows&topic=creators');
  const outgoing = await switchTo(page, page.locator('#actions-language'), 'en', '/coming-soon/', 'windows', '');
  expect(outgoing.searchParams.get('topic')).toBe('creators');
  await expect(page).toHaveURL(url => url.searchParams.get('topic') === 'creators');
  await expect(page.locator('[data-topic-copy="creators"]')).toBeVisible();
  await expect(page.locator('[data-topic-copy="creators"]')).toHaveText(en['phase.creatorsWait']);
  expect(await saved(page, 'locale')).toBe('en');

  await goto(page, '/en/coming-soon/?platform=android&topic=unknown');
  const unlisted = await switchTo(page, page.locator('#actions-language'), 'vi', '/coming-soon/', 'android', '');
  expect(unlisted.searchParams.has('topic')).toBe(false);
  await expect(page).toHaveURL(url => !url.searchParams.has('topic'));
  await expect(page.locator('[data-topic-copy="general"]')).toBeVisible();
});

test('L.preference: mast language survives explicit links and subsequent device choice', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'languages', { value: ['en-US'] });
  });
  await goto(page, '/en/?platform=windows#wallpaper_intro');
  const switcher = page.locator('#mast-language');
  await switchTo(page, switcher, 'vi', '/', 'windows', '#wallpaper_intro');
  expect(await saved(page, 'locale')).toBe('vi');
  await expect(page.locator('h1')).toHaveAccessibleName(vi['phase.windowsTitle']);
  await expect(page).toHaveTitle('VixieAI | ' + vi['phase.landing']);
  await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', vi['phase.description']);
  await expect(page.locator('#availability')).toHaveAttribute('aria-live', 'polite');

  await page.locator('.intro input[value=android]').check();
  await expect(page.locator('h1')).toHaveAccessibleName(vi['phase.androidTitle']);
  await expect(page.locator('#wallpaper_intro a[data-download]')).toHaveAttribute('href', '/vi/download/?platform=android');
  expect(await saved(page, 'platform')).toBe('android');
  expect(await saved(page, 'locale')).toBe('vi');

  await goto(page, '/en/download/?platform=windows#releases');
  await documentCopy(page, en['phase.downloadTitle']);
  await expect(page.locator('input[name=download]:checked')).toHaveValue('windows');
  expect(await saved(page, 'locale')).toBe('vi');
  await page.goto('/');
  await expect(page).toHaveURL(/\/vi\/$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'vi');
  await expect(page.locator('html')).toHaveAttribute('data-os', 'android');
  expect(await saved(page, 'locale')).toBe('vi');
});

test('L.preference: modified language activation keeps native new-tab navigation and no manual preference', async ({ page, context }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await goto(page, '/vi/download/?platform=windows#releases');
  await page.bringToFront();
  const source = page.url();
  const destination = new URL('/en/download/?platform=windows#releases', source);
  const expectedURL = (url: URL) => url.href === destination.href &&
    transient.every(key => !url.searchParams.has(key));
  const requestDestination = new URL(destination.href);
  requestDestination.hash = ''; // Fragments are not sent in HTTP requests.
  const link = page.locator('#actions-language');
  await expect(link).toHaveJSProperty('href', destination.href);
  await link.evaluate(el => {
    el.addEventListener('click', event => { Reflect.set(el, '__localeNativeClick', event); },
      { capture: true, passive: true, once: true });
  });

  type Request = import('@playwright/test').Request;
  type Response = import('@playwright/test').Response;
  type Route = import('@playwright/test').Route;
  const seen: string[] = [];
  const started = Date.now();
  const note = (event: string) => seen.push((Date.now() - started) + 'ms ' + event);
  const onRequest = (req: Request) => { if (req.isNavigationRequest()) note('request ' + req.url()); };
  const onResponse = (res: Response) => {
    if (res.request().isNavigationRequest()) note('response ' + res.status() + ' ' + res.url());
  };
  const onFailure = (req: Request) => {
    if (req.isNavigationRequest()) note('failure ' + req.failure()?.errorText + ' ' + req.url());
  };
  const tabs: Page[] = [];
  const onPage = (tab: Page) => {
    tabs.push(tab);
    note('page ' + tab.url());
    tab.on('framenavigated', frame => { if (frame === tab.mainFrame()) note('commit ' + frame.url()); });
  };
  const routePattern = '**/en/download/**';
  const passThrough = (route: Route) => {
    const req = route.request();
    if (!req.isNavigationRequest() || req.method() !== 'GET' || req.url() !== requestDestination.href) {
      return route.fallback();
    }
    note('continue ' + req.url());
    return route.continue();
  };

  const capture = () => link.evaluate(el => {
    const event = Reflect.get(el, '__localeNativeClick') as MouseEvent | undefined;
    return event ? {
      trusted: event.isTrusted, button: event.button, ctrl: event.ctrlKey, meta: event.metaKey,
      shift: event.shiftKey, alt: event.altKey, prevented: event.defaultPrevented,
    } : null;
  });
  let activation: Awaited<ReturnType<typeof capture>> = null;
  let target: Page | undefined;
  context.on('page', onPage);
  context.on('request', onRequest);
  context.on('response', onResponse);
  context.on('requestfailed', onFailure);
  await context.route(routePattern, passThrough);
  try {
    [target] = await Promise.all([
      context.waitForEvent('page', { timeout: 10_000 }),
      (async () => {
        await link.click({ modifiers: ['ControlOrMeta'] });
        // Read the actual event after propagation, not from the capture callback.
        activation = await capture();
        expect(activation).toEqual({
          trusted: true, button: 0, ctrl: process.platform !== 'darwin', meta: process.platform === 'darwin',
          shift: false, alt: false, prevented: false,
        });
      })(),
    ]);
    await target.waitForURL(expectedURL, { waitUntil: 'commit', timeout: 15_000 });
    await expect(target).toHaveURL(expectedURL);
    await expect(target.locator('html')).toHaveAttribute('lang', 'en');
    expect(await saved(target, 'locale')).toBeNull();
    expect(page.url()).toBe(source);
    expect(await saved(page, 'locale')).toBeNull();
  } catch (error) {
    await info.attach('modified-language-navigation', {
      contentType: 'application/json',
      body: JSON.stringify({ source, actualSource: page.url(), expected: destination.href,
        activation, tabs: tabs.map(tab => tab.url()), seen }, null, 2),
    });
    throw error;
  } finally {
    context.off('page', onPage);
    context.off('request', onRequest);
    context.off('response', onResponse);
    context.off('requestfailed', onFailure);
    await context.unroute(routePattern, passThrough);
    for (const tab of tabs) await tab.close();
  }
});

test('L.error: denied preference writes still translate route, platform and disclosures', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 720 });
  await page.addInitScript(() => {
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith('vixie.')) throw new DOMException('Storage denied', 'SecurityError');
      setItem.call(this, key, value);
    };
  });
  await goto(page, '/vi/docs/?platform=windows#troubleshooting');
  await page.locator('#troubleshooting summary').first().press('Enter');
  await middle(page, '#troubleshooting');
  await switchTo(page, page.locator('#actions-language'), 'en', '/docs/', 'windows', '#troubleshooting');
  await expect(page.locator('#troubleshooting details[open]')).toHaveCount(1);
  await expect(page.locator('#troubleshooting summary').first()).toHaveText(en['phase.previewHelp']);
  expect(await saved(page, 'locale')).toBeNull();
});

test('L.long-text: destination names and real theme radios fit 320px at 200%', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await zoom(page);
  await goto(page, '/en/docs/?platform=android');
  await page.evaluate(() => localStorage.setItem('vixie.theme', 'sepia'));
  await goto(page, '/vi/docs/?platform=android');
  const root = page.locator('html');
  await expect(root).toHaveCSS('font-size', '32px');
  await expect(root).toHaveAttribute('data-theme', 'system');
  await expect(root).toHaveClass(/\bdark\b/);
  await expect(root).toHaveAttribute('data-motion', 'reduce');

  for (const lang of ['vi', 'en'] as const) {
    const other = lang === 'vi' ? 'en' : 'vi';
    const opener = page.locator('#actions-menu');
    if (lang === 'vi') await opener.press('Enter');
    const modal = page.locator('#sheet:modal');
    await expect(modal).toBeVisible();
    const switcher = modal.locator('#sheet-language');
    await expect(switcher).toHaveText(languages[other]);
    await expect(switcher).toHaveAccessibleName(languages[other]);
    const choices = modal.getByRole('group', { name: copy[lang]['phase.appearance'] });
    for (const theme of ['system', 'light', 'dark'] as const) {
      const themeKey = { system: 'phase.system', light: 'phase.light', dark: 'phase.dark' } as const;
      const name = copy[lang][themeKey[theme]];
      const radio = choices.getByRole('radio', { name, exact: true });
      const label = radio.locator('..');
      await expect(label).toHaveText(name);
      for (const control of [label, switcher]) {
        expect(await control.evaluate(el => {
          const rect = el.getBoundingClientRect();
          return rect.height >= 48 && rect.width >= 48 && rect.left >= 0 &&
            rect.right <= innerWidth && el.scrollWidth <= el.clientWidth + 1;
        })).toBe(true);
      }
      await radio.focus();
      await page.keyboard.press('Space');
      await expect(radio).toBeChecked();
      await expect(root).toHaveAttribute('data-theme', theme);
      await expect(root).toHaveAttribute('data-motion', 'reduce');
      if (theme === 'light') await expect(root).not.toHaveClass(/\bdark\b/);
      else await expect(root).toHaveClass(/\bdark\b/);
    }
    expect(await saved(page, 'theme')).toBe('dark');
    if (lang === 'vi') {
      await switchTo(page, switcher, 'en', '/docs/', 'android');
      await expect(modal.getByRole('radio', { name: en['phase.dark'], exact: true })).toBeChecked();
      await expect(root).toHaveClass(/\bdark\b/);
    }
  }

  const system = page.locator('#sheet:modal').getByRole('radio', { name: en['phase.system'], exact: true });
  await system.focus();
  await page.keyboard.press('Space');
  await expect(system).toBeChecked();
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(root).not.toHaveClass(/\bdark\b/);
  await expect(root).toHaveAttribute('data-motion', 'reduce');
  await page.keyboard.press('Escape');
  await page.reload();
  await expect(root).toHaveAttribute('data-theme', 'system');
  await expect(root).not.toHaveClass(/\bdark\b/);
  expect(await saved(page, 'theme')).toBe('system');
});

test('D-12/D-16: approved N05, N06, N17, P01 exact copy; D03 stays off Home', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  // P01 must say closed only when known. Fixture exercises the closed branch
  // without pretending production release availability has been verified.
  await page.route('**/release-news.json', route => route.fulfill({
    json: { platforms: { android: 'closed', windows: 'closed' }, news: [] },
  }));
  await goto(page, '/vi/?platform=windows');
  const mast = page.locator('.mast');
  await expect(mast.getByRole('link', { name: 'So sánh thiết bị', exact: true }))
    .toHaveAttribute('href', '#device_comparison'); // N05
  const download = page.locator('#wallpaper_intro .action-bar > a[data-download]');
  await expect(download).toHaveText('Tải ứng dụng'); // P01
  await expect(download).toHaveAttribute('aria-describedby', 'availability');
  await expect(download).toHaveAttribute('href', '/vi/download/?platform=windows');
  await expect(page.locator('#availability')).toHaveText('Windows · Chưa mở tải');
  await expect(page.locator('#availability')).toHaveAttribute('aria-live', 'polite');
  await expect(page.locator('a[download]')).toHaveCount(0);
  await expect(page.getByRole('contentinfo').getByRole('link', { name: 'Đưa nhân vật lên Vixie', exact: true }))
    .toHaveAttribute('href', /\/vi\/coming-soon\/\?topic=creators&platform=windows$/); // N17
  await expect(page.locator('body')).not.toContainText('Mở máy rồi à? Mình đây.');
  await expect(page.locator('body')).not.toContainText('Chạm vào tay mình thử xem.');

  await page.locator('#mast-menu').press('Enter');
  await expect(page.locator('#sheet:modal').getByRole('link', { name: 'Khắc phục sự cố', exact: true }))
    .toHaveAttribute('href', /\/vi\/docs\/\?platform=windows#troubleshooting$/); // N06
  await expect(page.locator('#sheet:modal').getByRole('link', { name: vi['phase.explore'], exact: true }))
    .toHaveAttribute('href', '/vi/explore/?platform=windows');
  await expect(page.locator('#site_footer').getByRole('link', { name: vi['phase.updates'], exact: true }))
    .toHaveAttribute('href', /\/vi\/explore\/\?platform=windows#releases$/);
});

test('L.overflow: cold deep links keep the exact paragraph through a keyboard sheet switch', async ({ browser, baseURL }, info) => {
  test.setTimeout(60_000);
  const layouts = {
    'chromium-phone': { width: 320, height: 568, enlarged: true },
    'chromium-tablet': { width: 390, height: 844, enlarged: false },
    'chromium-desktop': { width: 844, height: 390, enlarged: true },
  };
  const { width, height, enlarged } = layouts[info.project.name as keyof typeof layouts] ?? layouts['chromium-phone'];
  const route = review ? reading : '/docs/';
  for (const lang of ['vi', 'en'] as const) {
    const other = lang === 'vi' ? 'en' : 'vi';
    const cases = review ? [[0, false], [1, true]] as const : [[0, false], [0, true]] as const;
    for (const [index, reduce] of cases) {
      const hash = review ? '#paragraph-2-' + index : '#troubleshooting';
      await test.step(lang + ' ' + hash + (reduce ? ' with Reduce motion' : ''), async () => {
        // Each origin is a cold native hash navigation with no previous
        // document, scroll restoration, preference or synthetic offset.
        const page = await browser.newPage({ baseURL, viewport: { width, height }, reducedMotion: 'no-preference' });
        try {
          if (enlarged) await zoom(page);
          await goto(page, pathFor(lang, route) + '?platform=windows' + hash);
          await expect(page.locator('html')).toHaveCSS('font-size', enlarged ? '32px' : '16px');
          await arrived(page, lang, route, 'windows', hash);
          const subject = page.locator(hash);
          if (review) {
            await expect.poll(() => subject.evaluate(el => Math.abs(el.getBoundingClientRect().top - 24)))
              .toBeLessThanOrEqual(3);
            await expect(subject).toHaveText(copy[lang][index === 0 ? 'phase.articlePathsBody' : 'phase.articlePreview']);
          } else {
            await expect(subject.locator('h2')).toHaveText(copy[lang]['phase.trouble']);
            await expect(subject.locator('h2')).toBeInViewport();
          }
          expect(await saved(page, 'locale')).toBeNull();
          expect(await saved(page, 'reduce')).toBeNull();
          const initialScroll = await page.evaluate(() => scrollY);
          const opener = page.locator('#actions-menu');
          if (width <= 760) await expect(opener).toBeInViewport({ ratio: .99 });
          // Natural keyboard focus may reveal the non-docked mast in landscape.
          await opener.press('Enter');
          const modal = page.locator('#sheet:modal');
          await expect(modal).toBeVisible();
          await expect(page.locator('#sheet-close')).toBeFocused();
          const preference = page.locator('#reduce-motion');
          await expect(preference).not.toBeChecked();
          if (reduce) {
            await modal.locator('input[name=theme]:checked').focus();
            await page.keyboard.press('Tab');
            await expect(preference).toBeFocused();
            await page.keyboard.press('Space');
            await expect(preference).toBeChecked();
            await page.keyboard.press('Tab');
            await expect(page.locator('#sheet-download')).toBeFocused();
            await page.keyboard.press('Tab');
          } else {
            await page.keyboard.press('Shift+Tab');
          }
          const link = page.locator('#sheet-language');
          await expect(link).toBeFocused();
          if (width <= 760) {
            expect(Math.abs(await page.evaluate(() => scrollY) - initialScroll)).toBeLessThanOrEqual(1);
          }
          const effective = reduce ? 'reduce' : 'normal';
          await expect(page.locator('html')).toHaveAttribute('data-motion', effective);
          const outgoing = await switchTo(page, link, other, route, 'windows', hash);
          expect(outgoing.searchParams.get('menu')).toBe('actions-menu');
          if (review) expect(outgoing.searchParams.get('parent')).toBe('part-2');
          await expect(modal).toBeVisible();
          await expect(opener).toHaveAttribute('aria-expanded', 'true');
          await expect(link).toBeFocused();
          await expect(link).toHaveAccessibleName(languages[lang]);
          if (reduce) await expect(preference).toBeChecked();
          else await expect(preference).not.toBeChecked();
          await expect(page.locator('html')).toHaveAttribute('data-motion', effective);
          expect(await saved(page, 'reduce')).toBe(reduce ? 'true' : null);
          expect(await saved(page, 'locale')).toBe(other);
          await expect(page.locator('#sheet-download')).toHaveAttribute('href',
            pathFor(other, '/download/') + '?platform=windows');
          if (review) {
            await paragraphStart(subject);
            await expect(subject).toHaveText(copy[other][index === 0 ? 'phase.articlePathsBody' : 'phase.articlePreview']);
          } else {
            await expect(subject.locator('h2')).toHaveText(copy[other]['phase.trouble']);
          }
        } finally {
          await page.close();
        }
      });
    }
  }
});

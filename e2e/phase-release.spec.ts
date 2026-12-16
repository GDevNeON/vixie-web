import { createHash } from 'node:crypto';
import { lstatSync, readFileSync } from 'node:fs';
import { expect, test as base, type Page, type Route } from '@playwright/test';
import { en, vi } from '../src/i18n/phase';

const dictionary = { en, vi };
const names = { android: 'Android', windows: 'Windows' };
const platforms = ['android', 'windows'] as const;
type OS = keyof typeof names;
type Lang = keyof typeof dictionary;
type State = 'unverified' | 'closed' | 'paused' | 'available';
type Facts = Record<OS, State>;
const unknown: Facts = { android: 'unverified', windows: 'unverified' };
const feed = '/release-news.json';
const hero = '#wallpaper_intro';
const scene = '.downloads .scene';
const setup = '.release-note a[href*="#wallpaper_setup"]';
const download = (lang: Lang, os: OS) => '/' + lang + '/download/?platform=' + os;
const fact = (lang: Lang, os: OS, state: State | 'pending') =>
  dictionary[lang][`phase.${state}` as const].replace('{os}', names[os]);

// Fixtures may claim availability. They must never activate a transfer or a sample API.
const installer = /\.(?:apk|aab|exe|msi|msix(?:bundle)?|appinstaller|zip)(?:[?#]|$)/i;
const test = base.extend({
  page: async ({ page, baseURL }, use) => {
    const unexpected: string[] = [];
    const origin = new URL(baseURL!).origin;
    page.on('pageerror', error => unexpected.push(error.message));
    page.on('download', item => unexpected.push(item.url()));
    await page.route('**/*', route => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin !== origin || installer.test(url.pathname) || url.pathname.startsWith('/api/') ||
          request.resourceType() === 'media') {
        unexpected.push(url.href);
        return route.abort();
      }
      return route.fallback();
    });
    await use(page);
    expect(unexpected).toEqual([]);
  },
});
test.use({ reducedMotion: 'reduce', launchOptions: { args: ['--disable-webgl'] } });

async function safe(page: Page) {
  await expect(page.locator('[download]')).toHaveCount(0);
  const links = await page.locator('a[href]').evaluateAll(nodes => nodes.map(a => (a as HTMLAnchorElement).href));
  const { origin } = new URL(page.url());
  expect(links.map(href => new URL(href)).filter(url => installer.test(url.pathname) || url.origin !== origin)).toEqual([]);
}

async function facts(page: Page, lang: Lang, states: Facts) {
  for (const os of platforms) {
    const hint = page.locator('.download [data-status="' + os + '"]');
    await expect(hint).toBeVisible();
    await expect(hint).toHaveText(fact(lang, os, states[os]), { useInnerText: true });
  }
  await safe(page);
}

async function selected(page: Page, lang: Lang, os: OS, states: Facts) {
  const t = dictionary[lang];
  const group = page.locator('.platforms.download');
  await expect(page.locator('html')).toHaveAttribute('data-os', os);
  await expect(group.locator(':checked')).toHaveValue(os);
  await facts(page, lang, states);
  for (const key of platforms) {
    const input = group.getByRole('radio', { name: names[key], exact: true });
    await expect(input).toBeEnabled();
    await expect(input).toHaveAccessibleDescription(fact(lang, key, states[key]));
  }
  const marker = group.locator('label:has(:checked) .check .label');
  await expect(marker).toBeVisible();
  await expect(marker).toHaveText(t['phase.selected']);
  await expect(group.locator('label:not(:has(:checked)) .check')).toBeHidden();
  await expect(page.locator('.action-bar a[data-download]')).toHaveAttribute('href', download(lang, os));
  await expect(page.locator(setup)).toBeVisible();
  await expect(page.locator(setup)).toHaveAttribute('href', '/' + lang + '/?platform=' + os + '#wallpaper_setup');
}

async function picture(page: Page, lang: Lang, os: OS) {
  const figure = page.locator(scene);
  await expect(figure).toHaveAttribute('data-picture', os);
  await expect(figure).not.toHaveAttribute('data-pending');
  await expect(figure.locator('figcaption')).toHaveText(dictionary[lang]['phase.simulation'].replace('{os}', names[os]),
    { useInnerText: true });
  const image = figure.locator('img.wallpaper');
  const source = await image.getAttribute('data-' + os);
  if (source) {
    await expect(figure).toHaveAttribute('data-ready', os);
    await expect(image).toHaveAttribute('src', source);
    await expect(image).toBeVisible();
    if (page.viewportSize()!.width >= 1024) {
      const art = (await figure.locator('.art').boundingBox())!;
      expect(art.height > art.width, 'desktop framing: ' + os).toBe(os === 'android');
    }
  } else {
    await expect(figure.locator('.image-fallback')).toBeVisible();
  }
  if (page.viewportSize()!.width <= 760) {
    const group = (await page.locator('.platforms.download').boundingBox())!;
    expect(group.y + group.height).toBeLessThanOrEqual((await figure.boundingBox())!.y + 1);
  }
}

async function home(page: Page, lang: Lang, os: OS, status: string, state: State) {
  const t = dictionary[lang];
  const action = page.locator(hero + ' .action-bar a[data-download]');
  const line = page.locator('#availability');
  await expect(action).toHaveAccessibleName(t['phase.download'] + ' \u00b7 ' + names[os]);
  await expect(action).toHaveAttribute('href', download(lang, os));
  await expect(action).toHaveAccessibleDescription(status);
  await expect(line).toHaveText(status, { useInnerText: true });
  const button = (await action.boundingBox())!;
  expect((await line.boundingBox())!.y).toBeGreaterThanOrEqual(button.y + button.height - 1);
  const closing = page.locator('[data-closing-download]');
  await expect(closing).toHaveAttribute('href', download(lang, os));
  await expect(closing).toHaveAccessibleName(t['phase.closingDownload'].replace('{os}', names[os]));
  await expect(page.locator('#cost-status h3')).toHaveAccessibleName(names[os]);
  await expect(page.locator('#cost-status p')).toHaveText(state === 'unverified' ? t['phase.shortPending'] : fact(lang, os, state));
  await safe(page);
  return action;
}

const cases: { name: string; lang: Lang; states: Facts; raw?: unknown }[] = [
  { name: 'D.empty both unknown', lang: 'vi', states: unknown },
  { name: 'D.empty both closed', lang: 'en', states: { android: 'closed', windows: 'closed' } },
  { name: 'D.partial Android open', lang: 'vi', states: { android: 'available', windows: 'paused' } },
  { name: 'D.partial Windows open', lang: 'en', states: { android: 'paused', windows: 'available' } },
  { name: 'D.partial forged Android', lang: 'en', states: { android: 'unverified', windows: 'available' },
    raw: { android: { status: 'available', verified: true, url: '/bogus.apk' }, windows: 'available' } },
  { name: 'D.partial malformed Windows', lang: 'vi', states: { android: 'closed', windows: 'unverified' },
    raw: { android: 'closed', windows: ['available'] } },
];

for (const { name, lang, states, raw } of cases) {
  test(name + ': Home and Download agree before and after arrow selection - ' + lang, async ({ page }) => {
    await page.route(feed, route => route.fulfill({ json: {
      platforms: raw ?? states, news: [], installer: '/bogus.exe',
    } }));
    const loaded = page.waitForResponse(feed);
    await page.goto('/' + lang + '/?platform=android&status=available&installer=%2Fbogus.apk');
    await loaded;
    const labelled = (os: OS) => names[os] + ' \u00b7 ' + fact(lang, os, states[os]);
    const split = platforms.filter(os => states[os] === 'available').length === 1;
    const status = (os: OS) => split ? platforms.map(labelled).join(' / ') :
      states[os] !== 'unverified' ? labelled(os) : fact(lang, os, raw ? 'unverified' : 'pending');
    await home(page, lang, 'android', status('android'), states.android);
    await page.locator('.intro input[value=android]').press('ArrowRight');
    const action = await home(page, lang, 'windows', status('windows'), states.windows);
    await action.press('Enter');
    await expect(page).toHaveURL(download(lang, 'windows'));
    await expect(page.locator('.downloads h1')).toHaveAccessibleName(dictionary[lang]['phase.downloadTitle']);
    await expect(page.locator('h2#releases')).toHaveAccessibleName(dictionary[lang]['phase.updates']);
    await selected(page, lang, 'windows', states);
    await picture(page, lang, 'windows');
    await page.locator('.download input[value=windows]').press('ArrowLeft');
    await expect(page.locator('.download input[value=android]')).toBeFocused();
    await selected(page, lang, 'android', states);
    await picture(page, lang, 'android');
  });
}

// Hold real requests, not a timer. Always release the browser if an assertion fails.
async function whileHeld(page: Page, url: string, run: () => Promise<void>, result?: object) {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  let held = false;
  const hold = async (route: Route) => {
    held = true;
    await gate;
    if (result) await route.fulfill({ json: result });
    else await route.fallback();
  };
  await page.route(url, hold);
  try {
    await run();
    await expect.poll(() => held).toBe(true);
  } finally {
    release();
    await page.unroute(url, hold);
  }
}

// Decide eligibility from the build's allowlist inputs, not from markup
// under test. A review build silently dropping a good poster must fail.
const reviewHashes: Record<OS, string> = {
  android: '1e1486dbb34ffec09c159c55d8ecbc6ea0998f07664576c20a737d3a2295fe01',
  windows: '37fb840da2ccf6cba2c2df3d0c9c0514917b7c808c1c7a237b0cb5706e366e96',
};
function expectsPoster(os: OS) {
  if (process.env.VIXIE_REVIEW !== '1' || process.env.VIXIE_PUBLIC === '1' ||
      process.env.VERCEL === '1' || Object.hasOwn(process.env, 'VERCEL_URL')) return false;
  const file = new URL('../src/assets/phase-01/' + os + '_wallpaper_dozing.webp', import.meta.url);
  try {
    return lstatSync(file, { throwIfNoEntry: false })?.isFile() === true &&
      createHash('sha256').update(readFileSync(file)).digest('hex') === reviewHashes[os];
  } catch {
    return false;
  }
}

async function selectedPoster(page: Page, lang: Lang, os: OS, source: string) {
  await picture(page, lang, os);
  const figure = page.locator(scene);
  const image = figure.locator('img.wallpaper');
  const alt = dictionary[lang]['phase.dozing'];
  await expect(image).toHaveAttribute('alt', alt);
  await expect(figure.locator('.wallpaper')).toHaveCount(1);
  await expect(figure.locator('.outgoing')).toHaveCount(0);
  await expect(figure).not.toHaveAttribute('aria-busy');
  if (source) {
    const url = new URL(source, page.url()).href;
    expect(await image.evaluate((el: HTMLImageElement) =>
      el.complete && el.naturalWidth > 0 ? el.currentSrc : '')).toBe(url);
    await expect(figure.locator('.image-fallback')).toBeHidden();
  } else {
    await expect(figure).not.toHaveAttribute('data-ready');
    await expect(image).not.toHaveAttribute('src');
    await expect(image).not.toHaveAttribute('srcset');
    await expect(image).toBeHidden();
    await expect(figure.locator('.image-fallback [data-description]')).toBeVisible();
    await expect(figure.locator('.image-fallback [data-description]')).toHaveText(alt);
  }
}

test('D.loading D.error: pre-module switch replaces an already settled poster and preserves both facts', async ({ page }) => {
  await page.route(feed, route => route.fulfill({ status: 503, body: '' }));
  const images: string[] = [];
  const optional: string[] = [];
  page.on('request', req => {
    const url = new URL(req.url());
    if (!/^https?:$/.test(url.protocol)) return;
    if (req.resourceType() === 'image') images.push(url.href);
    if ((['fetch', 'xhr'].includes(req.resourceType()) && url.pathname !== feed) ||
        /\.(?:moc3|model3\.json|motion3\.json|glb|gltf|vrm|wasm|mp4|webm|mp3|wav)$/i.test(url.pathname)) {
      optional.push(url.href);
    }
  });
  let windows = '';
  let switchAt = 0;
  await whileHeld(page, '**/_astro/*.js', async () => {
    await page.goto(download('vi', 'android'), { waitUntil: 'commit' });
    await facts(page, 'vi', unknown);
    const figure = page.locator(scene);
    const image = figure.locator('img.wallpaper');
    const android = await image.getAttribute('data-android') ?? '';
    windows = await image.getAttribute('data-windows') ?? '';
    expect(Boolean(android), 'Android poster eligibility').toBe(expectsPoster('android'));
    expect(Boolean(windows), 'Windows poster eligibility').toBe(expectsPoster('windows'));
    await selectedPoster(page, 'vi', 'android', android);
    await expect(page.locator('html')).not.toHaveAttribute('data-shell-ready');
    expect([...new Set(images)]).toEqual(android ? [new URL(android, page.url()).href] : []);
    switchAt = images.length;
    const change = () => page.locator('.download input[value=android]').press('ArrowRight');
    if (windows) {
      await whileHeld(page, new URL(windows, page.url()).href, async () => {
        await change();
        await selected(page, 'vi', 'windows', unknown);
        await expect(figure).toHaveAttribute('data-picture', 'windows');
        await expect(figure).toHaveAttribute('data-pending', 'windows');
        await expect(image).toHaveAttribute('src', windows);
        await expect(image).toBeHidden();
        await expect(figure.locator('.image-fallback [data-description]')).toBeVisible();
        await expect(figure.locator('.image-fallback [data-description]')).toHaveText(vi['phase.dozing']);
        await expect(figure.getByText(vi['phase.imageLoading'], { exact: true })).toBeVisible();
        await expect(figure.getByText(vi['phase.imageError'], { exact: true })).toBeHidden();
      });
    } else {
      await change();
    }
    await selected(page, 'vi', 'windows', unknown);
    await selectedPoster(page, 'vi', 'windows', windows);
    await expect(page.locator('html')).not.toHaveAttribute('data-shell-ready');
  });
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('[data-news]')).toContainText(vi['phase.newsError']);
  await selected(page, 'vi', 'windows', unknown);
  await selectedPoster(page, 'vi', 'windows', windows);
  expect([...new Set(images.slice(switchAt))]).toEqual(windows ? [new URL(windows, page.url()).href] : []);
  expect(optional).toEqual([]);
  await page.goto('/vi/?platform=windows');
  await home(page, 'vi', 'windows', fact('vi', 'windows', 'unverified'), 'unverified');
});

test('D.loading D.populated A10: the response belongs to the current platform, not the initial one', async ({ page }) => {
  const states: Facts = { android: 'paused', windows: 'closed' };
  const news = platforms.map(platform => ({
    id: platform, platform, date: '2026-01-10', verified: true, en: names[platform] + ' fixture', vi: names[platform],
  }));
  const payload = { platforms: states, news };
  await whileHeld(page, feed, async () => {
    await page.goto('/en/?platform=android');
    await page.locator('.intro input[value=android]').press('ArrowRight');
    await home(page, 'en', 'windows', fact('en', 'windows', 'pending'), 'unverified');
  }, payload);
  const action = await home(page, 'en', 'windows', 'Windows \u00b7 ' + en['phase.closed'], 'closed');
  await whileHeld(page, feed, async () => {
    await action.press('Enter');
    await expect(page).toHaveURL(download('en', 'windows'));
    await selected(page, 'en', 'windows', unknown);
    await page.locator('.download input[value=windows]').press('ArrowLeft');
    await selected(page, 'en', 'android', unknown);
  }, payload);
  await selected(page, 'en', 'android', states);
  await picture(page, 'en', 'android');
  const updates = page.locator('[data-news]');
  await expect(updates).toContainText(news[0].en);
  await expect(updates).not.toContainText(news[1].en);
  await page.locator('.download input[value=android]').press('ArrowRight');
  await selected(page, 'en', 'windows', states);
  await picture(page, 'en', 'windows');
  await expect(updates).toContainText(news[1].en);
  await expect(updates).not.toContainText(news[0].en);
});

test('D.loading D.error: a delayed or missing picture cannot revoke a confirmed fact or hide setup', async ({ page }) => {
  const states: Facts = { android: 'available', windows: 'paused' };
  await page.route(feed, route => route.fulfill({ json: { platforms: states, news: [] } }));
  await page.goto(download('vi', 'android'));
  await selected(page, 'vi', 'android', states);
  await picture(page, 'vi', 'android');
  const figure = page.locator(scene);
  const source = await figure.locator('img.wallpaper').getAttribute('data-windows');
  const change = () => page.locator('.download input[value=android]').press('ArrowRight');
  if (source) {
    const url = new URL(source, page.url()).href;
    await page.route(url, route => route.abort());
    await whileHeld(page, url, async () => {
      await change();
      await expect(figure).toHaveAttribute('data-pending', 'windows');
      await selected(page, 'vi', 'windows', states);
    });
  } else {
    await change();
  }
  await expect(figure).toHaveAttribute('data-picture', 'windows');
  await expect(figure.locator('.image-fallback')).toBeVisible();
  await expect(figure.getByText(vi['phase.imageLoading'], { exact: true })).toBeHidden();
  await expect(figure.getByText(vi['phase.imageError'], { exact: true })).toBeVisible();
  await selected(page, 'vi', 'windows', states);
  await page.locator(setup).press('Enter');
  await expect(page).toHaveURL('/vi/?platform=windows#wallpaper_setup');
  await expect(page.locator('#wallpaper_setup h2')).toBeVisible();
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  test('D.empty: both facts and native destinations, no pretend selection', async ({ page }) => {
    await page.goto('/en/');
    for (const os of platforms) {
      const link = page.locator('.plain-nav a[href="' + download('en', os) + '"]');
      await expect(link).toBeVisible();
      await link.click();
      await expect(page).toHaveURL(download('en', os));
      await facts(page, 'en', unknown);
      await expect(page.locator('.download').getByRole('radio', { disabled: false })).toHaveCount(0);
      await expect(page.locator('.download .check:visible')).toHaveCount(0);
      await expect(page.locator(setup)).toHaveAttribute('href', '/en/#wallpaper_setup');
    }
    await page.locator('.plain-nav a[href="/en/docs/"]').click();
    await expect(page.locator('#guides')).toBeVisible();
  });
});

test('D.long-text A19: enlarged facts and Selected remain whole on both platforms', async ({ page }) => {
  if (page.viewportSize()!.width <= 760) await page.setViewportSize({ width: 320, height: 568 });
  for (const lang of ['en', 'vi'] as const) {
    await page.goto(download(lang, 'android'));
    await page.evaluate(async () => {
      document.documentElement.style.fontSize = '200%';
      await document.fonts.ready;
    });
    for (const os of platforms) {
      if (os === 'windows') await page.locator('.download input[value=android]').press('ArrowRight');
      await selected(page, lang, os, unknown);
      const issues = await page.locator('.downloads').evaluate(container => {
        const errors: string[] = [];
        const status = container.querySelector<HTMLElement>('label:has(:checked) [data-status]')!;
        status.append(' ', 'X'.repeat(72));
        if (document.documentElement.scrollWidth > innerWidth + 1) errors.push('horizontal scroll');
        for (const el of container.querySelectorAll<HTMLElement>('h1, #releases, .choice-name, [data-status], label:has(:checked) .check .label')) {
          const label = el.closest('label') ?? container;
          const bounds = label.getBoundingClientRect();
          const range = document.createRange();
          range.selectNodeContents(el);
          if (getComputedStyle(el).textOverflow === 'ellipsis' ||
              [...range.getClientRects()].some(r => r.left < Math.max(0, bounds.left) - 1 ||
                r.right > Math.min(innerWidth, bounds.right) + 1 || r.bottom > bounds.bottom + 1)) {
            errors.push(el.textContent ?? el.tagName);
          }
        }
        return errors;
      });
      expect(issues, lang + ' / ' + os).toEqual([]);
    }
  }
});

test('D.long-text A19: protected English download title at 320 and 390 with 200% text', async ({ page }) => {
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 720 });
    await page.goto(download('en', 'android'));
    await page.evaluate(async () => {
      document.documentElement.style.fontSize = '200%';
      await document.fonts.ready;
    });
    const heading = page.getByRole('heading', { level: 1, name: en['phase.downloadTitle'], exact: true });
    await expect(heading).toBeVisible();
    const result = await heading.evaluate(el => {
      const bounds = el.getBoundingClientRect();
      const nextTop = el.parentElement!.querySelector('.platforms.download')!.getBoundingClientRect().top;
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      const rows: { top: number; text: string }[] = [];
      const clipped: string[] = [];
      const range = document.createRange();
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const text = node.textContent ?? '';
        for (let i = 0; i < text.length; i++) {
          const char = text[i];
          // Soft hyphen is a permitted visual break; it is not a letter.
          if (char === '\u00ad') continue;
          range.setStart(node, i);
          range.setEnd(node, i + 1);
          // Chromium can return the preceding line's soft hyphen first
          // for a range covering the first letter after a manual break.
          const rect = [...range.getClientRects()].filter(box => box.width > 0 && box.height > 0).at(-1);
          if (/\s/.test(char) && !rect) continue;
          if (!rect || rect.left < Math.max(0, bounds.left) - 1 ||
              rect.right > Math.min(innerWidth, bounds.right) + 1 || rect.bottom > nextTop + 1) {
            clipped.push(char);
          }
          if (!rect) continue;
          let row = rows.find(item => Math.abs(item.top - rect.top) < 1);
          if (!row) {
            row = { top: rect.top, text: '' };
            rows.push(row);
          }
          row.text += char;
        }
      }
      if (getComputedStyle(el).textOverflow === 'ellipsis') clipped.push('ellipsis');
      return {
        size: getComputedStyle(document.documentElement).fontSize,
        text: el.textContent?.replace(/\u00ad/g, '').trim(),
        rows: rows.sort((a, b) => a.top - b.top).map(row => row.text.trim()).filter(Boolean),
        clipped,
      };
    });
    expect(result.size).toBe('32px');
    expect(result.text).toBe(en['phase.downloadTitle']);
    expect(result.clipped, 'clipped title at ' + width + 'px').toEqual([]);
    expect(result.rows.join(' / '), 'unexpected line breaks at ' + width + 'px')
      .toMatch(/^(?:Download|Down \/ load)(?: | \/ )VixieAI$/);
  }
});

type ReleaseEntry = { platform: OS; date: string; en: string; vi: string; verified: true; id?: string };
const entry = (platform: OS, date: string, en: string, vi: string, id?: string): ReleaseEntry =>
  ({ platform, date, en, vi, verified: true, ...(id ? { id } : {}) });
const dated = (lang: Lang, date: string) =>
  new Intl.DateTimeFormat(lang, { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(date));

async function announcements(page: Page, lang: Lang, expected: ReleaseEntry[]) {
  const rows = page.locator('[data-news-list] > li');
  await expect(rows).toHaveCount(expected.length);
  for (const [i, item] of expected.entries()) {
    const row = rows.nth(i);
    const time = row.locator('time');
    await expect(time).toHaveAttribute('datetime', item.date);
    await expect(time).toHaveText(dated(lang, item.date));
    await expect(row.locator('.release-meta')).toContainText(names[item.platform]);
    await expect(row.locator('.release-title')).toHaveText(item[lang].trim());
  }
}

test.describe('release notices outside UTC', () => {
  test.use({ timezoneId: 'Pacific/Honolulu' });

  for (const lang of ['en', 'vi'] as const) {
    test('D.populated D.overflow D.zero-one-many D.long-text A10: UTC dates, tie order, plain long titles - ' + lang, async ({ page }) => {
      const leap = entry('android', '2024-02-29', 'Leap day', 'Ng\u00e0y nhu\u1eadn');
      const first = entry('android', '2026-05-01', 'First', 'M\u1ee5c th\u1ee9 nh\u1ea5t', 'shared');
      const long = 'FixtureWord'.repeat(14);
      const literal = '<em>Release fixture</em> ';
      const next = entry('android', first.date, literal + long, 'Th\u00f4ng b\u00e1o ' + literal + long);
      const windows = entry('windows', first.date, 'Windows only', 'Ch\u1ec9 Windows', 'shared');
      const history = Array.from({ length: 6 }, (_, i) =>
        entry('android', '2026-04-0' + (i + 1), 'Same title', 'C\u00f9ng ti\u00eau \u0111\u1ec1'));
      await page.route(feed, route => route.fulfill({ json: { platforms: unknown, news: [
        leap, first, windows, next, ...history, { ...next },
        { ...first, date: '2026-12-31', en: 'Conflicting identity', vi: 'Conflicting identity' },
        ...['2026-02-29', '2024-02-30', '2026-13-01', '2026-01-00', '2026-05-01T00:00:00Z', ''].map(date =>
          entry('android', date, 'Invalid date', 'Invalid date')),
        { ...first, id: 'missing-date', date: undefined },
        { ...first, id: 'empty-vi', vi: '   ' }, { ...first, id: 'empty-en', en: '' },
        { ...first, id: 'no-locale', en: undefined }, { ...first, id: 'wrong-locale-type', vi: 123 },
        { ...first, id: 'unverified', verified: 'true' }, { ...first, id: 'hidden-draft', verified: false },
        { ...first, id: 'wrong-platform', platform: 'ios' }, null,
      ] } }));
      const phone = page.viewportSize()!.width <= 760;
      if (phone) await page.setViewportSize({ width: 320, height: 568 });
      await page.goto(download(lang, 'windows'));
      // One Windows item shares Android's ID but is still a separate notice.
      await announcements(page, lang, [windows]);
      await expect(page.locator('[data-news-message]')).toHaveText('');
      await page.locator('.download input[value=windows]').press('ArrowLeft');
      await announcements(page, lang, [first, next, ...history.slice().reverse(), leap]);
      await expect(page.locator('h2#releases')).toHaveCount(1);
      await expect(page.locator('[data-news-list] em')).toHaveCount(0);
      if (phone) {
        await page.evaluate(async () => {
          document.documentElement.style.fontSize = '200%';
          await document.fonts.ready;
        });
        const errors = await page.locator('[data-news-list]').evaluate(list => {
          const errors: string[] = [];
          let lastBottom = list.getBoundingClientRect().top;
          for (const row of list.querySelectorAll('li')) {
            const bounds = row.getBoundingClientRect();
            if (bounds.top < lastBottom - 1) errors.push('overlapping release rows');
            lastBottom = bounds.bottom;
            for (const item of row.querySelectorAll('time, .release-title')) {
              const range = document.createRange();
              range.selectNodeContents(item);
              if (getComputedStyle(item).textOverflow === 'ellipsis' ||
                  [...range.getClientRects()].some(r => r.left < Math.max(0, bounds.left) - 1 ||
                    r.right > Math.min(innerWidth, bounds.right) + 1 || r.bottom > bounds.bottom + 1)) {
                errors.push(item.textContent ?? item.tagName);
              }
            }
          }
          return errors;
        });
        expect(errors).toEqual([]);
      }
      const exit = page.locator(setup);
      await page.locator('.download input[value=android]').press('Tab');
      await expect(exit).toBeFocused();
      if (phone) {
        await expect.poll(() => exit.evaluate(link => {
          const box = link.getBoundingClientRect();
          const dock = document.querySelector('.action-bar.docked')?.getBoundingClientRect();
          return box.top >= 0 && box.bottom <= (dock?.top ?? innerHeight) + 1;
        })).toBe(true);
      }
      // The selected OS follows the keyboard user past the last release row.
      await exit.press('Enter');
      await expect(page).toHaveURL('/' + lang + '/?platform=android#wallpaper_setup');
      await expect(page.locator('#wallpaper_setup h2')).toBeVisible();
    });
  }
});

test('D.empty D.zero-one-many: zero announcements identify where to check and keep setup', async ({ page }) => {
  const states: Facts = { android: 'closed', windows: 'unverified' };
  await page.route(feed, route => route.fulfill({ json: { platforms: states, news: [] } }));
  await page.goto(download('vi', 'android'));
  await selected(page, 'vi', 'android', states);
  await announcements(page, 'vi', []);
  await expect(page.locator('[data-news-message]')).toHaveText(vi['phase.news']);
  await expect(page.locator('[data-news-retry]')).toBeHidden();
  await expect(page.locator(setup)).toHaveAccessibleName(vi['phase.setupLink']);
});

test('D.error A10 A19: repeated retry keeps known facts, discards stale response, honors latest OS', async ({ page }) => {
  await page.addInitScript(() => {
    const count = { registrations: 0 };
    Object.defineProperty(window, 'releaseTestListeners', { value: count });
    document.addEventListener = new Proxy(document.addEventListener, {
      apply(target, receiver, args) {
        // Count release rendering's default listener, not the reveal cancellation listener with options.
        if (args[0] === 'platformchange' && args[2] === undefined) count.registrations++;
        return Reflect.apply(target, receiver, args);
      },
    });
  });
  const lang = 'vi';
  const states: Facts = { android: 'available', windows: 'paused' };
  const android = entry('android', '2026-03-01', 'Android recovered', 'Android: \u0111\u00e3 kh\u00f4i ph\u1ee5c');
  const windows = entry('windows', android.date, 'Windows recovered', 'Windows: \u0111\u00e3 kh\u00f4i ph\u1ee5c');
  function gate() {
    let resolve!: () => void;
    const promise = new Promise<void>(release => { resolve = release; });
    return { promise, resolve };
  }
  const stale = gate();
  const newest = gate();
  const staleDone = gate();
  let attempts = 0;
  await page.route(feed, async route => {
    switch (++attempts) {
      case 1:
        await route.fulfill({ json: { platforms: states, news: null } });
        break;
      case 2:
        await route.fulfill({ status: 503, body: '' });
        break;
      case 3:
        try {
          await stale.promise;
          await route.fulfill({ json: { platforms: { android: 'closed', windows: 'closed' },
            news: [entry('windows', '2026-12-31', 'Stale', 'Stale')] } });
        } catch (error) {
          if (!route.request().failure()) throw error;
        } finally {
          staleDone.resolve();
        }
        break;
      case 4:
        await newest.promise;
        await route.fulfill({ json: { platforms: states, news: [android, windows] } });
        break;
      default:
        await route.abort();
    }
  });
  const updates = page.locator('[data-news]');
  const message = updates.locator('[data-news-message]');
  const retry = updates.getByRole('button', { name: vi['phase.retry'], exact: true });
  try {
    await page.goto(download(lang, 'android'));
    await expect(message).toHaveText(vi['phase.newsError']);
    await expect(message).toHaveAttribute('role', 'status');
    await selected(page, lang, 'android', states);
    const reason = (await message.boundingBox())!;
    expect((await retry.boundingBox())!.y).toBeGreaterThanOrEqual(reason.y + reason.height - 1);

    const failed = page.waitForResponse(r => new URL(r.url()).pathname === feed && r.status() === 503);
    await retry.press('Enter');
    await failed;
    await expect(message).toHaveText(vi['phase.newsError']);
    await expect(retry).toBeFocused();
    await selected(page, lang, 'android', states);

    await retry.press('Enter');
    await expect.poll(() => attempts).toBe(3);
    await expect(updates).toHaveAttribute('aria-busy', 'true');
    const pendingCopy = await updates.getAttribute('data-retrying');
    expect(pendingCopy).toBeTruthy();
    await expect(message).toHaveText(pendingCopy!);
    await page.locator('.download input[value=android]').press('ArrowRight');
    await selected(page, lang, 'windows', states);
    const aborted = page.waitForEvent('requestfailed', r => new URL(r.url()).pathname === feed);
    await retry.press('Enter');
    await expect.poll(() => attempts).toBe(4);
    expect((await aborted).failure()?.errorText).toContain('ERR_ABORTED');
    const current = page.locator('.download input[value=windows]');
    await current.focus();
    newest.resolve();
    await announcements(page, lang, [windows]);
    await expect(retry).toBeHidden();
    await expect(updates).not.toHaveAttribute('aria-busy');
    await expect(current).toBeFocused();

    // Stale data would both change Windows' fact and replace its title.
    stale.resolve();
    await staleDone.promise;
    await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() =>
      requestAnimationFrame(() => resolve()))));
    await announcements(page, lang, [windows]);
    await selected(page, lang, 'windows', states);
    await current.press('ArrowLeft');
    await announcements(page, lang, [android]);
    await selected(page, lang, 'android', states);
    expect(attempts).toBe(4);
    expect(await page.evaluate(() =>
      (window as unknown as { releaseTestListeners: { registrations: number } }).releaseTestListeners.registrations))
      .toBe(1);
  } finally {
    stale.resolve();
    newest.resolve();
  }
});

test('D.error A19: Retry recovery preserves the full focus ring and native next Tab', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const recovery = Array.from({ length: 8 }, (_, i) => entry(
    'windows', '2026-01-0' + (8 - i),
    'Recovered release ' + (i + 1) + ': a long update title that must wrap across multiple lines on a narrow screen',
    'Recovered release ' + (i + 1),
  ));
  let requests = 0;
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  await page.route(feed, async route => {
    if (++requests === 1) await route.fulfill({ status: 503, body: '' });
    else {
      await held;
      await route.fulfill({ json: { platforms: unknown, news: recovery } });
    }
  });

  async function expectFullHalo(target: ReturnType<Page['locator']>, name: string) {
    await expect(target).toBeFocused();
    await expect.poll(() => target.evaluate(el => {
      const style = getComputedStyle(el);
      const weight = Number.parseFloat(style.outlineWidth);
      if (!el.matches(':focus-visible') || style.outlineStyle === 'none' || style.outlineStyle === 'hidden' ||
          style.outlineColor === 'rgba(0, 0, 0, 0)' || !(weight > 0)) return 'no visible focus outline';
      const dock = document.querySelector('.action-bar.docked')?.getBoundingClientRect();
      if (!dock) return 'dock did not engage';
      const box = el.getBoundingClientRect();
      const halo = Math.max(0, weight + Number.parseFloat(style.outlineOffset));
      if (box.left - halo < 0 || box.right + halo > innerWidth ||
          box.top - halo < 0 || box.bottom + halo > Math.min(innerHeight, dock.top)) {
        return { top: box.top - halo, bottom: box.bottom + halo, left: box.left - halo,
          right: box.right + halo, dock: dock.top, viewport: [innerWidth, innerHeight] };
      }
      return null;
    }), { message: name + ' outline must fit above the dock at 200%' }).toBeNull();
  }

  try {
    await page.goto(download('en', 'windows'));
    await page.evaluate(async () => {
      document.documentElement.style.fontSize = '200%';
      await document.fonts.ready;
    });
    expect(await page.locator('html').evaluate(el => getComputedStyle(el).fontSize)).toBe('32px');
    const updates = page.locator('[data-news]');
    const retry = updates.getByRole('button', { name: en['phase.retry'], exact: true });
    await expect(retry).toBeVisible();
    await page.locator('.download input[value=windows]').press('Tab');
    await expectFullHalo(retry, 'Retry');
    await page.keyboard.press('Enter');
    await expect.poll(() => requests).toBe(2);
    await expect(updates).toHaveAttribute('aria-busy', 'true');
    await expect(retry).toBeFocused();
    release();

    await announcements(page, 'en', recovery);
    await expect(retry).toBeHidden();
    const heading = page.getByRole('heading', { level: 2, name: en['phase.updates'], exact: true });
    await expect(heading).toHaveAttribute('id', 'releases');
    await expectFullHalo(heading, 'Release updates');
    // Run native navigation from the focus target the app chose.
    await page.keyboard.press('Tab');
    await expect(page.locator(setup)).toBeFocused();
    expect(requests).toBe(2);
  } finally {
    release();
  }
});

const waitingTopics = {
  general: ['phase.waitBody', 'phase.waiting'],
  creators: ['phase.creatorsWait', 'phase.creatorGuideTitle'],
  privacy: ['phase.privacyWait', 'phase.privacy'],
  terms: ['phase.termsWait', 'phase.termsOfUseTitle'],
} as const;

for (const lang of ['en', 'vi'] as const) {
  test('D.empty A19: Explore fragments and four distinct waiting routes - ' + lang, async ({ page }) => {
    const t = dictionary[lang];
    const update = entry('windows', '2024-02-29', 'Windows release fixture', 'Th\u00f4ng b\u00e1o th\u1eed Windows');
    await page.route(feed, route => route.fulfill({ json: { platforms: unknown, news: [update] } }));
    const explore = '/' + lang + '/explore/?platform=windows';
    await page.goto(explore + '#releases');
    await expect(page.locator('#releases:target h2')).toHaveAccessibleName(t['phase.updates']);
    await announcements(page, lang, [update]);
    await expect(page.locator('main h1')).toHaveAccessibleName(t['phase.explore']);
    await page.goto(explore + '#download');
    const statusLink = page.locator('a#download:target');
    await expect(statusLink).toHaveAccessibleName(t['phase.download'] + ' \u00b7 Windows');
    await expect(statusLink).toHaveAttribute('href', download(lang, 'windows'));
    await safe(page);
    await statusLink.press('Enter');
    await expect(page).toHaveURL(download(lang, 'windows'));
    await selected(page, lang, 'windows', unknown);

    for (const topic of Object.keys(waitingTopics) as Array<keyof typeof waitingTopics>) {
      const query = (topic === 'general' ? '' : 'topic=' + topic + '&') + 'platform=windows';
      const path = '/' + lang + '/coming-soon/?' + query;
      await page.goto(path);
      const body = page.locator('main');
      await expect(page).toHaveURL(path);
      const [reasonKey, headingKey] = waitingTopics[topic];
      const heading = t[headingKey];
      const title = (topic === 'general' ? heading : heading + ' \u00b7 ' + t['phase.waitingUnavailable']) + ' | VixieAI';
      await expect(body.getByRole('heading', { level: 1 })).toHaveAccessibleName(heading);
      await expect(page).toHaveTitle(title);
      await expect(body.locator('[data-topic-copy]:visible')).toHaveCount(1);
      const reason = body.locator('[data-topic-copy="' + topic + '"]');
      await expect(reason).toBeVisible();
      await expect(reason).toHaveText(t[reasonKey]);
      const help = body.getByRole('link', { name: t['phase.openHelp'], exact: true });
      const status = body.getByRole('link', { name: t['phase.download'] + ' \u00b7 Windows', exact: true });
      await expect(help).toHaveAttribute('href', '/' + lang + '/docs/?platform=windows');
      await expect(status).toHaveAttribute('href', download(lang, 'windows'));
      await safe(page);
      if (topic === 'general') {
        await status.press('Enter');
        await expect(page).toHaveURL(download(lang, 'windows'));
      } else if (topic === 'terms') {
        await help.press('Enter');
        await expect(page).toHaveURL('/' + lang + '/docs/?platform=windows');
        await expect(page.locator('#guides')).toBeVisible();
      }
    }

    for (const topicQuery of ['topic=privacy&topic=terms', 'topic=policy-sentinel']) {
      const path = '/' + lang + '/coming-soon/?';
      await page.goto(path + topicQuery + '&platform=windows');
      await expect(page.locator('html')).toHaveAttribute('data-shell-ready', '');
      await expect(page.locator('html')).toHaveAttribute('data-topic', 'general');
      await expect(page).toHaveURL(path + topicQuery + '&platform=windows');
      await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName(t['phase.waiting']);
      await expect(page).toHaveTitle(t['phase.waiting'] + ' | VixieAI');
      await expect(page.locator('main [data-topic-copy]:visible')).toHaveText(t['phase.waitBody']);
    }

    await page.goto('/' + lang + '/demo/?platform=windows');
    const demo = page.locator('main');
    await expect(demo.getByRole('heading', { level: 1 })).toHaveAccessibleName(t['phase.demoWait']);
    await expect(demo.getByText(t['phase.demoBody'], { exact: true })).toBeVisible();
    await expect(demo.locator('form, [contenteditable], [role="textbox"]')).toHaveCount(0);
    await expect(demo.getByRole('link', { name: t['phase.example'], exact: true })).toHaveAttribute(
      'href', '/' + lang + '/?platform=windows#companion_response');
    await safe(page);
  });
}

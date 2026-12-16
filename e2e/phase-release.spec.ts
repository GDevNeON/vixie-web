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

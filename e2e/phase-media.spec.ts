import { createHash } from 'node:crypto';
import { lstatSync, readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { en, vi } from '../src/i18n/phase';

const review = process.env.VIXIE_REVIEW === '1' && process.env.VIXIE_PUBLIC !== '1' &&
  process.env.VERCEL !== '1' && !Object.hasOwn(process.env, 'VERCEL_URL');
const locales = { en, vi };
type Lang = keyof typeof locales;
const sources = {
  android: {
    bytes: 1145760, width: 1260,
    before: '26ca0aeb851cd16887242f96d6778f316666f7a8da5e1fdf9354f34cb0163fdc',
    after: 'b55d0cee905b39910a93075473eb51f48e7444d13694f62fb5000670a77156f0',
  },
  windows: {
    bytes: 1414116, width: 1428,
    before: '91624b58c88afc8d2785d74c3a661073735c019b2b9d002e65df635f4531ceeb',
    after: 'a64417d1fedd838fde4b25932f8aa38761ff53b6e6e446ab4c5b611384c1a3e1',
  },
};
type OS = keyof typeof sources;

// Do not infer eligibility from the presence of a button, or serve a substitute
// when the real pair is missing. Safe builds never read a private fixture.
function original(os: OS, pose: 'before' | 'after') {
  if (!review) return;
  const file = new URL('../src/assets/phase-01/' + os + '_contact_' + pose + '.webp', import.meta.url);
  try {
    const stat = lstatSync(file, { throwIfNoEntry: false });
    if (!stat?.isFile() || stat.size > 2_000_000) return;
    const body = readFileSync(file);
    if (createHash('sha256').update(body).digest('hex') === sources[os][pose]) return body;
  } catch { /* Unreadable art also needs the text path. */ }
}

const groups = '#companion_response .moments';
const home = (lang: Lang, os: OS) => '/' + lang + '/?platform=' + os;
const choice = (page: Page, os: OS) => page.locator('input[name=compare][value=' + os + ']');

function example(page: Page, index = 0) {
  const group = page.locator(groups).nth(index);
  const before = group.locator('.contact_before');
  const panel = group.locator('article').filter({ has: page.locator('.contact_before') }).locator('.playback');
  return {
    before, still: before.locator('img[data-android]'), frame: before.locator('.reaction'),
    source: group.locator('.contact_after img[data-android]'), panel,
    play: panel.locator('[data-play]'), reset: panel.locator('[data-reset]'),
    status: panel.locator('[data-message]'), meter: panel.locator('progress'), output: panel.locator('output'),
  };
}
type Example = ReturnType<typeof example>;

async function center(target: Locator) {
  await target.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await expect(target).toBeInViewport();
}

function monitor(page: Page) {
  // Count every request, including duplicates and non-fetch loads of originals.
  const requests: string[] = [];
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('download', item => errors.push(item.url()));
  page.on('request', req => {
    const url = new URL(req.url());
    if (!/^https?:$/.test(url.protocol)) return;
    const type = req.resourceType();
    if (type === 'media' || (['fetch', 'xhr'].includes(type) && url.pathname !== '/release-news.json') ||
        /\.(?:webp|avif|jpe?g|png|moc3|model3\.json|motion3\.json|glb|gltf|wasm|webm|mp4|mp3|wav)$/i.test(url.pathname))
      requests.push(url.href);
  });
  return { requests, errors };
}

async function open(page: Page, lang: Lang, os: OS) {
  const { requests, errors } = monitor(page);
  expect((await page.goto(home(lang, os) + '#companion_response'))?.status()).toBe(200);
  await expect(page.locator('html')).toHaveAttribute('data-shell-ready', '');
  await expect(choice(page, os)).toBeChecked();
  const light = await page.locator('img[data-android]').evaluateAll(images => images.flatMap(image =>
    ['data-android', 'data-windows'].map(name => image.getAttribute(name))
      .filter(Boolean).map(src => new URL(src!, document.baseURI).href)));
  return (...wanted: string[]) => {
    expect(errors).toEqual([]);
    expect(requests.filter(url => !light.includes(url)), 'Only deliberate, per-item transfers').toEqual(wanted);
  };
}

async function exits(page: Page, lang: Lang, os: OS) {
  const help = page.locator('footer').getByRole('link', { name: locales[lang]['phase.help'], exact: true });
  const download = page.locator('#wallpaper_intro a[data-download]');
  await expect(help).toHaveAttribute('href', '/' + lang + '/docs/?platform=' + os);
  await expect(download).toHaveAttribute('href', '/' + lang + '/download/?platform=' + os);
  for (const link of [help, download]) {
    await center(link);
    await link.click({ trial: true });
  }
}

async function idle(item: Example, lang: Lang, os: OS, suffix = '') {
  const t = locales[lang];
  const name = t[os === 'android' ? 'phase.itemAndroid' : 'phase.itemWindows'] + suffix;
  const load = t['phase.load'].replace('{item}', name);
  const size = new Intl.NumberFormat(lang, { maximumFractionDigits: 2 }).format(sources[os].bytes / 1e6) + ' MB';
  await center(item.before);
  await expect(item.before).toHaveAttribute('data-ready', os);
  await expect(item.panel).toHaveAttribute('data-state', 'idle');
  await expect(item.play).toHaveAccessibleName(load);
  await expect(item.play).toBeEnabled();
  await expect(item.panel.locator('[data-size]')).toHaveText(size);
  await expect(item.play).toHaveAccessibleDescription(size);
  await expect(item.still).toHaveAttribute('alt', t['phase.beforeAlt']);
  await expect(item.source).toHaveAttribute('data-size-' + os, String(sources[os].bytes));
  const path = await item.source.getAttribute('data-full-' + os);
  expect(path).toMatch(new RegExp('^/_astro/' + os + '_contact_after\\.[\\w-]{8}\\.webp$'));
  await expect(item.frame).toHaveCount(0);
  return { load, name, url: new URL(path!, item.panel.page().url()).href };
}

async function caption(item: Example, lang: Lang, playing: boolean) {
  const t = locales[lang];
  const caption = item.before.locator('..').locator('.caption');
  const heading = caption.locator('h3');
  const body = caption.locator('p');
  await expect(heading).toBeVisible();
  await expect(body).toBeVisible();
  await expect(heading).toHaveText(t[playing ? 'phase.previewTitle' : 'phase.before'], { useInnerText: true });
  await expect(body).toHaveText(t[playing ? 'phase.previewBody' : 'phase.sleep'], { useInnerText: true });
}

async function ready(item: Example, lang: Lang) {
  const t = locales[lang];
  await expect(item.panel).toHaveAttribute('data-state', 'ready');
  await expect(item.status).toHaveText(t['phase.ready']);
  await expect(item.play).toHaveAccessibleName(t['phase.play']);
  await expect(item.play).toBeFocused();
  await expect(item.reset).toHaveAccessibleName(t['phase.reset']);
  await expect(item.frame).toHaveCount(0);
  await expect(item.still).toBeVisible();
  await caption(item, lang, false);
}

async function restored(item: Example, load: string, poster: string, state: 'idle' | 'stopped') {
  await expect(item.panel).toHaveAttribute('data-state', state);
  await expect(item.play).toHaveAccessibleName(load);
  await expect(item.play).toBeFocused();
  await expect(item.reset).toBeHidden();
  await expect(item.frame).toHaveCount(0);
  await expect(item.still).toHaveJSProperty('currentSrc', poster);
  await expect(item.still).not.toHaveAttribute('aria-hidden', 'true');
  await expect(item.still).toHaveCSS('opacity', '1');
}

// Hold only the result of a real blob decode. Observe native progress before
// the panel clears it, without assuming how Chromium chunks a local response.
async function observe(panel: Locator) {
  return panel.evaluateHandle(node => {
    const gate = Promise.withResolvers<void>();
    let decoded = false;
    const decode = HTMLImageElement.prototype.decode;
    HTMLImageElement.prototype.decode = async function () {
      await decode.call(this);
      if (this.src.startsWith('blob:')) {
        decoded = true;
        await gate.promise;
      }
    };
    const meter = node.querySelector('progress')!;
    const output = node.querySelector('output')!;
    const samples: { value: number; max: number; text: string; label: string | null }[] = [];
    new MutationObserver(() => {
      if (meter.getClientRects().length && meter.hasAttribute('value') && output.getClientRects().length)
        samples.push({ value: meter.value, max: meter.max, text: output.value, label: meter.getAttribute('aria-label') });
    }).observe(meter, { attributes: true, attributeFilter: ['value', 'max', 'hidden'] });
    return { decoded: () => decoded, release: gate.resolve, samples };
  });
}

// No production fixture, alternate artwork or general-purpose media route.
// Clone this build's group before deferred modules run; alias the exact same
// verified bytes under one distinct, loopback-only digest for the second item.
async function addExample(page: Page, baseURL: string, lang: Lang, os: OS, body: Buffer) {
  const documentURL = new URL(home(lang, os), baseURL);
  expect(documentURL.hostname).toBe('127.0.0.1');
  const alias = new URL('/_astro/' + os + '_contact_after.' + sources[os].after.slice(0, 8) + '.webp', documentURL);
  await page.route(url => url.href === alias.href, route =>
    route.fulfill({ contentType: 'image/webp', body }));
  await page.addInitScript(({ href, groups, os, path }) => {
    if (location.href.split('#')[0] !== href) return;
    document.addEventListener('readystatechange', () => {
      if (document.readyState !== 'interactive') return;
      const first = document.querySelector(groups)!;
      const second = first.cloneNode(true) as HTMLElement;
      for (const el of second.querySelectorAll('[id]')) el.id += '-2';
      for (const attr of ['aria-describedby', 'aria-labelledby', 'aria-controls', 'for']) {
        for (const el of second.querySelectorAll('[' + attr + ']'))
          el.setAttribute(attr, el.getAttribute(attr)!.replace(/\S+/g, id => id + '-2'));
      }
      const panel = second.querySelector<HTMLElement>('.playback')!;
      panel.dataset.item = 'contact_after_2';
      const labels = JSON.parse(panel.dataset.labels!);
      labels[os === 'android' ? 'itemAndroid' : 'itemWindows'] += ' 2';
      panel.dataset.labels = JSON.stringify(labels);
      second.querySelector('.contact_after img')!.setAttribute('data-full-' + os, path);
      first.after(second);
    }, { once: true });
  }, { href: documentURL.href, groups, os, path: alias.pathname });
  return alias.href;
}

for (const [lang, os] of [['vi', 'android'], ['en', 'windows']] as const) {
  const t = locales[lang];
  const other = os === 'android' ? 'windows' : 'android';
  const body = original(os, 'before') && original(os, 'after');

  test.describe((review ? '[review] ' : '[safe] ') + lang + ' / ' + os, () => {
    test.describe('without scripting', () => {
      test.use({ javaScriptEnabled: false });
      test('M.empty: no optional action or transfer, accessible poster description and real exits',
        async ({ page }) => {
          const { requests, errors } = monitor(page);
          await page.goto('/' + lang + '/#companion_response');
          const item = example(page);
          await expect(item.panel).toBeHidden();
          const description = item.before.locator('.image-fallback [data-description]');
          await expect(description).toBeVisible();
          await expect(description).toHaveText(t['phase.beforeAlt']);
          const nav = page.locator('.plain-nav');
          await expect(nav.locator('a[href="/' + lang + '/docs/"]')).toBeVisible();
          await expect(nav.locator('a[href="/' + lang + '/download/?platform=' + os + '"]')).toBeVisible();
          expect(requests).toEqual([]);
          expect(errors).toEqual([]);
        });
    });

    test('QA-06 A14: deep link, scroll, theme, resize, selection and focus cannot opt in' +
      (body ? '' : ' (M.empty withheld pair)'), async ({ page }) => {
      await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
      const traffic = await open(page, lang, os);
      const item = example(page);
      await center(item.before);
      await center(page.locator('#cost_and_download h2'));
      await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
      await expect(page.locator('html')).toHaveClass(/\bdark\b/);
      const viewport = page.viewportSize()!;
      await page.setViewportSize({ ...viewport, width: viewport.width - 1 });
      for (const platform of [other, os] as const) {
        await center(choice(page, platform).locator('..'));
        await choice(page, platform).check();
        await expect(page.locator('html')).toHaveAttribute('data-os', platform);
        await center(item.before);
        traffic();
      }
      if (body) {
        await idle(item, lang, os);
        await center(item.play);
        await item.play.hover();
        await item.play.focus();
        await item.play.press('ArrowRight');
        // Give any unwanted idle callback a chance to run even on a backgrounded page.
        await page.evaluate(() => new Promise<void>(resolve => {
          requestIdleCallback(() => resolve(), { timeout: 1000 });
        }));
        await expect(item.play).toBeFocused();
        await expect(item.panel).toHaveAttribute('data-state', 'idle');
      } else {
        await expect(item.panel.locator('button:visible')).toHaveCount(0);
        await expect(item.before.locator('img[data-android]:visible, .image-fallback:visible')).toHaveCount(1);
        if (!review) {
          await expect(page.locator('[data-full-android], [data-full-windows], [data-play]')).toHaveCount(0);
          await expect(item.before.locator('[data-description]')).toHaveText(t['phase.beforeAlt']);
        }
      }
      await exits(page, lang, os);
      traffic();
    });

    if (!body) return;

    test('M.loading M.populated A14 A15: measured transfer, decode, deliberate Play and Stop',
      async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        const traffic = await open(page, lang, os);
        const item = example(page);
        const { load, name, url } = await idle(item, lang, os);
        const poster = await item.still.evaluate((img: HTMLImageElement) => img.currentSrc);
        const probe = await observe(item.panel);
        const permit = Promise.withResolvers<void>();
        const total = body.length;
        const loading = t['phase.loading'].replace('{item}', name);
        await page.route(request => request.href === url, async route => {
          await permit.promise;
          await route.fulfill({ contentType: 'image/webp', headers: { 'content-length': String(total) }, body });
        });
        try {
          await center(item.play);
          traffic();
          const request = page.waitForRequest(url);
          await item.play.press('Enter');
          expect((await request).method()).toBe('GET');
          traffic(url);
          await expect(item.panel).toHaveAttribute('data-state', 'requesting');
          await expect(item.play).toHaveAccessibleName(t['phase.cancel']);
          await expect(item.play).toBeFocused();
          await expect(item.status).toHaveRole('status');
          await expect(item.status).toHaveAttribute('aria-live', 'polite');
          await expect(item.status).toHaveText(loading);
          await expect(item.output).toHaveAttribute('aria-live', 'off');
          await expect(item.panel).not.toContainText('%');
          await expect(item.frame).toHaveCount(0);
          await exits(page, lang, os);
          await center(item.play);
          permit.resolve();
          await expect.poll(() => probe.evaluate(p => p.decoded())).toBe(true);
          const samples = await probe.evaluate(p => p.samples);
          expect(samples.at(-1)?.value).toBe(total);
          let previous = 0;
          for (const { value, max, text, label } of samples) {
            expect(value).toBeGreaterThanOrEqual(previous);
            expect(value).toBeLessThanOrEqual(total);
            expect(max).toBe(total);
            expect(text).toBe(Math.floor(100 * value / total) + '%');
            expect(label).toBe(loading);
            previous = value;
          }
          await expect(item.panel).toHaveAttribute('data-state', 'decoding');
          await expect(item.status).toHaveText(t['phase.preparing'].replace('{item}', name));
          await expect(item.play).toHaveAccessibleName(t['phase.cancel']);
          await expect(item.meter).toBeHidden();
          await expect(item.frame).toHaveCount(0);
          await expect(item.still).toHaveJSProperty('currentSrc', poster);
          await probe.evaluate(p => p.release());
          await ready(item, lang);
          traffic(url);

          // Freeze only explicit playback to check registration and interrupt
          // mid-response, independently of host speed or browser clock.
          await page.evaluate(() => {
            const animate = Element.prototype.animate;
            Element.prototype.animate = function (...args) {
              const animation = animate.apply(this, args);
              if (this.classList.contains('reaction')) {
                animation.pause();
                animation.currentTime = 200;
              }
              return animation;
            };
          });
          await page.keyboard.press('Space');
          await expect(item.panel).toHaveAttribute('data-state', 'playing');
          await expect(item.play).toHaveAccessibleName(t['phase.stop']);
          await expect(item.frame).toBeVisible();
          await expect(item.frame).toHaveJSProperty('naturalWidth', sources[os].width);
          await caption(item, lang, true);
          await expect(item.frame).toHaveAttribute('alt', t[os === 'android' ? 'phase.androidEyes' : 'phase.windowsEyes']);
          await expect(item.still).toHaveAttribute('aria-hidden', 'true');
          expect(await item.frame.evaluate(el => {
            const a = el.getAnimations().find(effect => effect.id === 'vixie:response');
            const box = el.getBoundingClientRect();
            const still = el.parentElement!.querySelector('[data-android]')!.getBoundingClientRect();
            return [a?.effect?.getTiming().duration, Number(getComputedStyle(el).opacity) > 0,
              Math.max(...(['x', 'y', 'width', 'height'] as const).map(key => Math.abs(box[key] - still[key]))) < 1];
          })).toEqual([300, true, true]);
          await page.keyboard.press('Enter');
          await restored(item, load, poster, 'stopped');
          await caption(item, lang, false);
          traffic(url);
        } finally {
          permit.resolve();
          await probe.dispose();
        }
      });

    test('M.loading M.populated: each example needs its own choice; reduced Play is a still, Reset is local',
      async ({ page, baseURL }) => {
        await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' });
        const alias = await addExample(page, baseURL!, lang, os, body);
        const traffic = await open(page, lang, os);
        await expect(page.locator(groups)).toHaveCount(2);
        const first = example(page);
        const second = example(page, 1);
        const a = await idle(first, lang, os);
        const b = await idle(second, lang, os, ' 2');
        expect(a.url).not.toBe(alias);
        expect(b.url).toBe(alias);
        const selected: string[] = [];
        for (const [current, target, sibling, untouched] of [
          [second, b, first, a], [first, a, second, b],
        ] as const) {
          const poster = await current.still.evaluate((img: HTMLImageElement) => img.currentSrc);
          await center(current.play);
          traffic(...selected);
          await current.play.click();
          selected.push(target.url);
          await ready(current, lang);
          await expect(sibling.play).toHaveAccessibleName(untouched.load);
          traffic(...selected);
          await page.keyboard.press('Enter');
          await expect(current.play).toHaveAccessibleName(t['phase.stop']);
          await expect(current.frame).toBeVisible();
          await expect(current.frame).toHaveCSS('opacity', '1');
          await caption(current, lang, true);
          await caption(sibling, lang, false);
          expect(await current.frame.evaluate(el => el.getAnimations().length)).toBe(0);
          await expect(page.locator('.reaction')).toHaveCount(1);
          await expect(sibling.frame).toHaveCount(0);
          await page.keyboard.press('Tab');
          await expect(current.reset).toBeFocused();
          await page.keyboard.press('Space');
          await restored(current, target.load, poster, 'idle');
          await caption(current, lang, false);
          await expect(sibling.play).toHaveAccessibleName(untouched.load);
          traffic(...selected);
        }
      });

    test('M.overflow M.long-text A14: wrapped loading controls leave scrolling, cancellation and exits usable',
      async ({ page }) => {
        await page.setViewportSize({ width: 320, height: 568 });
        await page.emulateMedia({ reducedMotion: 'reduce' });
        const traffic = await open(page, lang, os);
        const item = example(page);
        const { url, load } = await idle(item, lang, os);
        const poster = await item.still.evaluate((img: HTMLImageElement) => img.currentSrc);
        const held = Promise.withResolvers<void>();
        await page.route(request => request.href === url, async route => {
          await held.promise;
          await route.abort();
        });
        try {
          await item.panel.evaluate(panel => {
            document.documentElement.style.fontSize = '200%';
            const name = panel.querySelector('[data-item-name]')!;
            name.append(' ' + name.textContent);
          });
          await center(item.play);
          expect(await item.play.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
          const request = page.waitForRequest(url);
          await item.play.press('Enter');
          await request;
          await expect(item.play).toHaveAccessibleName(t['phase.cancel']);
          await item.status.evaluate(el => el.append(' ' + el.textContent + ' ' + el.textContent));
          expect(await item.panel.evaluate(panel => {
            const box = panel.getBoundingClientRect();
            const art = panel.closest('article')!.querySelector('.art')!.getBoundingClientRect();
            const button = panel.querySelector('[data-play]')!.getBoundingClientRect();
            const status = panel.querySelector('[data-message]')!.getBoundingClientRect();
            return box.top >= art.bottom - 1 && button.top >= status.bottom - 1 && button.height >= 48 &&
              document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1 &&
              [...panel.querySelectorAll('[data-play], [data-message], [data-size]')].every(el =>
                el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1);
          })).toBe(true);
          await center(item.play);
          await item.play.hover();
          const top = await page.evaluate(() => scrollY);
          await page.mouse.wheel(0, 100);
          await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(top);
          await center(item.play);
          await item.play.click();
          await restored(item, load, poster, 'stopped');
          await caption(item, lang, false);
          traffic(url);
        } finally { held.resolve(); }
        await exits(page, lang, os);
        traffic(url);
      });
  });
}

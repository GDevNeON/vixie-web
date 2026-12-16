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


// Playback diagnostics observe only owned resources; browser-owned resources
// and reveal/dock animation frames keep their native APIs.
async function lifecycle(page: Page, holdFrames = false) {
  return page.evaluateHandle(hold => {
    const urls = new Set<string>();
    let made = 0;
    const create = URL.createObjectURL;
    const revoke = URL.revokeObjectURL;
    URL.createObjectURL = function (value: Blob | MediaSource) {
      const url = create.call(URL, value);
      if (value instanceof Blob && value.type === 'image/webp') {
        made++;
        urls.add(url);
      }
      return url;
    };
    URL.revokeObjectURL = function (url: string) {
      urls.delete(url);
      revoke.call(URL, url);
    };

    const owned = new Set<Animation>();
    const animate = Element.prototype.animate;
    const cancel = Animation.prototype.cancel;
    Animation.prototype.cancel = function () {
      owned.delete(this);
      cancel.call(this);
    };
    let taking = false;
    let id = 0;
    const pending = new Map<number, FrameRequestCallback>();
    const schedule = window.requestAnimationFrame.bind(window);
    const unschedule = window.cancelAnimationFrame.bind(window);
    window.requestAnimationFrame = callback => {
      if (!taking) return schedule(callback);
      const handle = --id;
      pending.set(handle, callback);
      return handle;
    };
    window.cancelAnimationFrame = handle => {
      if (handle < 0) pending.delete(handle);
      else unschedule(handle);
    };
    Element.prototype.animate = function (...args) {
      const effect = animate.apply(this, args);
      if (this.classList.contains('reaction')) {
        owned.add(effect);
        if (hold) {
          effect.pause();
          taking = true;
          queueMicrotask(() => { taking = false; });
        }
      }
      return effect;
    };

    const listeners: { target: EventTarget; event: string; callback: EventListenerOrEventListenerObject | null }[] = [];
    const add = EventTarget.prototype.addEventListener;
    const remove = EventTarget.prototype.removeEventListener;
    const monitored = (target: EventTarget, type: string) =>
      (target === document && type === 'visibilitychange') ||
      (target === window && type === 'pagehide') ||
      (type === 'change' && !(target instanceof Node) && target !== window);
    EventTarget.prototype.addEventListener = function (type, fn, options) {
      if (monitored(this, type) && !listeners.some(row => row.target === this && row.event === type && row.callback === fn))
        listeners.push({ target: this, event: type, callback: fn });
      add.call(this, type, fn, options);
    };
    EventTarget.prototype.removeEventListener = function (type, fn, options) {
      const index = listeners.findIndex(row => row.target === this && row.event === type && row.callback === fn);
      if (index >= 0) listeners.splice(index, 1);
      remove.call(this, type, fn, options);
    };

    const frame = (timestamp: number) => {
      if (pending.size !== 1) throw Error('Expected exactly one preview measurement');
      const [handle, callback] = pending.entries().next().value!;
      pending.delete(handle);
      taking = true;
      try { callback(timestamp); } finally { taking = false; }
    };
    const visibility = (shown: boolean) => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => !shown });
      document.dispatchEvent(new Event('visibilitychange'));
    };
    return {
      frame, visibility,
      count: () => ({ urls: urls.size, effects: owned.size, frames: pending.size, listeners: listeners.length, made }),
    };
  }, holdFrames);
}

async function retryState(item: Example, lang: Lang, name: string, reason: string) {
  const t = locales[lang];
  await expect(item.panel).toHaveAttribute('data-state', 'retryable');
  await expect(item.status).toHaveText(reason);
  await expect(item.play).toHaveAccessibleName(t['phase.retryItem'].replace('{item}', name));
  await expect(item.play).toBeFocused();
  await expect(item.reset).toBeHidden();
  await expect(item.frame).toHaveCount(0);
  await expect(item.still).toBeVisible();
  await expect(item.meter).toBeHidden();
  expect(await item.panel.evaluate(panel => {
    const status = panel.querySelector('[data-message]')!;
    const retry = panel.querySelector('[data-play]')!;
    return !!(status.compareDocumentPosition(retry) & Node.DOCUMENT_POSITION_FOLLOWING) &&
      status.getBoundingClientRect().bottom <= retry.getBoundingClientRect().top + 1;
  }), 'Full failure reason precedes Retry in DOM and in flow').toBe(true);
}

async function wholeFocusHalo(button: Locator) {
  await expect.poll(() => button.evaluate(el => {
    const root = document.documentElement;
    const box = el.getBoundingClientRect();
    const dock = document.querySelector('.action-bar.docked')?.getBoundingClientRect();
    const style = getComputedStyle(el);
    const halo = Math.max(6, parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset));
    const problems: string[] = [];
    if (document.activeElement !== el || !el.matches(':focus-visible') || style.outlineStyle === 'none')
      problems.push('Retry lost visible focus');
    if (box.top < halo - 1 || box.left < halo - 1 || box.right + halo > root.clientWidth + 1)
      problems.push('Retry halo clipped by viewport');
    if (box.bottom + halo > (dock?.top ?? root.clientHeight) + 1) problems.push('Retry halo under dock');
    const center = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    if (!el.contains(center)) problems.push('Retry center cannot receive a pointer');
    return problems;
  }), { message: 'Existing keyboard focus clears dock after async reflow, without refocusing' }).toEqual([]);
}

for (const [lang, os] of [['vi', 'android'], ['en', 'windows']] as const) {
  const t = locales[lang];
  const body = original(os, 'before') && original(os, 'after');
  if (!body) continue;
  test.describe('[review] 01-08-2 ' + lang + ' / ' + os, () => {
    test('QA-06 A14: two consecutive slow windows lower detail once per step; reduced never starts measurement',
      async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        const traffic = await open(page, lang, os);
        const item = example(page);
        const { load, url } = await idle(item, lang, os);
        const poster = await item.still.evaluate((img: HTMLImageElement) => img.currentSrc);
        const probe = await lifecycle(page, true);
        const article = item.panel.locator('..');
        const launcher = item.before.locator('.launcher img').first();
        const step = (timestamps: number[]) => probe.evaluate((p, times) => times.forEach(p.frame), timestamps);
        await center(item.play);
        await item.play.press('Enter');
        await ready(item, lang);
        expect(await probe.evaluate(p => p.count())).toMatchObject({ urls: 1, effects: 0, frames: 0 });
        await page.keyboard.press('Enter');
        await expect(item.panel).toHaveAttribute('data-detail', 'full');
        await expect(item.frame).toBeVisible();
        await expect(launcher).toHaveCSS('filter', /drop-shadow/);
        await step([1000, 1033, 1049, 1082, 1115]);
        await expect(item.panel).toHaveAttribute('data-detail', 'full');
        await step([1148]);
        await expect(item.panel).toHaveAttribute('data-detail', 'limited');
        await expect(article).toHaveAttribute('data-preview-detail', 'limited');
        await expect(launcher).toHaveCSS('filter', 'none');
        await step([1164, 1197, 1230]);
        await expect(item.panel).toHaveAttribute('data-detail', 'limited');
        await step([1263]);
        await expect(item.panel).toHaveAttribute('data-detail', 'still');
        await expect(item.status).toHaveText(t['phase.lowDetail']);
        await expect(item.before).toHaveAttribute('data-ready', os);
        await expect(article).not.toHaveAttribute('data-preview-detail');
        await restored(item, load, poster, 'stopped');
        await expect(launcher).toHaveCSS('filter', /drop-shadow/);
        expect(await probe.evaluate(p => p.count())).toMatchObject({ urls: 0, effects: 0, frames: 0 });
        traffic(url);
        await exits(page, lang, os);

        await center(item.play);
        await item.play.press('Enter');
        await ready(item, lang);
        await page.keyboard.press('Enter');
        await expect(item.panel).toHaveAttribute('data-detail', 'full');
        await step([2000, 2033, 2066, 2099]);
        await expect(item.panel).toHaveAttribute('data-detail', 'limited');
        await probe.evaluate(p => p.visibility(false));
        await restored(item, load, poster, 'stopped');
        await expect(item.panel).not.toHaveAttribute('data-detail');
        await expect(article).not.toHaveAttribute('data-preview-detail');
        await probe.evaluate(p => p.visibility(true));
        expect(await probe.evaluate(p => p.count())).toMatchObject({ urls: 0, effects: 0, frames: 0 });
        traffic(url, url);

        await page.emulateMedia({ reducedMotion: 'reduce' });
        await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce');
        await item.play.press('Enter');
        await ready(item, lang);
        await page.keyboard.press('Enter');
        await expect(item.frame).toBeVisible();
        await expect(item.frame).toHaveCSS('opacity', '1');
        // Identical slow inputs, if any preview frame is queued. Reduced mode
        // must not even start the quality sampler.
        expect(await probe.evaluate((p, times) => {
          for (const time of times) if (p.count().frames) p.frame(time);
          return p.count();
        }, [1000, 1033, 1049, 1082, 1115, 1148, 1164, 1197, 1230, 1263]))
          .toMatchObject({ urls: 1, effects: 0, frames: 0 });
        await expect(article).not.toHaveAttribute('data-preview-detail');
        await expect(item.play).toHaveAccessibleName(t['phase.stop']);
        await page.keyboard.press('Enter');
        await restored(item, load, poster, 'stopped');
        traffic(url, url, url);
        await probe.dispose();
      });

    test('M.error A14: unsupported animation leaves the still, reason, focus and exits without Retry', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      const traffic = await open(page, lang, os);
      const item = example(page);
      await idle(item, lang, os);
      await center(item.play);
      await item.still.evaluate(el => { Object.defineProperty(el, 'animate', { value: undefined }); });
      await item.play.press('Enter');
      await expect(item.panel).toHaveAttribute('data-state', 'unsupported');
      await expect(item.status).toHaveText(t['phase.unsupported']);
      await expect(item.status).toBeFocused();
      await expect(item.play).toBeHidden();
      await expect(item.reset).toBeHidden();
      await expect(item.frame).toHaveCount(0);
      await expect(item.still).toBeVisible();
      await exits(page, lang, os);
      traffic();
    });
  });
}


import { phaseStream, type StreamMode } from './fixtures/phase-stream';

type Proxy = Awaited<ReturnType<typeof phaseStream>>;

async function streamHome(page: Page, proxy: Proxy, lang: Lang, os: OS) {
  const { requests, errors } = monitor(page);
  const response = await page.goto(new URL(home(lang, os) + '#companion_response', proxy.origin).href);
  expect(response?.status()).toBe(200);
  await expect(page.locator('html')).toHaveAttribute('data-shell-ready', '');
  await expect(choice(page, os)).toBeChecked();
  const light = await page.locator('img[data-android]').evaluateAll(images => images.flatMap(image =>
    ['data-android', 'data-windows'].map(attr => image.getAttribute(attr)).filter(Boolean)
      .map(path => new URL(path!, document.baseURI).href)));
  return (...expected: string[]) => {
    expect(errors).toEqual([]);
    expect(requests.filter(url => !light.includes(url))).toEqual(expected);
    expect(proxy.requests).toEqual(expected);
  };
}

// Track only readers acquired against the selected original response, not
// socket state. An aborted HTTP response alone cannot prove lock release.
async function readerProbe(page: Page, url: string) {
  return page.evaluateHandle(path => {
    const pick = new WeakSet<ReadableStream>();
    const locked = new Set<ReadableStreamDefaultReader>();
    let total = 0;
    const fetchNative = window.fetch;
    window.fetch = async (...args) => {
      const response = await fetchNative(...args);
      if (response.url === path && response.body) pick.add(response.body);
      return response;
    };
    const read = ReadableStream.prototype.getReader;
    ReadableStream.prototype.getReader = function (this: ReadableStream, ...args: Parameters<typeof read>) {
      const reader = read.apply(this, args);
      if (pick.has(this) && reader instanceof ReadableStreamDefaultReader) {
        total++;
        locked.add(reader);
      }
      return reader;
    } as typeof read;
    const release = ReadableStreamDefaultReader.prototype.releaseLock;
    ReadableStreamDefaultReader.prototype.releaseLock = function () {
      release.call(this);
      locked.delete(this);
    };
    return { count: () => ({ total, locked: locked.size }) };
  }, url);
}

async function decodeGate(page: Page, reject = false) {
  return page.evaluateHandle(rejectDecode => {
    const nativeDecode = HTMLImageElement.prototype.decode;
    const gates: ReturnType<typeof Promise.withResolvers<void>>[] = [];
    let returned = 0;
    HTMLImageElement.prototype.decode = async function () {
      await nativeDecode.call(this);
      if (!this.src.startsWith('blob:')) return;
      const gate = Promise.withResolvers<void>();
      const index = gates.push(gate) - 1;
      await gate.promise;
      returned++;
      if (rejectDecode && index === 0) throw new DOMException('Private fixture declined this frame', 'EncodingError');
    };
    return { count: () => [gates.length, returned], release: (index: number) => gates[index]!.resolve() };
  }, reject);
}

for (const [lang, os] of [['vi', 'android'], ['en', 'windows']] as const) {
  const t = locales[lang];
  const body = original(os, 'before') && original(os, 'after');
  if (!body) continue;
  const next = os === 'android' ? 'windows' : 'android';
  test.describe('[review] 01-08-2 stream ' + lang + ' / ' + os, () => {
    for (const mode of ['known', 'unknown', 'compressed'] as const) {
      test('M.loading QA-05 encoding A15: honest transfer versus first decode (' + mode + ')',
        async ({ page, baseURL }) => {
          await page.emulateMedia({ reducedMotion: 'reduce' });
          const proxy = await phaseStream(baseURL!, os, body);
          try {
            const traffic = await streamHome(page, proxy, lang, os);
            const item = example(page);
            const { load, name, url } = await idle(item, lang, os);
            const poster = await item.still.evaluate((img: HTMLImageElement) => img.currentSrc);
            const gate = await decodeGate(page);
            const readers = await readerProbe(page, url);
            const attempt = proxy.hold(mode);
            await center(item.play);
            traffic();
            await item.play.press('Enter');
            expect(await attempt.requested).toBe(url);
            await expect(item.panel).toHaveAttribute('data-state', 'requesting');
            await expect(item.meter).toBeHidden();
            attempt.chunk();
            await expect(item.panel).toHaveAttribute('data-state', 'receiving');
            await expect(item.play).toHaveAccessibleName(t['phase.cancel']);
            await expect(item.status).toHaveText(mode === 'known'
              ? t['phase.loading'].replace('{item}', name) : t['phase.queued']);
            await expect.poll(() => readers.evaluate(p => p.count())).toEqual({ total: 1, locked: 1 });
            if (mode === 'known') {
              await expect(item.meter).toBeVisible();
              await expect(item.meter).toHaveJSProperty('max', body.length);
              await expect(item.meter).toHaveJSProperty('value', 65536);
              await expect(item.output).toHaveJSProperty('value', Math.floor(65536 * 100 / body.length) + '%');
            } else {
              await expect(item.meter).toBeHidden();
              await expect(item.output).toBeHidden();
              await expect(item.panel).not.toContainText('%');
            }
            await expect(item.frame).toHaveCount(0);
            await expect(item.still).toHaveJSProperty('currentSrc', poster);
            await exits(page, lang, os);
            await center(item.play);
            attempt.release();
            expect(await attempt.closed).toBe('complete');
            await expect.poll(() => gate.evaluate(p => p.count())).toEqual([1, 0]);
            await expect(item.panel).toHaveAttribute('data-state', 'decoding');
            await expect(item.status).toHaveText(t['phase.preparing'].replace('{item}', name));
            await expect(item.meter).toBeHidden();
            await expect(item.frame).toHaveCount(0);
            await gate.evaluate(p => p.release(0));
            await ready(item, lang);
            await page.keyboard.press('Enter');
            await expect(item.frame).toBeVisible();
            await page.keyboard.press('Enter');
            await restored(item, load, poster, 'stopped');
            expect(await readers.evaluate(p => p.count())).toEqual({ total: 1, locked: 0 });
            traffic(url);
          } finally { await proxy.close(); }
        });
    }

    test('M.error QA-05 empty: known bad responses cannot signal ready, and native Retry succeeds',
      async ({ page, baseURL }) => {
        test.setTimeout(60_000);
        await page.emulateMedia({ reducedMotion: 'reduce' });
        const proxy = await phaseStream(baseURL!, os, body);
        try {
          const traffic = await streamHome(page, proxy, lang, os);
          const item = example(page);
          const { load, name, url } = await idle(item, lang, os);
          const poster = await item.still.evaluate((img: HTMLImageElement) => img.currentSrc);
          const failureKey = {
            empty: 'previewIncomplete', impossible: 'previewInvalid', 'wrong-mime': 'previewInvalid',
            truncated: 'previewIncomplete', oversized: 'previewInvalid', status: 'previewUnavailable', interrupted: 'failed',
          } as const satisfies Partial<Record<StreamMode, string>>;
          const reasons: string[] = [];
          const probe = await lifecycle(page);
          const watch = await item.status.evaluateHandle(status => {
            const messages: string[] = [];
            new MutationObserver(() => messages.push(status.textContent ?? '')).observe(status, { childList: true });
            return { messages };
          });
          const seen: string[] = [];
          await center(item.play);
          for (const mode of Object.keys(failureKey) as (keyof typeof failureKey)[]) {
            await test.step(mode, async () => {
              const reason = t[`phase.${failureKey[mode]}`].replace('{item}', name);
              reasons.push(reason);
              const attempt = proxy.hold(mode);
              await item.play.press('Enter');
              expect(await attempt.requested).toBe(url);
              seen.push(url);
              await expect(item.panel).toHaveAttribute('data-state', 'requesting');
              const invalidHeader = mode === 'impossible' || mode === 'wrong-mime';
              if (invalidHeader || mode === 'interrupted') attempt.chunk();
              if (mode === 'interrupted') {
                await expect(item.panel).toHaveAttribute('data-state', 'receiving');
                await expect.poll(() => item.meter.evaluate((el: HTMLProgressElement) => el.value)).toBeGreaterThan(0);
              }
              if (!invalidHeader) attempt.release();
              await retryState(item, lang, name, reason);
              if (mode === 'interrupted') expect(await attempt.closed).toBe('aborted');
              if (invalidHeader) attempt.release();
              await expect(item.still).toHaveJSProperty('currentSrc', poster);
              traffic(...seen);
              expect(await probe.evaluate(p => p.count())).toMatchObject({ made: 0, urls: 0 });
            });
          }
          const messages = await watch.evaluate(p => p.messages);
          expect(messages.filter(text => reasons.includes(text))).toEqual(reasons);
          expect(messages).not.toContain(t['phase.ready']);
          expect(messages.filter((text, i) => text === messages[i - 1])).toEqual([]);
          const retry = proxy.hold('known');
          await item.play.press('Enter');
          expect(await retry.requested).toBe(url);
          retry.release();
          await ready(item, lang);
          await page.keyboard.press('Enter');
          await expect(item.frame).toBeVisible();
          await page.keyboard.press('Enter');
          await restored(item, load, poster, 'stopped');
          traffic(...seen, url);
        } finally { await proxy.close(); }
      });

    test('M.long-text M.error A15: delayed failure at 320px/200% keeps the existing Retry focus clear of the dock',
      async ({ page, baseURL }) => {
        await page.setViewportSize({ width: 320, height: 568 });
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.addInitScript(() => {
          document.addEventListener('readystatechange', () => {
            if (document.readyState !== 'interactive') return;
            document.documentElement.style.fontSize = '200%';
            const panel = document.querySelector<HTMLElement>('#companion_response [data-item]');
            if (!panel?.dataset.labels) return;
            const labels = JSON.parse(panel.dataset.labels) as Record<string, string>;
            labels.previewUnavailable = Array(4).fill(labels.previewUnavailable).join(' ');
            panel.dataset.labels = JSON.stringify(labels);
          }, { once: true });
        });
        const proxy = await phaseStream(baseURL!, os, body);
        try {
          const traffic = await streamHome(page, proxy, lang, os);
          const item = example(page);
          const { name, url } = await idle(item, lang, os);
          const attempt = proxy.hold('status');
          await center(item.play);
          await item.play.press('Tab');
          await item.play.focus();
          // Start keyboard focus just above the real dock. The server error
          // below, not a scripted focus or recenter, causes the reflow.
          await expect(page.locator('.action-bar.docked')).toBeVisible();
          await item.play.evaluate(el => {
            const dock = document.querySelector('.action-bar.docked')!.getBoundingClientRect();
            const box = el.getBoundingClientRect();
            scrollBy({ top: box.bottom - dock.top + 10, behavior: 'instant' });
          });
          await wholeFocusHalo(item.play);
          await page.keyboard.press('Enter');
          expect(await attempt.requested).toBe(url);
          await expect(item.play).toBeFocused();
          await expect(item.panel).toHaveAttribute('data-state', 'requesting');
          attempt.release();
          const reason = Array(4).fill(t['phase.previewUnavailable'].replace('{item}', name)).join(' ');
          await retryState(item, lang, name, reason);
          await wholeFocusHalo(item.play);
          traffic(url);

          // Keep keyboard focus on Retry while intentionally reading farther
          // down the page. A late error may reflow the section above the
          // viewport, but must not pull a reader back to the old control.
          const retry = proxy.hold('status');
          await page.keyboard.press('Enter');
          expect(await retry.requested).toBe(url);
          await expect(item.panel).toHaveAttribute('data-state', 'requesting');
          const closing = page.locator('#cost_and_download h2');
          const afterPaint = () => page.evaluate(() => new Promise<void>(resolve =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
          await page.evaluate(() => document.fonts.ready.then(() => undefined));
          await center(closing);
          await afterPaint();
          await expect(item.play).toBeFocused();
          await expect(item.play).not.toBeInViewport();
          const landmarkTop = () => closing.evaluate(el => el.getBoundingClientRect().top);
          const top = await landmarkTop();

          retry.release();
          await retryState(item, lang, name, reason);
          await afterPaint();
          await expect(closing).toBeInViewport();
          await expect(item.play).not.toBeInViewport();
          expect(Math.abs(await landmarkTop() - top), 'Late Retry failure keeps the downstream visual anchor')
            .toBeLessThanOrEqual(2);
          await exits(page, lang, os);
          traffic(url, url);
        } finally { await proxy.close(); }
      });


    test('QA-05 concurrency: cancelled headers, reader and old decode cannot take over an immediate retry',
      async ({ page, baseURL }) => {
        test.setTimeout(60_000);
        await page.emulateMedia({ reducedMotion: 'reduce' });
        const otherBody = original(next, 'before') && original(next, 'after');
        const proxy = await phaseStream(baseURL!, os, body, otherBody);
        try {
          const traffic = await streamHome(page, proxy, lang, os);
          const item = example(page);
          const { load, url } = await idle(item, lang, os);
          const poster = await item.still.evaluate((img: HTMLImageElement) => img.currentSrc);
          const decode = await decodeGate(page);
          const probe = await lifecycle(page);
          const readers = await readerProbe(page, url);
          const seen: string[] = [];
          const start = async (mode: StreamMode = 'known', osOverride: OS = os) => {
            const attempt = proxy.hold(mode, osOverride);
            await center(item.play);
            await item.play.press('Enter');
            seen.push(await attempt.requested);
            traffic(...seen);
            await expect(item.panel).toHaveAttribute('data-state', 'requesting');
            return attempt;
          };

          const unopened = await start();
          await page.keyboard.press('Enter');
          const blocked = await start();
          expect(await unopened.closed).toBe('aborted');
          unopened.release();
          blocked.chunk();
          await expect(item.panel).toHaveAttribute('data-state', 'receiving');
          await expect.poll(() => readers.evaluate(p => p.count())).toEqual({ total: 1, locked: 1 });
          await page.keyboard.press('Enter');
          const stale = await start();
          expect(await blocked.closed).toBe('aborted');
          await expect.poll(() => readers.evaluate(p => p.count())).toEqual({ total: 1, locked: 0 });
          stale.release();
          await expect.poll(() => decode.evaluate(p => p.count())).toEqual([1, 0]);
          await expect(item.panel).toHaveAttribute('data-state', 'decoding');

          if (otherBody) {
            await center(choice(page, next).locator('..'));
            await choice(page, next).check();
            await idle(item, lang, next);
            const opposite = await start('unknown', next);
            expect(seen.at(-1)).not.toBe(url);
            opposite.chunk();
            await expect(item.panel).toHaveAttribute('data-state', 'receiving');
            await center(choice(page, os).locator('..'));
            await choice(page, os).check();
            await idle(item, lang, os);
            expect(await opposite.closed).toBe('aborted');
          } else {
            await page.keyboard.press('Enter');
            await restored(item, load, poster, 'stopped');
          }

          const current = await start();
          expect(seen.at(-1)).toBe(url);
          current.release();
          await expect.poll(() => decode.evaluate(p => p.count())).toEqual([2, 0]);
          await decode.evaluate(p => p.release(1));
          await ready(item, lang);
          await page.keyboard.press('Enter');
          const frame = await item.frame.getAttribute('src');
          expect(frame).toMatch(/^blob:/);
          await decode.evaluate(p => p.release(0));
          await expect.poll(() => decode.evaluate(p => p.count())).toEqual([2, 2]);
          await expect(item.panel).toHaveAttribute('data-state', 'playing');
          await expect(item.frame).toHaveAttribute('src', frame!);
          await expect(item.frame).toHaveCount(1);
          expect(await probe.evaluate(p => p.count())).toMatchObject({ urls: 1, made: 2 });
          await page.keyboard.press('Enter');
          await restored(item, load, poster, 'stopped');
          expect(await probe.evaluate(p => p.count())).toMatchObject({ urls: 0, effects: 0, frames: 0 });
          expect(await readers.evaluate(p => p.count())).toEqual({ total: 3, locked: 0 });
          traffic(...seen);
        } finally { await proxy.close(); }
      });

    test('M.error QA-05 idempotency: decoder rejection is not render-ready, repeated stages announce once, Retry works',
      async ({ page, baseURL }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        const proxy = await phaseStream(baseURL!, os, body);
        try {
          const traffic = await streamHome(page, proxy, lang, os);
          const item = example(page);
          const { name, url, load } = await idle(item, lang, os);
          const poster = await item.still.evaluate((img: HTMLImageElement) => img.currentSrc);
          const gate = await decodeGate(page, true);
          const probe = await lifecycle(page);
          await center(item.play);
          const broken = proxy.hold('known');
          await item.play.press('Enter');
          expect(await broken.requested).toBe(url);
          broken.release();
          await expect.poll(() => gate.evaluate(p => p.count())).toEqual([1, 0]);
          await expect(item.panel).toHaveAttribute('data-state', 'decoding');
          await gate.evaluate(p => p.release(0));
          await retryState(item, lang, name, t['phase.decodeFailed']);
          expect(await probe.evaluate(p => p.count())).toMatchObject({ urls: 0, made: 1, effects: 0 });

          const retry = proxy.hold('known');
          await item.play.press('Enter');
          expect(await retry.requested).toBe(url);
          retry.release();
          await expect.poll(() => gate.evaluate(p => p.count())).toEqual([2, 1]);
          await gate.evaluate(p => p.release(1));
          await ready(item, lang);
          await page.keyboard.press('Enter');
          await expect(item.frame).toBeVisible();
          await page.keyboard.press('Enter');
          await restored(item, load, poster, 'stopped');
          traffic(url, url);
        } finally { await proxy.close(); }
      });

    test('QA-05 idempotency QA-06: 20 Play and exit cycles leave no preview resource or added lifecycle listener',
      async ({ page, baseURL }) => {
        test.setTimeout(120_000);
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        const proxy = await phaseStream(baseURL!, os, body);
        try {
          const traffic = await streamHome(page, proxy, lang, os);
          const item = example(page);
          const { load, url } = await idle(item, lang, os);
          const poster = await item.still.evaluate((img: HTMLImageElement) => img.currentSrc);
          const probe = await lifecycle(page, true);
          const readers = await readerProbe(page, url);
          const baseline = await probe.evaluate(p => p.count());
          const messages = await item.status.evaluateHandle(status => {
            const entries: string[] = [];
            new MutationObserver(() => entries.push(status.textContent ?? '')).observe(status, { childList: true });
            return entries;
          });
          await center(item.play);
          for (let i = 1; i <= 20; i++) {
            const attempt = proxy.hold(i % 2 ? 'known' : 'unknown');
            await item.play.press('Enter');
            expect(await attempt.requested).toBe(url);
            attempt.release();
            await ready(item, lang);
            await page.keyboard.press('Enter');
            await expect(item.frame).toBeVisible();
            expect(await probe.evaluate(p => p.count())).toEqual({ ...baseline, made: i, urls: 1, effects: 1, frames: 1 });
            switch (i % 3) {
              case 0:
                await page.keyboard.press('Tab');
                await expect(item.reset).toBeFocused();
                await page.keyboard.press('Enter');
                break;
              case 1:
                await probe.evaluate(p => {
                  p.visibility(false);
                  p.visibility(true);
                });
                break;
              default:
                await page.keyboard.press('Enter');
            }
            await restored(item, load, poster, i % 3 === 0 ? 'idle' : 'stopped');
            expect(await probe.evaluate(p => p.count())).toEqual({ ...baseline, made: i });
            expect(await readers.evaluate(p => p.count())).toEqual({ total: i, locked: 0 });
          }
          const announced = await messages.jsonValue();
          expect(announced.filter(text => text === t['phase.ready'])).toHaveLength(20);
          expect(announced.filter(text => text === t['phase.playing'])).toHaveLength(20);
          expect(announced.filter((text, i) => text === announced[i - 1])).toEqual([]);
          traffic(...Array<string>(20).fill(url));
        } finally { await proxy.close(); }
      });
  });
}

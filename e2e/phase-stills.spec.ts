import { createHash } from 'node:crypto';
import { readFileSync, lstatSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { en, vi } from '../src/i18n/phase';

test.use({ reducedMotion: 'reduce' });

const devices = { android: 'Android', windows: 'Windows' } as const;
type OS = keyof typeof devices;
const strings = { en, vi };
type Lang = keyof typeof strings;
const hero = 'wallpaper_dozing';
const before = 'contact_before';
const after = 'contact_after';
const kinds = [hero, before, after, 'quiet_workspace', 'wallpaper_contact', 'wallpaper_applied'] as const;
type Kind = typeof kinds[number];
type Fault = 'hold' | 'deny' | 'damage' | 'missing';
type Fixture = [Kind, OS, Fault];
const review = process.env.VIXIE_REVIEW === '1' && process.env.VIXIE_PUBLIC !== '1' &&
  process.env.VERCEL !== '1' && !Object.hasOwn(process.env, 'VERCEL_URL');

// Pin the review fixtures independently of the product catalog. A missing or
// replaced source exercises real build-time absence, not a fake HTTP error.
const fixtures = {
  android: {
    wallpaper_dozing: '1e1486dbb34ffec09c159c55d8ecbc6ea0998f07664576c20a737d3a2295fe01',
    contact_before: '26ca0aeb851cd16887242f96d6778f316666f7a8da5e1fdf9354f34cb0163fdc',
    contact_after: 'b55d0cee905b39910a93075473eb51f48e7444d13694f62fb5000670a77156f0',
  },
  windows: {
    wallpaper_dozing: '37fb840da2ccf6cba2c2df3d0c9c0514917b7c808c1c7a237b0cb5706e366e96',
    contact_before: '91624b58c88afc8d2785d74c3a661073735c019b2b9d002e65df635f4531ceeb',
    contact_after: 'a64417d1fedd838fde4b25932f8aa38761ff53b6e6e446ab4c5b611384c1a3e1',
  },
};
const proof = [hero, before, after] as const;
type Proof = typeof proof[number];
const reviewFixtures = new Set<string>();
if (review) {
  for (const os of ['android', 'windows'] as const) for (const kind of proof) {
    const stem = os + '_' + kind;
    const file = new URL('../src/assets/phase-01/' + stem + '.webp', import.meta.url);
    try {
      const info = lstatSync(file, { throwIfNoEntry: false });
      if (info?.isFile() && info.size <= 2_000_000 &&
          createHash('sha256').update(readFileSync(file)).digest('hex') === fixtures[os][kind]) {
        reviewFixtures.add(stem);
      }
    } catch {
      // Unreadable originals, like missing ones, must yield a complete text fallback.
    }
  }
}
const eligible = (os: OS, kind: Proof) => reviewFixtures.has(os + '_' + kind);
const bitmap = /\.(?:webp|png|avif|jpe?g)$/i;

const scene = (page: Page, kind: Kind) => page.locator('figure.scene.' + kind);
const choice = (page: Page, os: OS) => page.locator('input[name="intro"][value="' + os + '"]');
const status = (lang: Lang, os: OS) => '/' + lang + '/download/?platform=' + os;
const opposite = (os: OS) => os === 'android' ? 'windows' : 'android';

function description(lang: Lang, kind: Proof, os: OS) {
  return strings[lang][kind === hero ? 'phase.dozing' : kind === before ? 'phase.beforeAlt' :
    os === 'android' ? 'phase.androidEyes' : 'phase.windowsEyes'];
}

async function footprint(figure: Locator) {
  const box = await figure.locator('.art').evaluate(node => {
    const { width, height } = node.getBoundingClientRect();
    return { width, height };
  });
  expect(box.width).toBeGreaterThan(0);
  expect(box.height).toBeGreaterThan(0);
  return box;
}

async function expectFallback(page: Page, lang: Lang, os: OS, kind: Proof, scripted = true) {
  const figure = scene(page, kind);
  const fallback = figure.locator('.image-fallback');
  await expect(fallback).toBeVisible();
  const homeOpening = kind === hero;
  if (homeOpening) {
    await expect(figure).toHaveAttribute('data-home-opening');
    const reason = scripted && eligible(os, kind) ? 'phase.imageError' : 'phase.openingWithheld';
    await expect(fallback.locator('[data-image-status="unavailable"]'))
      .toHaveText(strings[lang][reason], { useInnerText: true });
    await expect(figure.locator('.art')).toBeHidden();
    await expect(figure.locator('img.wallpaper')).not.toHaveAttribute('src');
    for (const node of [figure, page.locator('#wallpaper_intro.hero-wallpaper')]) {
      await expect(node).toBeVisible();
      const { width, height } = await node.evaluate(el => {
        const box = el.getBoundingClientRect();
        return { width: box.width, height: box.height };
      });
      expect(width, 'opening stage width').toBeGreaterThan(0);
      expect(height, 'opening stage height').toBeGreaterThan(0);
    }
    await expect(fallback.locator('a')).toHaveCount(1);
  } else {
    await expect(fallback).toContainText(strings[lang]['phase.imageError']);
    await footprint(figure);
  }
  await expect(fallback.locator('[data-description]')).toHaveText(description(lang, kind, os));
  await expect(figure.locator('img.wallpaper:visible')).toHaveCount(0);
  if (scripted) {
    await expect(figure).toHaveAttribute('data-picture', os);
    await expect(figure).not.toHaveAttribute('data-pending');
    await expect(figure.locator('.art')).toHaveClass(/\bfailed\b/);
  }
  const links = homeOpening ? [['#guides', 'docs/']] : [['#guides', 'docs/'], ['#wallpaper_setup', '']];
  for (const [fragment, path] of links) {
    const link = fallback.locator('a[href$="' + fragment + '"]');
    await expect(link).toBeVisible();
    await expect(link).toHaveAccessibleName(homeOpening ? strings[lang]['phase.seeGuide'] : /\S/);
    const url = new URL(await link.getAttribute('href') ?? '', page.url());
    expect(url.origin + url.pathname + url.hash).toBe(new URL(page.url()).origin + '/' + lang + '/' + path + fragment);
    if (scripted) expect(url.searchParams.get('platform')).toBe(os);
  }
}

async function expectStill(page: Page, lang: Lang, os: OS, kind: Proof, src: string, scripted = true) {
  const figure = scene(page, kind);
  const image = figure.locator('img.wallpaper:visible');
  await expect(image).toHaveCount(1);
  await expect(image).toHaveAttribute('alt', description(lang, kind, os));
  await expect.poll(() => image.evaluate((img: HTMLImageElement) =>
    img.complete && img.naturalWidth > 0 ? img.currentSrc : '')).toBe(src);
  await expect(figure.locator('.image-fallback')).toBeHidden();
  if (scripted) {
    await expect(figure).toHaveAttribute('data-picture', os);
    await expect(figure).not.toHaveAttribute('data-pending');
    await expect(figure).not.toHaveAttribute('aria-busy', 'true');
    await expect(figure.locator('figcaption [data-for="' + os + '"]')).toBeVisible();
  }
}

async function expectActions(page: Page, lang: Lang, os: OS) {
  const intro = page.locator('#wallpaper_intro');
  await expect(intro.locator('h1')).toHaveAccessibleName(strings[lang][os === 'android' ? 'phase.androidTitle' : 'phase.windowsTitle']);
  for (const platform of ['android', 'windows'] as const) {
    await expect(choice(page, platform)).toBeEnabled();
    await expect(intro.getByText(devices[platform], { exact: true })).toBeVisible();
  }
  await expect(choice(page, os)).toBeChecked();
  const download = intro.locator('a[data-download]');
  await expect(download).toBeVisible();
  await expect(download).toHaveAttribute('href', status(lang, os));
  await expect(page.locator('#cost_and_download a[data-download]')).toHaveAttribute('href', status(lang, os));
}

async function compare(page: Page, lang: Lang, os: OS) {
  await expect(page.locator('#companion_response h2')).toHaveAccessibleName(strings[lang]['phase.response']);
  await expect(page.locator('#companion_response .caption p').first()).toHaveText(strings[lang]['phase.sleep'], { useInnerText: true });
  await expect(page.locator('#companion_response .caption p [data-for="' + os + '"]')).toBeVisible();
  // The opening action docks on phones; the footer remains a native path.
  const link = page.locator('footer a[href$="#device_comparison"]');
  await expect(link).toHaveAccessibleName(strings[lang]['phase.compare']);
  await link.click();
  await expect(page).toHaveURL(/#device_comparison$/);
  await expect(page.locator('#device_comparison h2')).toBeInViewport();
  await expect(page.locator('input[name="compare"]:checked')).toHaveValue(os);
}

interface Journey {
  src: (kind: Kind, os: OS) => string;
  requested: Set<string>;
  settled: Set<string>;
  release: () => void;
  select: (os: OS) => Promise<void>;
}
interface Setup {
  faults?: Fixture[];
  atResponse?: boolean;
  omitFull?: boolean;
  noScript?: boolean;
}

// Capture URLs from this build instead of guessing Astro hashes or intercepting
// every bitmap as a failure. All non-target resources finish normally.
async function home(page: Page, lang: Lang, os: OS, setup: Setup, check: (journey: Journey) => Promise<void>) {
  const ready = Promise.withResolvers<void>();
  const held = Promise.withResolvers<void>();
  const faultByURL = new Map<string, Fault>();
  const triggered = new Set<string>();
  const requested = new Set<string>();
  const settled = new Set<string>();
  const unexpected: string[] = [];
  const selected = new Set<OS>([os]);
  let omissions = 0;

  page.on('pageerror', err => unexpected.push(err.message));
  page.on('requestfailed', request => settled.add(request.url()));
  page.on('requestfinished', request => settled.add(request.url()));
  page.on('request', request => {
    const url = new URL(request.url());
    if (!/^https?:$/.test(url.protocol)) return;
    const type = request.resourceType();
    if (bitmap.test(url.pathname)) requested.add(url.href);
    if (type === 'media' || (['fetch', 'xhr'].includes(type) && url.pathname !== '/release-news.json') ||
        /\.(?:moc3|model3\.json|motion3\.json|gltf|glb|vrm|wasm|mp4|webm|mp3|wav)$/i.test(url.pathname)) {
      unexpected.push(url.href);
    }
  });

  if (setup.omitFull) {
    // Simulate the optional entry being absent without removing the poster or
    // changing the real assets, catalog or playback implementation on disk.
    await page.route(url => url.pathname === '/' + lang + '/', async route => {
      const response = await route.fetch();
      const body = (await response.text()).replace(/<img\b[^>]*\bdata-full-(?:android|windows)\b[^>]*>/gi, tag => {
        omissions++;
        return tag.replace(/\sdata-(?:full|size)-(?:android|windows)(?:=(?:"[^"]*"|'[^']*'|[^\s>]+))?/gi, '');
      });
      await route.fulfill({ response, body });
    });
  }
  if (setup.faults?.length) {
    await page.route(url => bitmap.test(url.pathname), async route => {
      await ready.promise;
      const url = route.request().url();
      const fault = faultByURL.get(url);
      if (fault) triggered.add(url);
      if (fault === 'hold') await held.promise;
      if (fault === 'damage') return route.fulfill({ status: 200, contentType: 'image/webp', body: 'not a WebP' });
      if (fault === 'deny') return route.abort('blockedbyclient');
      if (fault === 'missing') return route.fulfill({ status: 404, body: '' });
      return route.continue();
    });
  }
  try {
    const path = '/' + lang + '/' + (setup.noScript ? '' : '?platform=' + os) +
      (setup.atResponse ? '#companion_response' : '');
    expect((await page.goto(path, { waitUntil: 'domcontentloaded' }))?.status()).toBe(200);
    await expect(page.locator('html')).toHaveAttribute('lang', lang);
    const records = await page.locator('figure.scene img.wallpaper[data-android]').evaluateAll((nodes, names) =>
      nodes.map(node => {
        const url = (attr: string) => {
          const path = node.getAttribute(attr);
          return path ? new URL(path, document.baseURI).href : '';
        };
        return {
          kind: names.find(k => node.closest('figure')?.classList.contains(k)),
          android: url('data-android'), windows: url('data-windows'),
          full: [url('data-full-android'), url('data-full-windows')].filter(Boolean),
        };
      }), [...kinds]);
    const src = (kind: Kind, platform: OS) => records.find(r => r.kind === kind)?.[platform] ?? '';
    const full = records.flatMap(record => record.full);
    for (const kind of proof) {
      expect(records.filter(r => r.kind === kind), kind).toHaveLength(1);
      for (const platform of ['android', 'windows'] as const) {
        const url = src(kind, platform);
        expect(!!url, platform + ' ' + kind + ' build eligibility').toBe(eligible(platform, kind));
        if (url) expect(new URL(url).origin).toBe(new URL(page.url()).origin);
      }
    }
    if (!review) {
      expect(records.flatMap(r => [r.android, r.windows, ...r.full]).filter(Boolean)).toEqual([]);
    }
    if (setup.omitFull) {
      expect(omissions).toBe(1);
      expect(full).toEqual([]);
    }
    for (const [kind, platform, fault] of setup.faults ?? []) {
      const url = src(kind, platform);
      expect(url, 'Expected a real test derivative for ' + kind).toBeTruthy();
      faultByURL.set(url, fault);
    }
    ready.resolve();
    const checkTraffic = () => {
      const choices = records.flatMap(r => [...selected].map(platform => r[platform])).filter(Boolean);
      expect([...requested].filter(url => !choices.includes(url)), 'Only chosen light derivatives').toEqual([]);
      expect(full.filter(url => requested.has(url)), 'No optional transfer before opt-in').toEqual([]);
      expect(unexpected, 'No uncaught exceptions, model, audio or unsolicited fetch').toEqual([]);
    };
    const select = async (platform: OS) => {
      checkTraffic();
      selected.add(platform);
      await choice(page, platform).check();
      await expect(page.locator('html')).toHaveAttribute('data-os', platform);
    };
    await expect(page.locator('img[src=""]')).toHaveCount(0);
    await check({ src, requested, settled, release: held.resolve, select });
    expect([...faultByURL.keys()].filter(url => !triggered.has(url)), 'Every fault reached its real image').toEqual([]);
    checkTraffic();
  } finally {
    ready.resolve();
    held.resolve();
    await page.unrouteAll({ behavior: 'wait' });
  }
}

for (const [lang, os] of [['vi', 'android'], ['en', 'windows']] as const) {
  const next = opposite(os);
  const prefix = (review ? '[review] ' : '[safe] ') + lang + ' / ' + os;
  const empty = !eligible(os, hero);
  const noPair = !eligible(os, before) && !eligible(os, after);

  test.describe(prefix, () => {
    test.describe('without scripting', () => {
      test.use({ javaScriptEnabled: false });

      test((eligible('android', hero) ? 'Static description or review poster' : 'H.empty WEB-11 empty') +
        ': the localized frame and both ordinary status links remain usable', async ({ page }) => {
        await home(page, lang, 'android', { noScript: true }, async ({ src }) => {
          for (const kind of proof) {
            const url = src(kind, 'android');
            if (url && await scene(page, kind).locator('img.wallpaper:visible').count()) {
              await expectStill(page, lang, 'android', kind, url, false);
            } else {
              await expectFallback(page, lang, 'android', kind, false);
            }
          }
          const nav = page.locator('.plain-nav');
          for (const platform of ['android', 'windows'] as const) {
            await expect(nav.locator('a[href="' + status(lang, platform) + '"]')).toBeVisible();
          }
          await expect(nav.getByRole('link', { name: strings[lang]['phase.help'] })).toBeVisible();
          await nav.locator('a[href="' + status(lang, os) + '"]').click();
          await expect(page).toHaveURL(status(lang, os));
          await expect(page.locator('h1')).toHaveAccessibleName(strings[lang]['phase.downloadTitle']);
        });
      });
    });

    test((empty ? 'H.empty WEB-11 empty ' : '') + (noPair ? 'R.empty ' : '') +
      (!eligible(os, after) ? 'M.empty ' : '') + 'real build: each scene reflects its own eligibility', async ({ page }) => {
      await home(page, lang, os, {}, async ({ src }) => {
        await expectActions(page, lang, os);
        for (const kind of proof) {
          await scene(page, kind).scrollIntoViewIfNeeded();
          if (src(kind, os)) await expectStill(page, lang, os, kind, src(kind, os));
          else await expectFallback(page, lang, os, kind);
        }
        if (!eligible(os, after)) await expect(page.locator('.playback [data-play]:visible')).toHaveCount(0);
        await compare(page, lang, os);
      });
    });

    if (!empty) {
      test('H.loading: the opening reserves space before the first bitmap arrives', async ({ page }) => {
        await home(page, lang, os, { faults: [[hero, os, 'hold']] }, async ({ src, requested, release }) => {
          const opening = scene(page, hero);
          await expect.poll(() => requested.has(src(hero, os))).toBe(true);
          await expect(opening.locator('img.wallpaper[data-android]')).toHaveJSProperty('complete', false);
          await expect(opening).toHaveAttribute('aria-busy', 'true');
          await expect(opening).toHaveAttribute('data-pending', os);
          await expectActions(page, lang, os);
          await page.evaluate(async () => { await document.fonts.ready; });
          const pending = await footprint(opening);
          release();
          await expectStill(page, lang, os, hero, src(hero, os));
          expect(await footprint(opening)).toEqual(pending);
        });
      });

      test('H.error: a cold light failure exposes the description and a working guide', async ({ page }) => {
        await home(page, lang, os, { faults: [[hero, os, os === 'android' ? 'deny' : 'damage']] }, async () => {
          await expectFallback(page, lang, os, hero);
          await expectActions(page, lang, os);
          await scene(page, hero).locator('.image-fallback a[href$="#guides"]').click();
          await expect(page).toHaveURL(new RegExp('/' + lang + '/docs/\\?platform=' + os + '#guides$'));
          await expect(page.locator('#guides h2')).toHaveAccessibleName(strings[lang]['phase.guides']);
        });
      });
    }

    if (!empty && eligible(next, hero)) {
      test('H.error: a failed replacement has the chosen label and switching back recovers', async ({ page }) => {
        await home(page, lang, os, { faults: [[hero, next, next === 'android' ? 'damage' : 'deny']] },
          async ({ src, select }) => {
            await expectStill(page, lang, os, hero, src(hero, os));
            await select(next);
            await expectFallback(page, lang, next, hero);
            await expectActions(page, lang, next);
            await select(os);
            await expectStill(page, lang, os, hero, src(hero, os));
          });
      });

      for (const reverse of [false, true]) {
        test('H.loading: an in-flight OS change keeps the old opaque crop until ' +
          (reverse ? 'reselection invalidates the response' : 'the chosen bitmap commits'), async ({ page }) => {
          await home(page, lang, os, { faults: [[hero, next, 'hold']] }, async ({ src, requested, settled, select, release }) => {
            const opening = scene(page, hero);
            await expectStill(page, lang, os, hero, src(hero, os));
            const oldBox = await footprint(opening);
            await select(next);
            await expect.poll(() => requested.has(src(hero, next))).toBe(true);
            await expect(opening).toHaveAttribute('data-pending', next);
            await expect(opening).toHaveAttribute('aria-busy', 'true');
            await expect(opening).toHaveAttribute('data-picture', os);
            await expect(opening.locator('figcaption [data-for="' + os + '"]')).toBeVisible();
            await expect(opening.locator('figcaption [data-for="' + next + '"]')).toBeHidden();
            const current = opening.locator('img.wallpaper[data-android]');
            await expect(current).toHaveJSProperty('currentSrc', src(hero, os));
            await expect(current).toHaveAttribute('alt', description(lang, hero, os));
            await expect(current).toBeVisible();
            await expect(current).toHaveCSS('opacity', '1');
            await expect(opening.locator('.art')).toHaveCSS('opacity', '1');
            await expect(opening).toHaveCSS('opacity', '1');
            expect(await footprint(opening)).toEqual(oldBox);
            await expectActions(page, lang, next);
            const distant = scene(page, 'wallpaper_contact');
            await expect(distant).not.toBeInViewport();
            const otherCrop = src('wallpaper_contact', next);
            if (otherCrop) expect(requested.has(otherCrop), 'Offscreen OS swap must wait').toBe(false);
            if (reverse) await select(os);
            release();
            await expect.poll(() => settled.has(src(hero, next))).toBe(true);
            await page.evaluate(() => new Promise<void>(resolve =>
              requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
            const final = reverse ? os : next;
            await expectStill(page, lang, final, hero, src(hero, final));
            await expectActions(page, lang, final);
            if (otherCrop) {
              expect(requested.has(otherCrop)).toBe(false);
              await distant.scrollIntoViewIfNeeded();
              await expect(distant).toHaveAttribute('data-picture', final);
              if (src('wallpaper_contact', final)) await expect(distant).toHaveAttribute('data-ready', final);
              if (!reverse) await expect.poll(() => requested.has(otherCrop)).toBe(true);
              else expect(requested.has(otherCrop), 'Stale offscreen intent').toBe(false);
            }
          });
        });
      }
    }

    if (eligible(os, before) && eligible(os, after)) {
      test('R.loading: both frames reserve matching space; the explanation and comparison work now', async ({ page }) => {
        await home(page, lang, os, { atResponse: true, faults: [[before, os, 'hold'], [after, os, 'hold']] },
          async ({ src, requested, release }) => {
            const pair = [scene(page, before), scene(page, after)];
            for (const kind of [before, after] as const) {
              const figure = scene(page, kind);
              await figure.scrollIntoViewIfNeeded();
              await expect.poll(() => requested.has(src(kind, os))).toBe(true);
              // Deferred scenes decode into a detached candidate, not the displayed img.
              await expect(figure).toHaveAttribute('data-pending', os);
              await expect(figure).toHaveAttribute('aria-busy', 'true');
              await expect(figure.locator('.image-fallback')).toBeHidden();
            }
            const [first, second] = await Promise.all(pair.map(footprint));
            expect(Math.abs(first.width - second.width)).toBeLessThanOrEqual(1);
            expect(Math.abs(first.height - second.height)).toBeLessThanOrEqual(1);
            await compare(page, lang, os);
            release();
            for (const kind of [before, after] as const) {
              await scene(page, kind).scrollIntoViewIfNeeded();
              await expectStill(page, lang, os, kind, src(kind, os));
            }
          });
      });

      for (const missing of [before, after, 'both'] as const) {
        test('R.error: ' + missing + ' unavailable; unaffected poses and exits survive', async ({ page }) => {
          const faults: Fixture[] = missing === 'both'
            ? [[before, os, 'missing'], [after, os, 'missing']]
            : [[missing, os, missing === before ? 'deny' : 'damage']];
          await home(page, lang, os, { atResponse: true, faults }, async ({ src }) => {
            for (const kind of [before, after] as const) {
              await scene(page, kind).scrollIntoViewIfNeeded();
              if (missing === kind || missing === 'both') await expectFallback(page, lang, os, kind);
              else await expectStill(page, lang, os, kind, src(kind, os));
            }
            await compare(page, lang, os);
          });
        });
      }

      test('M.empty: withholding only the optional source preserves the usable poster', async ({ page }) => {
        await home(page, lang, os, { atResponse: true, omitFull: true }, async ({ src }) => {
          await scene(page, after).scrollIntoViewIfNeeded();
          await expectStill(page, lang, os, after, src(after, os));
          await expect(page.locator('.playback [data-play]:visible')).toHaveCount(0);
          await compare(page, lang, os);
        });
      });
    }
  });
}

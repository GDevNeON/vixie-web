import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { en, vi } from '../src/i18n/phase';

test.setTimeout(120_000);

const copy = { en, vi };
type Locale = keyof typeof copy;
type Platform = 'android' | 'windows';
type Profile = readonly [width: number, height: number, text: 100 | 200];
const sizes: Record<string, Profile[]> = {
  'chromium-phone': [[320, 568, 200], [390, 844, 100]],
  'chromium-tablet': [[844, 390, 100]],
  'chromium-desktop': [[1440, 900, 100]],
};
const profiles = (info: TestInfo) => sizes[info.project.name] ?? Object.values(sizes).flat();
const review = process.env.VIXIE_REVIEW === '1' && process.env.VIXIE_PUBLIC !== '1' &&
  process.env.VERCEL !== '1' && !Object.hasOwn(process.env, 'VERCEL_URL');
const stage = '#wallpaper_intro.hero-wallpaper';
const headline = stage + ' > .hero-copy > h1[data-entrance="title"]';
const field = 'vixie:bold-opening-field';
const type = 'vixie:bold-home-title';
const chapters = [
  ['#companion_response > h2', 'response', .94, 600],
  ['#device_comparison > h2', 'comparison', .92, 560],
  ['#wallpaper_setup #setup-heading', 'setup', .94, 510],
  ['#cost_and_download > #cost-heading', 'closing', .94, 470],
] as const;
const chapterId = (id: string) => 'vixie:bold-title-' + id;
const ids = [field, type, ...chapters.map(([, id]) => chapterId(id))];

async function frames(page: Page, count = 2) {
  await page.evaluate(async count => {
    for (let i = 0; i < count; i++) await new Promise<void>(done => requestAnimationFrame(() => done()));
  }, count);
}

async function configure(page: Page, [width, height, text]: Profile) {
  await page.setViewportSize({ width, height });
  await page.addInitScript(text => {
    const apply = () => { document.documentElement.style.fontSize = text + '%'; };
    if (document.documentElement) apply();
    else {
      const observer = new MutationObserver(() => {
        if (!document.documentElement) return;
        apply();
        observer.disconnect();
      });
      observer.observe(document, { childList: true });
    }
  }, text);
}

async function visit(page: Page, lang: Locale, os: Platform, hash = '') {
  const response = await page.goto('/' + lang + '/?platform=' + os + hash);
  expect(response?.status()).toBe(200);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await frames(page);
}

async function captureEffects(page: Page) {
  await page.addInitScript(ids => {
    const original = Element.prototype.animate;
    const beats: Animation[] = [];
    Reflect.set(window, '__cinematicBeats', beats);
    Element.prototype.animate = function (keyframes, options) {
      const animation = original.call(this, keyframes, options);
      queueMicrotask(() => {
        if (!ids.includes(animation.id)) return;
        beats.push(animation);
        animation.pause();
      });
      return animation;
    };
  }, ids);
}

const starts = (page: Page) => page.evaluate(() =>
  (Reflect.get(window, '__cinematicBeats') as Animation[]).map(a => a.id));
const active = (page: Page) => page.evaluate(() => document.getAnimations()
  .filter(a => a.id.startsWith('vixie:bold-')).map(a => a.id));
async function seek(page: Page, moments: Record<string, number>) {
  await page.evaluate(moments => {
    const beats = Reflect.get(window, '__cinematicBeats') as Animation[];
    for (const [id, time] of Object.entries(moments)) {
      const beat = beats.find(a => a.id === id);
      if (!beat) throw new Error('Missing actual animation: ' + id);
      beat.currentTime = time;
    }
  }, moments);
  await frames(page);
}

async function measuredOpening(page: Page) {
  return page.locator(stage).evaluate(hero => {
    const title = hero.querySelector<HTMLElement>('.hero-copy > h1')!;
    const plane = getComputedStyle(hero, '::before');
    const stageRect = hero.getBoundingClientRect();
    const points = plane.clipPath.startsWith('polygon(') ? plane.clipPath.slice(8, -1).split(',').map(pair =>
      pair.trim().split(/\s+/).map((value, i) =>
        parseFloat(value) * (value.endsWith('%') ? (i === 0 ? stageRect.width : stageRect.height) / 100 : 1))) : [];
    let area2 = 0, moment = 0;
    for (let i = 0; i < points.length; i++) {
      const [x, y] = points[i], [nextX, nextY] = points[(i + 1) % points.length];
      const edge = x * nextY - nextX * y;
      area2 += edge;
      moment += (x + nextX) * edge;
    }
    const matrix = (node: Element) => {
      const css = getComputedStyle(node);
      return css.transform === 'none' ? new DOMMatrixReadOnly() : new DOMMatrixReadOnly(css.transform);
    };
    const [wallpaper] = hero.querySelectorAll<HTMLImageElement>('.opening img.wallpaper:not(.outgoing)');
    const rect = (node: Element) => {
      const r = node.getBoundingClientRect();
      return [r.left + scrollX, r.top + scrollY, r.width, r.height];
    };
    const visibleCopy = [...title.querySelectorAll<HTMLElement>('[data-for]')]
      .filter(node => node.getClientRects().length && getComputedStyle(node).visibility === 'visible');
    const lines = visibleCopy.flatMap(node => {
      const range = document.createRange();
      range.selectNodeContents(node);
      return Array.from(range.getClientRects()).filter(r => r.width > 0 && r.height > 0);
    });
    const controls = [...hero.querySelectorAll('.intro label,.hero-copy .action-bar a,.hero-copy .action-bar button')]
      .filter(node => node.getClientRects().length && getComputedStyle(node).visibility === 'visible');
    const occ = controls.some(control => {
      const r = control.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      if (x <= 0 || y <= 0 || x >= innerWidth || y >= innerHeight) return false;
      const hit = document.elementFromPoint(x, y);
      return !hit || !control.contains(hit);
    });
    const mast = document.querySelector('header.site-nav--persistent');
    const mastBottom = mast && getComputedStyle(mast).position === 'sticky' ? mast.getBoundingClientRect().bottom : 0;
    return {
      vertices: points.length, width: stageRect.width, area: Math.abs(area2) / 2,
      stageArea: stageRect.width * stageRect.height, centroid: area2 ? moment / (3 * area2) : 0,
      pointer: plane.pointerEvents, opacity: Number(getComputedStyle(title).opacity),
      scaleX: matrix(title).a, y: matrix(title).f, title: rect(title),
      layout: [title.offsetLeft, title.offsetTop, title.offsetWidth, title.offsetHeight],
      axis: [document.documentElement.scrollWidth - document.documentElement.clientWidth, scrollY],
      controls: controls.map(rect), occ,
      art: wallpaper ? { src: wallpaper.currentSrc, natural: [wallpaper.naturalWidth, wallpaper.naturalHeight],
        fit: getComputedStyle(wallpaper).objectFit, position: getComputedStyle(wallpaper).objectPosition,
        bounds: rect(wallpaper), plane: rect(wallpaper.parentElement!) } : null,
      firstLine: lines.some(r => r.top >= mastBottom - 1 && r.bottom <= innerHeight + 1),
      allLines: lines.length > 0 && lines.every(r => r.left >= -1 && r.right <= innerWidth + 1 &&
        r.top + scrollY >= -1 && r.bottom + scrollY <= document.documentElement.scrollHeight + 1),
    };
  });
}

function compareBoxes(before: number[][], after: number[][], message: string) {
  expect(after).toHaveLength(before.length);
  after.forEach((row, i) => row.forEach((value, j) => {
    expect(Math.abs(value - before[i][j]), message).toBeLessThanOrEqual(1);
  }));
}

async function readable(page: Page, lang: Locale, os: Platform) {
  const heading = page.locator(headline);
  await expect(heading).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  await expect(heading).toHaveAccessibleName(copy[lang][os === 'android' ? 'phase.androidTitle' : 'phase.windowsTitle']);
  const snapshot = await measuredOpening(page);
  expect(snapshot.opacity).toBe(1);
  expect(snapshot.firstLine, 'a whole first line paints below sticky chrome in the first view').toBe(true);
  expect(snapshot.allLines, 'actual glyph runs stay within the page, including text enlargement').toBe(true);
  expect(snapshot.axis).toEqual([0, 0]);
  expect(snapshot.occ, 'opening plane must never intercept a visible control').toBe(false);
  return snapshot;
}

test('Cinematic opening: diagonal paint and semantic title visibly move without moving art or controls', async ({ browser }, info) => {
  for (const profile of profiles(info)) for (const lang of ['en', 'vi'] as const) {
    const [width, height, zoom] = profile;
    const os = lang === 'en' ? 'android' : 'windows';
    await test.step(lang + ' ' + width + '×' + height + ' / ' + zoom + '%', async () => {
      const context = await browser.newContext({ baseURL: info.project.use.baseURL, reducedMotion: 'no-preference' });
      try {
        const page = await context.newPage();
        await configure(page, profile);
        await captureEffects(page);
        const requests: string[] = [];
        page.on('request', request => requests.push(new URL(request.url()).pathname));
        await visit(page, lang, os);
        await expect(page.locator('html')).toHaveCSS('font-size', zoom === 200 ? '32px' : '16px');
        await expect(page.locator('html')).toHaveAttribute('data-motion', 'normal');
        await expect.poll(() => starts(page)).toEqual(expect.arrayContaining([field, type]));
        const contract = await page.evaluate(ids => {
          const records = Reflect.get(window, '__cinematicBeats') as Animation[];
          return ids.map(id => {
            const effect = records.find(a => a.id === id)?.effect as KeyframeEffect | undefined;
            return [effect?.getTiming().delay, effect?.getTiming().duration, effect?.target?.tagName, effect?.pseudoElement ?? null];
          });
        }, [field, type]);
        expect(contract).toEqual([[0, 880, 'SECTION', '::before'], [40, 620, 'H1', null]]);
        const scene = page.locator(stage + ' [data-home-opening]');
        if (review) await expect(scene).toHaveAttribute('data-ready', os);
        else {
          await expect(scene.locator('img.wallpaper')).not.toHaveAttribute('src');
          expect(requests.filter(s => /\.webp$/i.test(s))).toEqual([]);
        }
        await seek(page, { [field]: 0, [type]: 40 });
        const before = await readable(page, lang, os);
        await seek(page, { [field]: 458, [type]: 260 });
        const mid = await readable(page, lang, os);
        expect(before.vertices).toBe(4);
        expect(mid.vertices).toBe(4);
        expect(before.area / before.stageArea).toBeGreaterThan(.1);
        expect(mid.area / mid.stageArea).toBeGreaterThan(.1);
        expect(mid.centroid - before.centroid).toBeGreaterThanOrEqual(before.width * .3);
        expect(before.pointer).toBe('none');
        expect(before.scaleX).toBeCloseTo(.92, 2);
        expect(before.y).toBeGreaterThanOrEqual(0);
        expect(before.y).toBeLessThanOrEqual(22);
        expect(mid.scaleX).toBeGreaterThan(before.scaleX + .02);
        expect(mid.art).toEqual(before.art);
        expect(mid.layout).toEqual(before.layout);
        compareBoxes(before.controls, mid.controls, 'touch and click targets do not drift');
        await page.keyboard.press('Escape');
        await expect.poll(() => active(page)).toEqual([]);
        const rest = await readable(page, lang, os);
        expect(rest.area).toBe(0);
        expect(rest.scaleX).toBeCloseTo(1, 3);
        expect(rest.y).toBe(0);
        expect(Math.abs(before.title[2] / rest.title[2] - .92)).toBeLessThan(.015);
        expect(rest.layout).toEqual(before.layout);
        expect(rest.art).toEqual(before.art);
        compareBoxes(before.controls, rest.controls, 'targets stay fixed after cancellation');
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce');
        expect((await readable(page, lang, os)).area).toBe(0);
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        await expect(page.locator('html')).toHaveAttribute('data-motion', 'normal');
        await frames(page);
        expect((await starts(page)).filter(id => id === field || id === type).sort()).toEqual([field, type].sort());
        expect(await active(page)).toEqual([]);
        expect(requests.filter(s => /\.(?:moc3|model3\.json|glb|vrm|wasm|mp4|webm)$/i.test(s))).toEqual([]);
      } finally { await context.close(); }
    });
  }
});

async function checkpoint(page: Page) {
  return page.evaluate(() => ({
    y: scrollY,
    max: document.documentElement.scrollHeight - innerHeight,
    wheel: document.documentElement.dataset.phaseWheel ?? '',
  }));
}

async function observeWheel(page: Page) {
  await page.evaluate(() => {
    const seen: Array<{ trusted: boolean; prevented: boolean; delta: number }> = [];
    Reflect.set(window, '__cinematicWheel', seen);
    window.addEventListener('wheel', event => {
      const trusted = event.isTrusted, delta = event.deltaY;
      // Observe after the whole trusted dispatch, not its capture phase.
      requestAnimationFrame(() => seen.push({ trusted, prevented: event.defaultPrevented, delta }));
    }, { capture: true, passive: true });
  });
}

async function timeline(page: Page, count: number) {
  return page.evaluate(async count => {
    const seen: Array<{ y: number; active: boolean }> = [];
    for (let i = 0; i < count; i++) {
      await new Promise<void>(done => requestAnimationFrame(() => done()));
      seen.push({ y: scrollY, active: document.documentElement.dataset.phaseWheel === 'active' });
    }
    return seen;
  }, count);
}

async function centeredPointer(page: Page) {
  const { width, height } = page.viewportSize()!;
  await page.mouse.move(Math.round(width / 2), Math.round(height * .66));
}

async function stableAt(page: Page, y: number) {
  await expect.poll(async () => (await checkpoint(page)).wheel).not.toBe('active');
  const remaining = await timeline(page, 24);
  expect(remaining.every(s => !s.active && Math.abs(s.y - y) <= 1), 'no residual wheel interpolation').toBe(true);
}

async function reachHeading(page: Page, selector: string) {
  const heading = page.locator(selector);
  for (let lap = 0; lap < 45; lap++) {
    const current = await heading.evaluate(node => ({ y: scrollY, top: node.getBoundingClientRect().top, height: innerHeight }));
    if (current.top < current.height - 48) {
      expect(current.top, 'normal wheel must cross the chapter threshold, not jump beyond it').toBeGreaterThan(0);
      return;
    }
    await page.mouse.wheel(0, Math.min(200, Math.ceil(current.top - current.height + 70)));
    await expect.poll(async () => (await checkpoint(page)).y).toBeGreaterThan(current.y);
    await expect.poll(async () => (await checkpoint(page)).wheel).not.toBe('active');
    await frames(page);
  }
  throw new Error('Native wheel never reached ' + selector);
}

test('Cinematic chapters: four semantic beats trigger once during actual section entry', async ({ page }, info) => {
  const lang: Locale = info.project.name === 'chromium-desktop' ? 'en' : 'vi';
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await captureEffects(page);
  await visit(page, lang, 'windows');
  await centeredPointer(page);
  for (const [selector, key, initialScale, duration] of chapters) await test.step(key, async () => {
    const id = chapterId(key), locator = page.locator(selector);
    expect(await starts(page)).not.toContain(id);
    await reachHeading(page, selector);
    await expect.poll(() => starts(page)).toContain(id);
    await seek(page, { [id]: 0 });
    const initial = await locator.evaluate((el, id) => {
      const aim = (Reflect.get(window, '__cinematicBeats') as Animation[]).find(a => a.id === id)?.effect as KeyframeEffect;
      const css = getComputedStyle(el), m = new DOMMatrixReadOnly(css.transform === 'none' ? undefined : css.transform);
      return { exact: aim.target === el, duration: aim.getTiming().duration, opacity: Number(css.opacity),
        scale: m.a, y: m.f, layout: [(el as HTMLElement).offsetTop, (el as HTMLElement).offsetWidth],
      };
    }, id);
    expect(initial).toMatchObject({ exact: true, duration, opacity: 1 });
    expect(initial.scale).toBeCloseTo(initialScale, 2);
    expect(initial.y).toBeGreaterThanOrEqual(0);
    expect(initial.y).toBeLessThanOrEqual(16);
    await seek(page, { [id]: duration * .45 });
    const painted = await locator.evaluate(el => {
      const css = getComputedStyle(el);
      const transform = new DOMMatrixReadOnly(css.transform === 'none' ? undefined : css.transform);
      return { scale: transform.a, opacity: Number(css.opacity), visibleWidth: el.getBoundingClientRect().width };
    });
    expect(painted.opacity).toBe(1);
    expect(painted.visibleWidth).toBeGreaterThan(0);
    expect(painted.scale).toBeGreaterThan(initial.scale + .02);
    if (key === 'closing') {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce');
    } else {
      await page.evaluate(id => (Reflect.get(window, '__cinematicBeats') as Animation[]).find(a => a.id === id)!.finish(), id);
    }
    await expect.poll(() => active(page)).not.toContain(id);
    const rest = await locator.evaluate(el => [(el as HTMLElement).offsetTop, (el as HTMLElement).offsetWidth, getComputedStyle(el).transform]);
    expect(rest).toEqual([...initial.layout, 'none']);
    expect((await starts(page)).filter(p => p === id)).toEqual([id]);
  });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.keyboard.press('Home');
  await expect.poll(async () => (await checkpoint(page)).y).toBe(0);
  await reachHeading(page, chapters[0][0]);
  expect((await starts(page)).filter(id => id === chapterId('response'))).toHaveLength(1);
  expect(await active(page)).toEqual([]);
});

test('Cinematic reduced, deep arrival and document End skip authored beats without stopping native tasks', async ({ page }, info) => {
  const profile = profiles(info)[0];
  await configure(page, profile);
  await captureEffects(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await visit(page, 'vi', 'android');
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce');
  const rest = await readable(page, 'vi', 'android');
  expect(rest.area).toBe(0);
  expect(rest.scaleX).toBe(1);
  await page.keyboard.press('PageDown');
  await expect.poll(async () => (await checkpoint(page)).y).toBeGreaterThan(0);
  expect(await starts(page)).toEqual([]);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await visit(page, 'en', 'windows', '#device_comparison');
  await expect(page.locator('#device_comparison > h2')).toBeInViewport();
  expect(await starts(page)).toEqual([]);
  await visit(page, 'en', 'android');
  await expect.poll(() => starts(page)).toContain(field);
  await page.keyboard.press('End');
  await expect.poll(async () => {
    const scroller = await checkpoint(page);
    return Math.abs(scroller.max - scroller.y);
  }).toBeLessThanOrEqual(1);
  await expect.poll(() => active(page)).toEqual([]);
  expect((await starts(page)).filter(id => id.startsWith('vixie:bold-title-'))).toEqual([]);
  await expect(page.locator('#footer-language')).toBeInViewport();
});

test.describe('Cinematic JavaScript-off', () => {
  test.use({ javaScriptEnabled: false });

  test('initial EN/VI heading and ordinary guide are readable without animation', async ({ page }, info) => {
    const profile = profiles(info).at(-1)!;
    await page.setViewportSize({ width: profile[0], height: profile[1] });
    for (const lang of ['en', 'vi'] as const) {
      const response = await page.goto('/' + lang + '/?platform=windows', { waitUntil: 'load' });
      expect(response?.status()).toBe(200);
      // With JavaScript off, the static default is Android regardless of query.
      const rest = await readable(page, lang, 'android');
      expect(rest.area).toBe(0);
      expect(rest.scaleX).toBe(1);
      await expect(page.locator(stage + ' img.wallpaper')).not.toHaveAttribute('src');
      const guide = page.locator(stage + ' [data-home-opening] .image-fallback')
        .getByRole('link', { name: copy[lang]['phase.seeGuide'], exact: true });
      await guide.press('Enter');
      await page.waitForURL(url => url.pathname === '/' + lang + '/docs/' && url.hash === '#guides');
      await expect(page.locator('main #guides')).toHaveCount(1);
    }
  });
});

test('Wheel smoothing is bounded, then yields to keyboard, modal, anchor and history', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await visit(page, 'en', 'android');
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'normal');
  await observeWheel(page);
  await centeredPointer(page);
  const first = await checkpoint(page);
  const [series] = await Promise.all([timeline(page, 36), page.mouse.wheel(0, 360)]);
  const last = await checkpoint(page);
  const traveled = last.y - first.y;
  expect(traveled).toBeGreaterThanOrEqual(250);
  expect(traveled).toBeLessThanOrEqual(370);
  const intermediate = series.filter(s => s.active && s.y > first.y + 2 && s.y < last.y - 2);
  expect(new Set(intermediate.map(s => Math.round(s.y))).size, 'real wheel paint traverses multiple intermediate positions').toBeGreaterThanOrEqual(3);
  const wheel = () => page.evaluate(() => Reflect.get(window, '__cinematicWheel') as Array<{
    trusted: boolean; prevented: boolean; delta: number;
  }>);
  expect((await wheel()).at(-1)).toEqual({ trusted: true, prevented: true, delta: 360 });
  await stableAt(page, last.y);

  // Interrupt a live wheel, rather than testing keyboard only after its tail.
  await page.mouse.wheel(0, 700);
  await expect.poll(async () => (await checkpoint(page)).wheel).toBe('active');
  await page.keyboard.press('End');
  await expect.poll(async () => {
    const p = await checkpoint(page);
    return Math.abs(p.max - p.y);
  }).toBeLessThanOrEqual(1);
  await stableAt(page, (await checkpoint(page)).y);
  await expect(page.locator('#footer-language')).toBeInViewport();
  await page.keyboard.press('Home');
  await expect.poll(async () => (await checkpoint(page)).y).toBe(0);
  await stableAt(page, 0);

  await page.mouse.wheel(0, 640);
  await expect.poll(async () => (await checkpoint(page)).wheel).toBe('active');
  await page.keyboard.press('Tab');
  await expect.poll(async () => (await checkpoint(page)).wheel).not.toBe('active');
  expect(await page.evaluate(() => document.activeElement?.matches('a[href],button,input,summary'))).toBe(true);
  await frames(page, 12);
  await stableAt(page, (await checkpoint(page)).y);

  await page.locator('#mast-menu').press('Enter');
  const dialog = page.locator('#sheet:modal');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('[data-close]')).toBeFocused();
  const modalY = (await checkpoint(page)).y;
  await dialog.locator('[data-close]').hover();
  await page.mouse.wheel(0, 260);
  await frames(page, 12);
  expect((await wheel()).at(-1)).toMatchObject({ trusted: true, delta: 260 });
  await stableAt(page, modalY);
  const original = page.url();
  await dialog.locator('a[href="#device_comparison"]').press('Enter');
  await expect(page).toHaveURL(/platform=android#device_comparison$/);
  await expect(dialog).toHaveCount(0);
  const comparison = page.locator('#device_comparison');
  await expect(comparison).toBeFocused();
  expect(await comparison.evaluate(target => target.getBoundingClientRect().top -
    document.querySelector('header.site-nav--persistent')!.getBoundingClientRect().bottom))
    .toBeGreaterThanOrEqual(20);
  const anchorY = (await checkpoint(page)).y;
  await stableAt(page, anchorY);
  await page.goBack();
  await expect(page).toHaveURL(original);
  await expect.poll(async () => Math.abs((await checkpoint(page)).y - modalY)).toBeLessThanOrEqual(2);
  await stableAt(page, (await checkpoint(page)).y);
  await page.goForward();
  await expect(page).toHaveURL(/platform=android#device_comparison$/);
  await expect.poll(async () => Math.abs((await checkpoint(page)).y - anchorY)).toBeLessThanOrEqual(2);
  await stableAt(page, (await checkpoint(page)).y);
});

test('A live wheel stops on reduce; reduced wheel then remains browser-native', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(() => {
    const query = matchMedia('(prefers-reduced-motion: reduce)');
    const events: unknown[] = [];
    const record = (source: string, detail?: unknown) => {
      const root = document.documentElement;
      events.push({ at: performance.now(), source, detail, raw: query.matches,
        motion: root?.getAttribute('data-motion'), wheel: root?.getAttribute('data-phase-wheel'),
        lenis: root?.classList.contains('lenis-smooth') });
    };
    // Retain the actual MQL. No polling, turning preference, or timing hook.
    Reflect.set(window, '__liveReducedWheel', { query, events });
    query.addEventListener('change', event => record('matchMedia:change', event.matches), { passive: true });
    const listen = () => {
      const root = document.documentElement;
      if (!root) return false;
      new MutationObserver(records => {
        for (const change of records) record('attribute', { name: change.attributeName, old: change.oldValue });
      }).observe(root, {
        attributes: true, attributeOldValue: true, attributeFilter: ['data-motion', 'data-phase-wheel', 'class'],
      });
      record('attached');
      return true;
    };
    if (!listen()) {
      const bootstrap = new MutationObserver(() => { if (listen()) bootstrap.disconnect(); });
      bootstrap.observe(document, { childList: true });
    }
  });
  await visit(page, 'vi', 'android');
  await observeWheel(page);
  await centeredPointer(page);
  await page.mouse.wheel(0, 700);
  await expect.poll(async () => (await checkpoint(page)).wheel).toBe('active');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  try {
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce');
  } catch (error) {
    const evidence = await page.evaluate(() => {
      const probe = Reflect.get(window, '__liveReducedWheel') as { query: MediaQueryList; events: unknown[] };
      const root = document.documentElement;
      return { live: matchMedia('(prefers-reduced-motion: reduce)').matches, retained: probe.query.matches,
        y: scrollY, motion: root.getAttribute('data-motion'), wheel: root.getAttribute('data-phase-wheel'),
        lenis: root.classList.contains('lenis-smooth'), events: probe.events };
    }).catch(error => ({ diagnosticError: String(error) }));
    await info.attach('live-reduced-wheel', {
      body: JSON.stringify(evidence, null, 2), contentType: 'application/json',
    }).catch(() => { /* Preserve the original assertion failure. */ });
    throw error;
  }
  await expect.poll(async () => (await checkpoint(page)).wheel).not.toBe('active');
  await frames(page);
  const stopped = (await checkpoint(page)).y;
  expect(stopped).toBeLessThan(700);
  await stableAt(page, stopped);
  const [reducedSamples] = await Promise.all([timeline(page, 30), page.mouse.wheel(0, 400)]);
  const wheel = await page.evaluate(() => Reflect.get(window, '__cinematicWheel') as Array<{
    trusted: boolean; prevented: boolean; delta: number;
  }>);
  expect(wheel.at(-1)).toEqual({ trusted: true, prevented: false, delta: 400 });
  expect(reducedSamples.some(s => s.active)).toBe(false);
  expect((await checkpoint(page)).y).toBeGreaterThan(stopped + 250);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'normal');
  await stableAt(page, (await checkpoint(page)).y);
});

test.describe('Native touch without a wheel owner', () => {
  test.use({ hasTouch: true, isMobile: true });

  test('a trusted touch drag moves the document without starting wheel interpolation', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await visit(page, 'vi', 'windows');
    await page.evaluate(() => {
      const data: Array<{ trusted: boolean; prevented: boolean; wheel: boolean }> = [];
      Reflect.set(window, '__cinematicTouches', data);
      window.addEventListener('touchmove', event => requestAnimationFrame(() => data.push({
        trusted: event.isTrusted, prevented: event.defaultPrevented,
        wheel: document.documentElement.dataset.phaseWheel === 'active',
      })), { passive: true, capture: true });
    });
    const cdp = await page.context().newCDPSession(page);
    const sample = timeline(page, 32);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 195, y: 690 }] });
    for (const y of [650, 610, 570, 530, 490, 450, 410, 370]) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 195, y }] });
      await frames(page, 1);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
    const moves = await page.evaluate(() => Reflect.get(window, '__cinematicTouches') as Array<{
      trusted: boolean; prevented: boolean; wheel: boolean;
    }>);
    expect(moves.length).toBeGreaterThanOrEqual(3);
    expect(moves.every(e => e.trusted && !e.prevented && !e.wheel)).toBe(true);
    expect((await sample).some(s => s.active)).toBe(false);
    await expect.poll(async () => (await checkpoint(page)).y).toBeGreaterThan(120);
  });
});

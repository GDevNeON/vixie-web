import { expect, test, type Page } from '@playwright/test';
import { en, vi } from '../src/i18n/phase';

const review = process.env.VIXIE_REVIEW === '1' && process.env.VIXIE_PUBLIC !== '1' &&
  process.env.VERCEL !== '1' && !Object.hasOwn(process.env, 'VERCEL_URL');
const copy = { en, vi };
type Language = keyof typeof copy;
type Heading = { selector: string; id: string; key: keyof typeof en; level: 1 | 2 };

const help: Heading[] = [
  { selector: 'main#main > .utility.help > h1', id: 'utility-title', key: 'phase.help', level: 1 },
  { selector: '#guides > h2', id: 'utility-guides', key: 'phase.guides', level: 2 },
  { selector: '#troubleshooting > h2', id: 'utility-troubleshooting', key: 'phase.trouble', level: 2 },
];
const reading: Heading[] = [
  { selector: 'main#main > .reading > h1', id: 'utility-title', key: 'phase.articleTitle', level: 1 },
  ...(['phase.articleDevice', 'phase.articleSpace', 'phase.articlePaths', 'phase.articleResult', 'phase.articleHelp'] as const)
    .map((key, i) => ({ selector: '#part-' + i + ' > h2#step-' + i, id: 'reading-step-' + i, key, level: 2 as const })),
];
const prefix = 'vixie:bold-';
const animated = (id: string) => prefix + id;
const fileRoute = (lang: Language, privateArticle = false) =>
  '/' + lang + '/docs/' + (privateArticle ? 'reading/' : '') + '?platform=windows';

async function mountProbe(page: Page) {
  await page.addInitScript(prefix => {
    const animate = Element.prototype.animate;
    const events: { effect: Animation; id: string; concurrent: number }[] = [];
    Reflect.set(window, '__cinematicUtility', events);
    Element.prototype.animate = function (frames, options) {
      const effect = animate.call(this, frames, options);
      // Observe the actual effect after production assigns its ID. Pause
      // only this family so each independent animation can be sampled.
      queueMicrotask(() => {
        if (!effect.id.startsWith(prefix)) return;
        const concurrent = document.getAnimations().filter(candidate =>
          candidate.id.startsWith(prefix) && (candidate.playState === 'running' || candidate.playState === 'paused')).length;
        events.push({ effect, id: effect.id, concurrent });
        if (effect.playState === 'idle') return;
        effect.pause();
        effect.currentTime = 0;
      });
      return effect;
    };
  }, prefix);
}

const starts = (page: Page) => page.evaluate(() =>
  (Reflect.get(window, '__cinematicUtility') as { id: string; concurrent: number }[])
    .map(({ id, concurrent }) => ({ id, concurrent })));
const startIds = async (page: Page) => (await starts(page)).map(event => event.id);
const active = (page: Page) => page.evaluate(prefix => document.getAnimations().filter(effect =>
  effect.id.startsWith(prefix) && (effect.playState === 'running' || effect.playState === 'paused')).length, prefix);
const twoFrames = (page: Page) => page.evaluate(() => new Promise<void>(resolve =>
  requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));

async function open(page: Page, url: string, motion: 'no-preference' | 'reduce' = 'no-preference') {
  await page.emulateMedia({ reducedMotion: motion, forcedColors: 'none' });
  await mountProbe(page);
  expect((await page.goto(url))?.status()).toBe(200);
  await expect(page.locator('html')).toHaveAttribute('data-shell-ready', '');
  await page.evaluate(async () => { await document.fonts.ready; });
}

async function geometry(page: Page, list: Heading[]) {
  return page.evaluate(list => list.map(item => {
    const element = document.querySelector(item.selector)!;
    const box = element.getBoundingClientRect();
    const transform = getComputedStyle(element).transform;
    // The paused heading can have an authored vertical translation. Recover
    // its layout top for the independent viewport order measurement.
    const moved = transform === 'none' ? 0 : new DOMMatrixReadOnly(transform).m42;
    const top = box.top - moved;
    return { id: item.id, top, eligible: top >= 0 && top < innerHeight - 48 &&
      box.right > 0 && box.left < innerWidth && box.height > 0 && box.width > 0 };
  }), list);
}

async function atRest(page: Page, lang: Language, list: Heading[]) {
  for (const heading of list) {
    await expect(page.getByRole('heading', { level: heading.level, name: copy[lang][heading.key], exact: true })).toHaveCount(1);
    await expect(page.locator(heading.selector)).toHaveCSS('opacity', '1');
    await expect(page.locator(heading.selector)).toHaveCSS('transform', 'none');
  }
}

async function finishHeading(page: Page, heading: Heading, lang: Language, order: string[]) {
  const id = animated(heading.id);
  await expect.poll(() => startIds(page), { message: 'Real headings must start once and in viewport order' })
    .toEqual([...order, id]);
  await expect.poll(() => active(page)).toBe(1);
  const name = copy[lang][heading.key];
  await expect(page.getByRole('heading', { level: heading.level, name, exact: true })).toHaveCount(1);
  const state = await page.locator(heading.selector).evaluate((el, id) => {
    const events = Reflect.get(window, '__cinematicUtility') as { effect: Animation; id: string }[];
    const animation = events.find(e => e.id === id)!.effect;
    const effect = animation.effect as KeyframeEffect;
    const time = effect.getTiming();
    const main = el.closest('main')!;
    const neighbors = [...main.querySelectorAll('p, a[href], summary, button')];
    const sample = (fraction: number) => {
      animation.currentTime = Number(time.duration) * fraction;
      const css = getComputedStyle(el);
      const matrix = css.transform === 'none' ? new DOMMatrixReadOnly() : new DOMMatrixReadOnly(css.transform);
      const range = document.createRange();
      range.selectNodeContents(el);
      return { scale: matrix.m11, opacity: Number(css.opacity), y: matrix.m42,
        width: range.getBoundingClientRect().width,
        text: el.textContent!.trim(),
        boxes: neighbors.map(neighbor => {
          const r = neighbor.getBoundingClientRect();
          return [r.x, r.y, r.width, r.height];
        }),
      };
    };
    const frames = [sample(0), sample(.5), sample(1)];
    sample(.5);
    return { frames, duration: Number(time.duration), delay: time.delay,
      target: effect.target === el && !effect.pseudoElement };
  }, id);
  expect(state.target).toBe(true);
  expect(state.delay).toBe(0);
  expect(state.duration).toBe(heading.level === 1 ? 520 : 480);
  const [first, middle, last] = state.frames;
  expect(first.scale).toBeCloseTo(heading.level === 1 ? .93 : .94, 3);
  expect(middle.scale).toBeGreaterThan(first.scale);
  expect(middle.scale).toBeLessThan(last.scale);
  expect(last.scale).toBeCloseTo(1, 3);
  expect(first.y).toBeGreaterThanOrEqual(0);
  expect(first.y).toBeLessThanOrEqual(heading.level === 1 ? 12 : 8);
  expect(last.y).toBe(0);
  expect(first.width).toBeGreaterThan(0);
  expect(last.width).toBeGreaterThan(first.width);
  expect(first.boxes.some(box => box[2] > 0 && box[3] > 0)).toBe(true);
  for (const frame of state.frames) {
    expect(frame.opacity).toBe(1);
    expect(frame.text).toBe(name);
    frame.boxes.forEach((box, j) => box.forEach((v, k) =>
      expect(Math.abs(v - first.boxes[j][k]), 'Adjacent paragraph, link or control must not travel').toBeLessThanOrEqual(1)));
  }
  // The sampled heading is still paused. Complete that real effect, allowing
  // production's finish callback to start the next candidate on its own.
  await page.evaluate(id => {
    const events = Reflect.get(window, '__cinematicUtility') as { effect: Animation; id: string }[];
    events.find(e => e.id === id)!.effect.finish();
  }, id);
  order.push(id);
  await expect(page.getByRole('heading', { level: heading.level, name, exact: true })).toHaveCount(1);
}

async function wheel(page: Page, delta: number) {
  const target = await page.evaluate(dy => {
    const root = document.scrollingElement!;
    return Math.min(root.scrollHeight - root.clientHeight, Math.max(0, root.scrollTop + dy));
  }, delta);
  await page.mouse.wheel(0, delta);
  await expect.poll(() => page.evaluate(async target => {
    let error = 0;
    for (let i = 0; i < 3; i++) {
      if (i) await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      if (document.documentElement.dataset.phaseWheel === 'active') return Infinity;
      error = Math.max(error, Math.abs(document.scrollingElement!.scrollTop - target));
    }
    return error;
  }, target), { message: 'Real wheel reaches its measured position and settles' }).toBeLessThanOrEqual(1);
}

async function advanceTo(page: Page, heading: Heading) {
  const view = page.viewportSize()!;
  // Use the same passive browser entry path as a visitor, not scrollIntoView,
  // a synthetic IntersectionObserver, or an injected target anchor.
  await page.mouse.move(view.width / 2, view.height / 2);
  const threshold = view.height - 55;
  for (let step = 0; step < 64; step++) {
    const [{ top, eligible }] = await geometry(page, [heading]);
    if (eligible && top <= view.height - 50) return;
    await wheel(page, Math.min(48, Math.max(3, Math.ceil(top - threshold))));
  }
  throw new Error('Wheel never crossed heading ' + heading.selector);
}

async function checkSequence(page: Page, list: Heading[], lang: Language, requireLater: boolean) {
  const first = (await geometry(page, list)).filter(item => item.eligible).sort((a, b) => a.top - b.top);
  expect(first[0]?.id).toBe('utility-title');
  expect(first.length, 'Fixture must exercise H1 and one or more co-visible semantic H2s').toBeGreaterThan(1);
  const order: string[] = [];
  for (const item of first) await finishHeading(page, list.find(h => h.id === item.id)!, lang, order);
  const later = list.filter(h => !first.some(item => item.id === h.id));
  if (requireLater) expect(later.length, 'Private reading must exercise later real viewport entries').toBeGreaterThan(0);
  for (const heading of later) {
    expect(await startIds(page)).not.toContain(animated(heading.id));
    const before = await page.evaluate(() => scrollY);
    await advanceTo(page, heading);
    expect(await page.evaluate(() => scrollY), 'Later heading exposed by physical wheel').toBeGreaterThan(before);
    await finishHeading(page, heading, lang, order);
  }
  await twoFrames(page);
  await expect.poll(() => active(page)).toBe(0);
  expect(await startIds(page)).toEqual(list.map(h => animated(h.id)));
  expect((await starts(page)).every(e => e.concurrent === 1)).toBe(true);
  await atRest(page, lang, list);
}

test('cinematic Help: co-visible real titles play once, in order, at constrained widths', async ({ page }, info) => {
  const lang = info.project.name === 'chromium-phone' ? 'vi' : 'en';
  await page.setViewportSize({ width: lang === 'vi' ? 320 : 390, height: lang === 'vi' ? 667 : 780 });
  await open(page, fileRoute(lang));
  await checkSequence(page, help, lang, false);
});

if (review) {
  test('cinematic private Reading: initial and later real section titles share one serial queue', async ({ page }, info) => {
    test.setTimeout(60_000);
    const lang = info.project.name === 'chromium-phone' ? 'vi' : 'en';
    await page.setViewportSize({ width: 390, height: 767 });
    await open(page, fileRoute(lang, true));
    await checkSequence(page, reading, lang, true);
  });
} else {
  test('safe build: the private Reading URL is a real localized 404, not a hidden article', async ({ page }) => {
    await mountProbe(page);
    const response = await page.goto(fileRoute('vi', true));
    expect(response?.status()).toBe(404);
    expect(response?.request().redirectedFrom()).toBeNull();
    await expect(page.locator('main .reading, #reading-back, #part-0 > h2')).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1, name: vi['phase.notFound'], exact: true })).toBeVisible();
    await expect(page.locator('main a[href^="/vi/docs/"]')).toBeVisible();
    expect((await startIds(page)).some(id => id.startsWith(animated('reading-')))).toBe(false);
  });
}

for (const input of ['Escape', 'live reduced motion'] as const) {
  test('cinematic Help: ' + input + ' drops the active and queued titles without replay', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 780 });
    await open(page, fileRoute('en'));
    const initial = (await geometry(page, help)).filter(item => item.eligible).sort((a, b) => a.top - b.top);
    expect(initial.length).toBeGreaterThan(1);
    await expect.poll(() => startIds(page)).toEqual([animated('utility-title')]);
    await expect.poll(() => active(page)).toBe(1);
    // Interrupt an actual in-flight midpoint; do not use a fake key event.
    await page.evaluate(() => {
      const [first] = Reflect.get(window, '__cinematicUtility') as { effect: Animation }[];
      first.effect.currentTime = 260;
    });
    if (input === 'Escape') await page.keyboard.press('Escape');
    else {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce');
    }
    await expect.poll(() => active(page)).toBe(0);
    await twoFrames(page);
    expect(await startIds(page)).toEqual([animated('utility-title')]);
    await atRest(page, 'en', help);

    if (input !== 'Escape') {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await expect(page.locator('html')).toHaveAttribute('data-motion', 'normal');
    }
    // Leave and re-enter the original group's viewport with two real inputs.
    const y = initial.at(-1)!.top;
    const distance = Math.ceil(y) + 100;
    await page.mouse.move(190, 370);
    await wheel(page, distance);
    await wheel(page, -distance);
    await twoFrames(page);
    const initialIds = initial.map(item => animated(item.id));
    expect((await startIds(page)).filter(id => initialIds.includes(id))).toEqual([animated('utility-title')]);
    if (input !== 'Escape') expect(await startIds(page)).toEqual([animated('utility-title')]);
  });
}

test('cinematic Help: reduced on arrival keeps all semantic titles still after preference restoration', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 667 });
  await open(page, fileRoute('vi'), 'reduce');
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce');
  await atRest(page, 'vi', help);
  await page.mouse.move(160, 330);
  await wheel(page, 112);
  expect(await starts(page)).toEqual([]);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'normal');
  await wheel(page, -112);
  await twoFrames(page);
  expect(await starts(page)).toEqual([]);
  await atRest(page, 'vi', help);
});

import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test';
import { en, vi } from '../src/i18n/phase';
import { languages } from '../src/i18n/ui';

const copy = { en, vi };
type Locale = keyof typeof copy;
const review = process.env.VIXIE_REVIEW === '1' && process.env.VIXIE_PUBLIC !== '1' &&
  process.env.VERCEL !== '1' && !Object.hasOwn(process.env, 'VERCEL_URL');
const reading = '/docs/reading/';
const hash = '#paragraph-2-0';
const mast = 'header.site-nav--persistent';
const dock = '.action-bar.docked';
const modal = '#sheet:modal';
const back = '#reading-back';

async function settled(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  });
}

async function open(page: Page, path: string) {
  const response = await page.goto(path);
  expect(response?.status(), path).toBe(200);
  await settled(page);
}

async function enlarged(page: Page) {
  await page.addInitScript(() => {
    const apply = () => { document.documentElement.style.fontSize = '200%'; };
    if (document.documentElement) apply();
    else {
      const observer = new MutationObserver(() => {
        if (document.documentElement) {
          observer.disconnect();
          apply();
        }
      });
      observer.observe(document, { childList: true });
    }
  });
}

async function focusPaint(locator: Locator, forced: boolean) {
  await expect(locator).toBeFocused();
  await expect.poll(() => locator.evaluate((el, forced) => {
    const css = getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    const halo = parseFloat(css.outlineWidth) + parseFloat(css.outlineOffset);
    let systemColor = true;
    if (forced) {
      const probe = document.createElement('span');
      probe.hidden = true;
      probe.style.cssText = 'color:Highlight;forced-color-adjust:none';
      document.body.append(probe);
      systemColor = getComputedStyle(probe).color === css.outlineColor;
      probe.remove();
    }
    return el.matches(':focus-visible') && css.outlineStyle === 'solid' && parseFloat(css.outlineWidth) >= 2 &&
      halo >= 6 && systemColor &&
      rect.top >= halo - 1 && rect.left >= halo - 1 &&
      rect.right <= innerWidth - halo + 1 && rect.bottom <= innerHeight - halo + 1;
  }, forced)).toBe(true);
}

function wideProfile(info: TestInfo): { viewport: { width: number; height: number }; lang: Locale } {
  if (info.project.name === 'chromium-phone') return { viewport: { width: 761, height: 844 }, lang: 'vi' };
  if (info.project.name === 'chromium-tablet') return { viewport: { width: 820, height: 1024 }, lang: 'vi' };
  return { viewport: { width: 1440, height: 900 }, lang: 'en' };
}

for (const forced of [false, true]) {
  test('Owner mast: one resting header, sticky keyboard focus and pointer hold' + (forced ? ' (forced colors)' : ''), async ({ page }, info) => {
    const { viewport, lang } = wideProfile(info);
    const other = lang === 'en' ? 'vi' : 'en';
    await page.setViewportSize(viewport);
    await page.emulateMedia({ forcedColors: forced ? 'active' : 'none', reducedMotion: 'reduce' });
    await open(page, '/' + lang + '/?platform=windows');
    const header = page.locator(mast);
    const logo = header.locator('a.logo');
    const menu = header.locator('#mast-menu');
    const language = header.locator('#mast-language');
    await expect(header).toHaveCount(1);
    await expect(page.getByRole('banner')).toHaveCount(1);
    await expect(header).toHaveCSS('position', 'sticky');
    await expect(logo).toHaveAccessibleName('VixieAI · ' + copy[lang]['phase.home']);
    await expect(logo).toHaveAttribute('href', '/' + lang + '/?platform=windows');
    await expect(menu).toBeVisible();
    await expect(language).toHaveAccessibleName(languages[other]);
    await expect(language).toHaveAttribute('href', '/' + other + '/?platform=windows');
    await expect(page.locator(':is(.mast,.action-bar) [data-language]:visible')).toHaveCount(1);
    await expect(page.locator(':is(.mast,.action-bar) [data-menu]:visible')).toHaveCount(1);

    const initial = (await header.boundingBox())!;
    expect(initial.y).toBeGreaterThanOrEqual(-1);
    const mark = await logo.locator('svg').evaluate(el => ({
      viewBox: el.getAttribute('viewBox'), paths: Array.from(el.querySelectorAll('path'), p => p.getAttribute('d')),
    }));
    expect(mark.paths.length).toBeGreaterThan(0);
    const original = await header.elementHandle();
    await page.mouse.move(viewport.width / 2, viewport.height / 2);
    await page.mouse.wheel(0, 1400);
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(viewport.height / 2);
    await settled(page);
    const scrolled = (await header.boundingBox())!;
    expect(Math.abs(scrolled.y - initial.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(scrolled.height - initial.height)).toBeLessThanOrEqual(1);
    expect(await original!.evaluate(el => el === document.querySelector('header.site-nav--persistent'))).toBe(true);
    await original!.dispose();
    await expect(page.locator(dock)).toHaveCount(0);
    await expect.poll(async () => Math.abs(await page.evaluate(() =>
      parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--persistent-mast-height'))) - scrolled.height))
      .toBeLessThanOrEqual(2);

    await page.keyboard.press('Tab');
    await expect(page.locator('.skip')).toBeFocused();
    await page.keyboard.press('Tab');
    await focusPaint(logo, forced);
    // Pointer hold removes only the keyboard halo; the graphic and link stay.
    // Chromium can retain :focus-visible on an already focused link, so
    // assert the painted state instead of treating that selector as modality.
    const pointerPaint = (held: boolean) => logo.evaluate((el, held) => {
      const css = getComputedStyle(el);
      return el.matches(':active') === held &&
        (css.outlineStyle === 'none' || parseFloat(css.outlineWidth) === 0) && css.boxShadow === 'none';
    }, held);
    const { x, y, width, height } = (await logo.boundingBox())!;
    await page.mouse.move(x + width / 2, y + height / 2);
    await page.mouse.down();
    try {
      await expect.poll(() => pointerPaint(true)).toBe(true);
      expect(await logo.locator('svg').evaluate(el => ({
        viewBox: el.getAttribute('viewBox'), paths: Array.from(el.querySelectorAll('path'), p => p.getAttribute('d')),
      }))).toEqual(mark);
    } finally {
      await page.mouse.move(viewport.width - 2, viewport.height - 2);
      await page.mouse.up();
    }
    await expect(page).toHaveURL('/' + lang + '/?platform=windows');
    await expect.poll(() => pointerPaint(false)).toBe(true);
    await page.keyboard.press('Shift+Tab');
    await expect(page.locator('.skip')).toBeFocused();
    await page.keyboard.press('Tab');
    await focusPaint(logo, forced);
  });
}

test('Owner mast: a deep keyboard destination lands below the measured persistent header', async ({ page }, info) => {
  const { viewport, lang } = wideProfile(info);
  await page.setViewportSize(viewport);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, '/' + lang + '/?platform=windows');
  const header = page.locator(mast);
  await header.locator('#mast-menu').press('Enter');
  const target = page.locator('#device_comparison');
  await page.locator(modal + ' a[href="#device_comparison"]').press('Enter');
  await expect(page).toHaveURL(/platform=windows#device_comparison$/);
  await expect(page.locator(modal)).toHaveCount(0);
  await expect(target).toBeFocused();
  await expect.poll(() => target.evaluate(el => {
    const nav = document.querySelector('header.site-nav--persistent')!.getBoundingClientRect();
    const gap = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--space-5'));
    return Math.abs(el.getBoundingClientRect().top - nav.bottom - gap);
  })).toBeLessThanOrEqual(2);
  await expect(target.getByRole('heading', { level: 2 })).toBeInViewport();
});

async function endAndClear(page: Page, lang: Locale, path: string) {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await enlarged(page);
  await open(page, path);
  await expect(page.locator('html')).toHaveCSS('font-size', '32px');
  await expect(page.locator(dock)).toHaveCount(0);
  const oldMax = await page.evaluate(() => {
    const root = document.scrollingElement!;
    return { at: root.scrollTop, end: root.scrollHeight - root.clientHeight };
  });
  expect(oldMax.at).toBe(0);
  await page.keyboard.press('End');
  await expect(page.locator(dock)).toBeVisible();
  await expect(page.locator('#footer-language')).toHaveAccessibleName(languages[lang === 'vi' ? 'en' : 'vi']);
  await expect.poll(() => page.evaluate(oldEnd => {
    const root = document.scrollingElement!;
    const bottom = root.scrollHeight - root.clientHeight;
    const bar = document.querySelector('.action-bar.docked')!.getBoundingClientRect();
    const mark = document.querySelector('#site_footer .signature svg')!.getBoundingClientRect();
    const language = document.querySelector('#footer-language')!.getBoundingClientRect();
    return {
      trueEnd: bottom > oldEnd && Math.abs(bottom - root.scrollTop) <= 2,
      mark: mark.width > 0 && mark.height > 0 && mark.top >= -1 && mark.bottom <= bar.top + 1,
      focusRoom: language.top >= 5 && language.bottom + 6 <= bar.top + 1,
      noHorizontalOverflow: root.scrollWidth <= innerWidth + 1,
    };
  }, oldMax.end)).toEqual({ trueEnd: true, mark: true, focusRoom: true, noHorizontalOverflow: true });
}

test('Owner 200% End reaches the real footer and clears the compact dock', async ({ page }, info) => {
  const lang: Locale = info.project.name === 'chromium-tablet' ? 'vi' : 'en';
  await endAndClear(page, lang, '/' + lang + '/?platform=windows');
});

test('Owner 200% End clears the reading footer or the actual safe Help footer', async ({ page }) => {
  await endAndClear(page, 'vi', '/vi' + (review ? reading : '/docs/') + '?platform=windows');
  if (review) await expect(page.locator(back)).toBeVisible();
  else await expect(page.locator(back)).toHaveCount(0);
});

async function readingEntry(page: Page, lang: Locale, fragment = '') {
  await open(page, '/' + lang + reading + '?platform=windows' + fragment);
  await expect(page.locator('main h1')).toHaveText(copy[lang]['phase.articleTitle']);
  await expect(page.locator(back)).toHaveCount(1);
  expect(await page.locator(back).evaluate(el => {
    const last = document.querySelector('#paragraph-4-1')!;
    const footer = document.querySelector('#site_footer')!;
    return !!(last.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) &&
      !!(el.compareDocumentPosition(footer) & Node.DOCUMENT_POSITION_FOLLOWING);
  })).toBe(true);
}

async function toVietnameseReading(page: Page) {
  const trigger = page.locator('#actions-menu');
  await trigger.press('Enter');
  await expect(page.locator(modal + ' #sheet-close')).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  const language = page.locator('#sheet-language');
  await expect(language).toBeFocused();
  await expect(language).toHaveAccessibleName(languages.vi);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(url => url.pathname === '/vi' + reading &&
    url.hash === hash && url.searchParams.get('platform') === 'windows' && !url.searchParams.has('resume'));
  await expect(page.locator('html')).toHaveAttribute('lang', 'vi');
  await expect(page.locator(modal + ' #sheet-language')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator(modal)).toHaveCount(0);
}

if (review) {
  test('Owner N20: article Back returns through genuine translated history, then Forward restores the entry', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await readingEntry(page, 'en', hash);
    const english = page.url();
    await expect(page.locator(back)).toHaveAccessibleName(en['phase.articleBackToHelp']);
    await toVietnameseReading(page);
    const vietnamese = page.url();
    await expect(page.locator(back)).toHaveAccessibleName(vi['phase.articleBack']);
    await expect(page.locator(back)).toHaveAttribute('href', '/vi/docs/?platform=windows');
    await page.locator(back).press('Enter');
    await expect(page).toHaveURL(english);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('html')).toHaveAttribute('data-os', 'windows');
    if (await page.locator(modal).count()) await page.keyboard.press('Escape');
    await expect(page.locator(back)).toHaveAccessibleName(en['phase.articleBackToHelp']);
    await page.goForward();
    await expect(page).toHaveURL(vietnamese);
    await expect(page.locator(back)).toHaveAccessibleName(vi['phase.articleBack']);
  });

  test('Owner N20: browser Back with Forward-only history leaves a real Help action, not an inert Back', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await readingEntry(page, 'en', hash);
    const english = page.url();
    await toVietnameseReading(page);
    await page.goBack();
    await expect(page).toHaveURL(english);
    expect(await page.evaluate(() => {
      const navigation = Reflect.get(window, 'navigation') as { canGoBack: boolean; canGoForward: boolean };
      return [navigation.canGoBack, navigation.canGoForward];
    })).toEqual([false, true]);
    if (await page.locator(modal).count()) await page.keyboard.press('Escape');
    await expect(page.locator(back)).toHaveAccessibleName(en['phase.articleBackToHelp']);
    await page.locator(back).press('Enter');
    await expect(page).toHaveURL('/en/docs/?platform=windows');
    await expect(page.locator('main h1')).toHaveText(en['phase.help']);
  });

  test('Owner N20: a fresh private article gives the localized Help destination', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await readingEntry(page, 'vi');
    const link = page.locator(back);
    await expect(link).toHaveAccessibleName(vi['phase.articleBackToHelp']);
    await expect(link).toHaveAttribute('href', '/vi/docs/?platform=windows');
    await link.press('Enter');
    await expect(page).toHaveURL('/vi/docs/?platform=windows');
    await expect(page.locator('main h1')).toHaveText(vi['phase.help']);
  });
} else {
  test('Owner N20: the safe build withholds private articles and retains public localized Help', async ({ page }) => {
    for (const lang of ['en', 'vi'] as const) {
      expect((await page.goto('/' + lang + reading))?.status()).toBe(404);
      await expect(page.locator(back)).toHaveCount(0);
      await open(page, '/' + lang + '/docs/?platform=windows');
      await expect(page.locator('main h1')).toHaveText(copy[lang]['phase.help']);
      await expect(page.locator('a[href*="/docs/reading/"]')).toHaveCount(0);
    }
  });
}

test.describe('Owner N20 without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('native links remain available without depending on browser history', async ({ page }) => {
    const lang = 'vi';
    const t = copy[lang];
    if (review) {
      await page.goto('/' + lang + '/?platform=windows');
      expect((await page.goto('/' + lang + reading + '?platform=windows'))?.status()).toBe(200);
      const link = page.locator(back);
      await expect(link).toHaveAccessibleName(t['phase.articleBackToHelp']);
      await expect(link).toHaveAttribute('href', '/' + lang + '/docs/');
      await link.press('Enter');
      await expect(page).toHaveURL('/' + lang + '/docs/');
    } else {
      expect((await page.goto('/' + lang + reading))?.status()).toBe(404);
      await expect(page.locator(back)).toHaveCount(0);
      const link = page.locator('main a[href="/vi/docs/"]').first();
      await expect(link).toBeVisible();
      await link.press('Enter');
      await expect(page).toHaveURL('/' + lang + '/docs/');
    }
    await expect(page.locator('main h1')).toHaveText(t['phase.help']);
  });
});

const ownerMotionIds = ['vixie:owner-hero-registration', 'vixie:owner-hero-overprint', 'vixie:owner-hero-lead'];

async function holdOwnerMotion(page: Page, ids = ownerMotionIds) {
  await page.addInitScript(ids => {
    const realAnimate = Element.prototype.animate;
    const effects: Animation[] = [];
    Reflect.set(window, '__ownerMotion', effects);
    Element.prototype.animate = function (frames, options) {
      const animation = realAnimate.call(this, frames, options);
      // Capture the real app-owned effect after it receives its ID.
      queueMicrotask(() => {
        if (ids.includes(animation.id)) {
          animation.pause();
          effects.push(animation);
        }
      });
      return animation;
    };
  }, ids);
}

test('Owner Home: visible normal seams move in place, settle on live reduce and do not replay', async ({ page }, info) => {
  const lang: Locale = info.project.name === 'chromium-desktop' ? 'en' : 'vi';
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await holdOwnerMotion(page);
  await open(page, '/' + lang + '/?platform=android');
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'normal');
  await expect.poll(() => page.evaluate(() => (Reflect.get(window, '__ownerMotion') as Animation[]).map(a => a.id).sort()))
    .toEqual([...ownerMotionIds].sort());
  const measurements = await page.evaluate(async () => {
    const effects = Reflect.get(window, '__ownerMotion') as Animation[];
    const next = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    const states: Array<Array<{ id: string; target: string; pseudo: string; transform: string; x: number; y: number; width: number; height: number; paintPx: number }>> = [];
    for (const progress of [.08, .5, .86]) {
      for (const animation of effects) {
        const timing = animation.effect!.getTiming();
        animation.currentTime = (timing.delay ?? 0) + Number(timing.duration) * progress;
      }
      await next();
      states.push(effects.map(animation => {
        const effect = animation.effect as KeyframeEffect;
        const target = effect.target!;
        const pseudo = effect.pseudoElement!;
        const rect = target.getBoundingClientRect();
        const style = getComputedStyle(target, pseudo);
        const transform = style.transform === 'none' ? new DOMMatrixReadOnly() : new DOMMatrixReadOnly(style.transform);
        return { id: animation.id, target: target.tagName, pseudo, transform: style.transform,
          x: rect.x, y: rect.y, width: rect.width, height: rect.height,
          paintPx: parseFloat(style.height) * Math.hypot(transform.m21, transform.m22),
        };
      }));
    }
    return states;
  });
  for (const [i, first] of measurements[0].entries()) {
    expect(first.id).toMatch(/^vixie:owner-hero-/);
    expect(first.target).toBe(first.id.endsWith('-lead') ? 'P' : 'FIGURE');
    expect(first.pseudo).toBe(first.id.endsWith('overprint') ? '::after' : '::before');
    expect(first.width).toBeGreaterThan(0);
    expect(first.height).toBeGreaterThan(0);
    expect(measurements[1][i].transform).not.toBe(first.transform);
    expect(measurements[2][i].transform).not.toBe(first.transform);
    for (const later of [measurements[1][i], measurements[2][i]]) {
      for (const dimension of ['x', 'y', 'width', 'height'] as const) {
        expect(Math.abs(first[dimension] - later[dimension])).toBeLessThanOrEqual(1);
      }
    }
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce');
  await expect.poll(() => page.evaluate(ids => document.getAnimations().filter(a => ids.includes(a.id)).length, ownerMotionIds)).toBe(0);
  await expect(page.locator('#wallpaper_intro h1')).toHaveAccessibleName(copy[lang]['phase.androidTitle']);
  await expect(page.locator('#wallpaper_intro input[name=intro][value=android]')).toBeChecked();
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
  const restingTransforms = await page.evaluate(() => {
    const effects = Reflect.get(window, '__ownerMotion') as Animation[];
    return effects.map(animation => {
      const effect = animation.effect as KeyframeEffect;
      return getComputedStyle(effect.target!, effect.pseudoElement!).transform;
    });
  });
  const normalPlate = measurements[1].find(cell => cell.id === 'vixie:owner-hero-registration')!;
  const restPlate = await page.locator('#wallpaper_intro figure.opening').evaluate(el => {
    const style = getComputedStyle(el, '::before');
    const transform = style.transform === 'none' ? new DOMMatrixReadOnly() : new DOMMatrixReadOnly(style.transform);
    return parseFloat(style.height) * Math.hypot(transform.m21, transform.m22);
  });
  expect(normalPlate.paintPx).toBeGreaterThanOrEqual(6);
  expect(normalPlate.paintPx - restPlate).toBeGreaterThanOrEqual(4);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'normal');
  await settled(page);
  expect(await page.evaluate(ids => {
    const effects = Reflect.get(window, '__ownerMotion') as Animation[];
    return {
      active: document.getAnimations().filter(a => ids.includes(a.id)).length,
      starts: effects.length,
      rest: effects.map(animation => {
        const effect = animation.effect as KeyframeEffect;
        return getComputedStyle(effect.target!, effect.pseudoElement!).transform;
      }),
    };
  }, ownerMotionIds)).toEqual({ active: 0, starts: ownerMotionIds.length, rest: restingTransforms });
});

test('Owner Home: cold OS reduce has no new travel and real native scrolling', async ({ page }, info) => {
  const lang: Locale = info.project.name === 'chromium-desktop' ? 'en' : 'vi';
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await holdOwnerMotion(page);
  await open(page, '/' + lang + '/?platform=windows');
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce');
  await expect(page.locator('#wallpaper_intro h1')).toHaveAccessibleName(copy[lang]['phase.windowsTitle']);
  await page.keyboard.press('PageDown');
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(200);
  expect(await page.evaluate(() => (Reflect.get(window, '__ownerMotion') as Animation[]).length)).toBe(0);
  await expect(page.locator('#wallpaper_intro input[name=intro][value=windows]')).toBeChecked();
});

const responseId = 'vixie:owner-response-register';
const responsePlate = '#companion_response > .moments';
const firstResponse = responsePlate + ' > article[data-order="0"]';

async function enterResponse(page: Page) {
  const article = page.locator(firstResponse);
  for (let i = 0; i < 24; i++) {
    const sample = await article.evaluate(el => ({ top: el.getBoundingClientRect().top, height: innerHeight, y: scrollY }));
    if (sample.top < sample.height - 48) {
      expect(sample.top, 'reader crosses the threshold rather than jumping past it').toBeGreaterThan(0);
      return;
    }
    await page.mouse.wheel(0, Math.min(160, Math.ceil(sample.top - sample.height + 64)));
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(sample.y);
    await settled(page);
  }
  throw new Error('Native scrolling did not reach the first response article');
}

async function responsePaint(page: Page, time?: number) {
  return page.locator(responsePlate).evaluate(async (plate, time) => {
    const effects = Reflect.get(window, '__ownerMotion') as Animation[];
    if (time !== undefined) {
      const effect = effects[0];
      if (effect?.effect?.getTiming().duration !== 820 ||
          (effect.effect as KeyframeEffect).target !== plate || (effect.effect as KeyframeEffect).pseudoElement !== '::after') {
        throw new Error('No exact response registration effect on the chapter plate');
      }
      effect.currentTime = time;
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    }
    const css = getComputedStyle(plate, '::after');
    const matrix = css.transform === 'none' ? new DOMMatrixReadOnly() : new DOMMatrixReadOnly(css.transform);
    const rects = Array.from(document.querySelectorAll(
      '#companion_response > h2, #companion_response > .moments, #companion_response .moment, #companion_response .moment > .caption',
    )).map(el => {
      const r = el.getBoundingClientRect();
      return [r.x + scrollX, r.y + scrollY, r.width, r.height];
    });
    return { paint: parseFloat(css.height) * Math.hypot(matrix.m21, matrix.m22), rects };
  }, time);
}

test('Owner Home: native response chapter paints once, keeps geometry, and rests on reduce or input', async ({ page }, info) => {
  const lang: Locale = info.project.name === 'chromium-desktop' ? 'en' : 'vi';
  const starts = () => page.evaluate(() => (Reflect.get(window, '__ownerMotion') as Animation[]).map(a => a.id));
  const active = () => page.evaluate(id => document.getAnimations().some(a => a.id === id), responseId);
  await holdOwnerMotion(page, [responseId]);
  for (const phase of ['normal', 'cancel', 'live-reduce', 'reduced'] as const) await test.step(phase, async () => {
    const os = phase === 'cancel' || phase === 'reduced' ? 'windows' : 'android';
    await page.emulateMedia({ reducedMotion: phase === 'reduced' ? 'reduce' : 'no-preference' });
    await open(page, '/' + lang + '/?platform=' + os);
    await expect(page.locator('html')).toHaveAttribute('data-motion', phase === 'reduced' ? 'reduce' : 'normal');
    const ready = await page.locator(firstResponse).evaluate(el => el.getBoundingClientRect().top >= innerHeight - 48);
    expect(ready, 'the unopened chapter starts below its trigger').toBe(true);
    expect(await starts()).toEqual([]);
    await enterResponse(page);
    if (phase === 'reduced') {
      expect(await starts()).toEqual([]);
      expect(await active()).toBe(false);
      expect((await responsePaint(page)).paint).toBeLessThanOrEqual(2);
      return;
    }
    await expect.poll(starts).toEqual([responseId]);
    const before = await responsePaint(page, 0);
    const mid = await responsePaint(page, 330);
    expect(mid.paint, 'actual neutral plate mid-paint').toBeGreaterThanOrEqual(10);
    expect(mid.paint - before.paint).toBeGreaterThanOrEqual(8);
    if (phase === 'cancel') {
      await page.keyboard.press('Escape');
    } else if (phase === 'live-reduce') {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce');
    } else {
      await page.evaluate(() => (Reflect.get(window, '__ownerMotion') as Animation[])[0].finish());
    }
    await expect.poll(active).toBe(false);
    await settled(page);
    const rest = await responsePaint(page);
    expect(rest.paint).toBeLessThanOrEqual(2);
    expect(mid.paint - rest.paint).toBeGreaterThanOrEqual(8);
    expect(before.rects.length).toBeGreaterThanOrEqual(6);
    for (const state of [mid, rest]) {
      expect(state.rects).toHaveLength(before.rects.length);
      state.rects.forEach((r, i) => r.forEach((value, j) => {
        expect(Math.abs(value - before.rects[i][j]), 'protected chapter geometry').toBeLessThanOrEqual(1);
      }));
    }
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.keyboard.press('Home');
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
    await enterResponse(page);
    expect(await starts()).toEqual([responseId]);
    expect(await active()).toBe(false);
  });
});

test('Owner Home: keyboard dock language has a live 2px cue without moving the link', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await open(page, '/en/?platform=android');
  await page.keyboard.press('End');
  const actions = page.locator(dock);
  await expect(actions).toBeVisible();
  await actions.locator(':scope > a[data-download]').focus();
  await page.keyboard.press('Tab');
  const control = actions.locator('#actions-language');
  const glyph = control.locator('.glyph');
  await expect(control).toBeFocused();
  await expect(control).toHaveAccessibleName(languages.vi);
  await expect(control).toHaveAttribute('href', '/vi/?platform=android');
  await expect(glyph).toBeVisible();
  const position = await control.boundingBox();
  const shift = () => glyph.evaluate(el => {
    const transform = getComputedStyle(el).transform;
    return transform === 'none' ? 0 : new DOMMatrixReadOnly(transform).m41;
  });
  await expect.poll(shift).toBeCloseTo(2, 1);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce');
  await expect.poll(shift).toBe(0);
  await expect(control).toBeFocused();
  expect(await control.boundingBox()).toEqual(position);
});

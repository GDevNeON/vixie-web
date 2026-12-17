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

for (const profile of [
  { width: 390, height: 844, lang: 'en', os: 'windows', delta: 320 },
  { width: 320, height: 568, lang: 'vi', os: 'android', delta: 260 },
] as const) {
  test('Owner native End interrupts a live wheel and reaches the full footer at ' + profile.width, async ({ page }, info) => {
    const { width, height, lang, os, delta } = profile;
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await open(page, '/' + lang + '/?platform=' + os);
    const root = page.locator('html');
    await expect(root).toHaveAttribute('data-motion', 'normal');
    await expect(root).toHaveAttribute('data-os', os);
    const start = await page.evaluate(() => {
      const read = () => {
        const scroller = document.scrollingElement!;
        return { y: scroller.scrollTop, max: scroller.scrollHeight - scroller.clientHeight,
          wheel: document.documentElement.dataset.phaseWheel ?? '',
          docked: !!document.querySelector('#wallpaper_intro .action-bar.docked') };
      };
      const keys: Array<{ event: KeyboardEvent; at: ReturnType<typeof read> }> = [];
      const ends: Array<ReturnType<typeof read> & { trusted: boolean }> = [];
      Reflect.set(window, '__ownerWheelEnd', { keys, ends, read });
      window.addEventListener('keydown', event => {
        if (event.key === 'End' || event.key === 'Home') keys.push({ event, at: read() });
      }, { capture: true, passive: true });
      document.addEventListener('scrollend', event => {
        if (event.target === document && ends.length < 24) ends.push({ ...read(), trusted: event.isTrusted });
      }, { passive: true });
      return read();
    });
    expect(start).toMatchObject({ y: 0, wheel: '', docked: false });
    try {
      await page.mouse.wheel(0, delta);
      await expect.poll(() => page.evaluate(() => scrollY > 0 &&
        document.documentElement.dataset.phaseWheel === 'active' &&
        !document.querySelector('#wallpaper_intro .action-bar.docked'))).toBe(true);
      await page.keyboard.press('End');

      await expect.poll(() => page.evaluate(originalMax => {
        const scroller = document.scrollingElement!;
        const bar = document.querySelector('#wallpaper_intro .action-bar.docked');
        const dockRect = bar?.getBoundingClientRect();
        const footer = document.querySelector('#site_footer')?.getBoundingClientRect();
        const mark = document.querySelector('#site_footer .signature svg.wordmark')?.getBoundingClientRect();
        const link = document.querySelector('#footer-language')?.getBoundingClientRect();
        const max = scroller.scrollHeight - scroller.clientHeight;
        const inset = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--dock'));
        const targets = bar?.querySelectorAll(':scope > :is(a[data-download], #actions-language, #actions-menu)');
        return {
          trueEnd: max > originalMax && Math.abs(max - originalMax - inset) <= 2 && Math.abs(max - scroller.scrollTop) <= 1,
          completeFooter: !!(dockRect && footer && footer.bottom <= dockRect.top + 1),
          fullWordmark: !!(dockRect && mark && mark.width > 0 && mark.height > 0 && mark.top >= -1 && mark.bottom <= dockRect.top + 1),
          languageHalo: !!(dockRect && link && link.width > 0 && link.height > 0 && link.left >= 5 &&
            link.right + 6 <= innerWidth + 1 && link.top >= 5 && link.bottom + 6 <= dockRect.top + 1),
          targets48: targets?.length === 3 && Array.from(targets).every(control => {
            const rect = control.getBoundingClientRect();
            return rect.width >= 47.99 && rect.height >= 47.99;
          }),
          stopped: document.documentElement.dataset.phaseWheel !== 'active',
          noOverflow: scroller.scrollWidth <= innerWidth + 1,
        };
      }, start.max)).toEqual({
        trueEnd: true, completeFooter: true, fullWordmark: true, languageHalo: true, targets48: true, stopped: true, noOverflow: true,
      });
      await expect(page.locator('#footer-language')).toHaveAccessibleName(languages[lang === 'en' ? 'vi' : 'en']);
      const receipts = () => page.evaluate(() => {
        const probe = Reflect.get(window, '__ownerWheelEnd') as {
          keys: Array<{ event: KeyboardEvent; at: { y: number; max: number; wheel: string; docked: boolean } }>;
        };
        return probe.keys.map(({ event, at }) =>
          ({ key: event.key, trusted: event.isTrusted, prevented: event.defaultPrevented, ...at }));
      });
      const keys = await receipts();
      expect(keys).toHaveLength(1);
      expect(keys[0]).toMatchObject({ key: 'End', trusted: true, prevented: false, max: start.max, wheel: 'active', docked: false });
      expect(keys[0].y).toBeGreaterThan(0);
      expect(keys[0].y).toBeLessThan(delta);

      await page.keyboard.press('Home');
      await expect.poll(() => page.evaluate(originalMax => new Promise<boolean>(resolve => {
        let frames = 0;
        const sample = () => {
          const html = document.documentElement, scroller = document.scrollingElement!;
          const inset = parseFloat(getComputedStyle(html).getPropertyValue('--dock'));
          if (scroller.scrollTop !== 0 || scroller.scrollHeight - scroller.clientHeight !== originalMax ||
              inset !== 0 || html.dataset.phaseWheel !== undefined ||
              document.querySelector('#wallpaper_intro .action-bar.docked')) return resolve(false);
          if (++frames === 3) return resolve(true);
          requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
      }), start.max), { message: 'native Home returns to the original top with no wheel or reserved inset' }).toBe(true);
      const both = await receipts();
      expect(both).toHaveLength(2);
      expect(both[1]).toMatchObject({ key: 'Home', trusted: true, prevented: false, docked: true });
    } catch (error) {
      const snapshot = await page.evaluate(() => {
        const probe = Reflect.get(window, '__ownerWheelEnd') as {
          read: () => unknown; ends: unknown[]; keys: Array<{ event: KeyboardEvent; at: unknown }>;
        };
        return { now: probe.read(), ends: probe.ends, keys: probe.keys.map(({ event, at }) =>
          ({ key: event.key, trusted: event.isTrusted, prevented: event.defaultPrevented, at })),
        inset: getComputedStyle(document.documentElement).getPropertyValue('--dock'),
        footerBottom: document.querySelector('#site_footer')?.getBoundingClientRect().bottom,
        dockTop: document.querySelector('#wallpaper_intro .action-bar.docked')?.getBoundingClientRect().top };
      }).catch(error => ({ diagnosticError: String(error) }));
      await info.attach('active-wheel-native-end-' + width, { body: JSON.stringify({ profile, start, snapshot }, null, 2),
        contentType: 'application/json' }).catch(() => { /* Preserve the original assertion. */ });
      throw error;
    }
  });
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

const fieldId = 'vixie:bold-opening-field';
const titleId = 'vixie:bold-home-title';
const ownerMotionIds = [fieldId, titleId];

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

async function ownerOpeningFrame(page: Page, time?: number) {
  return page.locator('#wallpaper_intro.hero-wallpaper').evaluate(async (stage, time) => {
    const heading = stage.querySelector<HTMLElement>(':scope > .hero-copy > h1[data-entrance="title"]')!;
    const effects = Reflect.get(window, '__ownerMotion') as Animation[];
    if (time !== undefined) {
      for (const beat of effects) {
        const effect = beat.effect as KeyframeEffect;
        const openingField = effect.pseudoElement === '::before';
        if (openingField ? effect.target !== stage || effect.getTiming().duration !== 880
          : effect.target !== heading || effect.getTiming().delay !== 40 || effect.getTiming().duration !== 620)
          throw new Error('Cinematic cue is attached to the wrong rendered surface');
        beat.currentTime = time;
      }
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    }
    const scrim = getComputedStyle(stage, '::before');
    const clip = scrim.clipPath.startsWith('polygon(') ? scrim.clipPath.slice(8, -1).split(',').map(pair =>
      pair.trim().split(/\s+/).map(value => parseFloat(value))) : [];
    const xs = clip.map(x => x[0]), centroid = xs.reduce((a, b) => a + b, 0) / (xs.length || 1);
    const css = getComputedStyle(heading);
    const matrix = new DOMMatrixReadOnly(css.transform === 'none' ? undefined : css.transform);
    const boxes = Array.from(stage.querySelectorAll('.lead,.intro label,.action-bar a,figcaption,.opening img.wallpaper'))
      .filter(el => el.getClientRects().length).map(node => {
        const r = node.getBoundingClientRect();
        return [r.left, r.top, r.width, r.height];
      });
    return { hidden: scrim.content === 'none', extent: xs.length ? Math.max(...xs) - Math.min(...xs) : 0,
      centroid, opacity: Number(css.opacity), scaleX: matrix.a, y: matrix.f, boxes,
      layout: [heading.offsetLeft, heading.offsetTop, heading.offsetWidth, heading.offsetHeight] };
  }, time);
}

test('Owner Home: cinematic field and real headline settle on live reduce and do not replay', async ({ page }, info) => {
  const lang: Locale = info.project.name === 'chromium-desktop' ? 'en' : 'vi';
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await holdOwnerMotion(page);
  await open(page, '/' + lang + '/?platform=android');
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'normal');
  await expect.poll(() => page.evaluate(() => (Reflect.get(window, '__ownerMotion') as Animation[]).map(a => a.id).sort()))
    .toEqual([...ownerMotionIds].sort());
  const start = await ownerOpeningFrame(page, 40);
  const mid = await ownerOpeningFrame(page, 458);
  expect(start.extent).toBeGreaterThan(25);
  expect(mid.extent).toBeGreaterThan(25);
  expect(mid.centroid - start.centroid).toBeGreaterThanOrEqual(30);
  expect(start.scaleX).toBeCloseTo(.92, 2);
  expect(mid.scaleX).toBeGreaterThan(start.scaleX + .03);
  for (const state of [start, mid]) {
    expect(state.opacity).toBe(1);
    expect(state.y).toBeGreaterThanOrEqual(0);
    expect(state.y).toBeLessThanOrEqual(22);
    await expect(page.locator('#wallpaper_intro h1')).toHaveAccessibleName(copy[lang]['phase.androidTitle']);
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce');
  await expect.poll(() => page.evaluate(ids => document.getAnimations().filter(a => ids.includes(a.id)).length, ownerMotionIds)).toBe(0);
  await expect(page.locator('#wallpaper_intro input[name=intro][value=android]')).toBeChecked();
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
  const rest = await ownerOpeningFrame(page);
  expect(rest.hidden).toBe(true);
  expect([rest.scaleX, rest.y, rest.opacity]).toEqual([1, 0, 1]);
  for (const state of [mid, rest]) {
    expect(state.layout).toEqual(start.layout);
    expect(state.boxes).toHaveLength(start.boxes.length);
    state.boxes.forEach((rect, i) => rect.forEach((value, j) => {
      expect(Math.abs(value - start.boxes[i][j]), 'opening controls and art geometry stay fixed').toBeLessThanOrEqual(1);
    }));
  }
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'normal');
  await settled(page);
  expect(await page.evaluate(ids => ({
    active: document.getAnimations().filter(a => ids.includes(a.id)).length,
    starts: (Reflect.get(window, '__ownerMotion') as Animation[]).length,
  }), ownerMotionIds)).toEqual({ active: 0, starts: ownerMotionIds.length });
  const after = await ownerOpeningFrame(page);
  expect([after.extent, after.scaleX, after.y]).toEqual([0, 1, 0]);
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

const responseId = 'vixie:bold-title-response';
const responseHeading = '#companion_response > h2';

async function enterResponse(page: Page) {
  const heading = page.locator(responseHeading);
  for (let i = 0; i < 24; i++) {
    const sample = await heading.evaluate(el => ({ top: el.getBoundingClientRect().top, height: innerHeight, y: scrollY }));
    if (sample.top < sample.height - 48) {
      expect(sample.top, 'reader crosses the threshold rather than jumping past it').toBeGreaterThan(0);
      return;
    }
    await page.mouse.wheel(0, Math.min(160, Math.ceil(sample.top - sample.height + 64)));
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(sample.y);
    await expect.poll(() => page.evaluate(() => document.documentElement.dataset.phaseWheel)).not.toBe('active');
    await settled(page);
  }
  throw new Error('Native scrolling did not reach the response heading');
}

async function responsePaint(page: Page, time?: number) {
  return page.locator(responseHeading).evaluate(async (heading, time) => {
    const effects = Reflect.get(window, '__ownerMotion') as Animation[];
    if (time !== undefined) {
      const handle = effects[0];
      const effect = handle?.effect as KeyframeEffect | undefined;
      if (effect?.getTiming().duration !== 600 || effect.target !== heading || effect.pseudoElement) {
        throw new Error('No exact response effect on the real semantic H2');
      }
      handle.currentTime = time;
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    }
    const css = getComputedStyle(heading);
    const matrix = new DOMMatrixReadOnly(css.transform === 'none' ? undefined : css.transform);
    const r = heading.getBoundingClientRect();
    const rects = Array.from(document.querySelectorAll(
      '#companion_response > .moments, #companion_response .moment, #companion_response .moment > .caption, #companion_response .moment button',
    )).map(el => {
      const r = el.getBoundingClientRect();
      return [r.x + scrollX, r.y + scrollY, r.width, r.height];
    });
    return { opacity: Number(css.opacity), scaleX: matrix.a, y: matrix.f, width: r.width, rects,
      visible: r.width > 0 && r.height > 0 && css.visibility === 'visible',
      layout: [(heading as HTMLElement).offsetLeft, (heading as HTMLElement).offsetTop,
        (heading as HTMLElement).offsetWidth, (heading as HTMLElement).offsetHeight] };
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
    const ready = await page.locator(responseHeading).evaluate(el => el.getBoundingClientRect().top >= innerHeight - 48);
    expect(ready, 'the unopened chapter starts below its trigger').toBe(true);
    expect(await starts()).toEqual([]);
    await enterResponse(page);
    if (phase === 'reduced') {
      expect(await starts()).toEqual([]);
      expect(await active()).toBe(false);
      const rest = await responsePaint(page);
      expect([rest.visible, rest.opacity, rest.scaleX, rest.y]).toEqual([true, 1, 1, 0]);
      return;
    }
    await expect.poll(starts).toEqual([responseId]);
    const before = await responsePaint(page, 0);
    const mid = await responsePaint(page, 330);
    expect(before.visible && mid.visible).toBe(true);
    expect(before.opacity).toBe(1);
    expect(mid.opacity).toBe(1);
    expect(before.scaleX).toBeCloseTo(.94, 2);
    expect(before.y).toBeGreaterThanOrEqual(0);
    expect(before.y).toBeLessThanOrEqual(16);
    expect(mid.scaleX).toBeGreaterThan(before.scaleX + .02);
    expect(mid.width).toBeGreaterThan(before.width);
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
    expect([rest.visible, rest.opacity, rest.scaleX, rest.y]).toEqual([true, 1, 1, 0]);
    expect(Math.abs(before.width / rest.width - .94)).toBeLessThan(.015);
    expect(before.rects.length).toBeGreaterThanOrEqual(6);
    for (const state of [mid, rest]) {
      expect(state.layout).toEqual(before.layout);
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

test('Owner Home: touching the 48px response seam does not consume the next positive intersection', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await holdOwnerMotion(page, [responseId]);
  await open(page, '/vi/?platform=android');
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'normal');
  const heading = page.locator(responseHeading);
  await expect(heading).toHaveAccessibleName(copy.vi['phase.response']);
  const start = await heading.evaluate(title => {
    const wheels: Array<{ trusted: boolean; delta: number }> = [];
    Reflect.set(window, '__responseSeamWheels', wheels);
    window.addEventListener('wheel', event => wheels.push({ trusted: event.isTrusted, delta: event.deltaY }),
      { passive: true, capture: true });
    const edge = innerHeight - 48;
    return { y: scrollY, edge, seamY: Math.round(scrollY + title.getBoundingClientRect().top - edge) };
  });
  expect(start.y).toBe(0);
  expect(start.edge).toBe(619);
  const delta = start.seamY - start.y;
  expect(delta).toBeGreaterThan(0);
  const starts = () => page.evaluate(() =>
    (Reflect.get(window, '__ownerMotion') as Animation[]).map(a => a.id));
  const exactRest = (y: number, top: number) => heading.evaluate(async (el, expected) => {
    for (let i = 0; i < 3; i++) {
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      const css = getComputedStyle(el);
      const translation = css.transform === 'none' ? 0 : new DOMMatrixReadOnly(css.transform).f;
      if (scrollY !== expected.y || el.getBoundingClientRect().top - translation !== expected.top ||
          document.documentElement.dataset.phaseWheel === 'active') return false;
    }
    return true;
  }, { y, top });
  await page.mouse.wheel(0, delta);
  await expect.poll(() => exactRest(start.seamY, start.edge), { message: 'real wheel settles on the exact zero-area seam' }).toBe(true);
  expect(await starts(), 'touching the edge must not play the H2').toEqual([]);
  await page.mouse.wheel(0, 16);
  await expect.poll(() => exactRest(start.seamY + 16, start.edge - 16), { message: 'one real step yields 16px of intersection' }).toBe(true);
  await expect.poll(starts, { message: 'positive intersection plays once after a prior zero-area touch' }).toEqual([responseId]);
  const cue = await heading.evaluate(el => {
    const [animation] = Reflect.get(window, '__ownerMotion') as Animation[];
    const effect = animation.effect as KeyframeEffect;
    return { target: effect.target === el, duration: effect.getTiming().duration, pseudo: effect.pseudoElement ?? null,
      wheels: Reflect.get(window, '__responseSeamWheels'), bodyFocus: document.activeElement === document.body };
  });
  expect(cue).toEqual({ target: true, duration: 600, pseudo: null, bodyFocus: true,
    wheels: [{ trusted: true, delta }, { trusted: true, delta: 16 }] });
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

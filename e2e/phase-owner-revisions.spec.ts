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
    let trustedEnd: Promise<void> | undefined;
    if (width === 320) {
      await page.exposeBinding('__ownerWheelEndWhenEligible', () => {
        trustedEnd ??= page.keyboard.press('End');
        return trustedEnd;
      });
      await page.addInitScript(delta => {
        let armed = true;
        window.addEventListener('wheel', event => {
          if (!armed || !event.isTrusted || event.deltaY !== delta) return;
          armed = false;
          let frames = 0;
          function admit() {
            if (scrollY > 0 && document.documentElement.dataset.phaseWheel === 'active' &&
                !document.querySelector('#wallpaper_intro .action-bar.docked')) {
              const send = Reflect.get(window, '__ownerWheelEndWhenEligible') as () => Promise<void>;
              void send();
              return;
            }
            if (++frames < 120) requestAnimationFrame(admit);
          }
          requestAnimationFrame(admit);
        }, { capture: true, passive: true });
      }, delta);
    }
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
      if (width === 320) {
        await expect.poll(() => !!trustedEnd, { message: 'actual wheel paint advanced while Lenis is active and undocked' }).toBe(true);
        await trustedEnd;
      } else {
        await expect.poll(() => page.evaluate(() => scrollY > 0 &&
          document.documentElement.dataset.phaseWheel === 'active' &&
          !document.querySelector('#wallpaper_intro .action-bar.docked'))).toBe(true);
        await page.keyboard.press('End');
      }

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

type LibraryFrame = {
  time: number; engineVersion: string | null; title: string;
  mode: string; opacity: number; layout: number[]; width: number; height: number;
  scale: number; x: number; y: number; bounds: number[][]; art: Array<[string, string, string, number, number]>;
  ready: boolean; prepared: boolean; harmless: boolean;
  pose: null | { beat:string; clip:string; src:string; decoded:boolean };
};
type LibraryBeat = { role: string; frames: LibraryFrame[]; from: number; until?: number };

async function observeLibraries(page: Page) {
  await page.addInitScript(() => {
    const records: LibraryBeat[] = [];
    const open = new Map<Element, LibraryBeat>();
    Reflect.set(window, '__legacyLibraryEvidence', records);
    const box = (node: Element) => {
      const b = node.getBoundingClientRect();
      return [b.x + scrollX, b.y + scrollY, b.width, b.height];
    };
    const visible = (node: Element) => node.getClientRects().length && getComputedStyle(node).visibility === 'visible';
    const value = (str: string, def: number) => Number.isFinite(parseFloat(str)) ? parseFloat(str) : def;
    const snapshot = (node: HTMLElement, role: string, elapsed: number): LibraryFrame => {
      const scene = role.startsWith('scene:');
      const section = node.closest('section')!;
      const heading = (scene ? section.querySelector('h1,h2') : node) as HTMLElement;
      const os = document.documentElement.dataset.os;
      const figure = section.querySelector<HTMLElement>('[data-home-opening]');
      const bitmap = figure?.querySelector<HTMLImageElement>('img.wallpaper:not(.outgoing)');
      const source = os ? bitmap?.dataset[os] : undefined;
      const ready = !!source && figure?.dataset.ready === os && !!bitmap?.complete && bitmap.naturalWidth > 0 &&
        bitmap.currentSrc === new URL(source, document.baseURI).href;
      const visibleTitle = [...heading.querySelectorAll<HTMLElement>(':scope > [data-for]')].find(visible) ?? heading;
      const runs = [...visibleTitle.querySelectorAll<HTMLElement>('[data-anime-run]')];
      const type = (runs.length ? runs : [heading]).map(el => {
        const css = getComputedStyle(el);
        const [x, y] = css.translate.split(/\s+/).map(s => value(s, 0));
        const [sx, sy] = css.scale.split(/\s+/).map(s => value(s, 1));
        return { x, y: y ?? 0, scale: Math.min(sx, sy ?? sx) };
      });
      const versions = Reflect.get(window, 'gsapVersions') as string[] | undefined;
      const engineVersion = versions?.find(value => /^3\./.test(value)) ?? null;
      const answer = scene ? node.querySelector<HTMLImageElement>('img[data-cinema-answer-layer]') : null;
      const pose = answer ? { beat:node.dataset.cinemaBeat ?? '',clip:getComputedStyle(answer).clipPath,
        src:answer.currentSrc, decoded:answer.complete && answer.naturalWidth > 0 } : null;
      const bounds = [...section.querySelectorAll('.lead,.intro label,.action-bar a,.action-bar button,.moments,.moment,.moment .caption,.moment button,.moment a,figcaption,.opening img.wallpaper')]
        .filter(visible).map(box);
      const art = [...section.querySelectorAll<HTMLImageElement>('img.wallpaper:not(.outgoing)')].filter(img => visible(img) && img.naturalWidth)
        .map(img => [img.currentSrc, getComputedStyle(img).objectFit, getComputedStyle(img).objectPosition, img.naturalWidth, img.naturalHeight] as [string, string, string, number, number]);
      return {
        time: elapsed, engineVersion,
        title: (visibleTitle.textContent ?? '').replace(/\u00ad/g, '').replace(/\s+/g, ' ').trim(),
        mode: heading.dataset.animeCadence ?? '', opacity: Number(getComputedStyle(heading).opacity),
        layout: [heading.offsetTop, heading.offsetLeft, heading.offsetWidth, heading.offsetHeight],
        width: heading.getBoundingClientRect().width, height: heading.getBoundingClientRect().height, scale: Math.min(...type.map(r => r.scale)),
        x: Math.max(...type.map(r => Math.abs(r.x))), y: Math.max(...type.map(r => Math.abs(r.y))),
        bounds, art, ready, prepared: !!source, pose,
        harmless: !scene || (node.inert && node.getAttribute('aria-hidden') === 'true' && getComputedStyle(node).pointerEvents === 'none'),
      };
    };
    const tick = (time: number) => {
      requestAnimationFrame(tick);
      const live = [...document.querySelectorAll<HTMLElement>('[data-gsap-cinema],[data-anime-type]')];
      for (const [el, record] of open) if (!live.includes(el as HTMLElement)) {
        record.until = time;
        open.delete(el);
      }
      for (const el of live) {
        if (!el.closest('section')) continue;
        const role = el.dataset.gsapCinema ? 'scene:' + el.dataset.gsapCinema : el.dataset.animeType!;
        let entry = open.get(el);
        if (!entry || entry.role !== role) {
          entry = { role, frames: [], from: time };
          open.set(el, entry);
          records.push(entry);
        }
        if (entry.frames.length < 140) entry.frames.push(snapshot(el, role, (time - entry.from) / 1000));
      }
    };
    requestAnimationFrame(tick);
  });
}
const evidence = (page: Page) => page.evaluate(() => Reflect.get(window, '__legacyLibraryEvidence') as LibraryBeat[]);
const starts = async (page: Page) => (await evidence(page)).map(r => r.role);
const active = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-gsap-cinema],[data-anime-type]')]
  .map(el => el.dataset.gsapCinema ? 'scene:' + el.dataset.gsapCinema : el.dataset.animeType!));
function beat(records: LibraryBeat[], role: string) {
  const match = records.filter(r => r.role === role);
  expect(match, 'one real ' + role + ' lifecycle').toHaveLength(1);
  expect(match[0].frames.length).toBeGreaterThan(1);
  return match[0];
}
function verifyType(record: LibraryBeat, minimum: number) {
  const samples = record.frames;
  expect(samples.every(f => f.opacity === 1 && f.width > 0)).toBe(true);
  expect(Math.min(...samples.map(f => f.scale))).toBeLessThan(minimum);
  const moved = samples.some(f => f.x >= 4 || f.y >= 4) ||
    Math.max(...samples.map(f => f.width)) - Math.min(...samples.map(f => f.width)) > 4 ||
    Math.max(...samples.map(f => f.height)) - Math.min(...samples.map(f => f.height)) > 4;
  expect(moved, 'actual Anime translation or heading width moves').toBe(true);
  expect(samples.every(f => f.layout.join(',') === samples[0].layout.join(','))).toBe(true);
  return samples;
}

test('Owner Home: cinematic field and real headline settle on live reduce and do not replay', async ({ page }, info) => {
  const lang: Locale = info.project.name === 'chromium-desktop' ? 'en' : 'vi';
  const expected = copy[lang]['phase.androidTitle'];
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await observeLibraries(page);
  await open(page, '/' + lang + '/?platform=android');
  const heading = page.locator('#wallpaper_intro h1');
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'normal');
  await expect(heading).toHaveAccessibleName(expected);
  await expect.poll(async () => {
    const trace = await evidence(page);
    return (!review || trace.some(r => r.role === 'scene:opening' &&
      r.frames.some(f => f.pose?.beat === 'answer' && f.pose.decoded && (parseFloat(f.pose.clip.slice(7)) || 0) >= 18))) &&
      trace.some(r => r.role === 'opening' && r.frames.length >= 2 && r.frames.some(f => f.scale < .97));
  }).toBe(true);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce');
  await expect.poll(() => active(page)).toEqual([]);
  const records = await evidence(page);
  const typography = verifyType(beat(records, 'opening'), .97);
  expect(typography.every(f => f.title === expected)).toBe(true);
  const scene = review ? beat(records,'scene:opening').frames.filter(f => f.engineVersion === '3.15.0' && f.pose?.decoded) : [];
  if (review) {
    expect(scene.length).toBeGreaterThan(4);
    expect(scene.every(f => f.prepared && f.ready && f.harmless && f.pose!.src !== f.art[0][0])).toBe(true);
    expect(scene.some(f => f.pose?.beat === 'hand')).toBe(true);
    expect(scene.some(f => f.pose?.beat === 'answer' && (parseFloat(f.pose.clip.slice(7)) || 0) >= 18)).toBe(true);
  } else expect(records.some(r => r.role === 'scene:opening')).toBe(false);
  const start = scene[0] ?? typography[0], mid = scene.find(f => f.pose?.beat === 'answer') ?? typography.at(-1)!;
  expect(mid.art).toEqual(start.art);
  await expect(page.locator('#wallpaper_intro [data-cinema-retained]')).toHaveCount(0);
  await expect(page.locator('#wallpaper_intro img.wallpaper')).toHaveAttribute('alt',copy[lang]['phase.dozing']);
  await expect(page.locator('#wallpaper_intro input[name=intro][value=android]')).toBeChecked();
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
  await expect(heading).toHaveAccessibleName(expected);
  await expect(heading).toHaveCSS('scale', 'none');
  await expect(heading).toHaveCSS('translate', 'none');
  await expect(heading.locator('[data-anime-run]')).toHaveCount(0);
  const rest = await heading.evaluate(el => {
    const h = el as HTMLElement;
    const section = h.closest('section')!;
    const bounds = [...section.querySelectorAll('.lead,.intro label,.action-bar a,.action-bar button,.moments,.moment,.moment .caption,.moment button,figcaption,.opening img.wallpaper')]
      .filter(node => node.getClientRects().length && getComputedStyle(node).visibility === 'visible').map(node => {
        const r = node.getBoundingClientRect();
        return [r.x + scrollX, r.y + scrollY, r.width, r.height];
      });
    return { layout: [h.offsetTop, h.offsetLeft, h.offsetWidth, h.offsetHeight], bounds };
  });
  for (const state of [mid, rest]) {
    expect(state.layout).toEqual(start.layout);
    expect(state.bounds).toHaveLength(start.bounds.length);
    state.bounds.forEach((rect, i) => rect.forEach((value, j) => {
      expect(Math.abs(value - start.bounds[i][j]), 'opening controls and art geometry stay fixed').toBeLessThanOrEqual(1);
    }));
  }
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'normal');
  await settled(page);
  expect((await starts(page)).sort()).toEqual(review ? ['opening','scene:opening'] : ['opening']);
  expect(await active(page)).toEqual([]);
  await expect(heading).toHaveCSS('scale', 'none');
  await expect(heading).toHaveCSS('translate', 'none');
});

test('Owner Home: cold OS reduce has no new travel and real native scrolling', async ({ page }, info) => {
  const lang: Locale = info.project.name === 'chromium-desktop' ? 'en' : 'vi';
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await observeLibraries(page);
  await open(page, '/' + lang + '/?platform=windows');
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce');
  await expect(page.locator('#wallpaper_intro h1')).toHaveAccessibleName(copy[lang]['phase.windowsTitle']);
  await page.keyboard.press('PageDown');
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(200);
  expect(await starts(page)).toEqual([]);
  expect(await active(page)).toEqual([]);
  await expect(page.locator('#wallpaper_intro input[name=intro][value=windows]')).toBeChecked();
});

const responseId = 'response';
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

async function responseRest(page: Page) {
  return page.locator(responseHeading).evaluate(node => {
    const heading = node as HTMLElement;
    const css = getComputedStyle(heading);
    const r = heading.getBoundingClientRect();
    const bounds = Array.from(document.querySelectorAll(
      '#companion_response :is(.moments,.moment,.moment .caption,.moment button, .moment a,figcaption)',
    )).filter(node => node.getClientRects().length && getComputedStyle(node).visibility === 'visible').map(el => {
      const box = el.getBoundingClientRect();
      return [box.x + scrollX, box.y + scrollY, box.width, box.height];
    });
    return { opacity: Number(css.opacity), scale: css.scale, translate: css.translate, width: r.width, bounds,
      visible: r.width > 0 && r.height > 0 && css.visibility === 'visible',
      layout: [heading.offsetTop, heading.offsetLeft, heading.offsetWidth, heading.offsetHeight] };
  });
}

test('Owner Home: native response chapter paints once, keeps geometry, and rests on reduce or input', async ({ page }, info) => {
  const lang: Locale = info.project.name === 'chromium-desktop' ? 'en' : 'vi';
  const responseStarts = async () => (await starts(page)).filter(role => role === responseId);
  const responseActive = async () => (await active(page)).includes(responseId);
  await observeLibraries(page);
  for (const phase of ['normal', 'cancel', 'live-reduce', 'reduced'] as const) await test.step(phase, async () => {
    const os = phase === 'cancel' || phase === 'reduced' ? 'windows' : 'android';
    await page.emulateMedia({ reducedMotion: phase === 'reduced' ? 'reduce' : 'no-preference' });
    await open(page, '/' + lang + '/?platform=' + os);
    await expect(page.locator('html')).toHaveAttribute('data-motion', phase === 'reduced' ? 'reduce' : 'normal');
    const ready = await page.locator(responseHeading).evaluate(el => el.getBoundingClientRect().top >= innerHeight - 48);
    expect(ready, 'the unopened chapter starts below its trigger').toBe(true);
    expect(await responseStarts()).toEqual([]);
    await enterResponse(page);
    if (phase === 'reduced') {
      expect(await responseStarts()).toEqual([]);
      expect(await responseActive()).toBe(false);
      const rest = await responseRest(page);
      expect([rest.visible, rest.opacity, rest.scale, rest.translate]).toEqual([true, 1, 'none', 'none']);
      return;
    }
    await expect.poll(async () => (await evidence(page)).some(r => r.role === responseId &&
      r.frames.length >= 3 && r.frames.some(f => f.scale < .91))).toBe(true);
    if (phase === 'cancel') {
      await page.keyboard.press('Escape');
    } else if (phase === 'live-reduce') {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce');
    }
    await expect.poll(responseActive).toBe(false);
    await settled(page);
    const event = beat(await evidence(page), responseId);
    const painted = verifyType(event, .92);
    expect(painted.every(f => f.mode === 'whole' && f.title === copy[lang]['phase.response'])).toBe(true);
    if (phase === 'normal') {
      expect(event.until).toBeDefined();
      expect(event.until! - event.from).toBeGreaterThanOrEqual(390);
      expect(event.until! - event.from).toBeLessThanOrEqual(585);
      expect(painted.some(f => f.scale >= .965)).toBe(true);
    }
    const profile = [info.project.name, phase, lang, os, JSON.stringify(page.viewportSize())].join(' / ');
    const before = painted.reduce((least, frame) => frame.width < least.width ? frame : least);
    const mid = painted.reduce((greatest, frame) => frame.width > greatest.width ? frame : greatest);
    expect(mid.width - before.width, profile + ': distinct painted heading width excursion').toBeGreaterThan(4);
    const rest = await responseRest(page);
    expect([rest.visible, rest.opacity, rest.scale, rest.translate]).toEqual([true, 1, 'none', 'none']);
    expect(rest.width).toBeGreaterThan(before.width);
    expect(before.bounds.length).toBeGreaterThanOrEqual(6);
    for (const state of [mid, rest]) {
      expect(state.layout, profile + ': semantic H2 layout').toEqual(before.layout);
      expect(state.bounds, profile + ': protected chapter surfaces').toHaveLength(before.bounds.length);
      state.bounds.forEach((r, i) => r.forEach((value, j) => {
        expect(Math.abs(value - before.bounds[i][j]), profile + ': protected chapter geometry').toBeLessThanOrEqual(1);
      }));
    }
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.keyboard.press('Home');
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
    await enterResponse(page);
    expect(await responseStarts()).toEqual([responseId]);
    expect(await responseActive()).toBe(false);
  });
});

test('Owner Home: touching the 48px response seam does not consume the next positive intersection', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await observeLibraries(page);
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
  const responseStarts = async () => (await starts(page)).filter(role => role === responseId);
  const exactRest = (y: number, top: number) => heading.evaluate(async (el, expected) => {
    for (let i = 0; i < 3; i++) {
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      const css = getComputedStyle(el);
      const translation = parseFloat(css.translate.split(' ')[1]) || 0;
      if (scrollY !== expected.y || el.getBoundingClientRect().top - translation !== expected.top ||
          document.documentElement.dataset.phaseWheel === 'active') return false;
    }
    return true;
  }, { y, top });
  await page.mouse.wheel(0, delta);
  await expect.poll(() => exactRest(start.seamY, start.edge), { message: 'real wheel settles on the exact zero-area seam' }).toBe(true);
  expect(await responseStarts(), 'touching the edge must not play the H2').toEqual([]);
  await page.mouse.wheel(0, 16);
  await expect.poll(() => exactRest(start.seamY + 16, start.edge - 16), { message: 'one real step yields 16px of intersection' }).toBe(true);
  await expect.poll(responseStarts, { message: 'positive intersection plays once after a prior zero-area touch' }).toEqual([responseId]);
  await expect.poll(() => active(page)).not.toContain(responseId);
  await settled(page);
  const recorded = beat(await evidence(page), responseId);
  const frames = verifyType(recorded, .92);
  expect(frames.every(frame => frame.mode === 'whole' && frame.title === copy.vi['phase.response'])).toBe(true);
  expect(recorded.until).toBeDefined();
  expect(recorded.until! - recorded.from).toBeGreaterThanOrEqual(390);
  expect(recorded.until! - recorded.from).toBeLessThanOrEqual(585);
  await expect(heading).toHaveCSS('scale', 'none');
  const cue = await heading.evaluate(() => ({
    wheels: Reflect.get(window, '__responseSeamWheels'), bodyFocus: document.activeElement === document.body,
  }));
  expect(cue).toEqual({ bodyFocus: true, wheels: [{ trusted: true, delta }, { trusted: true, delta: 16 }] });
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

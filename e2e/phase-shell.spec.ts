import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test';
import { en, vi } from '../src/i18n/phase';
import { languages, ui } from '../src/i18n/ui';

const row = '.action-slot > .action-bar';
const download = row + ' > a[data-download]';
const menu = '#actions-menu';
const language = '#actions-language';
const comparison = '#device_comparison';
const sheet = '#sheet';
const close = '#sheet-close';
const views: Record<string, [number, number][]> = {
  'chromium-phone': [[390, 844], [320, 568]],
  'chromium-tablet': [[760, 1024], [761, 1024]],
  'chromium-desktop': [[1440, 900], [1024, 768]],
};
const sizes = (info: TestInfo) => views[info.project.name] ?? Object.values(views).flat();
const review = process.env.VIXIE_REVIEW === '1' && process.env.VIXIE_PUBLIC !== '1' &&
  process.env.VERCEL !== '1' && !Object.hasOwn(process.env, 'VERCEL_URL');

async function settle(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
}

async function visit(page: Page, path: string, width: number, height: number, zoom = 100) {
  await page.setViewportSize({ width, height });
  const response = await page.goto(path, { waitUntil: 'domcontentloaded' });
  expect(response?.status()).toBe(200);
  if (zoom !== 100) {
    await page.evaluate(percent => { document.documentElement.style.fontSize = percent + '%'; }, zoom);
    await expect(page.locator('html')).toHaveCSS('font-size', '32px');
  }
  await settle(page);
}

// Check the actual interactive boxes, not the size of a containing flex track.
// Hidden duplicate utilities must not reappear in the sequential focus order.
async function targets(group: Locator) {
  const issues = await group.evaluate(root => {
    const controls = Array.from(root.querySelectorAll<HTMLElement>('a[href],button,label'))
      .filter(el => el.getClientRects().length && getComputedStyle(el).visibility === 'visible');
    const errors: string[] = [];
    for (const [i, el] of controls.entries()) {
      const name = el.id || el.innerText || el.className;
      const box = el.getBoundingClientRect();
      if (box.width < 48 || box.height < 48) errors.push(name + ': ' + box.width + '×' + box.height);
      if (box.left < -1 || box.right > innerWidth + 1 ||
          el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) {
        errors.push(name + ': clipped');
      }
      for (const other of controls.slice(i + 1)) {
        const b = other.getBoundingClientRect();
        if (Math.min(box.right, b.right) - Math.max(box.left, b.left) > 1 &&
            Math.min(box.bottom, b.bottom) - Math.max(box.top, b.top) > 1) {
          errors.push(name + ' overlaps ' + (other.id || other.innerText));
        }
      }
    }
    return errors;
  });
  expect(issues).toEqual([]);
}

async function uniqueActions(page: Page, mast: boolean) {
  await expect(page.locator('.action-bar')).toHaveCount(1);
  await expect(page.locator(download)).toBeVisible();
  for (const kind of ['menu', 'language']) {
    const control = page.locator(':is(.mast,.action-bar) [data-' + kind + ']:visible');
    await expect(control).toHaveCount(1);
    await expect(control).toHaveId((mast ? 'mast-' : 'actions-') + kind);
    expect(await control.evaluate(el => (el as HTMLElement).tabIndex)).toBe(0);
  }
  await targets(page.locator(row));
  if (mast) await targets(page.locator('.utilities'));
}

async function bottom(page: Page) {
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  await settle(page);
}

async function docked(page: Page, keyboard = 0) {
  await expect(page.locator(row)).toHaveCSS('position', 'fixed');
  await expect.poll(() => page.locator(row).evaluate((el, keyboard) => {
    const box = el.getBoundingClientRect();
    const root = getComputedStyle(document.documentElement);
    const inset = Math.ceil(box.height) + keyboard;
    return {
      bottom: Math.abs(innerHeight - box.bottom - keyboard) <= 1 && box.top >= 0,
      body: parseFloat(getComputedStyle(document.body).paddingBottom) >= inset,
      scroll: parseFloat(root.scrollPaddingBottom) >= inset,
    };
  }, keyboard)).toEqual({ bottom: true, body: true, scroll: true });
}

test('N.loading: skip, Download, language and footer work before fonts, media or enhancement', async ({ page }, info) => {
  const [width, height] = sizes(info)[0];
  await page.setViewportSize({ width, height });
  const held = new Set<string>();
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/*', async route => {
    const request = route.request();
    const type = request.resourceType();
    if (type === 'image' || type === 'media') return route.abort();
    if (type === 'font' || (type === 'script' && request.url().includes('/_astro/'))) {
      held.add(request.url());
      await gate;
    }
    await route.continue();
  });
  try {
    await page.goto('/vi/?platform=windows', { waitUntil: 'commit' });
    const script = page.locator('script[type="module"][src^="/_astro/"]').first();
    const src = new URL((await script.getAttribute('src'))!, page.url()).href;
    await expect.poll(() => held.has(src)).toBe(true);
    await expect.poll(() => page.evaluate(() => document.readyState)).toBe('interactive');
    await expect(page.locator('[data-menu]:visible:not(:disabled):not([aria-disabled="true"])')).toHaveCount(0);
    await page.keyboard.press('Tab');
    await expect(page.locator('.skip')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('main#main')).toBeFocused();
    const links = [
      [download, '/vi/download/?platform=windows'],
      [width <= 760 ? language : '#mast-language', '/en/?platform=windows'],
      ['#site_footer .footer-links [data-download]', '/vi/download/?platform=windows'],
    ];
    for (const [selector, href] of links) {
      const link = page.locator(selector);
      await expect(link).toHaveAttribute('href', href);
      await link.focus();
      await expect(link).toBeFocused();
      await expect(link).toBeInViewport();
    }
    // Each project exercises a different real navigation with all gates still held.
    const [selector, href] = links[width < 760 ? 0 : width === 760 ? 1 : 2];
    await page.locator(selector).focus();
    expect(await page.evaluate(() => document.fonts.status)).toBe('loading');
    const destination = new URL(href, page.url()).href;
    const navigation = page.waitForRequest(req => req.isNavigationRequest() && req.url() === destination);
    await page.keyboard.press('Enter');
    await navigation;
    await page.waitForURL(destination, { waitUntil: 'commit' });
  } finally {
    release();
  }
  await page.waitForLoadState('domcontentloaded');
});

test.describe('native markup', () => {
  test.use({ javaScriptEnabled: false });

  test('N.loading: first-fold Home language works without scripting', async ({ page }, info) => {
    const [width, height] = sizes(info)[0];
    await page.setViewportSize({ width, height });
    expect((await page.goto('/en/'))?.status()).toBe(200);
    const link = page.locator(':is(.mast,.hero .action-bar) [data-language]:visible');
    await expect(link).toHaveCount(1);
    await expect(link).toHaveText(languages.vi);
    await expect(link).toHaveAccessibleName(languages.vi);
    await expect(link).toHaveAttribute('lang', 'vi');
    // Check position before any action can scroll the link into view.
    await expect(link).toBeInViewport({ ratio: .99 });
    await expect(page.locator('[data-menu]:visible:not(:disabled):not([aria-disabled="true"])')).toHaveCount(0);
    await link.press('Enter');
    await expect(page).toHaveURL(/\/vi\/(?:[?#].*)?$/);
  });
});

test('N.actions: one row keeps its nodes, slot and keyboard focus through dock and reverse', async ({ page }, info) => {
  for (const [width, height] of sizes(info)) {
    for (const home of [true, false]) {
      const phone = width <= 760;
      await visit(page, home ? '/en/' : '/vi/docs/', width, height);
      const slot = page.locator('.action-slot');
      const bar = page.locator(row);
      await expect(page.locator((home ? '#wallpaper_intro ' : '.site-nav.inside ') + row)).toBeVisible();
      await uniqueActions(page, home && !phone);
      await expect(page.locator(home && !phone ? '#mast-language' : language))
        .toHaveText(home ? languages.vi : languages.en);
      if (home) {
        await expect(bar.locator('.comparison-link')).toHaveAttribute('href', comparison);
        await expect(bar.locator('.comparison-link')).toBeVisible();
        expect(await slot.evaluate(el => !!(document.querySelector('main h1')!
          .compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
      }
      const original = await bar.evaluateHandle(el => [el, ...el.querySelectorAll('a, button')]);
      const initial = await slot.evaluate(el => el.getBoundingClientRect().height);
      if (phone) {
        await page.locator(download).focus();
        for (const target of home ? ['.comparison-link', language, menu] : [language, menu]) {
          await page.keyboard.press('Tab');
          await expect(page.locator(target)).toBeFocused();
        }
        // While even a small part of the slot remains on screen, stay inline.
        await slot.evaluate(el => scrollBy(0, el.getBoundingClientRect().bottom - 8));
        await settle(page);
        await expect(bar).not.toHaveCSS('position', 'fixed');
      }
      await bottom(page);
      if (phone) {
        await docked(page);
        await uniqueActions(page, false);
        expect(await original.evaluate(nodes => nodes.every(el => el.isConnected && el.closest('.action-bar') === nodes[0]))).toBe(true);
        expect(Math.abs(await slot.evaluate(el => el.getBoundingClientRect().height) - initial)).toBeLessThanOrEqual(1);
        await expect(page.locator(menu)).toBeFocused();
        await page.keyboard.press('Shift+Tab');
        await expect(page.locator(language)).toBeFocused();
        await page.evaluate(() => scrollTo(0, 0));
        await settle(page);
        await expect(bar).not.toHaveCSS('position', 'fixed');
        await expect(page.locator(language)).toBeFocused();
      } else {
        await expect(bar).not.toHaveCSS('position', 'fixed');
      }
      expect(await original.evaluate(nodes => nodes.every(el => el.isConnected))).toBe(true);
      await original.dispose();
    }
  }
});

async function focusHalo(control: Locator) {
  await expect(control).toBeFocused();
  await expect.poll(() => control.evaluate(el => {
    const rect = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    const width = parseFloat(style.outlineWidth);
    const halo = width + parseFloat(style.outlineOffset);
    if (!el.matches(':focus-visible') || style.outlineStyle === 'none' || width < 2 || halo < 6) {
      return false;
    }
    if (rect.left < halo - 1 || rect.top < halo - 1 ||
        rect.right + halo > innerWidth + 1 || rect.bottom + halo > innerHeight + 1) return false;
    // Exercise the outlined interactive element itself, not its flex/grid track.
    for (let parent = el.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
      const clip = getComputedStyle(parent);
      const bounds = parent.getBoundingClientRect();
      if (clip.overflowX !== 'visible' &&
          (rect.left - halo < bounds.left - 1 || rect.right + halo > bounds.right + 1)) return false;
      if (clip.overflowY !== 'visible' &&
          (rect.top - halo < bounds.top - 1 || rect.bottom + halo > bounds.bottom + 1)) return false;
    }
    return true;
  })).toBe(true);
}

test('N.actions: focused Compare survives docking, then Tab restores the slim dock', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await visit(page, '/vi/', 390, 844);
  const compare = page.locator(row + ' > .comparison-link');
  const bar = page.locator(row);
  await bottom(page);
  await docked(page);
  await expect(compare).toBeHidden();
  const slim = (await bar.boundingBox())!.height;
  await page.evaluate(() => scrollTo(0, 0));
  await settle(page);
  await expect(bar).not.toHaveCSS('position', 'fixed');
  await page.locator(download).focus();
  await page.keyboard.press('Tab');
  await expect(compare).toBeFocused();
  await bottom(page);
  await docked(page);
  await expect(compare).toHaveAttribute('href', comparison);
  await focusHalo(compare);
  await uniqueActions(page, false);
  for (const selector of [download, language, menu]) {
    await expect(page.locator(selector)).toBeInViewport({ ratio: .99 });
  }
  await page.keyboard.press('Tab');
  await expect(page.locator(language)).toBeFocused();
  await expect(compare).toBeHidden();
  await docked(page);
  await expect.poll(async () => Math.abs((await bar.boundingBox())!.height - slim)).toBeLessThanOrEqual(1);
  await uniqueActions(page, false);
});

test('N.long-text: narrow 200% action rows follow visual and keyboard reading order', async ({ page }) => {
  for (const width of [420, 500]) {
    for (const lang of ['en', 'vi']) {
      await visit(page, '/' + lang + '/', width, 844, 200);
      const controls = [download, '.comparison-link', language, menu].map(selector => page.locator(selector));
      await uniqueActions(page, false);
      await expect(page.locator(row)).not.toHaveCSS('position', 'fixed');
      const boxes = await Promise.all(controls.map(async control => {
        await expect(control).toBeVisible();
        return (await control.boundingBox())!;
      }));
      await controls[0].focus();
      for (const [i, control] of controls.entries()) {
        await expect(control).toBeFocused();
        for (const next of boxes.slice(i + 1)) {
          const current = boxes[i];
          const sameRow = Math.min(current.y + current.height, next.y + next.height) > Math.max(current.y, next.y) + 1;
          expect(sameRow ? next.x >= current.x + current.width - 1 : next.y >= current.y + current.height - 1,
            lang + ' @ ' + width + ': visual order must match Tab').toBe(true);
        }
        if (i + 1 < controls.length) await page.keyboard.press('Tab');
      }
    }
  }
});

test('N.long-text: wide inner mast preserves whole words and full focus halos at 200%', async ({ page }) => {
  for (const width of [761, 1440]) {
    await visit(page, '/vi/docs/', width, 900, 200);
    const mast = page.locator('.site-nav.inside .mast');
    await targets(mast);
    await expect(mast.locator(language)).toHaveText(languages.en);
    await expect(mast.locator('a[data-download]')).toHaveText(vi['phase.download']);
    const links = mast.locator('a[href]:visible');
    expect(await links.count()).toBeGreaterThanOrEqual(3); // logo, Download, language
    await page.keyboard.press('Tab');
    await expect(page.locator('.skip')).toBeFocused();
    for (const link of await links.all()) {
      await link.focus();
      await focusHalo(link);
      const broken = await link.evaluate(el => {
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        const split: string[] = [];
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          for (const word of (node.textContent ?? '').matchAll(/\S+/g)) {
            const range = document.createRange();
            range.setStart(node, word.index!);
            range.setEnd(node, word.index! + word[0].length);
            // A single word may span styled fragments, but never two lines.
            const lines = new Set(Array.from(range.getClientRects(), rect => rect.y));
            if (lines.size > 1) split.push(word[0]);
          }
        }
        return split;
      });
      expect(broken).toEqual([]);
    }
    await mast.locator(menu).focus();
    await focusHalo(mast.locator(menu));
  }
});

async function modal(page: Page, trigger: Locator) {
  await expect(page.locator('#sheet:modal')).toBeVisible();
  await expect(page.locator(sheet)).toHaveAccessibleName('Menu');
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator(close)).toBeFocused();
}

async function restored(page: Page, trigger: Locator) {
  await expect(page.locator(sheet)).toBeHidden();
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await expect(trigger).toBeFocused();
}

async function tabLoop(page: Page) {
  await page.keyboard.press('Shift+Tab');
  await expect(page.locator('#sheet-language')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator(close)).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('#sheet nav a').first()).toBeFocused();
}

test('N.sheet: keyboard loop, three dismissals and same-page navigation have distinct focus outcomes', async ({ page }, info) => {
  const [width, height] = sizes(info)[0];
  await visit(page, '/vi/?platform=windows', width, height);
  const trigger = page.locator(width > 760 ? '#mast-menu' : menu);
  await expect(trigger).toHaveAccessibleName(ui.vi['burger.open.label']);
  await trigger.focus();
  await page.keyboard.press('Enter');
  await modal(page, trigger);
  await expect(page.locator(close)).toHaveAccessibleName(vi['phase.close']);
  await tabLoop(page);
  await page.locator('#sheet input[name=theme]:checked').focus();
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('#sheet input[value=dark]')).toBeChecked();
  await expect(page.locator('html')).toHaveClass(/\bdark\b/);
  await page.keyboard.press('Tab');
  await expect(page.locator('#reduce-motion')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('#sheet-download')).toBeFocused();
  await expect(page.locator('#sheet-download')).toHaveAttribute('href', '/vi/download/?platform=windows');
  await page.keyboard.press('Tab');
  await expect(page.locator('#sheet-language')).toBeFocused();
  await expect(page.locator('#sheet-language')).toHaveText(languages.en);
  await expect(page.locator('#sheet-language')).toHaveAttribute('href', '/en/?platform=windows');
  await page.keyboard.press('Escape');
  await restored(page, trigger);

  await trigger.click();
  await modal(page, trigger);
  const box = (await page.locator(sheet).boundingBox())!;
  expect(box.height).toBeLessThanOrEqual(height * .78 + 1);
  expect(box.y).toBeGreaterThan(0);
  await page.mouse.click(width / 2, box.y / 2);
  await restored(page, trigger);

  await page.keyboard.press('Space');
  await modal(page, trigger);
  await page.locator(close).click();
  await restored(page, trigger);

  await page.keyboard.press('Enter');
  await modal(page, trigger);
  await page.locator('#sheet nav a[href="#device_comparison"]').press('Enter');
  await expect(page).toHaveURL(/#device_comparison$/);
  await expect(page.locator(sheet)).toBeHidden();
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator(comparison)).toBeFocused();
  await expect(page.locator(comparison + ' h2')).toBeInViewport();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page).toHaveURL(/#device_comparison$/);
  await expect(page.locator(comparison)).toBeInViewport();
  await expect(page.locator(sheet)).toBeHidden();
});

test('N.sheet: 390→761 at the page end restores the new visible opener with its full halo', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await visit(page, '/vi/', 390, 844);
  await bottom(page);
  await docked(page);
  const mobile = page.locator(menu);
  await mobile.press('Enter');
  await modal(page, mobile);
  expect(await page.evaluate(() => scrollY > innerHeight)).toBe(true);
  await page.setViewportSize({ width: 761, height: 844 });
  await settle(page);
  await expect(page.locator('#sheet:modal')).toBeVisible();
  await expect(page.locator(close)).toBeFocused();
  await page.keyboard.press('Escape');
  const wide = page.locator('#mast-menu');
  await restored(page, wide);
  await expect(mobile).toBeHidden();
  await expect(mobile).not.toBeFocused();
  await focusHalo(wide);
});

test('N.actions: closed-sheet 390→761 keeps each dock task focused and fully visible', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const path of ['/vi/', '/vi/docs/']) {
    const home = path === '/vi/';
    const controls = [
      { mobile: download, wide: download, tabs: 0 },
      { mobile: language, wide: home ? '#mast-language' : language, tabs: 1 },
      { mobile: menu, wide: home ? '#mast-menu' : menu, tabs: 2 },
    ];
    for (const { mobile, wide, tabs } of controls) {
      await test.step(path + ' ' + mobile, async () => {
        await visit(page, path, 390, 844);
        await page.keyboard.press('Tab');
        await expect(page.locator('.skip')).toBeFocused();
        await bottom(page);
        await docked(page);
        await bottom(page); // Include padding added by the fixed dock.
        await page.locator(download).evaluate(el => (el as HTMLElement).focus({ preventScroll: true }));
        for (let i = 0; i < tabs; i++) await page.keyboard.press('Tab');
        const old = page.locator(mobile);
        await focusHalo(old);
        await expect(page.locator(sheet)).toBeHidden();
        expect(await page.evaluate(() => {
          const root = document.scrollingElement!;
          return root.scrollHeight - root.clientHeight - root.scrollTop;
        })).toBeLessThanOrEqual(1);

        // Only the breakpoint changes. Do not scroll, refocus, or auto-scroll
        // via an action after resize; the shell must reveal its own focus.
        await page.setViewportSize({ width: 761, height: 844 });
        await settle(page);
        await expect(page.locator(row)).not.toHaveCSS('position', 'fixed');
        await expect(page.locator(sheet)).toBeHidden();
        const current = page.locator(wide);
        await expect(current).toBeVisible();
        await focusHalo(current);
        if (home && wide === download) {
          await expect.poll(() => current.evaluate(el => {
            const mast = document.querySelector('header.site-nav--persistent');
            if (!mast || getComputedStyle(mast).position !== 'sticky' || document.activeElement !== el) return false;
            const style = getComputedStyle(el);
            const halo = parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset);
            return el.getBoundingClientRect().top - halo >= mast.getBoundingClientRect().bottom;
          }), { message: 'Focused Home Download outline clears the sticky mast' }).toBe(true);
        }
        if (mobile !== wide) {
          await expect(old).toBeHidden();
          await expect(old).not.toBeFocused();
        }
      });
    }
  }
});

test('N.error: unavailable or denied showModal leaves ordinary document links, not a focus trap', async ({ browser, baseURL }, info) => {
  const [width, height] = sizes(info)[0];
  for (const mode of ['missing', 'denied'] as const) {
    const page = await browser.newPage({ baseURL, viewport: { width, height } });
    try {
      await page.addInitScript(mode => {
        Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
          configurable: true,
          value: mode === 'missing' ? undefined : () => { throw new DOMException('Denied', 'NotAllowedError'); },
        });
      }, mode);
      await visit(page, '/vi/404/?platform=android', width, height);
      const opener = page.locator(menu);
      await opener.press('Enter');
      const inline = page.locator('#sheet[open][data-inline][aria-modal="false"]');
      await expect(inline).toBeVisible();
      await expect(page.locator('#sheet:modal')).toHaveCount(0);
      await expect(page.locator(close)).toBeFocused();
      await page.keyboard.press('Shift+Tab');
      await expect(opener).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(page.locator(close)).toBeFocused();
      await expect(inline.locator('[data-download]')).toHaveAttribute('href', '/vi/download/?platform=android');
      await expect(inline.locator('[data-language]')).toHaveText(languages.en);
      const help = inline.getByRole('link', { name: vi['phase.help'], exact: true });
      await help.press('Enter');
      await expect(page).toHaveURL(/\/vi\/docs\/\?platform=android$/);
      await expect(page.locator('.site-nav.inside ' + row)).toBeVisible();
      await expect(page.locator('main h1')).toHaveText(vi['phase.help']);
    } finally {
      await page.close();
    }
  }
});

// This simulates geometry, not a real OS keyboard. Include an offsetTop so an
// implementation that subtracts just visualViewport.height cannot pass.
async function keyboard(page: Page, inset: number) {
  await page.evaluate(inset => {
    const view = visualViewport!;
    if (inset) {
      Object.defineProperties(view, {
        height: { value: innerHeight - inset - 12, configurable: true },
        offsetTop: { value: 12, configurable: true },
      });
    } else {
      Reflect.deleteProperty(view, 'height');
      Reflect.deleteProperty(view, 'offsetTop');
    }
    view.dispatchEvent(new Event('resize'));
  }, inset);
  await settle(page);
  await docked(page, inset);
}

async function aboveDock(element: Locator, lastLine = false) {
  await expect.poll(() => element.evaluate((el, lastLine) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const box = lastLine ? Array.from(range.getClientRects()).at(-1)! : el.getBoundingClientRect();
    const edge = document.querySelector('.action-bar')!.getBoundingClientRect().top;
    return box.height > 0 && box.top >= -1 && box.bottom <= edge + 1;
  }, lastLine)).toBe(true);
}

test.describe('touch and reduced motion', () => {
  test.use({ hasTouch: true, reducedMotion: 'reduce' });

  test('N.overflow: wrapped 200% dock clears article, footer, focus and visual keyboard; sheet scrolls across rotation', async ({ page }, info) => {
    const width = sizes(info)[0][0] > 760 ? 320 : sizes(info)[0][0];
    await visit(page, review ? '/vi/docs/reading/' : '/vi/docs/', width, 844, 200);
    if (!review) {
      for (const summary of await page.locator('main details summary').all()) await summary.tap();
    }
    const last = page.locator('main p').last();
    await expect(last).toBeVisible();
    await bottom(page);
    await docked(page);
    await targets(page.locator(row));
    const footer = page.locator('#site_footer .legal [data-language]');
    await footer.focus();
    await expect(footer).toBeFocused();
    await aboveDock(footer);
    await keyboard(page, 240);
    await aboveDock(footer);
    await bottom(page);
    await aboveDock(page.locator('#site_footer .signature'));
    await last.evaluate(el => el.scrollIntoView({ block: 'end' }));
    await aboveDock(last, true);
    await keyboard(page, 0);
    await bottom(page);

    const opener = page.locator(menu);
    await opener.tap();
    await modal(page, opener);
    await page.setViewportSize({ width: 844, height: 390 });
    await settle(page);
    await modal(page, opener);
    await expect(page.locator(row)).not.toHaveCSS('position', 'fixed');
    const dialog = page.locator(sheet);
    expect(await dialog.evaluate(el => el.scrollHeight > el.clientHeight && el.clientHeight <= innerHeight * .78 + 1)).toBe(true);
    const scrollY = await page.evaluate(() => window.scrollY);
    await page.keyboard.press('Shift+Tab');
    await expect(page.locator('#sheet-language')).toBeFocused();
    await expect(page.locator('#sheet-language')).toBeInViewport({ ratio: .99 });
    expect(await dialog.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
    expect(await page.evaluate(() => window.scrollY)).toBe(scrollY);
    await page.setViewportSize({ width, height: 844 });
    await settle(page);
    await page.keyboard.press('Escape');
    await restored(page, opener);
    await docked(page);
    expect(await page.evaluate(() => document.getAnimations().filter(a =>
      ['vixie:sheet', 'vixie:dock'].includes(a.id)).length)).toBe(0);
  });

  test('N.long-text: 320px preserves Download, full language and the wrapping Vietnamese creator label', async ({ page }, info) => {
    const height = sizes(info)[0][1];
    for (const lang of ['en', 'vi'] as const) {
      await visit(page, '/' + lang + '/?platform=android', 320, height, 200);
      const other = lang === 'vi' ? languages.en : languages.vi;
      const opener = page.locator(menu);
      await uniqueActions(page, false);
      await expect(page.locator(download)).toHaveText((lang === 'vi' ? vi : en)['phase.download']);
      await expect(page.locator(language)).toHaveText(other);
      await bottom(page);
      await docked(page);
      await uniqueActions(page, false);
      await expect(page.locator(language)).toHaveText(other);
      // The first and last controls cannot share one line at this text size.
      expect(await page.locator(row).evaluate(el => el.querySelector('[data-menu]')!
        .getBoundingClientRect().top >= el.querySelector('[data-download]')!.getBoundingClientRect().bottom)).toBe(true);
      await opener.tap();
      await modal(page, opener);
      const creator = page.locator('#sheet nav a[href*="topic=creators"]');
      await expect(creator).toHaveText((lang === 'vi' ? vi : en)['phase.creator']);
      await creator.scrollIntoViewIfNeeded();
      await targets(page.locator('#sheet nav'));
      if (lang === 'vi') {
        expect(await creator.evaluate(el => {
          const text = Array.from(el.childNodes).find(n => n.nodeType === Node.TEXT_NODE && n.textContent?.trim())!;
          const range = document.createRange();
          range.selectNodeContents(text);
          return range.getClientRects().length;
        })).toBeGreaterThan(1);
      }
      await expect(page.locator('#sheet-language')).toHaveText(other);
      await targets(page.locator('#sheet .sheet-actions'));
      await targets(page.locator('#sheet .appearance'));
      await page.locator('#sheet-download').tap();
      await expect(page).toHaveURL(new RegExp('/' + lang + '/download/\\?platform=android$'));
      await expect(page.locator('.site-nav.inside ' + row)).toBeVisible();
    }
  });
});

const motionChoice = '#reduce-motion';
const motionRow = '.appearance > label.motion-choice';
const motionHint = '#motion-hint';

async function motionState(page: Page, reduced: boolean) {
  await expect(page.locator('html')).toHaveAttribute('data-motion', reduced ? 'reduce' : 'normal');
  await expect.poll(() => page.evaluate(() =>
    parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--dur-mid')) === 0))
    .toBe(reduced);
}

const savedMotion = (page: Page) => page.evaluate(() => localStorage.getItem('vixie.reduce'));

async function focusMotion(page: Page) {
  await page.locator('#sheet input[name=theme]:checked').focus();
  await page.keyboard.press('Tab');
  await expect(page.locator(motionChoice)).toBeFocused();
}

async function motionHalo(page: Page) {
  await expect.poll(() => page.locator(motionChoice).evaluate(el => {
    const label = el.closest('label')!;
    const style = getComputedStyle(label);
    const width = parseFloat(style.outlineWidth);
    const halo = width + parseFloat(style.outlineOffset);
    const box = label.getBoundingClientRect();
    const dialog = el.closest('dialog')!.getBoundingClientRect();
    const cover = document.querySelector('#sheet .sheet-top')!.getBoundingClientRect();
    return el.matches(':focus-visible') && style.outlineStyle !== 'none' && width >= 2 && halo >= 6 &&
      box.left >= Math.max(0, dialog.left) + halo - 1 &&
      box.right <= Math.min(innerWidth, dialog.right) - halo + 1 &&
      box.top >= Math.max(cover.bottom, dialog.top) + halo - 1 &&
      box.bottom <= Math.min(innerHeight, dialog.bottom) - halo + 1;
  })).toBe(true);
}

test('A07: keyboard preference in the docked sheet persists through reload and back, never overrides OS reduce', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await visit(page, '/vi/docs/?platform=windows', 390, 844);
  await motionState(page, false);
  await bottom(page);
  await docked(page);
  const opener = page.locator(menu);
  const checkbox = page.locator(motionChoice);
  await opener.press('Enter');
  await modal(page, opener);
  await focusMotion(page);
  await expect(checkbox).not.toBeChecked();
  await page.keyboard.press('Space');
  await expect(checkbox).toBeChecked();
  await expect(checkbox).toBeFocused();
  await motionState(page, true);
  expect(await savedMotion(page)).toBe('true');
  await expect(page.locator('#sheet:modal')).toBeVisible();

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.keyboard.press('Space');
  await expect(checkbox).not.toBeChecked();
  await expect(checkbox).toBeFocused();
  expect(await savedMotion(page)).toBe('false');
  await motionState(page, true);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await motionState(page, false);
  await page.keyboard.press('Space');
  await motionState(page, true);
  await page.keyboard.press('Escape');
  await restored(page, opener);
  await docked(page);

  await page.reload({ waitUntil: 'domcontentloaded' });
  await motionState(page, true);
  await opener.press('Enter');
  await expect(checkbox).toBeChecked();
  await expect(page.locator('#sheet-download')).toHaveAttribute('href', '/vi/download/?platform=windows');
  await page.locator('#sheet-download').press('Enter');
  await expect(page).toHaveURL(/\/vi\/download\/\?platform=windows$/);
  await motionState(page, true);
  await opener.press('Enter');
  await focusMotion(page);
  await page.keyboard.press('Space');
  await motionState(page, false);
  expect(await savedMotion(page)).toBe('false');
  await page.goBack({ waitUntil: 'domcontentloaded' });
  await expect(page).toHaveURL(/\/vi\/docs\/\?platform=windows$/);
  await motionState(page, false);
  await opener.press('Enter');
  await expect(checkbox).not.toBeChecked();
  await expect(page.locator('html')).toHaveAttribute('data-os', 'windows');
});

test('A07: only an exact stored true reduces motion before the module loads', async ({ page }) => {
  test.setTimeout(60_000);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await visit(page, '/en/docs/', 390, 844);
  const modules = '**/_astro/*.js';
  for (const raw of ['true', 'false', 'TRUE']) {
    const held = new Set<string>();
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    await page.evaluate(raw => localStorage.setItem('vixie.reduce', raw), raw);
    await page.route(modules, async route => {
      if (route.request().resourceType() !== 'script') return route.continue();
      held.add(route.request().url());
      await gate;
      await route.continue();
    });
    try {
      await page.reload({ waitUntil: 'commit' });
      const module = page.locator('script[type="module"][src^="/_astro/"]').first();
      const src = new URL((await module.getAttribute('src'))!, page.url()).href;
      await expect.poll(() => held.has(src)).toBe(true);
      await expect.poll(() => page.evaluate(() => document.readyState)).toBe('interactive');
      await motionState(page, raw === 'true');
      await expect(page.locator(language)).toHaveAccessibleName(languages.vi);
      await expect(page.locator('[data-menu]:visible:not(:disabled):not([aria-disabled="true"])')).toHaveCount(0);
    } finally {
      release();
      await page.unrouteAll({ behavior: 'wait' });
    }
    await page.waitForLoadState('domcontentloaded');
    await page.locator(menu).press('Enter');
    if (raw === 'true') await expect(page.locator(motionChoice)).toBeChecked();
    else await expect(page.locator(motionChoice)).not.toBeChecked();
    expect(await savedMotion(page)).toBe(raw);
  }
});

test('A07: blocked storage leaves a usable in-page preference, with OS reduce still mandatory', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(() => {
    const read = Storage.prototype.getItem;
    const write = Storage.prototype.setItem;
    Storage.prototype.getItem = function (key) {
      if (key === 'vixie.reduce') throw new DOMException('Storage denied', 'SecurityError');
      return read.call(this, key);
    };
    Storage.prototype.setItem = function (key, value) {
      if (key === 'vixie.reduce') throw new DOMException('Storage denied', 'SecurityError');
      write.call(this, key, value);
    };
  });
  await visit(page, '/en/docs/?platform=android', 390, 844);
  await motionState(page, false);
  await page.locator(menu).press('Enter');
  await focusMotion(page);
  await page.keyboard.press('Space');
  await expect(page.locator(motionChoice)).toBeChecked();
  await expect(page.locator(motionChoice)).toBeFocused();
  await motionState(page, true);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.keyboard.press('Space');
  await expect(page.locator(motionChoice)).not.toBeChecked();
  await motionState(page, true);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await motionState(page, false);
  await expect(page.locator('#sheet-download')).toHaveAttribute('href', '/en/download/?platform=android');
  await page.keyboard.press('Escape');
  await restored(page, page.locator(menu));
});

test.describe('A07 motion setting on touch', () => {
  test.use({ hasTouch: true, reducedMotion: 'no-preference' });

  test('320px with 200% text keeps both localized names, hint, hit target and focus halo', async ({ page }) => {
    test.setTimeout(60_000);
    for (const [locale, name, hint] of [
      ['en', 'Reduce motion', 'When off, this site follows your device.'],
      ['vi', 'Giảm chuyển động', 'Khi tắt, trang dùng cài đặt của thiết bị.'],
    ] as const) {
      await visit(page, '/' + locale + '/docs/', 320, 720, 200);
      const opener = page.locator(menu);
      await opener.tap();
      await modal(page, opener);
      const label = page.locator(motionRow);
      const checkbox = page.getByRole('checkbox', { name, exact: true });
      await expect(checkbox).toHaveId(motionChoice.slice(1));
      await expect(checkbox).toHaveAccessibleDescription(hint);
      await expect(page.locator(motionHint)).toHaveText(hint);
      await expect(label).toHaveAttribute('data-motion-owner', 'A07');
      await targets(page.locator('#sheet .appearance'));
      const checked = await checkbox.isChecked();
      await label.tap();
      if (checked) await expect(checkbox).not.toBeChecked();
      else await expect(checkbox).toBeChecked();
      await motionState(page, !checked);
      await page.keyboard.press('Tab');
      await focusMotion(page);
      await motionHalo(page);
      await page.keyboard.press('Escape');
      await restored(page, opener);
    }
  });
});

test('A07: reducing and restoring motion during a platform swap does not replay its cut', async ({ page }) => {
  test.setTimeout(60_000);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await visit(page, '/en/?platform=android', 390, 844);
  const scene = page.locator('#device_comparison figure.wallpaper_contact');
  const picture = scene.locator('img.wallpaper');
  const windowsAlt = (await picture.getAttribute('data-alt-windows'))!;
  const hasStill = Boolean(await picture.getAttribute('data-windows'));
  if (review) expect(hasStill).toBe(true);
  await scene.scrollIntoViewIfNeeded();
  if (hasStill) await expect(scene).toHaveAttribute('data-ready', 'android');

  // Hold an authentic candidate decode; no new source, artwork or animation
  // is injected. Public builds must still change the textual fallback.
  await picture.evaluate((element, hasStill) => {
    const img = element as HTMLImageElement;
    const scene = img.closest('figure')!;
    const probe = { decoding: false, cuts: 0 };
    Reflect.set(scene, '__testMotionSwap', probe);
    const watcher = new MutationObserver(records => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node instanceof Element && node.matches('.outgoing,.match-seam')) probe.cuts++;
        }
      }
    });
    watcher.observe(scene, { childList: true, subtree: true });
    if (!hasStill) return;
    const url = new URL(img.dataset.windows!, location.href).href;
    const decode = HTMLImageElement.prototype.decode;
    HTMLImageElement.prototype.decode = async function () {
      if (this === img || this.src !== url) return decode.call(this);
      probe.decoding = true;
      const release = new Promise<void>(resolve => {
        window.addEventListener('test-release-motion-swap', () => resolve(), { once: true });
      });
      await Promise.all([decode.call(this), release]);
    };
    window.addEventListener('test-release-motion-swap', () => {
      HTMLImageElement.prototype.decode = decode;
    }, { once: true });
  }, hasStill);
  const release = () => page.evaluate(() => window.dispatchEvent(new Event('test-release-motion-swap')));
  const choice = page.locator('input[name=compare][value=windows]');
  try {
    await page.locator('input[name=compare][value=android]').press('ArrowRight');
    await expect(choice).toBeFocused();
    await expect(choice).toBeChecked();
    await expect(page.locator('html')).toHaveAttribute('data-os', 'windows');
    await scene.scrollIntoViewIfNeeded();
    if (hasStill) {
      await expect.poll(() => scene.evaluate(el => Reflect.get(el, '__testMotionSwap').decoding)).toBe(true);
      await expect(scene).toHaveAttribute('data-picture', 'android');
      await expect(scene).toHaveAttribute('aria-busy', 'true');
    }
    await docked(page);
    const opener = page.locator(menu);
    await opener.press('Enter');
    await modal(page, opener);
    await focusMotion(page);
    const checkbox = page.locator(motionChoice);
    await page.keyboard.press('Space');
    await motionState(page, true);
    await expect(checkbox).toBeChecked();
    await expect(checkbox).toBeFocused();
    await page.keyboard.press('Space');
    await motionState(page, false);
    await expect(checkbox).not.toBeChecked();
    await expect(checkbox).toBeFocused();

    await release();
    await expect(scene).toHaveAttribute('data-picture', 'windows');
    if (hasStill) {
      await expect(scene).toHaveAttribute('data-ready', 'windows');
      await expect(picture).toHaveAttribute('alt', windowsAlt);
    } else {
      await expect(scene.locator('.image-fallback [data-description]')).toHaveText(windowsAlt);
    }
    await settle(page);
    expect(await scene.evaluate(el => Reflect.get(el, '__testMotionSwap').cuts)).toBe(0);
    await expect(scene.locator('.outgoing,.match-seam')).toHaveCount(0);
    await expect(checkbox).toBeFocused();
    await expect(choice).toBeChecked();
    await expect(page.locator('#sheet-download')).toHaveAttribute('href', '/en/download/?platform=windows');
    await page.keyboard.press('Escape');
    await restored(page, opener);
  } finally {
    await release();
  }
});

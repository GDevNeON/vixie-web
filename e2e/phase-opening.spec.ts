import { createHash } from 'node:crypto';
import { lstatSync, readFileSync } from 'node:fs';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { en, vi } from '../src/i18n/phase';

const dictionary = { en, vi };
const devices = { android: 'Android', windows: 'Windows' };
type OS = keyof typeof devices;
type Locale = keyof typeof dictionary;
type View = [width: number, height: number];
const locales = ['en', 'vi'] as const;
const platforms = ['android', 'windows'] as const;
const opposite = (os: OS) => os === 'android' ? 'windows' : 'android';
const home = '#wallpaper_intro';
const intro = home + ' .platforms.intro';
const download = home + ' a[data-download]';
const frame = ['wallpaper_intro', 'companion_response', 'device_comparison', 'wallpaper_setup', 'cost_and_download'];
const b10 = 'Đưa nhân vật về màn hình của bạn';

// The Playwright projects own disjoint resize ranges. Keep each project useful
// on its own: it always starts on a real phone, tablet or desktop breakpoint.
const sizes: Record<string, View[]> = {
  'chromium-phone': [[390, 844], [320, 568], [360, 640], [375, 667], [500, 850], [501, 850]],
  'chromium-tablet': [[768, 1024], [760, 1024], [761, 1024], [820, 1180], [1023, 1366]],
  'chromium-desktop': [[1440, 900], [1024, 768], [1280, 720], [1366, 768]],
};
const views = (info: TestInfo) => sizes[info.project.name] ?? Object.values(sizes).flat();
const viewport = ([width, height]: View) => ({ width, height });
const at = (page: Page, os: OS) => page.locator(intro + ' input[value="' + os + '"]');
const url = (lang: Locale, os: OS) => '/' + lang + '/download/?platform=' + os;
const pending = (lang: Locale, os: OS) => dictionary[lang]['phase.pending'].replace('{os}', devices[os]);

// Do not silently replace the populated assertion with a fallback when a
// reviewed source exists. Conversely a public build must never expose it.
const known = {
  android: '1e1486dbb34ffec09c159c55d8ecbc6ea0998f07664576c20a737d3a2295fe01',
  windows: '37fb840da2ccf6cba2c2df3d0c9c0514917b7c808c1c7a237b0cb5706e366e96',
};
const eligible = new Set<OS>();
if (process.env.VIXIE_REVIEW === '1' && process.env.VIXIE_PUBLIC !== '1' &&
    process.env.VERCEL !== '1' && !Object.hasOwn(process.env, 'VERCEL_URL')) {
  for (const os of platforms) {
    const file = new URL('../src/assets/phase-01/' + os + '_wallpaper_dozing.webp', import.meta.url);
    try {
      const stat = lstatSync(file, { throwIfNoEntry: false });
      if (stat?.isFile() && stat.size < 2_000_000 &&
          createHash('sha256').update(readFileSync(file)).digest('hex') === known[os]) eligible.add(os);
    } catch { /* Unreadable source: verify the missing-art route instead. */ }
  }
}

test.use({ reducedMotion: 'reduce' });
test.setTimeout(180_000);

async function selected(page: Page, lang: Locale, os: OS, availability = pending(lang, os)) {
  const t = dictionary[lang];
  const hero = page.locator(home);
  await expect(page.locator('html')).toHaveAttribute('data-os', os);
  await expect(page.locator(intro + ' input:checked')).toHaveValue(os);
  await expect(at(page, os)).toHaveAccessibleName(new RegExp(devices[os]));
  await expect(hero.locator('h1')).toHaveAccessibleName(t[os === 'android' ? 'phase.androidTitle' : 'phase.windowsTitle']);
  await expect(hero.locator('.lead')).toHaveText(t['phase.intro']);
  const cta = page.locator(download);
  await expect(cta).toHaveCount(1);
  await expect(cta).toHaveAccessibleName(t['phase.download'] + ' · ' + devices[os]);
  await expect(cta).toHaveAttribute('href', url(lang, os));
  await expect(cta).toHaveAttribute('aria-describedby', 'availability');
  await expect(cta).toHaveAccessibleDescription(availability);
  await expect(hero.locator('#availability')).toHaveText(availability, { useInnerText: true });
  const scene = hero.locator('.opening');
  await expect(scene).toHaveAttribute('data-picture', os);
  await expect(scene).not.toHaveAttribute('data-pending');
  await expect(scene.locator('figcaption')).toHaveText(t['phase.simulation'].replace('{os}', devices[os]), { useInnerText: true });
  if (eligible.has(os)) {
    await expect(scene).toHaveAttribute('data-ready', os);
    await expect(scene.locator('img.wallpaper')).toBeVisible();
    await expect(scene.locator('img.wallpaper')).toHaveAttribute('alt', t['phase.dozing']);
    await expect(scene.locator('.image-fallback')).toBeHidden();
  } else {
    await expect(scene.locator('img.wallpaper')).not.toHaveAttribute('src');
    await expect(scene.locator('.image-fallback')).toBeVisible();
    await expect(scene.locator('[data-description]')).toHaveText(t['phase.dozing']);
    await expect(scene.locator('a[href*="#wallpaper_setup"]')).toBeVisible();
    await expect(scene.locator('a[href*="#guides"]')).toBeVisible();
  }
}

async function open(page: Page, lang: Locale, os: OS) {
  const response = await page.goto('/' + lang + '/?platform=' + os);
  expect(response?.status()).toBe(200);
  expect(await page.locator('main#main > section').evaluateAll(nodes => nodes.map(n => n.id))).toEqual(frame);
  await selected(page, lang, os);
}

async function layoutReady(page: Page, waitFonts = true) {
  await page.evaluate(async fonts => {
    if (fonts) await document.fonts.ready;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  }, waitFonts);
}

// G02 intrinsic source regions. A percentage is relative to the *remaining*
// space after cover, not to the box and not to the original bitmap.
const landmarks = {
  android: { face: [58, 32, 22, 15], eyes: [61, 37, 17, 6], hand: [12, 55, 30, 12],
    contact: [12, 56, 4, 2], lighthouse: [35, 45, 6, 6] },
  windows: { face: [69, 23, 20, 30], eyes: [72, 31, 14, 11], hand: [35, 58, 21, 17],
    contact: [35, 59, 3, 4], lighthouse: [52, 42, 5, 10] },
};

// Inspect the page, not screenshots scaled to a common size. Ignore text-zoom
// height only: painted lines, selected marks and all crops must still fit.
async function inspect(page: Page, os: OS, fit = true) {
  const issues = await page.locator(home).evaluate((hero, { os, regions, populated, fit }) => {
    const warnings: string[] = [];
    const check = (ok: boolean, what: string) => { if (!ok) warnings.push(what); };
    const one = (css: string) => hero.querySelector<HTMLElement>(css)!;
    const visible = (el: Element) => el.getClientRects().length > 0 &&
      getComputedStyle(el).visibility === 'visible' && Number(getComputedStyle(el).opacity) > 0;
    const rect = (el: Element) => el.getBoundingClientRect();
    const overlaps = (a: DOMRect, b: DOMRect, pad = 0) =>
      a.left + .5 < b.right + pad && b.left + .5 < a.right + pad &&
      a.top + .5 < b.bottom + pad && b.top + .5 < a.bottom + pad;
    const inside = (a: DOMRect, box: DOMRect) => a.left >= box.left - 1 && a.right <= box.right + 1 &&
      a.top >= box.top - 1 && a.bottom <= box.bottom + 1 && a.width > 0 && a.height > 0;
    const width = document.documentElement.clientWidth;
    const screen = new DOMRect(0, 0, width, fit ? innerHeight : document.documentElement.scrollHeight);
    const box = (el: Element, name: string) => {
      const r = rect(el);
      check(visible(el) && inside(r, screen), name + ' hidden/outside ' + [r.x, r.y, r.width, r.height]);
      return r;
    };

    check(scrollY === 0 && scrollX === 0, 'not an unscrolled opening');
    check(document.documentElement.scrollWidth <= width + 1, 'document overflow');
    check(document.documentElement.dataset.os === os, 'selection changed on resize');
    const title = box(one('h1'), 'headline');
    const lead = box(one('.lead'), 'lead');
    const labels = Array.from(hero.querySelectorAll<HTMLElement>('.intro label'));
    const cta = box(one('[data-download]'), 'Download');
    const status = box(one('#availability'), 'status');
    const cap = box(one('figcaption'), 'simulation notice');
    check(labels.length === 2, 'missing platforms');
    const choices = rect(one('.intro'));
    check(title.bottom <= lead.top + 1 && lead.bottom <= Math.min(choices.top, cta.top) + 1, 'copy order');
    const beside = width >= 620 && innerHeight <= 560 && choices.right <= cta.left + 1;
    check(choices.bottom <= cta.top + 1 || beside, 'platforms must precede Download');
    const gap = status.top - cta.bottom;
    check(Math.abs(gap - 8) <= 1, 'Download to status gap: ' + gap);
    if (width <= 1023 && innerHeight >= width) check(status.bottom <= cap.top + 1, 'art before status');
    const controls = [...labels, ...Array.from(hero.querySelectorAll<HTMLElement>('.action-bar a,.action-bar button')).filter(visible)];
    for (const [i, element] of controls.entries()) {
      const r = box(element, element.innerText);
      check(r.width >= 47.99 && r.height >= 47.99, 'target smaller than 48: ' + element.innerText);
      check(!overlaps(r, status, 6), 'focus ring touches status: ' + element.innerText);
      for (const other of controls.slice(i + 1)) {
        check(!overlaps(r, rect(other), 6), 'focus ring collision: ' + element.innerText + '/' + other.innerText);
      }
    }
    for (const label of labels) {
      const input = label.querySelector('input')!;
      const tick = label.querySelector<HTMLElement>('.check')!;
      const name = label.querySelector<HTMLElement>('.choice-name')!;
      const r = box(name, input.value);
      check(input.checked === (input.value === os) && visible(tick) === input.checked, 'incorrect selection mark');
      check(inside(r, rect(label)), 'name escapes label: ' + input.value);
      if (input.checked) check(inside(rect(tick), rect(label)) && !overlaps(r, rect(tick)), 'mark clips device name');
    }

    // Check real text fragments, including a hidden-overflow ancestor. A line
    // box can exceed the em box in Plex; do not reject natural leading.
    const text = ['h1', '.lead', '.choice-name', '[data-download]', '#availability', 'figcaption'];
    for (const el of hero.querySelectorAll<HTMLElement>(text.join(','))) {
      if (!visible(el)) continue;
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let lines = 0;
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.textContent?.trim() || !visible(node.parentElement!)) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        for (const line of range.getClientRects()) {
          if (!line.width) continue;
          lines++;
          check(inside(line, screen), 'clipped text: ' + node.textContent);
          for (let ancestor = node.parentElement; ancestor && ancestor !== hero; ancestor = ancestor.parentElement) {
            const style = getComputedStyle(ancestor);
            const r = rect(ancestor);
            if (style.overflowX !== 'visible') check(line.left >= r.left - 1 && line.right <= r.right + 1, 'x clip: ' + node.textContent);
            if (style.overflowY !== 'visible') check(line.top >= r.top - 1 && line.bottom <= r.bottom + 1, 'y clip: ' + node.textContent);
          }
        }
      }
      check(lines > 0, 'no rendered text: ' + el.className);
    }
    if (!populated) return warnings;

    const art = one('.opening .art');
    const image = one('img.wallpaper') as HTMLImageElement;
    const cut = rect(art);
    check(cut.width >= 120 && cut.height > 0 && visible(image), 'collapsed or invisible scene ' + [cut.width, cut.height]);
    check(!overlaps(cut, rect(one('.hero-copy'))), 'art overlaps protected copy');
    const style = getComputedStyle(image);
    const pos = style.objectPosition.split(' ');
    check(style.objectFit === 'cover' && pos.length === 2 && pos.every(n => n.endsWith('%')), 'expected percentage cover crop');
    check(image.naturalWidth > 0 && image.naturalHeight > 0 && image.complete, 'bitmap not decoded');
    const picture = rect(image);
    const scale = Math.max(picture.width / image.naturalWidth, picture.height / image.naturalHeight);
    const w = image.naturalWidth * scale, h = image.naturalHeight * scale;
    const x0 = picture.x + (picture.width - w) * parseFloat(pos[0]) / 100;
    const y0 = picture.y + (picture.height - h) * parseFloat(pos[1]) / 100;
    const corners = ['::before', '::after'].map((pseudo, i) => {
      const shape = getComputedStyle(art, pseudo);
      const w = parseFloat(shape.width), h = parseFloat(shape.height);
      check(shape.content !== 'none' && w > 0 && h > 0, pseudo + ' missing opposing paper cut');
      return new DOMRect(i ? cut.left : cut.right - w, i ? cut.bottom - h : cut.top, w, h);
    });
    const glyphs = Array.from(art.querySelectorAll<HTMLImageElement>('.launcher span img'));
    check(glyphs.length === 5, 'missing launcher cues');
    const icons = glyphs.map((icon, i) => {
      const r = box(icon.parentElement!, 'launcher ' + i);
      check(icon.naturalWidth > 0 && visible(icon) && rect(icon).width > 0, 'undecoded launcher ' + i);
      check(inside(r, cut) && !corners.some(c => overlaps(c, r)), 'launcher clipped ' + i);
      return r;
    });
    const strip = rect(one('.cmyk'));
    check(strip.width > 0 && strip.height > 0 && inside(strip, cut), 'missing process strip');
    for (const [name, [x, y, a, b]] of Object.entries(regions)) {
      const mark = new DOMRect(x0 + x * w / 100, y0 + y * h / 100, a * w / 100, b * h / 100);
      check(inside(mark, cut) && inside(mark, screen), name + ' outside crop/viewport ' + [mark.left, mark.top, mark.right, mark.bottom]);
      check(![...corners, ...icons, cap, strip].some(r => overlaps(r, mark)), 'obscured ' + name);
    }
    return warnings;
  }, { os, regions: landmarks[os], populated: eligible.has(os), fit });
  expect(issues, os + ', ' + JSON.stringify(page.viewportSize())).toEqual([]);
}

async function zoom(page: Page, percent: 100 | 200) {
  await page.evaluate(value => { document.documentElement.style.fontSize = value + '%'; }, percent);
  await layoutReady(page);
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe(percent === 200 ? '32px' : '16px');
}

async function measure(page: Page, size: View, os: OS, fit = true) {
  await page.setViewportSize(viewport(size));
  await layoutReady(page);
  await inspect(page, os, fit);
}

test('H.populated', async ({ page }, info) => {
  const range = views(info);
  for (const lang of locales) for (const os of platforms) {
    for (const colorScheme of ['light', 'dark'] as const) for (const reducedMotion of ['reduce', 'no-preference'] as const) {
      await test.step([lang, os, colorScheme, reducedMotion].join(' / '), async () => {
        await page.emulateMedia({ colorScheme, reducedMotion });
        await page.setViewportSize(viewport(range[0]));
        await open(page, lang, os);
        expect(await page.locator('html').evaluate(el => el.classList.contains('dark'))).toBe(colorScheme === 'dark');
        // Wait for the real finite entrance, not unrelated page animations.
        await page.locator(home).evaluate(async el => {
          await document.fonts.ready;
          await new Promise(resolve => requestAnimationFrame(resolve));
          await Promise.allSettled(el.getAnimations({ subtree: true })
            .filter(a => a.playState === 'running' && Number.isFinite(a.effect?.getComputedTiming().endTime))
            .map(a => a.finished));
        });
        for (const size of range) await measure(page, size, os);
        await selected(page, lang, os);
        expect(await page.evaluate(() => localStorage.getItem('vixie.platform'))).toBeNull();
      });
    }
  }
});

test('H.overflow', async ({ page }, info) => {
  const range = [...views(info)];
  if (info.project.name === 'chromium-tablet') range.push([844, 390]);
  if (info.project.name === 'chromium-phone') range.push([667, 375]);
  // A deliberately held font must not prevent the fallback face from painting.
  let unblock!: () => void;
  const gate = new Promise<void>(resolve => { unblock = resolve; });
  let requests = 0;
  await page.route('**/*.woff2', async route => {
    requests++;
    await gate;
    await route.continue();
  });
  const first = range[0];
  await page.setViewportSize(viewport(first));
  try {
    await page.goto('/vi/?platform=android', { waitUntil: 'domcontentloaded' });
    await selected(page, 'vi', 'android');
    await layoutReady(page, false);
    expect(requests).toBeGreaterThan(0);
    expect(await page.evaluate(() => document.fonts.status)).toBe('loading');
    await inspect(page, 'android', false);
  } finally { unblock(); }
  await layoutReady(page);
  expect(await page.evaluate(() => document.fonts.check('600 40px "IBM Plex Sans"', 'Chạm tay'))).toBeTruthy();
  await inspect(page, 'android');
  await page.unroute('**/*.woff2');
  await page.route('**/*.woff2', route => route.abort());
  for (const os of platforms) {
    await open(page, 'en', os);
    await layoutReady(page);
    expect(await page.evaluate(() => Array.from(document.fonts).some(face => face.status === 'error'))).toBeTruthy();
    await inspect(page, os, false);
  }
  await page.unroute('**/*.woff2');
  for (const lang of locales) for (const os of platforms) {
    await open(page, lang, os);
    for (const size of range) {
      await measure(page, size, os, size[0] !== 667);
      await zoom(page, 200);
      await inspect(page, os, false);
      await zoom(page, 100);
    }
  }
});

test('H.long-text', async ({ page }, info) => {
  for (const os of platforms) for (const lang of locales) {
    await open(page, lang, os);
    const title = page.locator('h1 [data-for="' + os + '"]');
    const normal = dictionary[lang][os === 'android' ? 'phase.androidTitle' : 'phase.windowsTitle'];
    // Transient browser-only fixture, never replace production copy or write
    // stress strings to the site. Exercise composed and decomposed marks.
    for (const text of lang === 'en' ? [normal] : [b10, b10.normalize('NFD'), normal.normalize('NFD')]) {
      await title.evaluate((node, value) => { node.textContent = value; }, text);
      for (const size of views(info)) {
        await measure(page, size, os);
        await expect(page.locator('h1')).toHaveAccessibleName(text);
        await zoom(page, 200);
        await inspect(page, os, false);
        expect(await title.textContent()).toBe(text);
        await zoom(page, 100);
      }
    }
  }
});

test('C.error', async ({ page }, info) => {
  const [width, height] = views(info)[0];
  const suggested = width <= 760 ? 'android' : 'windows';
  await page.setViewportSize({ width, height });
  await page.addInitScript(() => {
    if (location.search === '?platform=stale') localStorage.setItem('vixie.platform', 'obsolete');
  });
  let failed = 0;
  await page.route('**/release-news.json', async route => {
    failed++;
    await route.fulfill({ status: 503, body: '' });
  });
  for (const lang of locales) {
    const unknown = (os: OS) => dictionary[lang]['phase.unverified'].replace('{os}', devices[os]);
    for (const os of [opposite(suggested), suggested] as const) {
      await page.goto('/' + lang + '/?platform=stale');
      await selected(page, lang, suggested, unknown(suggested));
      expect(await page.evaluate(() => localStorage.getItem('vixie.platform'))).toBe('obsolete');
      if (os !== suggested) await at(page, os).check();
      await selected(page, lang, os, unknown(os));
      await page.locator(download).click();
      await expect(page).toHaveURL(url(lang, os));
      await expect(page.locator('[name="download"]:checked')).toHaveValue(os);
      for (const key of platforms) {
        await expect(page.locator('[data-status="' + key + '"]')).toHaveText(unknown(key));
      }
      await expect(page.locator('a[download]')).toHaveCount(0);
    }
  }
  expect(failed).toBeGreaterThanOrEqual(4);
});

async function focusRing(page: Page, selector: string) {
  const active = page.locator(selector);
  await expect(active).toBeFocused();
  const marks = await active.evaluate(node => {
    const target = node.closest('label') ?? node;
    const style = getComputedStyle(target);
    const r = target.getBoundingClientRect();
    const room = parseFloat(style.outlineOffset) + parseFloat(style.outlineWidth);
    const ring = new DOMRect(r.left - room, r.top - room, r.width + 2 * room, r.height + 2 * room);
    const others = [...document.querySelectorAll<HTMLElement>('.hero .intro label, .hero .action-bar :is(a,button)')];
    return {
      keyboard: node.matches(':focus-visible'),
      width: style.outlineWidth, offset: style.outlineOffset, stroke: style.outlineStyle,
      inside: ring.x >= -1 && ring.right <= innerWidth + 1 && ring.top >= -1 && ring.bottom <= innerHeight + 1,
      clear: others.filter(el => el !== target && el.getClientRects().length).every(el => {
        const b = el.getBoundingClientRect();
        return b.left >= ring.right - .5 || b.right <= ring.left + .5 || b.top >= ring.bottom - .5 || b.bottom <= ring.top + .5;
      }),
    };
  });
  expect(marks).toEqual({ keyboard: true, width: '2px', offset: '4px', stroke: 'solid', inside: true, clear: true });
}

test('C.overflow', async ({ page }, info) => {
  const range = views(info);
  const start = range[0];
  await page.setViewportSize(viewport(start));
  const initial = start[0] <= 760 ? 'android' : 'windows';
  const chosen = opposite(initial);
  await page.goto('/vi/');
  await selected(page, 'vi', initial);
  await at(page, initial).focus();
  await page.keyboard.press(initial === 'android' ? 'ArrowRight' : 'ArrowLeft');
  await selected(page, 'vi', chosen);
  expect(await page.evaluate(() => localStorage.getItem('vixie.platform'))).toBe(chosen);
  expect(new URL(page.url()).searchParams.get('platform')).toBe(chosen);
  const checked = intro + ' input:checked';
  for (const size of range) {
    await measure(page, size, chosen);
    await focusRing(page, checked);
    await page.keyboard.press('Tab');
    await focusRing(page, download);
    await page.keyboard.press('Shift+Tab');
    await focusRing(page, checked);
  }
  // Keep the real DOM, query, preference and radio group through the
  // 760/761 crossing. A direct URL override does not overwrite the choice.
  await measure(page, initial === 'windows' ? [390, 844] : [1440, 900], chosen);
  await page.goto('/vi/');
  await selected(page, 'vi', chosen);
  await open(page, 'vi', initial);
  expect(await page.evaluate(() => localStorage.getItem('vixie.platform'))).toBe(chosen);

  // Exercise the container threshold, not the viewport breakpoint. At one
  // CSS pixel below 18rem the comparison must come after the status.
  const slot = page.locator(home + ' .action-slot');
  await slot.evaluate(el => { el.style.inlineSize = 'calc(18rem - 1px)'; });
  await layoutReady(page);
  await expect(slot.locator('.comparison-link')).toBeVisible();
  const wrapped = await slot.evaluate(el => {
    const status = el.querySelector('#availability')!.getBoundingClientRect();
    const compare = el.querySelector('.comparison-link')!.getBoundingClientRect();
    return { width: el.getBoundingClientRect().width, below: compare.top >= status.bottom };
  });
  expect(wrapped).toEqual({ width: 287, below: true });
  await inspect(page, initial, false);
});

test('C.long-text', async ({ page }, info) => {
  // A split availability result exercises the longer genuine two-device line,
  // without manufacturing any installer, download or change in product data.
  await page.route('**/release-news.json', route => route.fulfill({
    json: { platforms: { android: 'available', windows: 'unverified' }, news: [] },
  }));
  for (const lang of locales) {
    const t = dictionary[lang];
    const longStatus = 'Android · ' + t['phase.available'] + ' / Windows · ' + t['phase.unverified'].replace('{os}', 'Windows');
    await page.goto('/' + lang + '/?platform=android');
    for (const os of platforms) {
      if (os === 'windows') await at(page, os).check();
      await selected(page, lang, os, longStatus);
      const hint = t[os === 'android' ? 'phase.androidHint' : 'phase.windowsHint'];
      const choice = page.locator('.platforms.compare input[value="' + os + '"]');
      await expect(choice).toBeChecked();
      await expect(choice).toHaveAccessibleName(devices[os]);
      await expect(choice).toHaveAccessibleDescription(hint);
      for (const size of views(info)) {
        await measure(page, size, os, false);
        await zoom(page, 200);
        await inspect(page, os, false);
        await expect(page.locator(download)).toHaveAccessibleDescription(longStatus);
        await expect(page.locator(download)).toHaveAccessibleName(t['phase.download'] + ' · ' + devices[os]);
        await zoom(page, 100);
      }
    }
  }
});

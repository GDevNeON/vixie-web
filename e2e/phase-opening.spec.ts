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

// Pin the approved other pose independently of renderer output. Removal or
// replacement exercises the real static/dozing branch, not a changed test.
const awakeSources = {
  android:'5ca0057915f40a2eab54fbf081d820e5d683cf95c05d9991e6b86035da11da6d',
  windows:'34b4082b832330fa8195e55c4013ef0581470d96a092e50b367d0cc6a08b2a36',
};
const openingPair = new Set([...eligible].filter(os => {
  try {
    const file = new URL('../src/assets/phase-01/' + os + '_wallpaper_contact.webp', import.meta.url);
    const stat = lstatSync(file, { throwIfNoEntry:false });
    return !!stat?.isFile() && stat.size < 2_000_000 &&
      createHash('sha256').update(readFileSync(file)).digest('hex') === awakeSources[os];
  } catch { return false; }
}));
const answerKey = (os: OS) => os === 'android' ? 'phase.openingAwakeAndroid' : 'phase.openingAwakeWindows';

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
  const scene = hero.locator('.opening[data-home-opening]');
  await expect(scene).toHaveAttribute('data-picture', os);
  await expect(scene).not.toHaveAttribute('data-pending');
  await expect(hero.locator('.hero-copy > p.opening-context')).toHaveText(
    t[eligible.has(os) ? 'phase.openingGesture' : 'phase.openingGestureWithheld'], { useInnerText: true },
  );
  if (eligible.has(os)) {
    await expect(scene).toHaveAttribute('data-ready', os);
    await expect(scene.locator('figcaption')).toBeVisible();
    await expect(scene.locator('figcaption')).toHaveText(t['phase.openingCaption'].replace('{os}', devices[os]), { useInnerText: true });
    await expect(scene.locator('img.wallpaper')).toBeVisible();
    const meaning = await scene.evaluate(figure => {
      const original = figure.querySelector<HTMLImageElement>('img.wallpaper')!;
      return { alt:original.alt, awake:figure.dataset.openingPose === 'awake' };
    });
    expect(meaning.alt).toBe(t[meaning.awake ? answerKey(os) : 'phase.dozing']);
    if (meaning.awake) expect(openingPair.has(os)).toBe(true);
    await expect(scene.locator('.image-fallback')).toBeHidden();
  } else {
    await expect(scene.locator('img.wallpaper')).not.toHaveAttribute('src');
    await expect(scene.locator('figcaption')).toBeVisible();
    await expect(scene.locator('figcaption')).toHaveText(t['phase.openingCaption'].replace('{os}', devices[os]), { useInnerText: true });
    await openingRecovery(page, lang, os, 'phase.openingWithheld');
  }
}

async function openingRecovery(page: Page, lang: Locale, os: OS, reason: 'phase.openingWithheld' | 'phase.imageError' | 'phase.imageLoading') {
  const t = dictionary[lang];
  const fallback = page.locator(home + ' [data-home-opening] .image-fallback');
  await expect(fallback).toBeVisible();
  await expect(fallback.locator('[data-description]')).toHaveText(t['phase.dozing']);
  const loading = reason === 'phase.imageLoading';
  const message = fallback.locator('[data-image-status="' + (loading ? 'loading' : 'unavailable') + '"]');
  await expect(message).toBeVisible();
  await expect(message).toHaveText(t[reason], { useInnerText: true });
  await expect(fallback.locator('[data-image-status="' + (loading ? 'unavailable' : 'loading') + '"]')).toBeHidden();
  await expect(fallback.locator('a[href]')).toHaveCount(1);
  await expect(fallback.getByRole('link', { name: t['phase.seeGuide'], exact: true }))
    .toHaveAttribute('href', '/' + lang + '/docs/?platform=' + os + '#guides');
  return fallback;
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
    const documentBounds = new DOMRect(0, 0, width, document.documentElement.scrollHeight);
    const screen = fit ? new DOMRect(0, 0, width, innerHeight) : documentBounds;
    const box = (el: Element, name: string, bounds = screen) => {
      const r = rect(el);
      check(visible(el) && inside(r, bounds), name + ' hidden/outside ' + [r.x, r.y, r.width, r.height]);
      return r;
    };

    check(scrollY === 0 && scrollX === 0, 'not an unscrolled opening');
    check(document.documentElement.scrollWidth <= width + 1, 'document overflow');
    check(document.documentElement.dataset.os === os, 'selection changed on resize');
    const heading = one('h1');
    const paintedTitle = box(heading, 'painted headline');
    const headingCSS = getComputedStyle(heading);
    const m = new DOMMatrixReadOnly(headingCSS.transform === 'none' ? undefined : headingCSS.transform);
    const [ox, oy] = headingCSS.transformOrigin.split(' ').map(value => parseFloat(value));
    check(m.a >= .919 && m.a <= 1.001 && m.d === 1 && m.b === 0 && m.c === 0 &&
      Math.abs(m.e) <= .01 && m.f >= 0 && m.f <= 22 && Number(headingCSS.opacity) === 1,
    'headline transform is not the bounded readable opening cue');
    // The authored H1 paint is narrower/moved; compare copy flow to its unchanged layout box.
    const title = new DOMRect(paintedTitle.x - (1 - m.a) * ox - m.e, paintedTitle.y - (1 - m.d) * oy - m.f,
      paintedTitle.width / m.a, paintedTitle.height / m.d);
    check(inside(title, screen), 'headline layout outside opening');
    const lead = box(one('.lead'), 'lead');
    const labels = Array.from(hero.querySelectorAll<HTMLElement>('.intro label'));
    const cta = box(one('[data-download]'), 'Download');
    const status = box(one('#availability'), 'status');
    const context = box(one('.hero-copy > p.opening-context'), 'opening context');
    const cap = box(one('figcaption'), 'wallpaper preview notice');
    const recovery = populated ? null : box(one('.image-fallback'), 'opening recovery', documentBounds);
    check(context.bottom <= title.top + 1, 'opening context must precede h1');
    check(labels.length === 2, 'missing platforms');
    const choices = rect(one('.intro'));
    check(title.bottom <= lead.top + 1 && lead.bottom <= Math.min(choices.top, cta.top) + 1, 'copy order');
    const beside = width >= 620 && innerHeight <= 560 && choices.right <= cta.left + 1;
    check(choices.bottom <= cta.top + 1 || beside, 'platforms must precede Download');
    const gap = status.top - cta.bottom;
    check(Math.abs(gap - 8) <= 1, 'Download to status gap: ' + gap);
    if (width <= 1023 && innerHeight >= width) check(status.bottom <= (recovery ?? cap).top + 1, 'art before status');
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
    const text = ['h1', '.hero-copy > p.opening-context', '.lead', '.choice-name', '[data-download]', '#availability', 'figcaption', '.opening .image-fallback :is(p,a)'];
    for (const el of hero.querySelectorAll<HTMLElement>(text.join(','))) {
      if (!visible(el)) continue;
      const textBounds = recovery && el.closest('.opening .image-fallback') ? documentBounds : screen;
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let lines = 0;
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.textContent?.trim() || !visible(node.parentElement!)) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        for (const line of range.getClientRects()) {
          if (!line.width) continue;
          lines++;
          check(inside(line, textBounds), 'clipped text: ' + node.textContent);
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
    const image = one('img.wallpaper:not(.outgoing)') as HTMLImageElement;
    const cut = rect(art);
    check(cut.width >= 120 && cut.height > 0 && visible(image), 'collapsed or invisible scene ' + [cut.width, cut.height]);
    // The approved opening is a wallpaper plane behind live controls, not
    // a side poster. Keep the original G02 crop checks below unchanged.
    const stage = rect(hero);
    const artCSS = getComputedStyle(art);
    const scrim = getComputedStyle(hero, '::after');
    const artLevel = Number(artCSS.zIndex), scrimLevel = Number(scrim.zIndex);
    const placed = (node: Element) => {
      for (let item: Element | null = node; item && item !== hero; item = item.parentElement) {
        const css = getComputedStyle(item);
        if (css.position !== 'static' && css.zIndex !== 'auto') return Number(css.zIndex);
      }
      return 0;
    };
    check(hero.classList.contains('hero-wallpaper') && artCSS.position === 'absolute' &&
      art.offsetParent === hero && inside(cut, stage), 'wallpaper is not the opening background plane');
    check(Math.abs(cut.left + cut.right - stage.left - stage.right) <= 2 &&
      Math.abs(cut.top + cut.bottom - stage.top - stage.bottom) <= 2, 'wallpaper plane is not centered in the stage');
    if (fit) check(overlaps(cut, title) || overlaps(cut, lead), 'wallpaper lies outside the opening copy');
    const expected = image.dataset[os];
    check(art.querySelectorAll('img.wallpaper:not(.outgoing)').length === 1 && !!expected &&
      image.currentSrc === new URL(expected, document.baseURI).href, 'expected one selected wallpaper derivative');
    check(['left', 'right', 'top', 'bottom'].every(edge =>
      Math.abs(parseFloat(scrim.getPropertyValue(edge))) <= 1) &&
      scrim.content !== 'none' && scrim.position === 'absolute' && scrim.backgroundImage === 'none' &&
      artCSS.pointerEvents === 'none' && scrim.pointerEvents === 'none' &&
      Number.isFinite(artLevel) && scrimLevel > artLevel, 'missing noninteractive stage scrim above the wallpaper');
    for (const node of [one('h1'), one('.hero-copy > p.opening-context'), one('.lead'), one('#availability'), one('figcaption'), ...controls]) {
      check(placed(node) > scrimLevel, 'foreground not above the wallpaper scrim: ' + node.className);
    }
    for (const control of controls) {
      const r = rect(control);
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      if (x < 0 || x >= width || y < 0 || y >= innerHeight) continue; // 200% may need native scrolling.
      const hit = document.elementFromPoint(x, y);
      check(hit !== null && control.contains(hit), 'wallpaper intercepts control center: ' + control.innerText);
    }

    // Conservative contrast proof for arbitrary artwork pixels. Composite
    // the real painted scrim over black/white endpoints, then each solid
    // foreground backing. If ink luminance falls between those endpoints,
    // some image pixel can match it exactly (1:1), even if the ends pass.
    const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
    function channels(color: string) {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 1, 1);
      return Array.from(ctx.getImageData(0, 0, 1, 1).data, value => value / 255);
    }
    const overlay = (fg: number[], bg: number[]) => bg.map((value, i) => i < 3 ? fg[i] * fg[3] + value * (1 - fg[3]) : 1);
    const luminance = (rgb: number[]) => [0.2126, 0.7152, 0.0722].reduce((sum, weight, i) => {
      const value = rgb[i];
      return sum + weight * (value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4);
    }, 0);
    const tint = channels(scrim.backgroundColor);
    tint[3] *= Number(scrim.opacity);
    const backdrop = [overlay(tint, [0, 0, 0, 1]), overlay(tint, [1, 1, 1, 1])];
    const overlayText = '.hero-copy h1 > [data-for], .hero-copy [data-opening-context], .lead, .intro .choice-name, .action-bar a, #availability, figcaption';
    for (const item of hero.querySelectorAll<HTMLElement>(overlayText)) {
      if (!visible(item)) continue;
      const layers: number[][] = [];
      for (let node: HTMLElement | null = item; node && node !== hero; node = node.parentElement) {
        const css = getComputedStyle(node);
        check(css.backgroundImage === 'none' && Number(css.opacity) === 1, 'unmeasured text backing: ' + item.className);
        const paint = channels(css.backgroundColor);
        layers.unshift(paint);
        if (paint[3] === 1) break;
      }
      const [dark, light] = backdrop.map(pixel => layers.reduce((bg, fg) => overlay(fg, bg), pixel));
      const ink = channels(getComputedStyle(item).color);
      const inkL = luminance(ink), darkL = luminance(dark), lightL = luminance(light);
      const contrast = inkL >= darkL && inkL <= lightL ? 1 : Math.min(...[dark, light].map(paper => {
        const a = luminance(overlay(ink, paper)), b = luminance(paper);
        return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
      }));
      check(contrast >= 4.5, 'wallpaper copy contrast below 4.5:1: ' + item.innerText.trim() + ' ' + contrast.toFixed(2));
    }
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
      const x = i ? cut.left + parseFloat(shape.left) : cut.right - parseFloat(shape.right) - w;
      const y = i ? cut.bottom - parseFloat(shape.bottom) - h : cut.top + parseFloat(shape.top);
      const mark = new DOMRect(x, y, w, h);
      check(inside(mark, cut) && !overlaps(mark, cap), pseudo + ' paper cut overlaps the caption or leaves the photo');
      if (i) check(w === 1 && h > w, 'caption-side paper cut is not vertical');
      return mark;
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
      if (size[0] === 844 && size[1] === 390) for (const choice of platforms) {
        const word = devices[choice];
        const fragments = await page.locator(intro + ' #intro-' + choice + '-name').evaluate((name, word) => {
          const text = Array.from(name.childNodes).find((node): node is Text => node instanceof Text && node.data.trim() === word);
          if (!text) return 0;
          const start = text.data.indexOf(word);
          const range = document.createRange();
          range.setStart(text, start);
          range.setEnd(text, start + word.length);
          return Array.from(range.getClientRects()).filter(rect => rect.width > 0 && rect.height > 0).length;
        }, word);
        expect(fragments, `${lang} / ${os}: ${word} stays whole at 844×390 / 100%`).toBe(1);
      }
      await zoom(page, 200);
      if (lang === 'en' && size[0] === 320 && size[1] === 568) await test.step(`H.text-stress: ${os} / 320px / 32px root`, async () => {
        const heading = page.getByRole('heading', { level: 1 });
        const expected = dictionary.en[os === 'android' ? 'phase.androidTitle' : 'phase.windowsTitle'];
        await expect(heading).toHaveCount(1);
        await expect(heading).toHaveAccessibleName(expected);
        await expect(heading).toHaveCSS('font-size', '72px');
        const title = heading.locator(`[data-for="${os}"]`);
        await expect(title).toHaveCSS('font-size', '72px');
        const { before, after, splitOther, overflow } = await title.evaluate((node, expected) => {
          const text = node.firstChild;
          const word = 'com\u00adpanion’s';
          const start = text instanceof Text ? text.data.indexOf(word) : -1;
          if (!(text instanceof Text) || start < 0 || text.data.replace('\u00ad', '') !== expected) {
            throw new Error('Expected original headline with its one discretionary lexical break');
          }
          const tops = (start: number, end: number) => {
            const range = document.createRange();
            const lines = new Set<number>();
            for (let i = start; i < end; i++) {
              range.setStart(text, i);
              range.setEnd(text, i + 1);
              // Chromium can include the preceding line's soft hyphen.
              const glyph = Array.from(range.getClientRects()).filter(r => r.width > 0 && r.height > 0).at(-1);
              if (!glyph) return [];
              lines.add(glyph.top);
            }
            return Array.from(lines);
          };
          const splitOther = Array.from(text.data.matchAll(/\S+/gu)).filter(m => m[0] !== word)
            .filter(m => tops(m.index, m.index + m[0].length).length !== 1).map(m => m[0]);
          const { scrollWidth, clientWidth } = document.documentElement;
          return { before: tops(start, start + 3), after: tops(start + 4, start + word.length), splitOther, overflow: scrollWidth - clientWidth };
        }, expected);
        expect(before, 'com on one painted line').toHaveLength(1);
        expect(after, 'panion’s on one painted line').toHaveLength(1);
        expect(after[0], 'real break at the discretionary hyphen').toBeGreaterThan(before[0] + 1);
        expect(splitOther, 'all other words remain whole').toEqual([]);
        expect(overflow, 'no document horizontal overflow').toBe(0);
      });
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


// Keep the cut-specific WAAPI controls for the actual 180ms match planes.
const cuts = ['vixie:match-cut', 'vixie:match-seam'];
type OpeningProbe = typeof window & { openingEffects: Animation[] };

async function pauseEffects(page: Page, ids: string[]) {
  await page.addInitScript(ids => {
    const probe = window as OpeningProbe;
    probe.openingEffects = [];
    const watch = new Set(ids);
    const desc = Object.getOwnPropertyDescriptor(Animation.prototype, 'id')!;
    Object.defineProperty(Animation.prototype, 'id', {
      ...desc,
      set(this: Animation, id: string) {
        desc.set!.call(this, id);
        if (!watch.has(id) || probe.openingEffects.includes(this)) return;
        this.pause();
        this.currentTime = 0;
        probe.openingEffects.push(this);
        const key = 'opening-test:' + id;
        sessionStorage.setItem(key, String(Number(sessionStorage.getItem(key)) + 1));
      },
    });
  }, ids);
}

async function effectCounts(page: Page, ids: string[]) {
  return page.evaluate(ids => Object.fromEntries(ids.map(id => [
    id, Number(sessionStorage.getItem('opening-test:' + id)),
  ])), ids);
}

async function seek(page: Page, ids: string[], time: number) {
  await page.evaluate(({ ids, time }) => {
    for (const a of (window as OpeningProbe).openingEffects)
      if (ids.includes(a.id) && a.playState === 'paused') a.currentTime = time;
  }, { ids, time });
}

async function noActiveEffects(page: Page, ids: string[]) {
  expect(await page.evaluate(ids => document.getAnimations().filter(a =>
    ids.includes(a.id) && (a.playState === 'running' || a.playState === 'paused')).map(a => a.id), ids)).toEqual([]);
}

async function posture(page: Page) {
  return page.locator(home).evaluate(node => Array.from(node.querySelectorAll(
    'h1,.lead,.intro label,[data-download],#availability,figcaption,.opening .wallpaper,.opening .launcher span',
  )).filter(el => getComputedStyle(el).visibility === 'visible' && el.getClientRects().length > 0).map(el => {
    const b = el.getBoundingClientRect();
    const layout = el instanceof HTMLElement && el.tagName === 'H1'
      ? [el.offsetLeft, el.offsetTop, el.offsetWidth, el.offsetHeight] : [b.x, b.y, b.width, b.height];
    return { key: el.className || el.tagName, box: layout };
  }));
}

function samePosture(actual: Awaited<ReturnType<typeof posture>>, still: Awaited<ReturnType<typeof posture>>) {
  expect(actual.map(r => r.key)).toEqual(still.map(r => r.key));
  for (const [i, { key, box }] of actual.entries())
    for (const [j, value] of box.entries())
      expect(Math.abs(value - still[i].box[j]), key + ' ' + ['x', 'y', 'width', 'height'][j]).toBeLessThanOrEqual(1);
}

type OpeningFrame = {
  t: number; stage: boolean; pointer: string; inert: boolean; belowCopy: boolean; type: boolean; opacity: number; text: string;
  movie: { beat:string; contact:number; answer:null | {src:string; ready:boolean; crop:string; box:number[]; clip:string} };
  pose: string; motion: { x:number; y:number; sx:number; opacity:number }[];
  posture: {key:string; box:number[]}[]; copyFits: boolean; controlsHit: boolean; downloadVisible: boolean;
  art: { src:string; position:string; fit:string; transform:string; ready:string } | null;
};

const sceneStartKey = 'opening-test:q12-scene';
const typeStartKey = 'opening-test:q12-type';

async function observeOpening(page: Page, interrupt?: () => Promise<void>, requiresArt = false) {
  if (interrupt) await page.exposeBinding('__openingFocusCue', interrupt);
  await page.addInitScript(({ sceneStartKey, typeStartKey, interrupting, requiresArt }) => {
    const frames: OpeningFrame[] = [];
    Reflect.set(window, '__openingFrames', frames);
    const started = new WeakSet<Element>();
    let mark = 0, raf = 0;
    let typing = false, wasLive = false, fired = false;
    const ready = (el: Element) => el.getClientRects().length > 0 &&
      getComputedStyle(el).visibility === 'visible' && Number(getComputedStyle(el).opacity) > 0;
    const bounds = (el: Element) => {
      const r = el.getBoundingClientRect();
      return [r.x, r.y, r.width, r.height];
    };
    const painted = (el: Element) => {
      const css = getComputedStyle(el);
      const read = (s: string) => s === 'none' ? [] : s.split(/\s+/).map(parseFloat);
      const [x = 0, y = 0] = read(css.translate);
      const [sx = 1] = read(css.scale);
      return { x,y,sx,opacity:Number(css.opacity) };
    };
    const tally = (key: string) => sessionStorage.setItem(key, String(Number(sessionStorage.getItem(key)) + 1));
    const sample = () => {
      const hero = document.querySelector<HTMLElement>('#wallpaper_intro.hero-wallpaper');
      const h1 = hero?.querySelector<HTMLHeadingElement>('h1');
      if (!hero || !h1) return;
      const stage = hero.querySelector<HTMLElement>('figure[data-home-opening] > .art > [data-gsap-cinema="opening"]');
      const type = h1.dataset.animeType === 'opening';
      if (stage && !started.has(stage)) {
        started.add(stage);
        tally(sceneStartKey);
        mark = performance.now();
      }
      if (type && !typing) tally(typeStartKey);
      typing = type;
      const live = !!stage || type;
      if (!live && !wasLive) return;
      wasLive = live;
      const poses = frames.filter(cue => cue.stage).length;
      if (poses >= 125 && live) return;
      const stageStyle = stage && getComputedStyle(stage);
      const text = h1.innerText.replace(/\u00ad/g, '').replace(/\s+/g, ' ').trim();
      const runs = [...h1.querySelectorAll('[data-anime-run]')].filter(ready);
      const motion = (runs.length ? runs : [h1]).map(painted);
      const copyFits = [...h1.querySelectorAll<HTMLElement>(':scope > [data-for]')].filter(ready).every(el => {
        const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        for (let node = walk.nextNode(); node; node = walk.nextNode()) {
          if (!node.textContent?.trim() || !ready(node.parentElement!)) continue;
          const range = document.createRange();
          range.selectNodeContents(node);
          for (const r of range.getClientRects()) {
            if (r.width && (r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1)) return false;
          }
        }
        return true;
      });
      const dl = hero.querySelector('a[data-download]')!;
      const d = dl.getBoundingClientRect();
      const controls = [...hero.querySelectorAll('.intro label,.action-bar :is(a,button)')].filter(ready);
      const controlsHit = controls.every(el => {
        const r = el.getBoundingClientRect(), x = (r.left + r.right) / 2, y = (r.top + r.bottom) / 2;
        return x < 0 || x >= innerWidth || y < 0 || y >= innerHeight || el.contains(document.elementFromPoint(x,y));
      });
      const img = hero.querySelector<HTMLImageElement>('.opening img.wallpaper');
      const art = img && ready(img) ? {
        src:img.currentSrc, position:getComputedStyle(img).objectPosition, fit:getComputedStyle(img).objectFit,
        transform:getComputedStyle(img).transform, ready:img.closest<HTMLElement>('.scene')?.dataset.ready ?? '',
      } : null;
      frames.push({
        t:performance.now() - mark, stage:stageStyle?.visibility === 'visible',
        pointer:stageStyle?.pointerEvents ?? '', inert:!!stage?.inert && stage.getAttribute('aria-hidden') === 'true',
        belowCopy:!stageStyle || (Number(stageStyle.zIndex) <= Number(getComputedStyle(hero,'::after').zIndex) &&
          Number(stageStyle.zIndex) < Number(getComputedStyle(h1).zIndex)),
        type, opacity:Number(getComputedStyle(h1).opacity), text, motion,
        pose:hero.querySelector<HTMLElement>('figure[data-home-opening]')?.dataset.openingPose ?? '',
        movie:{
          beat:stage?.dataset.cinemaBeat ?? '',
          contact:Number(getComputedStyle(stage?.querySelector('[data-cinema-contact]') ?? hero).opacity) * Number(!!stage),
          answer:(() => {
            const el = stage?.querySelector<HTMLImageElement>('img[data-cinema-answer-layer]');
            if (!el) return null;
            const css = getComputedStyle(el);
            return { src:el.currentSrc, ready:el.complete && el.naturalWidth > 0,
              crop:css.objectPosition, box:bounds(el), clip:css.clipPath };
          })(),
        },
        posture:[...hero.querySelectorAll<HTMLElement>(
          'h1,.lead,.intro label,[data-download],#availability,figcaption,.opening .wallpaper,.opening .launcher span',
        )].filter(ready).map(el => ({ key:el.className || el.tagName,
          box:el.tagName === 'H1' ? [el.offsetLeft,el.offsetTop,el.offsetWidth,el.offsetHeight] : bounds(el) })),
        copyFits, controlsHit, downloadVisible:d.left >= 0 && d.right <= innerWidth + 1 &&
          d.top >= 0 && d.bottom <= innerHeight + 1 && ready(dl), art,
      });
      if (interrupting && !fired && (!requiresArt || stageStyle?.visibility === 'visible') && type &&
          motion.some(run => run.sx < .986 || Math.abs(run.x) > 8)) {
        fired = true;
        void (Reflect.get(window, '__openingFocusCue') as () => Promise<void>)();
      }
      if (live && !raf) raf = requestAnimationFrame(() => { raf = 0; sample(); });
    };
    new MutationObserver(sample).observe(document, {subtree:true, childList:true, attributes:true, attributeFilter:['data-anime-type']});
  }, { sceneStartKey,typeStartKey,interrupting:!!interrupt,requiresArt });
}

const openingStarts = (page: Page) => page.evaluate(keys =>
  keys.map(key => Number(sessionStorage.getItem(key))), [sceneStartKey,typeStartKey]);
const openingFrames = (page: Page) => page.evaluate(() => Reflect.get(window,'__openingFrames') as OpeningFrame[]);
async function noOpening(page: Page) {
  await expect(page.locator('[data-gsap-cinema="opening"],h1[data-anime-type="opening"],h1 [data-anime-run]')).toHaveCount(0);
}

test('A01 A08: six opening frames keep layout, controls and art fixed; focus settles once', async ({ page }, info) => {
  const [width, height] = views(info)[0];
  await page.setViewportSize({ width, height });
  const os = width <= 760 ? 'windows' : 'android';
  const lang = width <= 1023 ? 'vi' : 'en';
  const colorScheme = lang === 'vi' ? 'dark' : 'light';
  await observeOpening(page);
  await page.emulateMedia({ reducedMotion:'no-preference', colorScheme });
  await open(page,lang,os);
  await layoutReady(page);
  const illustrated = openingPair.has(os);
  await expect.poll(() => openingStarts(page)).toEqual([Number(illustrated),1]);
  await expect.poll(async () => (await openingFrames(page)).some(f => !f.stage && !f.type)).toBe(true);
  await noOpening(page);
  await inspect(page,os);
  const still = await posture(page);
  const history = await openingFrames(page);
  const last = history.at(-1)!;
  const visible = history.filter(f => f.stage && f.movie.answer?.ready);
  let frames: OpeningFrame[];
  if (illustrated) {
    expect(visible.length).toBeGreaterThan(10);
    const nearest = (t:number) => visible.reduce((a,b) => Math.abs(a.t - t) <= Math.abs(b.t - t) ? a : b);
    frames = [visible[0],nearest(125),nearest(270),nearest(453),nearest(650),last];
    expect(new Set(frames.map(f => f.t)).size).toBe(6);
    expect(frames.map(f => f.t)).toEqual(frames.map(f => f.t).sort((a,b)=>a-b));
    expect(Math.abs(frames[3].t - 453)).toBeLessThan(70);
    expect(last.t).toBeGreaterThanOrEqual(845);
    expect(last.t).toBeLessThanOrEqual(1080);
    const half = visible.find(f => f.movie.beat === 'answer' &&
      (parseFloat(f.movie.answer!.clip.slice(7)) || 0) >= 18)!;
    const warm = visible.find(f => f.movie.beat === 'hand' && f.movie.contact > .4)!;
    const rest = visible.find(f => f.movie.beat === 'rest' && f.movie.answer!.clip === 'none')!;
    expect([!!warm,!!half,!!rest]).toEqual([true,true,true]);
    expect(warm.t).toBeLessThan(half.t);
    expect(half.t).toBeLessThan(rest.t);
    const response = await page.locator(home + ' img.wallpaper').getAttribute('data-cinema-answer-' + os);
    const href = new URL(response!,page.url()).href;
    expect(visible.every(f => f.movie.answer!.src === href &&
      f.movie.answer!.src !== f.art!.src && f.movie.answer!.crop === f.art!.position)).toBe(true);
    expect(last.pose).toBe('awake');
    const look = page.locator(home + ' [data-home-opening]');
    await expect(look.locator('img.wallpaper')).toHaveAttribute('alt',dictionary[lang][answerKey(os)]);
    await expect(look.locator('img[data-cinema-retained=awake]')).toHaveAttribute('aria-hidden','true');
    await expect(look.locator('img[data-cinema-retained=awake]')).toHaveAttribute('alt','');
  } else {
    frames = history.filter(f => f.type).slice(0,5).concat(last);
    expect(frames).toHaveLength(6);
    expect(history.some(f => f.stage || !!f.pose || f.movie.answer)).toBe(false);
    await expect(page.locator(home + ' [data-cinema-retained]')).toHaveCount(0);
  }
  const title = dictionary[lang][os === 'android' ? 'phase.androidTitle' : 'phase.windowsTitle'];
  expect(history.some(f => f.type && f.motion.some(r => r.sx < .94 || Math.abs(r.x) >= 12))).toBe(true);
  expect(last.motion.every(r => r.x === 0 && r.y === 0 && r.sx === 1)).toBe(true);
  expect(last.art?.ready ?? '').toBe(eligible.has(os) ? os : '');
  for (const [index, state] of frames.entries()) await test.step('native frame ' + (index + 1), async () => {
    expect(state.opacity).toBe(1);
    expect(state.text).toBe(title);
    expect(state.motion.every(r => r.opacity === 1 && Math.abs(r.y) <= 22)).toBe(true);
    if (state.stage) {
      expect(state.pointer).toBe('none');
      expect(state.inert && state.belowCopy).toBe(true);
    }
    expect(state.art).toEqual(last.art);
    samePosture(state.posture,still);
    expect(state.copyFits && state.controlsHit && state.downloadVisible).toBe(true);
  });

  // Independent cold document: trusted Tab afterwards checks the native
  // ring. The observer asks Playwright to focus a real radio mid-flight.
  const focusPage = await page.context().newPage();
  try {
    await focusPage.setViewportSize({width,height});
    await focusPage.emulateMedia({reducedMotion:'no-preference',colorScheme});
    let interrupted = false;
    await observeOpening(focusPage, async () => {
      await at(focusPage,os).focus();
      interrupted = true;
    }, illustrated);
    await open(focusPage,lang,os);
    await expect.poll(() => interrupted).toBe(true);
    await noOpening(focusPage);
    await expect(at(focusPage,os)).toBeFocused();
    await focusPage.keyboard.press('Tab');
    await focusRing(focusPage,download);
    await focusPage.emulateMedia({reducedMotion:'reduce'});
    await expect(focusPage.locator('html')).toHaveAttribute('data-motion','reduce');
    await layoutReady(focusPage);
    await noOpening(focusPage);
    await expect(focusPage.locator(home + ' [data-cinema-retained]')).toHaveCount(0);
    await expect(focusPage.locator(home + ' img.wallpaper')).toHaveAttribute('alt',dictionary[lang]['phase.dozing']);
    samePosture(await posture(focusPage),still);
    await focusPage.emulateMedia({reducedMotion:'no-preference'});
    await layoutReady(focusPage);
    await noOpening(focusPage);
    expect(await openingStarts(focusPage)).toEqual([Number(illustrated),1]);
  } finally {
    await focusPage.close();
  }
});

for (const fault of ['held','invalid'] as const) if (openingPair.has('android')) {
  test('A11: a ' + fault + ' awake still cannot publish a late or false response', async ({ page }) => {
    await page.setViewportSize({ width:390, height:844 });
    await page.emulateMedia({ reducedMotion:'no-preference' });
    let reached = 0;
    let release!: () => void;
    const held = new Promise<void>(resolve => { release = resolve; });
    const pattern = /\/_astro\/android_wallpaper_contact\.[\w-]{8}_[\w-]+\.webp$/;
    await page.route(pattern, async route => {
      reached++;
      if (fault === 'invalid') {
        await route.fulfill({ status:200, contentType:'image/webp', body:Buffer.from('not a valid image') });
      } else {
        await held;
        // The browser can discard this exact network consumer when the
        // admitted start window ends. A late response cannot paint.
        await route.continue().catch(() => {});
      }
    });
    try {
      await observeOpening(page);
      await open(page,'vi','android');
      await expect.poll(() => reached).toBe(1);
      const h1 = page.locator(home + ' h1');
      await expect(h1).toHaveAccessibleName(vi['phase.androidTitle']);
      await expect.poll(() => openingStarts(page)).toEqual([0,1]);
      release();
      await noOpening(page);
      await layoutReady(page);
      const still = page.locator(home + ' figure[data-home-opening]');
      await expect(still).toHaveAttribute('data-ready','android');
      await expect(still).not.toHaveAttribute('data-opening-pose','awake');
      await expect(still.locator('[data-cinema-retained], [data-cinema-answer-layer]')).toHaveCount(0);
      await expect(still.locator('img.wallpaper')).toHaveAttribute('alt',vi['phase.dozing']);
      await expect(page.locator(download)).toHaveAttribute('href',url('vi','android'));
      expect(await openingStarts(page)).toEqual([0,1]);
    } finally { release(); }
  });
}

async function noCuts(page: Page) {
  await expect(page.locator('.outgoing,.match-seam')).toHaveCount(0);
  await noActiveEffects(page, cuts);
}

async function ownership(page: Page) {
  for (const [selector, id] of [
    ['main', 'A01'], [home + ' h1,' + home + ' .lead', 'A08'],
    [intro + ',' + intro + ' .choice-name,' + intro + ' .check', 'A09'],
    [home + ' .opening,' + home + ' figcaption,' + home + ' .cmyk', 'A11'],
    [home + ' .launcher img', 'A12'],
  ] as const) {
    const owners = await page.locator(selector).evaluateAll(nodes =>
      nodes.map(n => n.closest('[data-motion-owner]')?.getAttribute('data-motion-owner')?.split(/\s+/) ?? []));
    expect(owners.length, selector).toBeGreaterThan(0);
    expect(owners.every(tokens => tokens.includes(id)), selector + ' / ' + id).toBe(true);
  }
}

// Capture requests from navigation, without interception or speculative fetch.
// Optional full-source paths come from this exact build, not a guessed hash.
function watchRequests(page: Page) {
  const seen = new Set<string>(), heavy = new Set<string>(), errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', req => {
    const url = new URL(req.url());
    seen.add(url.href);
    if (req.resourceType() === 'media' ||
        /\.(?:moc3|model3\.json|motion3\.json|glb|gltf|vrm|wasm|mp4|webm|mp3|wav)$/i.test(url.pathname))
      heavy.add(url.href);
  });
  return async () => {
    const optional = await page.locator('[data-full-android],[data-full-windows]').evaluateAll(nodes =>
      nodes.flatMap(n => ['data-full-android', 'data-full-windows'].flatMap(attr => {
        const src = n.getAttribute(attr);
        return src ? [new URL(src, location.href).href] : [];
      })));
    expect(optional.filter(src => seen.has(src))).toEqual([]);
    expect([...heavy]).toEqual([]);
    expect(errors).toEqual([]);
    expect(await page.locator('video,audio').evaluateAll(nodes =>
      nodes.filter(node => !(node as HTMLMediaElement).paused).length)).toBe(0);
  };
}

async function requireChoice(page: Page, lang: Locale, os: OS) {
  await expect(at(page, os)).toBeChecked();
  for (const key of platforms) {
    await expect(at(page, key)).toBeEnabled();
    await expect(at(page, key)).toHaveAccessibleName(devices[key]);
  }
  await expect(page.locator(download)).toBeVisible();
  await expect(page.locator(download)).toHaveAccessibleName(dictionary[lang]['phase.download'] + ' · ' + devices[os]);
  await expect(page.locator(download)).toHaveAttribute('href', url(lang, os));
  expect(new URL(page.url()).searchParams.get('platform')).toBe(os);
}


// The stale continuation is a real detached candidate rejected only after
// switching back. Active generations are checked separately for recovery.
type DecodeProbe = typeof window & { openingDecode: { count: number; reject: (() => void)[]; hold: boolean } };

async function holdNextDecode(page: Page, os: OS) {
  await page.locator(home + ' .wallpaper').evaluate((img, os) => {
    const source = new URL(img.getAttribute('data-' + os)!, location.href).href;
    const state = { count: 0, reject: [] as (() => void)[], hold: true };
    (window as DecodeProbe).openingDecode = state;
    const original = HTMLImageElement.prototype.decode;
    HTMLImageElement.prototype.decode = function () {
      if (this !== img && this.src === source && state.hold) {
        state.count++;
        return new Promise<void>((_, reject) => state.reject.push(() =>
          reject(new DOMException('Injected decode failure', 'EncodingError'))));
      }
      return original.call(this);
    };
  }, os);
}

async function rejectHeld(page: Page, hold = false) {
  await page.evaluate(hold => {
    const decode = (window as DecodeProbe).openingDecode;
    decode.hold = hold;
    for (const reject of decode.reject.splice(0)) reject();
  }, hold);
  await layoutReady(page);
}

test.describe('native touch and keyboard while replacing the wallpaper', () => {
  test.use({ hasTouch: true });

  test('A09 A12: twenty rapid reversals, stale and current decode errors', async ({ page }, info) => {
    const [width, height] = views(info)[0];
    const lang = width <= 1023 ? 'vi' : 'en';
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const audit = watchRequests(page);
    const original = width <= 760 ? 'android' : 'windows';
    const next = opposite(original);
    await open(page, lang, original);
    await ownership(page);
    const scene = page.locator(home + ' .opening');
    const image = scene.locator('img.wallpaper');
    const populated = eligible.size === 2;
    const oldSrc = await image.getAttribute('src');
    const advance = original === 'android' ? 'ArrowRight' : 'ArrowLeft';
    const back = original === 'android' ? 'ArrowLeft' : 'ArrowRight';
    if (populated) await holdNextDecode(page, next);
    await at(page, next).tap();
    await requireChoice(page, lang, next);
    if (populated) {
      await expect(scene).toHaveAttribute('data-pending', next);
      await expect(scene).toHaveAttribute('aria-busy', 'true');
      await expect(scene).toHaveAttribute('data-picture', original);
        await expect(scene.locator('figcaption')).toHaveText(dictionary[lang]['phase.openingCaption'].replace('{os}', devices[original]), { useInnerText: true });
      await expect(page.locator(home + ' .opening-context'))
        .toHaveText(dictionary[lang]['phase.openingGestureNoArt'], { useInnerText: true });
      await expect(image).toHaveAttribute('src', oldSrc!);
      await expect(image).toHaveAttribute('alt', dictionary[lang]['phase.dozing']);
      await expect(scene.locator('.launcher > span')).toHaveCount(5);
      await expect(scene.locator('.launcher')).toBeVisible();
    }
    // Keyboard is a genuine native radio event, not a call to app internals.
    await at(page, next).focus();
    await page.keyboard.press(back);
    await requireChoice(page, lang, original);
    for (let i = 0; i < 20; i++) {
      const toNext = i % 2 === 0;
      await page.keyboard.press(toNext ? advance : back);
      const wanted = toNext ? next : original;
      expect(await page.evaluate(() => ({
        platform: document.documentElement.dataset.os,
        query: new URL(location.href).searchParams.get('platform'),
        saved: localStorage.getItem('vixie.platform'),
        checked: document.querySelector<HTMLInputElement>('input[name=intro]:checked')?.value,
        cta: new URL(document.querySelector<HTMLAnchorElement>('.hero [data-download]')!.href).searchParams.get('platform'),
      }))).toEqual({ platform: wanted, query: wanted, saved: wanted, checked: wanted, cta: wanted });
    }
    if (populated) {
      expect(await page.evaluate(() => (window as DecodeProbe).openingDecode.count)).toBeGreaterThan(0);
      await rejectHeld(page, true);
      await selected(page, lang, original);
      await noCuts(page);
      // A failure in the *current* generation uses recovery, but never
      // removes the controls or redirects Download to the earlier device.
      await page.keyboard.press(advance);
      await expect(scene).toHaveAttribute('data-pending', next);
      await rejectHeld(page);
      await expect(scene).not.toHaveAttribute('data-pending');
      await expect(scene).toHaveAttribute('data-picture', next);
      await expect(scene.locator('img.wallpaper')).not.toHaveAttribute('src');
      await expect(scene.locator('figcaption')).toBeVisible();
      await expect(scene.locator('figcaption')).toHaveText(dictionary[lang]['phase.openingCaption'].replace('{os}', devices[next]), { useInnerText: true });
      await openingRecovery(page, lang, next, 'phase.imageError');
      await requireChoice(page, lang, next);
    }
    await at(page, original).tap();
    await selected(page, lang, original);
    await at(page, next).tap();
    await selected(page, lang, next);
    await expect(page.locator('#device_comparison input:checked')).toHaveValue(next);
    const compare = page.locator('#device_comparison .wallpaper_contact');
    await compare.scrollIntoViewIfNeeded();
    await expect(compare).toHaveAttribute('data-picture', next);
    if (await compare.locator('img.wallpaper').getAttribute('data-' + next)) {
      await expect(compare).toHaveAttribute('data-ready', next);
      for (const cue of ['.pointer', '.chat-shape']) {
        const locator = compare.locator(cue);
        if (next === 'windows') await expect(locator).toBeVisible();
        else await expect(locator).toBeHidden();
        await expect(locator).toHaveAttribute('aria-hidden', 'true');
      }
    }
    await noCuts(page);
    await audit();
  });
});


// Inspect the projected seam and original pixel geometry before either plane
// retires. Tolerate fractional CSS layout, not landscape/portrait stretching.
async function cutGeometry(page: Page, previous: OS, current: OS, original: number[]) {
  const scene = page.locator(home + ' .opening');
  await expect(scene.locator('.outgoing')).toHaveCount(1);
  await expect(scene.locator('.match-seam')).toHaveCount(1);
  const counts = await page.locator('[data-scene]').evaluateAll(figures => figures.map(node =>
    [node.querySelectorAll('.outgoing').length, node.querySelectorAll('.match-seam').length]));
  expect(counts.every(([old, seam]) => old === seam && old <= 1)).toBe(true);
  await expect(scene.locator('.outgoing')).toHaveAttribute('alt', '');
  await expect(scene.locator('.outgoing')).toHaveAttribute('aria-hidden', 'true');
  await expect(scene.locator('.match-seam')).toHaveAttribute('aria-hidden', 'true');
  const model = await scene.evaluate((node, { previous, current }) => {
    const wallpaper = node.querySelector<HTMLImageElement>('img.wallpaper')!;
    const old = node.querySelector<HTMLImageElement>('img.outgoing')!;
    const seam = node.querySelector<HTMLElement>('.match-seam')!;
    const [fx, fy] = wallpaper.getAttribute('data-focus-' + current)!.split(',').map(x => Number(x) / 100);
    const [px, py] = getComputedStyle(wallpaper).objectPosition.split(' ').map(x => parseFloat(x) / 100);
    const image = wallpaper.getBoundingClientRect();
    const scale = Math.max(image.width / wallpaper.naturalWidth, image.height / wallpaper.naturalHeight);
    const [w, h] = [wallpaper.naturalWidth * scale, wallpaper.naturalHeight * scale];
    const retired = old.getBoundingClientRect();
    const edges = getComputedStyle(old).clipPath.match(/-?\d+(?:\.\d+)?(?=px)/g)?.map(Number);
    return {
      expected: [(image.width - w) * px + w * fx, (image.height - h) * py + h * fy],
      seam: [parseFloat(seam.style.left), parseFloat(seam.style.top)],
      old: [retired.width, retired.height],
      strip: edges?.length === 4 ? [retired.width - edges[1] - edges[3], retired.height - edges[0] - edges[2]] : [],
      oldSourceMatches: old.src === new URL(wallpaper.getAttribute('data-' + previous)!, location.href).href,
      newSourceMatches: wallpaper.src === new URL(wallpaper.getAttribute('data-' + current)!, location.href).href,
      interactiveLayer: [old, seam].some(layer => getComputedStyle(layer).pointerEvents !== 'none'),
    };
  }, { previous, current });
  for (let i = 0; i < 2; i++) {
    expect(Math.abs(model.old[i] - original[i]), 'retired plane dimensions').toBeLessThanOrEqual(1);
    expect(Math.abs(model.seam[i] - model.expected[i]), 'projected focal coordinate').toBeLessThanOrEqual(1);
  }
  expect(model.strip).toHaveLength(2);
  expect(Math.abs(model.strip[0] - 8)).toBeLessThanOrEqual(1);
  expect(Math.abs(model.strip[1] - 16)).toBeLessThanOrEqual(1);
  expect(model.oldSourceMatches && model.newSourceMatches && !model.interactiveLayer).toBe(true);
}

test('A11: match planes retire at 180ms or earlier on focus, reduce, hide and restore', async ({ page }, info) => {
  const size = views(info)[0];
  await page.setViewportSize(viewport(size));
  const lang = size[0] <= 1023 ? 'vi' : 'en';
  const initial = size[0] <= 760 ? 'windows' : 'android';
  const audit = watchRequests(page);
  await observeOpening(page);
  await pauseEffects(page, cuts);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await open(page, lang, initial);
  await layoutReady(page);
  await expect.poll(() => openingStarts(page)).toEqual([Number(openingPair.has(initial)),1]);
  const entranceStarts = await openingStarts(page);

  let os: OS = initial;
  const change = async () => {
    const image = page.locator(home + ' img.wallpaper');
    const previous = os;
    const original = await image.evaluate(img => {
      const r = img.getBoundingClientRect();
      return [r.width, r.height];
    });
    os = opposite(os);
    await at(page, previous).focus();
    await page.keyboard.press(os === 'windows' ? 'ArrowRight' : 'ArrowLeft');
    await selected(page, lang, os);
    await noOpening(page);
    if (eligible.size === 2) {
      await cutGeometry(page, previous, os, original);
      const timing = await page.evaluate(cuts =>
        (window as OpeningProbe).openingEffects.filter(a => cuts.includes(a.id) && a.playState === 'paused')
          .map(a => [a.id, a.effect!.getComputedTiming().endTime]), cuts);
      expect(timing.sort()).toEqual([['vixie:match-cut', 180], ['vixie:match-seam', 180]]);
      await seek(page, cuts, 80);
      await cutGeometry(page, previous, os, original);
      await inspect(page, os);
    } else await noCuts(page);
  };

  await change();
  const resting = await posture(page);
  if (eligible.size === 2) {
    // Let the browser finish actual 180ms animations, not a fixed sleep.
    await page.evaluate(cuts => {
      for (const a of (window as OpeningProbe).openingEffects)
        if (cuts.includes(a.id) && a.playState === 'paused') a.play();
    }, cuts);
    await noCuts(page);
  }
  samePosture(await posture(page), resting);

  await change();
  await page.locator(download).focus();
  await noCuts(page);

  await change();
  const beforeReduce = await posture(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await noCuts(page);
  await layoutReady(page);
  samePosture(await posture(page), beforeReduce);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'normal');

  await change();
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    try { document.dispatchEvent(new Event('visibilitychange')); }
    finally { Reflect.deleteProperty(document, 'hidden'); }
  });
  await noCuts(page);

  await change();
  const beforeRestore = await posture(page);
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
  await noCuts(page);
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
  await selected(page, lang, os);
  await layoutReady(page);
  await noCuts(page);
  samePosture(await posture(page), beforeRestore);
  await noOpening(page);
  expect(await openingStarts(page)).toEqual(entranceStarts);

  await page.locator(download).click();
  await expect(page).toHaveURL(url(lang, os));
  await expect(page.locator('input[name=download]:checked')).toHaveValue(os);
  await page.goBack();
  await selected(page, lang, os);
  await noCuts(page);
  await noOpening(page);
  expect(await openingStarts(page)).toEqual(entranceStarts);
  await audit();
});

test('A01: stricter saved motion preference prevents opening replay', async ({ page }, info) => {
  await page.setViewportSize(viewport(views(info)[0]));
  await observeOpening(page);
  await page.addInitScript(() => localStorage.setItem('vixie.reduce', 'true'));
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await open(page, 'vi', 'windows');
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce');
  await noOpening(page);
  await layoutReady(page);
  await inspect(page, 'windows');
  expect(await openingStarts(page)).toEqual([0,0]);
});


async function openingAsset(page: Page, os: OS) {
  const value = await page.locator(home + ' [data-home-opening] img.wallpaper').getAttribute('data-' + os);
  if (!eligible.has(os)) {
    expect(value ?? '', 'withheld opening has no published derivative').toBe('');
    return null;
  }
  expect(value, 'ready review must retain the approved derivative').toBeTruthy();
  const target = new URL(value!, page.url());
  expect(target.origin).toBe(new URL(page.url()).origin);
  expect(target.pathname).toMatch(/\.webp$/);
  return target.href;
}

test('C.loading: native choice and named Download work before the module loads', async ({ page }, info) => {
  await page.setViewportSize(viewport(views(info)[0]));
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  let releaseAsset!: () => void;
  const assetGate = new Promise<void>(resolve => { releaseAsset = resolve; });
  const held = new Set<string>();
  await page.route('**/_astro/*.js', async route => {
    if (route.request().resourceType() !== 'script') return route.continue();
    held.add(route.request().url());
    await gate;
    await route.continue();
  });
  try {
    const response = await page.goto('/vi/?platform=windows', { waitUntil: 'commit' });
    expect(response?.status()).toBe(200);
    const module = page.locator('script[type="module"][src^="/_astro/"]').first();
    await expect(module).toBeAttached();
    const moduleURL = new URL((await module.getAttribute('src'))!, page.url()).href;
    await expect.poll(() => held.has(moduleURL)).toBe(true);
    // The browser parsed real production markup, but cannot have executed the
    // blocked module. Head and inline document startup remain untouched.
    await expect.poll(() => page.evaluate(() => document.readyState)).toBe('interactive');
    await requireChoice(page, 'vi', 'windows');
    await expect(at(page, 'android')).not.toBeChecked();
    await expect(page.locator('html')).toHaveAttribute('data-os', 'windows');
    await expect(page.locator(download)).toBeInViewport();
    await selected(page, 'vi', 'windows');
    const target = await openingAsset(page, 'android');
    let assetRequested = false;
    if (target) await page.route(target, async route => {
      expect(route.request().resourceType()).toBe('image');
      assetRequested = true;
      await assetGate;
      await route.continue();
    });
    await at(page, 'windows').press('ArrowLeft');
    await requireChoice(page, 'vi', 'android');
    await expect(at(page, 'android')).toBeFocused();
    await expect(at(page, 'windows')).not.toBeChecked();
    expect(await page.evaluate(() => localStorage.getItem('vixie.platform'))).toBe('android');
    const scene = page.locator(home + ' [data-home-opening]');
    if (target) {
      await expect.poll(() => assetRequested).toBe(true);
      await expect(scene).toHaveAttribute('data-pending', 'android');
      await expect(scene).toHaveAttribute('aria-busy', 'true');
      await expect(page.locator(home + ' .opening-context'))
        .toHaveText(dictionary.vi['phase.openingGestureNoArt'], { useInnerText: true });
      await expect(scene).toHaveAttribute('data-picture', 'android');
      await expect(scene).not.toHaveAttribute('data-ready');
      await expect(scene.locator('img.wallpaper')).toBeHidden();
      await expect(scene.locator('figcaption')).toBeVisible();
      await expect(scene.locator('figcaption')).toHaveText(
        dictionary.vi['phase.openingCaption'].replace('{os}', devices.android), { useInnerText: true },
      );
      await openingRecovery(page, 'vi', 'android', 'phase.imageLoading');
      releaseAsset();
      await selected(page, 'vi', 'android');
      await expect.poll(() => scene.locator('img.wallpaper').evaluate(img => (img as HTMLImageElement).currentSrc)).toBe(target);
    } else {
      await selected(page, 'vi', 'android');
    }
    expect(await page.evaluate(() => document.readyState), 'phase module still held during the real choice').toBe('interactive');
  } finally {
    releaseAsset();
    release();
  }
  await page.waitForLoadState('domcontentloaded');
  await selected(page, 'vi', 'android');
  await requireChoice(page, 'vi', 'android');
  expect(await page.evaluate(() => localStorage.getItem('vixie.platform'))).toBe('android');
});


test('C.error: a real corrupt opening decode differs from an intentionally withheld illustration', async ({ page }, info) => {
  const [width, height] = views(info)[0];
  const lang = width <= 1023 ? 'vi' : 'en';
  await page.setViewportSize({ width, height });
  await open(page, lang, 'android');
  const target = await openingAsset(page, 'windows');
  let served = 0;
  if (target) await page.route(target, async route => {
    expect(route.request().resourceType()).toBe('image');
    served++;
    await route.fulfill({ status: 200, contentType: 'image/webp', body: 'deliberately not a WebP image' });
  });
  await at(page, 'android').press('ArrowRight');
  await requireChoice(page, lang, 'windows');
  await expect(at(page, 'windows')).toBeFocused();
  const scene = page.locator(home + ' [data-home-opening]');
  await expect(scene).toHaveAttribute('data-picture', 'windows');
  await expect(scene).not.toHaveAttribute('data-ready');
  await expect(scene).not.toHaveAttribute('data-pending');
  await expect(scene.locator('figcaption')).toBeVisible();
  await expect(scene.locator('figcaption')).toHaveText(dictionary[lang]['phase.openingCaption'].replace('{os}', devices.windows), { useInnerText: true });
  await expect(page.locator(home + ' .opening-context'))
    .toHaveText(dictionary[lang][target ? 'phase.openingGestureNoArt' : 'phase.openingGestureWithheld'], { useInnerText: true });
  if (target) {
    expect(served, 'the browser received corrupt bytes with HTTP 200').toBeGreaterThan(0);
    await expect.poll(() => scene.locator('img.wallpaper').evaluate(img => (img as HTMLImageElement).naturalWidth)).toBe(0);
  } else {
    expect(served).toBe(0);
    await expect(scene.locator('img.wallpaper')).not.toHaveAttribute('src');
  }
  const fallback = await openingRecovery(page, lang, 'windows', target ? 'phase.imageError' : 'phase.openingWithheld');
  await fallback.getByRole('link', { name: dictionary[lang]['phase.seeGuide'], exact: true }).press('Enter');
  await page.waitForURL(url => url.pathname === '/' + lang + '/docs/' &&
    url.searchParams.get('platform') === 'windows' && url.hash === '#guides');
  await expect(page.locator('main #guides')).toHaveCount(1);
});


test('A11: the local cut protects both eyes and hand or stays absent without a pair', async ({ page }, info) => {
  const cutsByProject: Record<string, readonly (readonly [number, number, Locale])[]> = {
    'chromium-phone': [[320, 568, 'en'], [375, 667, 'vi']],
    'chromium-tablet': [[768, 1024, 'en'], [820, 1180, 'vi']],
    'chromium-desktop': [[1024, 768, 'en'], [1440, 900, 'vi']],
  };
  await pauseEffects(page, cuts);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  for (const [width, height, lang] of cutsByProject[info.project.name] ?? Object.values(cutsByProject).flat()) {
    await page.setViewportSize({ width, height });
    await open(page, lang, 'windows');
    await layoutReady(page);
    for (const os of ['android', 'windows'] as const) await test.step(width + 'px / ' + os, async () => {
      await at(page, opposite(os)).focus();
      await page.keyboard.press(os === 'windows' ? 'ArrowRight' : 'ArrowLeft');
      await selected(page, lang, os);
      const scene = page.locator(home + ' .opening');
      if (eligible.size !== 2) {
        if (!eligible.has(os)) {
          await expect(scene.locator('img.wallpaper:visible')).toHaveCount(0);
          await expect(scene.locator('.image-fallback')).toBeVisible();
        }
        await noCuts(page);
        return;
      }
      await expect(scene.locator('.match-seam')).toHaveCount(1);
      await expect(scene.locator('.outgoing')).toHaveCount(1);
      const sampled: number[][] = [];
      const [eyes, hand] = await scene.locator('img.wallpaper').evaluate((img: HTMLImageElement, regions) => {
        const box = img.getBoundingClientRect();
        const css = getComputedStyle(img);
        if (css.objectFit !== 'cover' || !img.naturalWidth || !img.naturalHeight) throw Error('Expected populated cover crop');
        const [px, py] = css.objectPosition.split(' ').map(x => parseFloat(x) / 100);
        const scale = Math.max(box.width / img.naturalWidth, box.height / img.naturalHeight);
        const w = img.naturalWidth * scale, h = img.naturalHeight * scale;
        const x = box.left + (box.width - w) * px, y = box.top + (box.height - h) * py;
        return regions.map(([left, top, width, height]) =>
          [x + left * w / 100, y + top * h / 100, width * w / 100, height * h / 100]);
      }, [landmarks[os].eyes, landmarks[os].hand]);
      for (const time of [0, 80, 179]) {
        await seek(page, cuts, time);
        sampled.push(await scene.locator('.match-seam').evaluate(seam => {
          const b = seam.getBoundingClientRect();
          return [b.left, b.top, b.width, b.height];
        }));
      }
      const sliver = await scene.locator('.outgoing').evaluate(old => {
        const b = old.getBoundingClientRect();
        const clip = getComputedStyle(old).clipPath.match(/-?\d+(?:\.\d+)?(?=px)/g)?.map(Number);
        if (clip?.length !== 4) throw Error('Expected clipped outgoing plane');
        const [t, r, d, l] = clip;
        return [b.left + l, b.top + t, b.width - l - r, b.height - t - d];
      });
      const minX = Math.min(...sampled.map(r => r[0])), minY = Math.min(...sampled.map(r => r[1]));
      const swept = [
        minX, minY,
        Math.max(...sampled.map(r => r[0] + r[2])) - minX,
        Math.max(...sampled.map(r => r[1] + r[3])) - minY,
      ];
      for (const [name, [x, y, w, h]] of [['eyes', eyes], ['hand', hand]] as const) {
        for (const [layer, [a, b, c, d]] of [['incoming seam', swept], ['outgoing strip', sliver]] as const) {
          expect(c, layer + ' width').toBeGreaterThan(0);
          expect(d, layer + ' height').toBeGreaterThan(0);
          expect(a >= x + w || x >= a + c || b >= y + h || y >= b + d,
            width + 'px ' + os + ': ' + layer + ' touches ' + name).toBe(true);
        }
      }
      await page.locator(download).focus();
      await noCuts(page);
    });
  }
});

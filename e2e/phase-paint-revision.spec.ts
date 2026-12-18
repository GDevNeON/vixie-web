import { expect, test, type Locator, type Page } from '@playwright/test';
import { en } from '../src/i18n/phase';

const review = process.env.VIXIE_REVIEW === '1' && process.env.VIXIE_PUBLIC !== '1' &&
  process.env.VERCEL !== '1' && !Object.hasOwn(process.env, 'VERCEL_URL');
const comparison = '#device_comparison';
const compareLink = '.mast .nav-links a[href$="#device_comparison"]';
const pointerMode = (page: Page) => expect(page.locator('html')).toHaveAttribute('data-phase-input', 'pointer');
const keyboardMode = (page: Page) => expect(page.locator('html')).toHaveAttribute('data-phase-input', 'keyboard');

async function ready(page: Page, path: string, status = 200) {
  const result = await page.goto(path);
  expect(result?.status(), path).toBe(status);
  await expect(page.locator('html')).toHaveAttribute('data-shell-ready', '');
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  });
}

async function watchInputs(page: Page) {
  await page.addInitScript(() => {
    const inputs: { kind: string; trusted: boolean; value: string }[] = [];
    Reflect.set(window, '__paintInputs', inputs);
    document.addEventListener('pointerdown', event => inputs.push({
      kind: 'pointer', trusted: event.isTrusted, value: event.pointerType,
    }), { capture: true, passive: true });
    document.addEventListener('keydown', event => inputs.push({
      kind: 'key', trusted: event.isTrusted, value: event.key,
    }), { capture: true, passive: true });
  });
}

const inputs = (page: Page) => page.evaluate(() => Reflect.get(window, '__paintInputs') as
  { kind: string; trusted: boolean; value: string }[]);

async function tabTo(page: Page, target: Locator) {
  for (let step = 0; step < 48; step++) {
    if (await target.evaluate(el => document.activeElement === el)) {
      await keyboardMode(page);
      return;
    }
    await page.keyboard.press('Tab');
  }
  throw new Error('Native Tab did not reach the actual control');
}

// Read the paint, not the declaration or :focus-visible alone. Transparent
// decorations and fully hidden boxes neither draw nor count as cues.
async function readPaint(scope: Locator) {
  return scope.evaluate(root => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    const ink = new Map<string, boolean>();
    const paints = (color: string) => {
      if (!color) return false;
      if (ink.has(color)) return ink.get(color)!;
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = 'transparent';
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 1, 1);
      const opaque = ctx.getImageData(0, 0, 1, 1).data[3] > 0;
      ink.set(color, opaque);
      return opaque;
    };
    const number = (value: string) => parseFloat(value) || 0;
    const visible = (el: Element) => {
      if (!el.getClientRects().length || getComputedStyle(el).visibility !== 'visible') return false;
      for (let host: Element | null = el; host; host = host.parentElement) {
        const css = getComputedStyle(host);
        if (css.opacity === '0' || css.display === 'none' || css.contentVisibility === 'hidden') return false;
      }
      return true;
    };
    const shadowList = (style: CSSStyleDeclaration) => style.boxShadow === 'none' ? [] :
      style.boxShadow.split(/,(?![^()]*\))/).map(shadow => ({
        px: [...shadow.matchAll(/(-?\d+(?:\.\d+)?)px\b/g)].map(part => Number(part[1])),
        color: shadow.match(/(?:rgba?|color|oklch)\([^)]+\)/)?.[0] ?? '',
      })).filter(shadow => paints(shadow.color));
    const underlines: string[] = [];
    const frames: string[] = [];
    const titleRules: string[] = [];
    const labelRules: string[] = [];
    const frame = (outline: CSSStyleDeclaration) =>
      !['none', 'hidden'].includes(outline.outlineStyle) && number(outline.outlineWidth) > 0 && paints(outline.outlineColor) ||
      shadowList(outline).some(({ px }) => px[0] === 0 && px[1] === 0 && (px[3] ?? 0) > 0);
    const isBottomLine = (style: CSSStyleDeclaration) =>
      number(style.borderBottomWidth) > 0 && paints(style.borderBottomColor) && !['none','hidden'].includes(style.borderBottomStyle);
    const bottomShadow = (style: CSSStyleDeclaration) =>
      shadowList(style).some(({ px }) => px[0] === 0 && px[1] !== 0 && Math.abs(px[1]) <= 5 && (px[2] ?? 0) === 0);
    const horizontalRule = (style: CSSStyleDeclaration) => {
      if (style.content === 'none' || style.content === 'normal' || style.display === 'none' ||
          style.visibility !== 'visible' || style.opacity === '0') return false;
      const matrix = style.transform === 'none' ? new DOMMatrixReadOnly() : new DOMMatrixReadOnly(style.transform);
      const width = number(style.width) * Math.hypot(matrix.m11, matrix.m12);
      const height = (number(style.height) + number(style.borderTopWidth) + number(style.borderBottomWidth)) *
        Math.hypot(matrix.m21, matrix.m22);
      return width >= 12 && height > 0 && height <= 5 &&
        (paints(style.backgroundColor) || style.backgroundImage !== 'none' || isBottomLine(style) ||
        (number(style.borderTopWidth) > 0 && paints(style.borderTopColor)));
    };

    for (const el of [root, ...root.querySelectorAll('*')]) {
      if (!visible(el)) continue;
      const css = getComputedStyle(el);
      const before = getComputedStyle(el, '::before'), after = getComputedStyle(el, '::after');
      const name = el.localName + (el.id ? '#' + el.id : '') + (el.getAttribute('class') ? '.' + el.getAttribute('class') : '') +
        ' ' + (el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 48);
      if (css.textDecorationLine.includes('underline') && paints(css.textDecorationColor)) underlines.push(name);
      const pseudoFrame = (style: CSSStyleDeclaration) => {
        if (style.content === 'none' || style.content === 'normal' || style.visibility !== 'visible' ||
            style.display === 'none' || style.opacity === '0' ||
            number(style.width) < 12 || number(style.height) < 12) return false;
        const matchingBorder = ['top', 'right', 'bottom', 'left'].every(side =>
          number(style.getPropertyValue('border-' + side + '-width')) > 0 &&
          paints(style.getPropertyValue('border-' + side + '-color')));
        return frame(style) || matchingBorder;
      };
      if (frame(css) || pseudoFrame(before) || pseudoFrame(after)) frames.push(name);
      if (el.matches('h1,h2,h3') &&
          (horizontalRule(before) || horizontalRule(after) || isBottomLine(css) || bottomShadow(css))) titleRules.push(name);
      if (el.matches('fieldset.platforms label,#sheet .appearance label') &&
          (horizontalRule(before) || horizontalRule(after) || bottomShadow(css))) labelRules.push(name);
    }
    return { underlines, frames, titleRules, labelRules };
  });
}

async function noDecoration(scope: Locator) {
  await expect.poll(async () => {
    const { underlines, titleRules, labelRules } = await readPaint(scope);
    return { underlines, titleRules, labelRules };
  }).toEqual({ underlines: [], titleRules: [], labelRules: [] });
}

async function noFrame(scope: Locator) {
  await expect.poll(async () => (await readPaint(scope)).frames, 'Pointer must not paint a box on any visible part').toEqual([]);
}

async function keyboardRing(page: Page, owner: Locator, forced: boolean) {
  await keyboardMode(page);
  await expect.poll(() => owner.evaluate((el, forced) => {
    const style = getComputedStyle(el);
    if (style.outlineStyle === 'none' || parseFloat(style.outlineWidth) < 2 ||
        parseFloat(style.outlineOffset) < 0 || style.outlineColor === 'transparent' ||
        /rgba\([^)]*,\s*0\)$/.test(style.outlineColor)) return false;
    if (!forced) return true;
    if (!matchMedia('(forced-colors: active)').matches) return false;
    const probe = document.createElement('span');
    probe.hidden = true;
    probe.style.cssText = 'color:Highlight;forced-color-adjust:none';
    document.body.append(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color === style.outlineColor;
  }, forced), 'The genuine keyboard indicator remains painted, including system Highlight').toBe(true);
}

async function point(locator: Locator) {
  const box = await locator.boundingBox();
  expect(box, 'Control has a real target rectangle').not.toBeNull();
  return { x: box!.x + box!.width / 2, y: box!.y + box!.height / 2 };
}

async function hold(page: Page, locator: Locator, action: () => Promise<void>) {
  const p = await point(locator);
  await page.mouse.move(p.x, p.y);
  await noDecoration(locator);
  await page.mouse.down();
  try {
    await expect.poll(() => locator.evaluate(el => el.matches(':active') || !!el.querySelector(':active'))).toBe(true);
    await pointerMode(page);
    await noFrame(locator);
    await noDecoration(locator);
    await action();
  } finally {
    await page.mouse.up();
  }
}

async function sameBox(locator: Locator, previous: Awaited<ReturnType<Locator['boundingBox']>>) {
  const after = await locator.boundingBox();
  expect(after).not.toBeNull();
  expect(previous).not.toBeNull();
  for (const key of ['x', 'y', 'width', 'height'] as const)
    expect(Math.abs(after![key] - previous![key])).toBeLessThanOrEqual(1);
}


for (const forced of [false, true]) {
  test('dark mast Device comparison: Tab ring, plain hover and held pointer, native activation' +
    (forced ? ' in forced colors' : ''), async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ colorScheme: 'dark', forcedColors: forced ? 'active' : 'none', reducedMotion: 'reduce' });
    await watchInputs(page);
    await ready(page, '/en/?platform=android');
    await expect(page.locator('html')).toHaveClass(/\bdark\b/);
    const link = page.locator(compareLink);
    await expect(link).toHaveAccessibleName(en['phase.compare']);
    await expect(link).toHaveAttribute('href', comparison);
    await noDecoration(link);
    await tabTo(page, link);
    await expect(link).toBeFocused();
    await keyboardRing(page, link, forced);
    await noDecoration(link);
    const before = await link.boundingBox();
    const p = await point(link);
    await page.mouse.move(p.x, p.y);
    await expect.poll(() => link.evaluate(el => el.matches(':hover'))).toBe(true);
    await keyboardRing(page, link, forced);
    await noDecoration(link);
    await hold(page, link, async () => {
      await sameBox(link, before);
      await expect(link).toHaveAccessibleName(en['phase.compare']);
    });
    await expect(page).toHaveURL('/en/?platform=android#device_comparison');
    await expect(page.locator(comparison + ' > h2')).toBeInViewport();
    await noFrame(link);
    await noDecoration(link);
    await sameBox(link, before);
    expect(await inputs(page)).toEqual(expect.arrayContaining([
      { kind: 'key', trusted: true, value: 'Tab' }, { kind: 'pointer', trusted: true, value: 'mouse' },
    ]));
  });
}

const groups = [
  { name: 'compare', selector: '#device_comparison fieldset.compare', path: '/en/?platform=android#device_comparison',
    scene: '#device_comparison .comparison > figure.scene' },
  { name: 'intro', selector: '#wallpaper_intro fieldset.intro', path: '/en/?platform=android',
    scene: '#wallpaper_intro figure.scene.opening' },
  { name: 'download', selector: 'main fieldset.download', path: '/en/download/?platform=android',
    scene: 'main .downloads > figure.scene' },
] as const;

for (const group of groups) {
  test(group.name + ': radio pointer press has no frame while selection, shape and keyboard focus survive', async ({ page }, info) => {
    const forced = info.project.name === 'chromium-phone';
    await page.emulateMedia({ reducedMotion: 'reduce', forcedColors: forced ? 'active' : 'none' });
    await watchInputs(page);
    await ready(page, group.path);
    const section = page.locator(group.selector);
    const control = (os: 'android' | 'windows') => section.locator('input[type=radio][value=' + os + ']');
    const row = (os: 'android' | 'windows') => section.locator('label:has(> input[value=' + os + '])');
    const android = control('android'), windows = control('windows');
    await expect(android).toBeChecked();
    await expect(android).toHaveAccessibleName('Android');
    await expect(windows).toHaveAccessibleName('Windows');
    await expect(row('android').locator('.check > .glyph')).toBeVisible();
    await expect(row('windows').locator('.check > .glyph')).toBeHidden();
    await tabTo(page, android);
    await expect(android).toBeFocused();
    await keyboardRing(page, row('android'), forced);
    await noDecoration(section);
    const before = await row('android').boundingBox();
    // Press the same selected, Tab-focused control: relying on :focus-visible
    // to toggle would miss Chromium retaining it on a trusted pointer press.
    await hold(page, row('android'), async () => {
      await expect(android).toBeChecked();
      await noFrame(page.locator(group.scene));
      await sameBox(row('android'), before);
    });
    await expect(android).toBeChecked();
    await noFrame(row('android'));
    await noFrame(page.locator(group.scene));
    await sameBox(row('android'), before);

    await row('windows').click();
    await expect(windows).toBeChecked();
    await expect(android).not.toBeChecked();
    await expect(page.locator('html')).toHaveAttribute('data-os', 'windows');
    await expect(row('windows').locator('.check > .glyph')).toBeVisible();
    await expect(row('android').locator('.check > .glyph')).toBeHidden();
    if (group.name !== 'intro') await expect(row('windows').locator('.check .label')).toHaveText(en['phase.selected']);
    await noFrame(section);
    await noFrame(page.locator(group.scene));
    await noDecoration(section);

    await page.keyboard.press('Tab');
    await page.keyboard.press('Shift+Tab');
    await expect(windows).toBeFocused();
    await keyboardRing(page, row('windows'), forced);
    expect(await inputs(page)).toEqual(expect.arrayContaining([
      { kind: 'key', trusted: true, value: 'Tab' }, { kind: 'pointer', trusted: true, value: 'mouse' },
    ]));
  });
}

test.describe('compact trusted touch', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test('docked Menu and touch after Tab on a real sheet choice never paint a pointer frame', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
    await watchInputs(page);
    await ready(page, '/en/?platform=android#device_comparison');
    const dock = page.locator('.hero .action-bar.docked');
    const open = page.locator('#actions-menu');
    await expect(dock).toBeVisible();
    const language = dock.locator('#actions-language');
    await expect(language).toBeInViewport();
    await language.press('Tab');
    await expect(dock.locator('#actions-menu')).toBeFocused();
    await keyboardRing(page, open, false);
    const p = await point(open);
    await page.touchscreen.tap(p.x, p.y);
    const sheet = page.locator('#sheet:modal');
    const close = sheet.locator('#sheet-close');
    await expect(sheet).toBeVisible();
    await expect(close).toBeFocused();
    await pointerMode(page);
    await noFrame(open);
    await noFrame(close);
    await noDecoration(sheet);

    const system = sheet.locator('input[type=radio][name=theme][value=system]');
    const dark = sheet.locator('input[type=radio][name=theme][value=dark]');
    const row = (name: 'system' | 'dark') => sheet.locator('label:has(> input[value=' + name + '])');
    await expect(system).toBeChecked();
    await tabTo(page, system);
    await keyboardRing(page, row('system'), false);
    const s = await point(row('system'));
    await page.touchscreen.tap(s.x, s.y);
    await pointerMode(page);
    await expect(system).toBeChecked();
    await noFrame(row('system'));
    await noDecoration(row('system'));
    const d = await point(row('dark'));
    await page.touchscreen.tap(d.x, d.y);
    await expect(dark).toBeChecked();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('html')).toHaveClass(/\bdark\b/);
    await noFrame(sheet);
    await noDecoration(sheet);

    const reduce = sheet.locator('#reduce-motion');
    await tabTo(page, reduce);
    const reduceLabel = sheet.locator('label:has(> #reduce-motion)');
    await keyboardRing(page, reduceLabel, false);
    const r = await point(reduceLabel);
    await page.touchscreen.tap(r.x, r.y);
    await expect(reduce).toBeChecked();
    await pointerMode(page);
    await noFrame(reduceLabel);
    await noDecoration(reduceLabel);
    expect((await inputs(page)).filter(e => e.kind === 'pointer')).toEqual(
      Array.from({ length: 4 }, () => ({ kind: 'pointer', trusted: true, value: 'touch' })));
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    await expect(open).toBeFocused();
    await keyboardRing(page, open, false);
    await expect(page).toHaveURL('/en/?platform=android#device_comparison');
  });
});


type Profile = { label: string; colorScheme: 'light' | 'dark'; forced: boolean };
const profiles: Profile[] = [
  { label: 'light', colorScheme: 'light', forced: false },
  { label: 'dark', colorScheme: 'dark', forced: false },
  { label: 'forced colors', colorScheme: 'light', forced: true },
];

for (const profile of profiles) {
  test('real route paint audit: no decorative underlines or false label rules in ' + profile.label, async ({ page }, info) => {
    test.setTimeout(90_000);
    await page.emulateMedia({ colorScheme: profile.colorScheme, forcedColors: profile.forced ? 'active' : 'none',
      reducedMotion: 'reduce' });
    const mobile = info.project.name === 'chromium-phone';
    await page.setViewportSize(mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 });
    const routes: [string, number][] = [
      ['/en/?platform=windows', 200], ['/en/download/?platform=windows', 200], ['/en/docs/?platform=windows', 200],
      ['/en/explore/?platform=windows', 200], ['/en/demo/?platform=windows', 200],
      ['/en/coming-soon/?platform=windows&topic=privacy', 200], ['/en/docs/android/missing/?platform=windows', 404],
      ...(review ? [['/en/docs/reading/?platform=windows', 200] satisfies [string, number]] : []),
    ];
    for (const [path, status] of routes) {
      await test.step(path, async () => {
        await ready(page, path, status);
        await expect(page.locator('main h1')).toBeVisible();
        await expect(page.locator('#site_footer h2')).toBeVisible();
        await noDecoration(page.locator('body'));
        await expect(page.locator('html')).toHaveJSProperty('lang', 'en');
      });
    }
  });
}

async function hasGeometryMark(link: Locator) {
  return link.evaluate(el => {
    const renderedGlyph = el.querySelector('.glyph,svg');
    if (renderedGlyph && getComputedStyle(renderedGlyph).visibility === 'visible' &&
        renderedGlyph.getBoundingClientRect().width > 0) return true;
    const ctx = document.createElement('canvas').getContext('2d')!;
    const alpha = (color: string) => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = 'transparent';
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 1, 1);
      return ctx.getImageData(0, 0, 1, 1).data[3] > 0;
    };
    return ['::before', '::after'].some(part => {
      const mark = getComputedStyle(el, part);
      if (mark.content === 'none' || mark.content === 'normal' || mark.visibility !== 'visible' ||
          mark.display === 'none' || mark.opacity === '0') return false;
      const w = parseFloat(mark.width), h = parseFloat(mark.height);
      if (!(w >= 3 && h >= 3 && w <= 16 && h <= 16)) return false;
      const matrix = mark.transform === 'none' ? new DOMMatrixReadOnly() : new DOMMatrixReadOnly(mark.transform);
      if (Math.abs(matrix.m11 * matrix.m22 - matrix.m12 * matrix.m21) < .01) return false;
      return alpha(mark.backgroundColor) || ['Top','Right','Bottom','Left'].some(side =>
        parseFloat(mark.getPropertyValue('border-' + side.toLowerCase() + '-width')) > 0 &&
          alpha(mark.getPropertyValue('border-' + side.toLowerCase() + '-color')));
    });
  });
}

test('current Help uses weight and a shape, and same-name native actions still work without underlines', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  await ready(page, '/en/docs/?platform=windows');
  const current = page.locator('.mast .nav-links a[aria-current="page"]');
  const footCurrent = page.locator('#site_footer a[aria-current="page"]');
  for (const link of [current, footCurrent]) {
    await expect(link).toHaveCount(1);
    await expect(link).toHaveAccessibleName(en['phase.help']);
    await expect(link).toHaveCSS('font-weight', '600');
    await expect.poll(() => hasGeometryMark(link)).toBe(true);
    await noDecoration(link);
  }
  await expect(current).toHaveAttribute('href', '/en/docs/?platform=windows');
  const plainGuide = page.locator('#site_footer .footer-links a[href$="#guides"]');
  await expect(plainGuide).toHaveAccessibleName(en['phase.guides']);
  await expect.poll(() => hasGeometryMark(plainGuide)).toBe(true);
  await noDecoration(plainGuide);
  await tabTo(page, current);
  await keyboardRing(page, current, false);
  await noDecoration(current);

  const opener = page.locator('.mast #actions-menu');
  await opener.click();
  const sheet = page.locator('#sheet:modal');
  await expect(sheet).toBeVisible();
  const inSheet = sheet.locator('a[aria-current="page"]');
  await expect(inSheet).toHaveAccessibleName(en['phase.help']);
  await expect(inSheet).toHaveCSS('font-weight', '600');
  await expect.poll(() => hasGeometryMark(inSheet)).toBe(true);
  await noDecoration(sheet);
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(opener).toBeFocused();

  const section = page.locator('#troubleshooting');
  const details = section.locator('details').first();
  const summary = details.locator('summary');
  await expect(summary).toHaveAccessibleName(en['phase.previewHelp']);
  await expect.poll(() => hasGeometryMark(summary)).toBe(true);
  await tabTo(page, summary);
  await keyboardRing(page, summary, false);
  await page.keyboard.press('Space');
  await expect(details).toHaveAttribute('open', '');
  await expect(details.locator('p')).toBeVisible();
  await noDecoration(section);
  await page.keyboard.press('Space');
  await expect(details).not.toHaveAttribute('open', '');
  await expect(page).toHaveURL('/en/docs/?platform=windows');
});

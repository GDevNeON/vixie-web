import { expect, test, type Page } from '@playwright/test';

const html = (page: Page) => page.locator('html');
const saved = (page: Page) => page.evaluate(() => localStorage.getItem('vixie.theme'));
const opener = (page: Page) => page.locator(':is(.mast,.action-bar) [data-menu]:visible');

async function themeIs(page: Page, choice: 'system' | 'light' | 'dark', dark: boolean) {
  await expect(html(page)).toHaveAttribute('data-theme', choice);
  if (dark) await expect(html(page)).toHaveClass(/\bdark\b/);
  else await expect(html(page)).not.toHaveClass(/\bdark\b/);
  await expect(page.locator('main h1')).toBeVisible();
}

async function openAppearance(page: Page) {
  const dialog = page.getByRole('dialog', { name: 'Menu', exact: true });
  await expect(opener(page)).toHaveCount(1);
  await opener(page).press('Enter');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('#sheet-close')).toBeFocused();
  return dialog.locator('.appearance');
}

test('OS dark sets the rendered theme and changes live while System is active', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/en/');
  expect(await saved(page)).toBeNull();
  await themeIs(page, 'system', true);
  const settings = await openAppearance(page);
  const system = settings.getByRole('radio', { name: 'System', exact: true });
  await expect(system).toBeChecked();
  await page.emulateMedia({ colorScheme: 'light' });
  await themeIs(page, 'system', false);
  await expect(system).toBeChecked();
  expect(await saved(page)).toBeNull();
});

test('OS light sets the light theme and starts with the native System radio selected', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/en/');
  expect(await saved(page)).toBeNull();
  await themeIs(page, 'system', false);
  const settings = await openAppearance(page);
  await expect(settings.getByRole('radio', { name: 'System', exact: true })).toBeChecked();
  for (const name of ['Light', 'Dark']) {
    await expect(settings.getByRole('radio', { name, exact: true })).not.toBeChecked();
  }
});

test('A07: keyboard Light and Dark override the OS and restore on reload', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/en/');
  const settings = await openAppearance(page);
  const system = settings.getByRole('radio', { name: 'System', exact: true });
  const light = settings.getByRole('radio', { name: 'Light', exact: true });
  const dark = settings.getByRole('radio', { name: 'Dark', exact: true });

  await system.press('ArrowRight');
  await expect(light).toBeFocused();
  await expect(light).toBeChecked();
  await themeIs(page, 'light', false);
  expect(await saved(page)).toBe('light');
  await page.keyboard.press('ArrowRight');
  await expect(dark).toBeFocused();
  await expect(dark).toBeChecked();
  await themeIs(page, 'dark', true);
  expect(await saved(page)).toBe('dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await themeIs(page, 'dark', true);
  await page.keyboard.press('Escape');
  await expect(opener(page)).toBeFocused();

  await page.reload();
  await themeIs(page, 'dark', true);
  await openAppearance(page);
  await expect(dark).toBeChecked();
  await dark.press('ArrowRight');
  await expect(system).toBeFocused();
  await expect(system).toBeChecked();
  await themeIs(page, 'system', false);
});

type Paint = {
  selector: string;
  ink: number[];
  paper: number[];
  contrast: number;
  box: { x: number; y: number; width: number; height: number };
};
type Sample = {
  stage: string;
  dark: boolean;
  choice: string | undefined;
  cells: Paint[];
  focusContrast: number;
  paletteTweens: string[];
};

function watchPaint() {
  const targets = ['body', 'main h1', '.action-bar.docked', '#sheet', '#sheet .sheet-top', '#sheet-language', '#sheet-download'];
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  function rgba(value: string) {
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = value;
    ctx.fillRect(0, 0, 1, 1);
    return Array.from(ctx.getImageData(0, 0, 1, 1).data);
  }
  function over(front: number[], back: number[]) {
    const alpha = front[3] / 255;
    return back.map((c, i) => i === 3 ? 255 : front[i] * alpha + c * (1 - alpha));
  }
  function paper(el: Element) {
    const layers: number[][] = [];
    for (let node: Element | null = el; node; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (style.backgroundImage !== 'none') throw new Error('Expected a flat paint surface: ' + el.tagName);
      const value = rgba(style.backgroundColor);
      layers.unshift(value);
      if (value[3] === 255) return layers.reduce((back, front) => over(front, back));
    }
    throw new Error('No opaque surface for ' + el.tagName);
  }
  function luminance(rgb: number[]) {
    return [0.2126, 0.7152, 0.0722].reduce((l, weight, i) => {
      const channel = rgb[i] / 255;
      return l + weight * (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
    }, 0);
  }
  function ratio(ink: number[], bg: number[]) {
    const a = luminance(ink), b = luminance(bg);
    return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
  }
  const samples: Sample[] = [];
  function sample(stage: string) {
    const cells = targets.map(selector => {
      const el = document.querySelector(selector);
      if (!el) throw new Error('Missing paint surface: ' + selector);
      const bg = paper(el);
      const ink = over(rgba(getComputedStyle(el).color), bg);
      const { x, y, width, height } = el.getBoundingClientRect();
      return { selector, ink, paper: bg, contrast: ratio(ink, bg), box: { x, y, width, height } };
    });
    const focus = document.activeElement;
    const label = focus?.matches('#sheet input[name=theme]:focus-visible') ? focus.closest('label') : null;
    const outline = label && getComputedStyle(label);
    const focusPaper = label ? paper(label.parentElement!) : [];
    const focusContrast = outline && outline.outlineStyle !== 'none' && parseFloat(outline.outlineWidth) >= 2
      ? ratio(over(rgba(outline.outlineColor), focusPaper), focusPaper) : 0;
    const paletteTweens = document.getAnimations().flatMap(animation => {
      if (!(animation instanceof CSSTransition) || !['color', 'background-color'].includes(animation.transitionProperty)) return [];
      const target = (animation.effect as KeyframeEffect | null)?.target;
      return target && targets.some(selector => target.matches(selector)) ? [animation.transitionProperty] : [];
    });
    const root = document.documentElement;
    samples.push({ stage, cells, focusContrast, paletteTweens, dark: root.classList.contains('dark'), choice: root.dataset.theme });
  }
  Reflect.set(window, '__testThemePaint', samples);
  sample('before');
  document.addEventListener('change', event => {
    if (!(event.target instanceof HTMLInputElement) || event.target.name !== 'theme') return;
    sample('change');
    requestAnimationFrame(() => {
      sample('frame');
      requestAnimationFrame(() => sample('after'));
    });
  }, { passive: true, once: true });
}

test('A01/A07: rendered ink and paper change together, with readable focus and stable geometry', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });
  await page.goto('/vi/docs/');
  await page.evaluate(async () => {
    await document.fonts.ready;
    scrollTo(0, document.documentElement.scrollHeight);
  });
  await expect(page.locator('.action-bar')).toHaveClass(/\bdocked\b/);
  const settings = await openAppearance(page);
  await settings.locator('input[name=theme][value=system]').press('ArrowLeft');
  const dark = settings.locator('input[name=theme][value=dark]');
  await expect(dark).toBeChecked();
  await expect(dark).toBeFocused();
  await themeIs(page, 'dark', true);
  await page.evaluate(watchPaint);
  await page.keyboard.press('ArrowLeft');
  const light = settings.locator('input[name=theme][value=light]');
  await expect(light).toBeChecked();
  await expect(light).toBeFocused();
  await themeIs(page, 'light', false);

  await expect.poll(() => page.evaluate(() => Reflect.get(window, '__testThemePaint')?.length)).toBe(4);
  const samples = await page.evaluate(() => Reflect.get(window, '__testThemePaint') as Sample[]);
  const [before, change, frame, after] = samples;
  expect(samples.map(s => s.stage)).toEqual(['before', 'change', 'frame', 'after']);
  const palette = (sample: Sample) => sample.cells.map(({ ink, paper }) => [ink, paper]);
  expect(before.dark).toBe(true);
  expect(palette(before)).not.toEqual(palette(after));
  for (const sample of [change, frame, after]) {
    expect(sample.dark).toBe(false);
    expect(sample.choice).toBe('light');
    expect(palette(sample), 'ink and paper at ' + sample.stage).toEqual(palette(after));
    expect(sample.paletteTweens).toEqual([]);
  }
  for (const sample of samples) {
    expect(sample.focusContrast, 'theme focus ring at ' + sample.stage).toBeGreaterThanOrEqual(3);
    for (const [i, cell] of sample.cells.entries()) {
      expect(cell.contrast, cell.selector + ' text contrast at ' + sample.stage).toBeGreaterThanOrEqual(4.5);
      for (const edge of ['x', 'y', 'width', 'height'] as const) {
        expect(Math.abs(cell.box[edge] - before.cells[i].box[edge]), cell.selector + ' ' + edge).toBeLessThanOrEqual(1);
      }
    }
  }
  expect(errors).toEqual([]);
});

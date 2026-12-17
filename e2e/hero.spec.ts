import { expect, test, type Page } from '@playwright/test';
import { en, vi } from '../src/i18n/phase';

const copy = { en, vi };
type Locale = keyof typeof copy;
type Platform = 'android' | 'windows';
const device = { android: 'Android', windows: 'Windows' };
const review = process.env.VIXIE_REVIEW === '1' && process.env.VIXIE_PUBLIC !== '1' &&
  process.env.VERCEL !== '1' && !Object.hasOwn(process.env, 'VERCEL_URL');
const hero = '#wallpaper_intro';

async function checkHero(page: Page, lang: Locale, os: Platform) {
  const t = copy[lang];
  const opening = page.locator(hero);
  const title = os === 'android' ? t['phase.androidTitle'] : t['phase.windowsTitle'];
  await expect(opening.getByRole('heading', { level: 1, name: title, exact: true })).toBeVisible();
  await expect(opening.locator('.lead')).toHaveText(t['phase.intro']);
  await expect(opening.getByRole('radio', { name: device[os], exact: true })).toBeChecked();
  await expect(opening.getByRole('radio')).toHaveCount(2);
  const download = opening.locator('.action-bar > a[data-download]');
  await expect(download).toHaveAccessibleName(t['phase.download'] + ' · ' + device[os]);
  await expect(download).toHaveAttribute('href', '/' + lang + '/download/?platform=' + os);
  await expect(download).toHaveAttribute('aria-describedby', 'availability');
  await expect(opening.locator('.comparison-link')).toBeVisible();
  await expect(opening.locator('.comparison-link')).toHaveAttribute('href', '#device_comparison');

  const scene = opening.locator('figure.opening[data-home-opening]');
  await expect(scene).toHaveAttribute('data-picture', os);
  const context = opening.locator('.hero-copy > p.opening-context');
  await expect(context).toHaveText(t[review ? 'phase.openingGesture' : 'phase.openingGestureWithheld'], { useInnerText: true });
  const h1 = opening.getByRole('heading', { level: 1 });
  expect(await context.evaluate(node => node.nextElementSibling?.tagName)).toBe('H1');
  await expect(h1).toHaveAccessibleName(title);
  const img = scene.locator('img.wallpaper');
  const fallback = scene.locator('.image-fallback');
  await expect(img).toHaveAttribute('alt', t['phase.dozing']);
  if (review) {
    await expect(scene).toHaveAttribute('data-ready', os);
    await expect(scene.locator('figcaption')).toBeVisible();
    await expect(scene.locator('figcaption')).toHaveText(t['phase.openingCaption'].replace('{os}', device[os]), { useInnerText: true });
    await expect(img).toBeVisible();
    await expect(fallback).toBeHidden();
    expect(await img.evaluate((el, os) => {
      const picture = el as HTMLImageElement;
      return picture.naturalWidth > 0 && new URL(picture.dataset[os]!, location.href).href === picture.currentSrc;
    }, os)).toBe(true);
  } else {
    for (const platform of ['android', 'windows']) expect(await img.getAttribute('data-' + platform)).toBeFalsy();
    expect(await img.getAttribute('src')).toBeNull();
    await expect(fallback).toBeVisible();
    await expect(scene.locator('figcaption')).toBeVisible();
    await expect(scene.locator('figcaption')).toHaveText(t['phase.openingCaption'].replace('{os}', device[os]), { useInnerText: true });
    await expect(fallback.locator('[data-description]')).toHaveText(t['phase.dozing']);
    await expect(fallback.locator('[data-image-status="unavailable"]')).toHaveText(t['phase.openingWithheld'], { useInnerText: true });
    await expect(fallback.locator('a[href]')).toHaveCount(1);
    await expect(fallback.getByRole('link', { name: t['phase.seeGuide'], exact: true }))
      .toHaveAttribute('href', '/' + lang + '/docs/?platform=' + os + '#guides');
  }

  const violations = await opening.evaluate(el => {
    const errors: string[] = [];
    const bounds = (selector: string) => el.querySelector(selector)!.getBoundingClientRect();
    for (const selector of ['h1', '.lead', '.intro', '.action-bar > a[data-download]', '.comparison-link', 'figure.opening']) {
      const rect = bounds(selector);
      if (!rect.width || !rect.height || rect.left < -1 || rect.right > innerWidth + 1) errors.push(selector);
    }
    const primary = bounds('.action-bar > a[data-download]');
    const pane = bounds('figure.opening');
    if (Math.min(primary.right, pane.right) - Math.max(primary.left, pane.left) > 1 &&
        Math.min(primary.bottom, pane.bottom) - Math.max(primary.top, pane.top) > 1) errors.push('Download overlaps scene');
    if (document.documentElement.scrollWidth > innerWidth + 1) errors.push('page overflow');
    return errors;
  });
  expect(violations).toEqual([]);
}

for (const lang of ['en', 'vi'] as const) {
  test('Hero ' + lang + ': both device states, build-appropriate scene and real comparison', async ({ page }) => {
    const errors: string[] = [];
    const images: string[] = [];
    page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => { if (request.resourceType() === 'image') images.push(request.url()); });
    expect((await page.goto('/' + lang + '/?platform=android'))?.status()).toBe(200);
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    await checkHero(page, lang, 'android');
    await page.locator(hero + ' input[name=intro][value=android]').press('ArrowRight');
    await expect(page.locator(hero + ' input[name=intro][value=windows]')).toBeFocused();
    await checkHero(page, lang, 'windows');
    await page.locator(hero + ' .comparison-link').press('Enter');
    await expect(page).toHaveURL(/platform=windows#device_comparison$/);
    await expect(page.locator('#device_comparison')).toHaveCount(1);
    await expect(page.locator('#device_comparison h2')).toBeInViewport();
    if (!review) {
      expect(images.filter(url => /\.webp(?:[?#]|$)/i.test(url))).toEqual([]);
      const target = '/' + lang + '/docs/?platform=windows#guides';
      await page.locator(hero + ' [data-home-opening] .image-fallback')
        .getByRole('link', { name: copy[lang]['phase.seeGuide'], exact: true }).press('Enter');
      await expect(page).toHaveURL(new URL(target, page.url()).href);
      await expect(page.locator('main #guides')).toHaveCount(1);
      await expect(page.locator('main #guides h2')).toHaveAccessibleName(copy[lang]['phase.guides']);
      await expect(page.locator('main #guides h2')).toBeInViewport();
    }
    expect(errors).toEqual([]);
  });
}

test.describe('Hero without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('unstarted opening has one honest guide and no simulated selection continuity', async ({ page }) => {
    for (const lang of ['en', 'vi'] as const) {
      const t = copy[lang];
      await page.goto('/' + lang + '/?platform=windows');
      const opening = page.locator(hero);
      const scene = opening.locator('[data-home-opening]');
      await expect(opening.locator('.hero-copy > p.opening-context'))
        .toHaveText(t[review ? 'phase.openingGestureNoArt' : 'phase.openingGestureWithheld'], { useInnerText: true });
      await expect(scene).not.toHaveAttribute('data-opening-started');
      await expect(scene).toHaveAttribute('data-picture', 'android');
      await expect(scene.locator('img.wallpaper')).not.toHaveAttribute('src');
      await expect(scene.locator('figcaption')).toBeVisible();
      await expect(scene.locator('figcaption')).toHaveText(t['phase.openingCaption'].replace('{os}', device.android), { useInnerText: true });
      const fallback = scene.locator('.image-fallback');
      await expect(fallback.locator('[data-image-status="unavailable"]'))
        .toHaveText(t['phase.openingWithheld'], { useInnerText: true });
      await expect(fallback.locator('a[href]')).toHaveCount(1);
      const guide = fallback.getByRole('link', { name: t['phase.seeGuide'], exact: true });
      await guide.press('Enter');
      await page.waitForURL(url => url.pathname === '/' + lang + '/docs/' && url.hash === '#guides');
      await expect(page.locator('main #guides')).toHaveCount(1);
    }
  });
});

test.describe('Hero under reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('reduced mode leaves a readable first view and ordinary keyboard scrolling', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
    page.on('pageerror', error => errors.push(error.message));
    for (const lang of ['en', 'vi'] as const) {
      await page.goto('/' + lang + '/?platform=android');
      await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce');
      await expect(page.locator(hero + ' h1')).toBeVisible();
      await page.keyboard.press('PageDown');
      await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(200);
      expect(await page.evaluate(() => document.getAnimations()
        .filter(animation => animation.id.startsWith('vixie:') && animation.playState === 'running')
        .map(animation => animation.id))).toEqual([]);
    }
    expect(errors).toEqual([]);
  });
});

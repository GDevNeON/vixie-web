import { test, expect, type Page } from '@playwright/test';

// Assert the live phase shell rather than legacy globals or reveal classes.
async function paint(page: Page) {
  await page.evaluate(() => new Promise<void>(resolve =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
}

async function restingMotion(page: Page) {
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce');
  const state = await page.evaluate(() => ({
    title: getComputedStyle(document.querySelector('.hero h1')!).visibility,
    restingScene: [...document.querySelectorAll('.opening :is(.art,.image-fallback)')].some(el =>
      getComputedStyle(el).visibility === 'visible' && el.getClientRects().length > 0),
    paperTransition: getComputedStyle(document.body).transitionProperty,
    labelTransition: getComputedStyle(document.querySelector('.intro label')!, '::after').transitionProperty,
    authored: document.getAnimations().filter(animation => animation.id.startsWith('vixie:')).length,
  }));
  expect(state).toEqual({ title: 'visible', restingScene: true, paperTransition: 'none', labelTransition: 'none', authored: 0 });
}

test.describe('strict motion from arrival', () => {
  test.use({ reducedMotion: 'reduce' });

  test('reduced motion: complete content and trusted native wheel in both locales', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('pageerror', error => errors.push(error.message));
    for (const locale of ['en', 'vi']) {
      await page.goto('/' + locale + '/?platform=android');
      await expect(page.locator('html')).toHaveAttribute('lang', locale);
      await expect(page.locator('h1')).toBeVisible();
      await expect(page.locator('.action-bar [data-download]:visible')).toHaveAccessibleName(/Android$/);
      await restingMotion(page);
      await page.mouse.move(140, 240);
      await page.mouse.wheel(0, 480);
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
      await paint(page);
      await restingMotion(page);
      await expect(page.locator('#companion_response h2')).toBeVisible();
    }
    expect(errors).toEqual([]);
  });

  test('system reduction wins even when an exact local false was saved', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('vixie.reduce', 'false'));
    await page.goto('/en/?platform=windows');
    await restingMotion(page);
    await expect(page.locator('.intro input[value=windows]')).toBeChecked();
    await expect(page.locator('.action-bar [data-download]:visible')).toHaveAccessibleName(/Windows$/);
  });
});

test.describe('strict motion imposed on live motion', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('CSS keyline transition stops when system reduction is enabled and never replays', async ({ page }) => {
    await page.addInitScript(() => {
      const live: CSSTransition[] = [];
      Object.defineProperty(window, '__phaseChoiceTransitions', { value: live });
      document.addEventListener('transitionrun', event => {
        const host = event.target;
        if (event.propertyName !== 'transform' || !(host instanceof HTMLElement) ||
            !host.closest('fieldset.intro') || event.pseudoElement !== '::after') return;
        for (const effect of document.getAnimations()) {
          if (!(effect instanceof CSSTransition) || effect.transitionProperty !== 'transform' ||
              !(effect.effect instanceof KeyframeEffect) || effect.effect.target !== host || live.includes(effect)) continue;
          effect.pause();
          live.push(effect);
        }
      });
    });
    await page.goto('/en/?platform=android');
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'normal');
    await expect(page.locator('html')).toHaveAttribute('data-shell-ready', '');
    await page.locator('.intro input[value=android]').press('ArrowRight');
    await expect(page.locator('.intro input[value=windows]')).toBeChecked();
    const probe = () => page.evaluate(() => {
      const live = (window as unknown as { __phaseChoiceTransitions: CSSTransition[] }).__phaseChoiceTransitions;
      return { seen: live.length, states: live.map(animation => animation.playState),
        chosen: document.querySelector('.intro input:checked')?.getAttribute('value'),
        keyline: getComputedStyle(document.querySelector('.intro label:has(input:checked)')!, '::after').transform };
    });
    await expect.poll(async () => (await probe()).states.includes('paused')).toBe(true);
    const before = await probe();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce');
    await expect.poll(async () => (await probe()).states.every(state => state === 'idle')).toBe(true);
    await restingMotion(page);
    const settled = await probe();
    expect(settled.chosen).toBe('windows');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'normal');
    await paint(page);
    const restored = await probe();
    expect(restored.seen).toBe(before.seen);
    expect(restored.states.every(state => state === 'idle')).toBe(true);
    expect(restored.keyline).toBe(settled.keyline);
    await expect(page.locator('.intro input[value=windows]')).toBeFocused();
  });

  test('saved user reduction remains strict when the system changes back to normal', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(() => localStorage.setItem('vixie.reduce', 'true'));
    await page.goto('/vi/?platform=windows');
    await restingMotion(page);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await paint(page);
    await restingMotion(page);
    await expect(page.locator('.intro input[value=windows]')).toBeChecked();
  });
});

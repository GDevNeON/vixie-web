import { expect, test, type Locator, type Page, type Route } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { phaseStream } from './fixtures/phase-stream';
import { assertStateContract } from './fixtures/phase-states';
import { languages } from '../src/i18n/ui';
import { en, vi } from '../src/i18n/phase';
import { auditVisualOwners, assertVisualOwners, unseenVisualOwners, type VisualAudit } from './fixtures/phase-audit';
import { phaseOwners, ownersForMode, type PhaseRoute } from './fixtures/phase-owners';

const review = process.env.VIXIE_REVIEW === '1' && process.env.VIXIE_PUBLIC !== '1' &&
  process.env.VERCEL !== '1' && !Object.hasOwn(process.env, 'VERCEL_URL');
const entries = ownersForMode(review);
const dockLanguage = '#actions-language.dock-language[data-language]';

async function ready(page: Page, path: string) {
  await page.goto(path);
  await expect(page.locator('html')).toHaveAttribute('data-shell-ready', '');
  await page.evaluate(async () => { await document.fonts.ready; });
}

async function freeze(page: Page, ids: string[]) {
  await page.addInitScript(ids => {
    const descriptor = Object.getOwnPropertyDescriptor(Animation.prototype, 'id')!;
    Object.defineProperty(Animation.prototype, 'id', {
      ...descriptor,
      set(this: Animation, id: string) {
        descriptor.set!.call(this, id);
        if (!ids.includes(id)) return;
        this.pause();
        this.currentTime = 0;
      },
    });
  }, ids);
}

async function dock(page: Page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await ready(page, '/en/?platform=windows');
  const y = await page.locator('#device_comparison').evaluate(el => el.getBoundingClientRect().top);
  expect(y).toBeGreaterThan(0);
  await wheelBy(page, Math.ceil(y) + 6);
  await expect(page.locator('.hero .action-bar')).toHaveCSS('position', 'fixed');
  await expect(page.locator('#device_comparison > h2')).toBeInViewport();
  return page.locator(dockLanguage);
}

async function localeStyle(link: Locator) {
  return link.evaluate(el => {
    const css = getComputedStyle(el);
    const glyph = getComputedStyle(el.querySelector('.glyph')!);
    const text = Array.from(el.childNodes).find(n => n.nodeType === Node.TEXT_NODE && n.textContent?.trim())!;
    const range = document.createRange();
    range.selectNodeContents(text);
    const rect = range.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    const halo = parseFloat(css.outlineWidth) + parseFloat(css.outlineOffset);
    return {
      text: text.textContent!.trim(), line: css.textDecorationLine, ink: css.textDecorationColor,
      color: css.color, travel: glyph.transform === 'none' ? 0 : new DOMMatrixReadOnly(glyph.transform).m41,
      ring: css.outlineStyle, width: parseFloat(css.outlineWidth), edge: glyph.color,
      clearance: Math.min(box.top, box.left, innerWidth - box.right, innerHeight - box.bottom) - halo,
      geometry: [box.left, box.top, box.width, box.height, rect.left, rect.top, rect.width, rect.height],
    };
  });
}

for (const motion of ['no-preference', 'reduce'] as const) {
  test('A04 A05: real Home dock language, target, underline, glyph and locale resume / ' + motion, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: motion });
    await freeze(page, ['vixie:dock']);
    const link = await dock(page);
    const row = page.locator('.hero .action-bar');
    const glide = await row.evaluate(el => {
      const effects = el.getAnimations().filter(a => a.id === 'vixie:dock');
      return effects.map(a => {
        const sample = (progress: number) => {
          a.currentTime = Number(a.effect!.getComputedTiming().duration) * progress;
          const value = getComputedStyle(el).transform;
          return value === 'none' ? 0 : new DOMMatrixReadOnly(value).m42;
        };
        const frames = [sample(0), sample(.5), sample(1)];
        a.finish();
        return frames;
      });
    });
    if (motion === 'reduce') expect(glide).toEqual([]);
    else {
      expect(glide).toHaveLength(1);
      const [[start, mid, end]] = glide;
      expect(start).toBeCloseTo(6);
      expect(mid).toBeGreaterThan(end);
      expect(mid).toBeLessThan(start);
      expect(end).toBeCloseTo(0);
    }

    await expect(link).toHaveAccessibleName(languages.vi);
    await expect(link).toHaveAttribute('href', '/vi/?platform=windows');
    await expect(link.locator('.glyph')).toBeVisible();
    const before = await localeStyle(link);
    expect(before.text).toBe(languages.vi);
    expect(before.travel).toBe(0);
    expect(before.geometry.slice(-2).every(n => n > 0)).toBe(true);

    // Freeze only actual transitions dispatched by this link / its own globe.
    await link.evaluate(el => {
      const control = new AbortController();
      Reflect.set(el, 'freezeCSS', control);
      el.addEventListener('transitionrun', event => {
        const prop = (event as TransitionEvent).propertyName;
        if (event.target !== el && event.target !== el.querySelector('.glyph')) return;
        if (!['transform', 'text-decoration-color'].includes(prop)) return;
        for (const effect of (event.target as Element).getAnimations()) {
          if (!(effect instanceof CSSTransition) || effect.transitionProperty !== prop) continue;
          effect.pause();
          effect.currentTime = Number(effect.effect!.getComputedTiming().duration) / 2;
        }
      }, { signal: control.signal });
    });
    await link.hover();
    const paused = () => link.evaluate(el => el.getAnimations({ subtree: true }).filter(
      (a): a is CSSTransition => a instanceof CSSTransition && a.playState === 'paused'
    ).map(a => a.transitionProperty).sort());
    if (motion === 'reduce') expect(await paused()).toEqual([]);
    else {
      await expect.poll(paused).toEqual(['text-decoration-color', 'transform']);
      const middle = await localeStyle(link);
      expect(middle.travel).toBeGreaterThan(0);
      expect(middle.travel).toBeLessThan(2);
      expect(middle.ink).not.toBe(before.ink);
      expect(middle.ink).not.toBe(middle.color);
    }
    await link.evaluate(el => {
      Reflect.get(el, 'freezeCSS').abort();
      for (const a of el.getAnimations({ subtree: true }))
        if (a instanceof CSSTransition && a.playState === 'paused') a.finish();
    });
    const hovered = await localeStyle(link);
    expect(hovered.line).toContain('underline');
    expect(hovered.ink).toBe(hovered.color);
    expect(hovered.ink).not.toBe(before.ink);
    expect(hovered.travel).toBeCloseTo(motion === 'reduce' ? 0 : 2);
    expect(hovered.text).toBe(before.text);
    hovered.geometry.forEach((v, i) => expect(Math.abs(v - before.geometry[i])).toBeLessThanOrEqual(1));

    await page.mouse.move(1, 1);
    await row.locator('a[data-download]').focus();
    await page.keyboard.press('Tab');
    await expect(link).toBeFocused();
    const focused = await localeStyle(link);
    expect(focused.line).toContain('underline');
    expect(focused.ring).toBe('solid');
    expect(focused.width).toBeGreaterThanOrEqual(2);
    expect(focused.clearance).toBeGreaterThanOrEqual(-1);
    await expect.poll(async () => (await localeStyle(link)).travel).toBeCloseTo(motion === 'reduce' ? 0 : 2);
    await expect(link).toHaveAccessibleName(languages.vi);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL('/vi/?platform=windows#device_comparison');
    await expect(page.locator('#device_comparison > h2')).toBeInViewport();
    await expect(link).toBeFocused();
    await expect(link).toHaveAccessibleName(languages.en);
  });
}

test('A04: visible unregistered text, glyph, pseudo and focus trap invalidate a clean real sample', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const link = await dock(page);
  const sample = () => page.evaluate(auditVisualOwners, { entries, route: 'home' as const, state: 'docked' });
  const clean = await sample();
  expect(clean.nodes.some(n => n.owner === 'A04' && n.target.startsWith('#actions-language::text('))).toBe(true);
  expect(clean.nodes.some(n => n.owner === 'A04' && n.target.startsWith('#actions-language > '))).toBe(true);

  // The injected visual lives inside a mapped dock. No ancestor selector or
  // aria-hidden exemption may let it inherit the dock's owner's coverage.
  await link.evaluate(el => {
    const item = document.createElement('span');
    item.id = 'orphan';
    item.textContent = 'X';
    item.setAttribute('aria-hidden', 'true');
    el.append(item);
    const css = document.createElement('style');
    css.textContent = '#orphan::after{content:"!"}';
    document.head.append(css);
  });
  await expect(page.locator('#orphan')).toBeInViewport();
  const orphan = await sample();
  expect(orphan.issues).toEqual(expect.arrayContaining([
    'unowned #orphan', 'unowned #orphan::text(0)', 'unowned #orphan::after',
  ]));
  expect(() => assertVisualOwners(orphan)).toThrow(/unowned #orphan/);

  await page.locator('#orphan').evaluate(el => el.remove());
  const globe = link.locator('.glyph');
  await globe.evaluate(el => el.setAttribute('tabindex', '0'));
  await globe.focus();
  await expect(globe).toBeFocused();
  const focused = await sample();
  expect(focused.issues.some(issue => issue.startsWith('passive control #actions-language > '))).toBe(true);
  expect(() => assertVisualOwners(focused)).toThrow(/passive control/);
  assertVisualOwners(clean);
});

test('A20: native disclosure exposes newly visible orphan text without auditing hidden content', async ({ page }) => {
  await ready(page, '/en/docs/');
  const summary = page.locator('#troubleshooting details > summary').first();
  const detail = summary.locator('..');
  await expect(detail).not.toHaveAttribute('open');
  await detail.evaluate(el => {
    // A paragraph in Help already has an A20 owner. Use an unregistered
    // authored element, so this fixture cannot pass with known copy only.
    const child = document.createElement('small');
    child.id = 'disclosure-probe';
    child.textContent = 'Visible only after opening.';
    el.append(child);
  });
  const sample = () => page.evaluate(auditVisualOwners, { entries, route: 'docs' as const, state: 'native-disclosure' });
  const closed = await sample();
  expect(closed.issues.some(issue => issue.includes('#disclosure-probe'))).toBe(false);
  await summary.press('Enter');
  await expect(page.locator('#disclosure-probe')).toBeVisible();
  const open = await sample();
  expect(open.issues).toEqual(expect.arrayContaining([
    'unowned #disclosure-probe', 'unowned #disclosure-probe::text(0)',
  ]));
  expect(() => assertVisualOwners(open)).toThrow(/unowned #disclosure-probe/);
});

test('A04 A06 A21: current destination, two task groups and pending footer context are truthful', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  for (const lang of ['en', 'vi'] as const) {
    const t = lang === 'en' ? en : vi;
    await ready(page, '/' + lang + '/docs/?platform=windows');
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    const opener = page.locator('#actions-menu');
    await opener.press('Enter');
    const sheet = page.locator('#sheet');
    await expect(sheet).toBeVisible();
    await expect(page.locator('#sheet-close')).toBeFocused();
    const groups = sheet.locator('.sheet-task-list');
    await expect(groups).toHaveCount(2);
    await expect(groups.nth(0)).toHaveAccessibleName(t['phase.product']);
    await expect(groups.nth(1)).toHaveAccessibleName(t['phase.menuResources']);
    const links = sheet.locator('nav a');
    await expect(links).toHaveCount(7);
    await expect(links).toHaveText([
      t['phase.home'], t['phase.compare'], t['phase.try'], t['phase.help'],
      t['phase.explore'], t['phase.trouble'], t['phase.creator'],
    ]);
    const active = sheet.locator('nav a[aria-current=page]');
    await expect(active).toHaveCount(1);
    await expect(active).toHaveAccessibleName(t['phase.help']);
    await expect(active).toHaveCSS('text-decoration-line', 'underline');
    for (const item of await links.all()) {
      await page.keyboard.press('Tab');
      await expect(item).toBeFocused();
      await expect.poll(() => item.evaluate(el => {
        const box = el.getBoundingClientRect(), css = getComputedStyle(el);
        const halo = parseFloat(css.outlineWidth) + parseFloat(css.outlineOffset);
        const top = el.closest('dialog')!.querySelector('.sheet-top')!.getBoundingClientRect().bottom;
        return box.height >= 48 && css.outlineStyle !== 'none' && halo >= 6 &&
          box.top >= top + halo && box.bottom + halo <= innerHeight &&
          box.left >= halo && box.right + halo <= innerWidth;
      })).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(opener).toBeFocused();
    const footer = page.locator('#site_footer');
    const creator = footer.getByRole('link', { name: t['phase.creator'], exact: true });
    const terms = footer.getByRole('link', { name: t['phase.terms'], exact: true });
    const privacy = footer.getByRole('link', { name: t['phase.privacy'], exact: true });
    await expect(footer.locator('#footer-creator-pending')).toBeVisible();
    await expect(creator).toHaveAccessibleDescription(t['phase.creatorsWait']);
    await expect(footer.locator('#footer-policies-pending')).toBeVisible();
    await expect(terms).toHaveAccessibleDescription(t['phase.policiesPendingLabel']);
    await expect(privacy).toHaveAccessibleDescription(t['phase.policiesPendingLabel']);
    await terms.press('Enter');
    await expect(page).toHaveURL('/' + lang + '/coming-soon/?topic=terms&platform=windows');
    await expect(page.locator('main h1')).toHaveAccessibleName(t['phase.termsOfUseTitle']);
    await expect(page.locator('#site_footer [aria-current=page], #sheet nav [aria-current=page]')).toHaveCount(0);
  }
});

const privateRoutes: PhaseRoute[] = ['board', 'tutorial'];
const publicEntries = entries.filter(e => e.routes.some(route => !privateRoutes.includes(route)));

test('phase contract: 50 state obligations are registered, without presuming any outcomes', () => {
  assertStateContract();
  expect(new Set(phaseOwners.map(e => e.id)).size, 'Entry IDs must distinguish concrete targets').toBe(phaseOwners.length);
  for (const e of phaseOwners) {
    expect([e.event, e.animation, e.micro, e.reduced, e.expected, e.property].every(field => field.trim().length), e.id).toBe(true);
    expect(e.selector, e.id).not.toMatch(/^(?:\*|html \*|body \*|main \*)$/);
  }
});

test('coverage rejects a registry entry that never resolves to a visible surface', async ({ page }) => {
  await ready(page, '/en/');
  const example = entries.find(e => e.selector === '#actions-language')!;
  expect(example, 'Fixture must extend a real mapped surface').toBeDefined();
  const ghost = { ...example, id: 'test:dead-owner', selector: '#test-not-rendered' };
  const record = await page.evaluate(auditVisualOwners, {
    entries: [...entries, ghost], route: 'home' as const, state: 'negative-dead-selector',
  });
  expect(unseenVisualOwners([ghost], [record])).toEqual([ghost.id]);
});

function version(page: Page, state: string) {
  return new URL(page.url()).pathname + '@' + (page.viewportSize()?.width ?? 'default') +
    ':' + (review ? 'review' : 'safe') + ':' + state;
}

async function record(page: Page, route: PhaseRoute, state: string, reports: VisualAudit[]) {
  reports.push(await page.evaluate(auditVisualOwners, { entries, route, state: version(page, state) }));
}

const responsePanel = '#companion_response .playback';
const picture = '#wallpaper_intro .opening';
const storyAnchor = '#companion_response';
const playSelector = responsePanel + ' button[data-play]';

async function action(page: Page, selector: string) {
  const item = page.locator(selector);
  await item.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await item.click();
}

async function mediaSamples(page: Page, baseURL: string, reports: VisualAudit[]) {
  const file = new URL('../src/assets/phase-01/android_contact_after.webp', import.meta.url);
  const bytes = readFileSync(file);
  expect(createHash('sha256').update(bytes).digest('hex')).toBe(
    'b55d0cee905b39910a93075473eb51f48e7444d13694f62fb5000670a77156f0',
  );
  const proxy = await phaseStream(baseURL, 'android', bytes);
  try {
    await ready(page, proxy.origin + '/en/?platform=android' + storyAnchor);
    const panel = page.locator(responsePanel);
    const before = page.locator('.contact_before[data-scene]');
    await expect(before).toHaveAttribute('data-ready', 'android');
    await expect(panel).toHaveAttribute('data-state', 'idle');
    const light = await before.locator('img.wallpaper').getAttribute('src');
    expect(light).toBeTruthy();
    await record(page, 'home', 'idle-eligible', reports);
    expect(proxy.requests).toEqual([]);

    const interrupted = proxy.hold('interrupted');
    await action(page, playSelector);
    expect(await interrupted.requested).toContain('android_contact_after.');
    await expect(panel).toHaveAttribute('data-state', 'requesting');
    await expect(panel.locator('[data-message]')).not.toHaveText('');
    await record(page, 'home', 'requesting', reports);
    interrupted.chunk();
    await expect(panel).toHaveAttribute('data-state', 'receiving');
    const meter = panel.locator('progress');
    await expect(meter).toHaveJSProperty('max', bytes.length);
    await expect(meter).toHaveJSProperty('value', 65_536);
    await expect(panel.locator('output')).toHaveJSProperty('value', Math.floor(65_536 * 100 / bytes.length) + '%');
    await record(page, 'home', 'receiving-known-length', reports);
    interrupted.release();
    await expect(panel).toHaveAttribute('data-state', 'retryable');
    await expect(panel.locator('[data-message]')).not.toHaveText('');
    await expect(panel.locator('[data-symbol="rotate-cw"] > .glyph')).toBeVisible();
    await record(page, 'home', 'retryable-after-stream-interrupt', reports);

    await page.evaluate(() => {
      const decode = HTMLImageElement.prototype.decode;
      const done = Promise.withResolvers<void>();
      Reflect.set(window, 'finishReviewDecode', () => done.resolve());
      HTMLImageElement.prototype.decode = async function () {
        if (this.src.startsWith('blob:')) await done.promise;
        return decode.call(this);
      };
    });
    const retry = proxy.hold('known');
    await action(page, playSelector);
    expect(await retry.requested).toBe(proxy.requests[0]);
    retry.release();
    await expect(panel).toHaveAttribute('data-state', 'decoding');
    await record(page, 'home', 'waiting-for-real-decoder', reports);
    await page.evaluate(() => Reflect.get(window, 'finishReviewDecode')());
    await expect(panel).toHaveAttribute('data-state', 'ready');
    await expect(panel.locator('button[data-reset]')).toBeVisible();
    await record(page, 'home', 'ready-to-play', reports);
    await action(page, playSelector);
    await expect(panel).toHaveAttribute('data-state', 'playing');
    await expect(before.locator('img.reaction')).toBeVisible();
    await expect(before.locator('img.reaction')).toHaveJSProperty('complete', true);
    await record(page, 'home', 'response-confirmed', reports);
    await action(page, playSelector);
    await expect(panel).not.toHaveAttribute('data-state', 'playing');
    await expect(before.locator('img.reaction')).toBeHidden();
    await expect(before.locator('img.wallpaper')).toHaveAttribute('src', light!);
    await record(page, 'home', 'restored-still', reports);
    expect(proxy.requests).toHaveLength(2);
  } finally {
    await proxy.close();
  }
}

async function reviewOpeningSamples(page: Page, reports: VisualAudit[]) {
  const script = Promise.withResolvers<void>();
  const bitmap = Promise.withResolvers<void>();
  const scripts = '**/_astro/*.js';
  let delayed = false;
  let opened = false;
  const holdScript = async (route: Route) => {
    if (route.request().resourceType() === 'script') {
      opened = true;
      await script.promise;
    }
    await route.continue();
  };
  const holdImage = async (route: Route) => {
    delayed = true;
    await bitmap.promise;
    await route.abort('failed');
  };
  await page.route(scripts, holdScript);
  try {
    await page.goto('/vi/?platform=android', { waitUntil: 'commit' });
    await expect.poll(() => opened).toBe(true);
    await expect(page.locator(picture)).toHaveAttribute('data-ready', 'android');
    const scene = page.locator(picture);
    // Use the live declared derivative URL. A fake substituted poster would
    // satisfy neither the initial decode nor the actual held failure path.
    const raw = await scene.locator('img.wallpaper').getAttribute('data-windows');
    expect(raw, 'Review Windows opening derivative must be present').toBeTruthy();
    const url = new URL(raw!, page.url());
    const intercept = url.href;
    await page.route(intercept, holdImage);
    try {
      await action(page, '.platforms.intro label:has(input[value=windows])');
      await expect.poll(() => delayed).toBe(true);
      await expect(scene).toHaveAttribute('data-pending', 'windows');
      await expect(scene.locator('[data-image-status=loading]')).toBeVisible();
      await expect(page.locator('.hero [data-download]')).toHaveAttribute('href', '/vi/download/?platform=windows');
      await assertOpeningContext(page, 'vi', 'windows', 'app');
      await record(page, 'home', 'early-new-poster-held', reports);
      bitmap.resolve();
      await expect(scene).toHaveAttribute('data-unavailable', 'windows');
      await expect(scene.locator('[data-image-status=unavailable]')).toBeVisible();
      expect(await scene.locator('[data-description]').innerText()).not.toBe('');
      await assertOpeningContext(page, 'vi', 'windows', 'app');
      await assertOpeningRecovery(page, 'vi', 'windows', 'failed');
      await record(page, 'home', 'early-new-poster-failed', reports);
    } finally {
      await page.unroute(intercept, holdImage);
    }
  } finally {
    bitmap.resolve();
    script.resolve();
    // Let the held request finish in its own document before unregistering
    // the handler. The following media sample belongs to a different origin.
    try { await page.waitForLoadState('domcontentloaded'); }
    finally { await page.unroute(scripts, holdScript); }
  }
}

test('A01–A21: actual fallback, restored, news, error, sheet and content visual ownership', async ({
  page, browser, baseURL,
}, info) => {
  test.setTimeout(180_000);
  const reports: VisualAudit[] = [];
  const noScript = await browser.newContext({ baseURL, javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
  try {
    const plain = await noScript.newPage();
    expect((await plain.goto('/'))?.status()).toBe(200);
    await expect(plain.locator('.locale-links a')).toHaveCount(4);
    await record(plain, 'root', 'no-script-locale', reports);
    for (const [route, path] of [
      ['home', '/vi/'], ['waiting', '/vi/coming-soon/'], ['error', '/definitely-not-a-localized-destination/'],
    ] as const) {
      await plain.goto(path);
      await expect(plain.locator('main h1')).toBeVisible();
      await expect(plain.locator('noscript .plain-nav a')).toHaveCount(3);
      await plain.keyboard.press('Tab');
      await expect(plain.locator('a.skip')).toBeFocused();
      await record(plain, route, 'no-script-keyboard', reports);
    }
  } finally {
    await noScript.close();
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'no-preference', colorScheme: 'light' });
  await freeze(page, ['vixie:match-seam', 'vixie:match-cut']);
  await ready(page, '/en/?platform=android');
  const opening = page.locator(picture);
  if (review) {
    await expect(opening).toHaveAttribute('data-ready', 'android');
    await action(page, '.platforms.intro label:has(input[value=windows])');
    await expect(opening).toHaveAttribute('data-ready', 'windows');
    await expect(opening.locator('.match-seam')).toBeVisible();
    await opening.evaluate(el => {
      for (const animation of el.getAnimations({ subtree: true }))
        if (animation.id === 'vixie:match-seam' || animation.id === 'vixie:match-cut')
          animation.currentTime = Number(animation.effect!.getComputedTiming().duration) / 2;
    });
    await record(page, 'home', 'real-os-replacement-mid', reports);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(opening.locator('.match-seam, img.outgoing')).toHaveCount(0);
    await expect(opening.locator('img.wallpaper')).toBeVisible();
    await expect(page.locator('#wallpaper_setup .setup-notice')).toBeVisible();
  } else {
    await expect(opening.locator('.image-fallback [data-image-status=unavailable]')).toBeVisible();
    await expect(page.locator('#wallpaper_setup .setup-waiting')).toBeVisible();
    await expect(page.locator(playSelector)).toHaveCount(0);
  }
  await record(page, 'home', review ? 'review-rendered' : 'safe-no-approved-art', reports);

  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  await dock(page);
  await page.locator('#actions-menu').click();
  const sheet = page.locator('#sheet');
  await expect(sheet).toBeVisible();
  expect(await sheet.evaluate(el => el.matches(':modal'))).toBe(true);
  await expect(page.locator('#sheet-close')).toBeFocused();
  await record(page, 'home', 'modal-forced-colors', reports);
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect(page.locator('#actions-menu')).toBeFocused();
  await record(page, 'home', 'docked-restored-focus', reports);
  await page.emulateMedia({ forcedColors: 'none' });

  for (const lang of ['en', 'vi']) {
    await page.setViewportSize(lang === 'en' ? { width: 1440, height: 900 } : { width: 390, height: 844 });
    for (const [route, path] of [
      ['home', '/'], ['docs', '/docs/'], ['download', '/download/'], ['explore', '/explore/'],
      ['demo', '/demo/'], ['waiting', '/coming-soon/'], ['error', '/404/android/'],
      ...(review ? [['reading', '/docs/reading/']] as const : []),
    ] as const) {
      let requestNumber = 0;
      const feed = new URL('/release-news.json', baseURL).href;
      const intercept = (request: Route) => {
        if (++requestNumber === 1) return request.fulfill({ status: 503, body: '' });
        return request.fulfill({ json: { platforms: { android: 'available', windows: 'unverified' }, news: [
          { platform: 'android', date: '2026-04-05', verified: true, en: 'Verified release note', vi: 'Ghi chú đã xác minh' },
        ] } });
      };
      if (route === 'download' || route === 'explore') await page.route(feed, intercept);
      try {
        const query = route === 'waiting' ? '?platform=android&topic=creators' : '?platform=android';
        await ready(page, '/' + lang + path + query);
        await expect(page.locator('html')).toHaveAttribute('lang', lang);
        await expect(page.locator('main h1')).toBeVisible();
        await record(page, route, 'rest-' + lang, reports);
        if (route === 'docs') {
          const summary = page.locator('#troubleshooting summary').first();
          await summary.press('Enter');
          await expect(page.locator('#troubleshooting details[open] p')).toBeVisible();
          await record(page, route, 'native-disclosure-' + lang, reports);
        }
        if (route === 'download' || route === 'explore') {
          await expect(page.locator('[data-news-retry]')).toBeVisible();
          await record(page, route, 'news-retry-' + lang, reports);
          await action(page, '[data-news-retry]');
          await expect(page.locator('[data-news-list] time')).toHaveAttribute('datetime', '2026-04-05');
          await expect(page.locator('[data-news-list] .release-title')).toHaveText(
            lang === 'en' ? 'Verified release note' : 'Ghi chú đã xác minh',
          );
          await record(page, route, 'verified-news-' + lang, reports);
        }
      } finally {
        if (route === 'download' || route === 'explore') await page.unroute(feed, intercept);
      }
    }
  }
  if (review) {
    const early = await browser.newContext({ baseURL, serviceWorkers: 'block',
      viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
    try { await reviewOpeningSamples(await early.newPage(), reports); }
    finally { await early.close(); }
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await mediaSamples(page, baseURL!, reports);
  }

  // Board/tutorial coverage is executed on the separate private loopback
  // harnesses by the integrator. No public fixture can prematurely clear it.
  const unseen = unseenVisualOwners(publicEntries, reports);
  const issues = reports.flatMap(r => r.issues.map(issue => r.route + '/' + r.state + ': ' + issue));
  await info.attach('local-owner-coverage', {
    body: JSON.stringify({ reports, unseen }, null, 2), contentType: 'application/json',
  });
  expect([...new Set(issues)].slice(0, 30), issues.length + ' visual issues; see audit attachment').toEqual([]);
  expect(unseen, 'Registry targets not actually visible in any fixture in this mode').toEqual([]);
});

test.describe('touch dock locale', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });

  test('A04: touch activates the real locale destination without persistent glyph travel', async ({ page }) => {
    await ready(page, '/vi/?platform=android#device_comparison');
    await expect(page.locator('.hero .action-bar')).toHaveCSS('position', 'fixed');
    const link = page.locator(dockLanguage);
    await expect(link).toHaveAccessibleName(languages.en);
    const box = await link.boundingBox();
    expect(box, 'Dock locale touch target').not.toBeNull();
    expect(box!.width).toBeGreaterThanOrEqual(44);
    expect(box!.height).toBeGreaterThanOrEqual(44);
    const state = await localeStyle(link);
    expect(state.travel).toBe(0);
    await page.touchscreen.tap(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await expect(page).toHaveURL('/en/?platform=android#device_comparison');
    expect((await localeStyle(link)).travel).toBe(0);
    await expect(link).toHaveAccessibleName(languages.vi);
  });
});

const openingContext = '#wallpaper_intro > .hero-copy > p.opening-context.label';
const homeOpening = '#wallpaper_intro > .hero-art > figure.opening[data-home-opening]';
const contextVariant = (os: 'android' | 'windows', kind: 'app' | 'illustration') =>
  openingContext + ' > span[data-for=' + os + '] > span[data-opening-context=' + kind + ']';

async function assertOpeningContext(page: Page, lang: 'en' | 'vi', os: 'android' | 'windows',
  kind: 'app' | 'illustration' | 'withheld') {
  const t = lang === 'en' ? en : vi;
  const phrase = t[kind === 'illustration' ? 'phase.openingGesture' :
    kind === 'withheld' ? 'phase.openingGestureWithheld' : 'phase.openingGestureNoArt'];
  const context = page.locator(openingContext);
  const selected = page.locator(contextVariant(os, kind === 'withheld' ? 'app' : kind));
  await expect(context).toBeVisible();
  await expect(selected).toBeVisible();
  await expect(selected).toHaveText(phrase);
  await expect(context.locator('[data-opening-context]:visible')).toHaveCount(1);
  await expect(context.locator('a[href],button,input,[tabindex],[contenteditable]')).toHaveCount(0);
  await expect(page.locator(openingContext + ' + h1')).toBeVisible();
  await expect(page.locator(homeOpening + ' > figcaption > span[data-for=' + os + ']'))
    .toHaveText(t['phase.openingCaption'].replace('{os}', os === 'android' ? 'Android' : 'Windows'));
}

test('A08: Opening context names the app and only identifies an available illustration', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const lang of ['en', 'vi'] as const) {
    for (const os of ['android', 'windows'] as const) {
      await ready(page, '/' + lang + '/?platform=' + os);
      if (review) {
        await expect(page.locator(picture)).toHaveAttribute('data-ready', os);
        await expect(page.locator(picture)).toHaveAttribute('data-picture', os);
      } else {
        await assertOpeningRecovery(page, lang, os, 'withheld');
      }
      await assertOpeningContext(page, lang, os, review ? 'illustration' : 'withheld');
    }
  }
});

async function assertOpeningRecovery(page: Page, lang: 'en' | 'vi', os: 'android' | 'windows',
  reason: 'withheld' | 'failed', enhanced = true) {
  const t = lang === 'en' ? en : vi;
  const fallback = page.locator(homeOpening + ' > .image-fallback');
  const cause = fallback.locator('[data-image-status=unavailable]:visible');
  const guides = fallback.getByRole('link', { name: t['phase.seeGuide'], exact: true });
  await expect(cause).toHaveText(t[reason === 'withheld' ? 'phase.openingWithheld' : 'phase.imageError'],
    { useInnerText: true });
  await expect(fallback.getByRole('link')).toHaveCount(1);
  await expect(guides).toHaveAttribute('href', '/' + lang + '/docs/' + (enhanced ? '?platform=' + os : '') + '#guides');
  await expect(fallback.locator('[data-description]')).not.toHaveText('');
}

test.describe('opening context before enhancement', () => {
  test.use({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });

  test('A08 A11: the no-script opening states withholding, not a fake failure or rendered illustration', async ({ page }) => {
    for (const lang of ['en', 'vi'] as const) {
      expect((await page.goto('/' + lang + '/'))?.status()).toBe(200);
      await assertOpeningContext(page, lang, 'android', review ? 'app' : 'withheld');
      await assertOpeningRecovery(page, lang, 'android', 'withheld', false);
    }
  });
});

const responseTitle = '#companion_response > h2';
const responseMotion = 'vixie:bold-title-response';
const firstCard = '#companion_response > .moments > .moment[data-order="0"]';

async function installResponseProbe(page: Page) {
  await page.addInitScript(id => {
    const animate = Element.prototype.animate;
    const effects: Animation[] = [];
    Reflect.set(window, 'responseTitleEffects', effects);
    Element.prototype.animate = function (frames, options) {
      const effect = animate.call(this, frames, options);
      // Capture the actual assigned WAAPI id, not an imitation of its effect.
      queueMicrotask(() => {
        if (effect.id !== id || effect.playState === 'idle') return;
        effect.pause();
        effect.currentTime = 0;
        effects.push(effect);
      });
      return effect;
    };
  }, responseMotion);
}

const responseStarts = (page: Page) =>
  page.evaluate(() => (Reflect.get(window, 'responseTitleEffects') as Animation[]).length);

function previewTransfers(page: Page) {
  const full = new Set<string>();
  page.on('request', request => {
    const url = new URL(request.url());
    // Initial and lazy still image requests are allowed; an authored preview
    // fetch must never be started by a heading, viewport, or navigation cue.
    if (request.resourceType() === 'fetch' && url.pathname.startsWith('/_astro/')) full.add(url.pathname);
  });
  return () => expect([...full], 'No speculative preview transfer from scrolling').toEqual([]);
}

async function twoFrames(page: Page) {
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
}

async function wheelBy(page: Page, distance: number) {
  if (!distance) return;
  const target = await page.evaluate(delta => {
    const root = document.scrollingElement!;
    return Math.max(0, Math.min(root.scrollHeight - root.clientHeight, root.scrollTop + delta));
  }, distance);
  await page.mouse.wheel(0, distance);
  // Eligible wheels interpolate; reduced mode uses the same real input
  // natively. Do not start the next physical step until the previous settles.
  await expect.poll(() => page.evaluate(async intended => {
    let error = 0;
    for (let frame = 0; frame < 3; frame++) {
      if (frame) await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      if (document.documentElement.dataset.phaseWheel === 'active') return Infinity;
      const root = document.scrollingElement!;
      error = Math.max(error, Math.abs(root.scrollTop - intended));
    }
    return error;
  }, target), { message: 'Trusted wheel reaches its measured document offset and settles' }).toBeLessThanOrEqual(1);
}

async function approachResponse(page: Page, inset: number) {
  const box = page.viewportSize()!;
  await page.mouse.move(box.width / 2, box.height / 2);
  const heading = page.locator(responseTitle);
  for (let n = 0; n < 36; n++) {
    const y = await heading.evaluate(el => Math.ceil(el.getBoundingClientRect().top));
    if (y <= box.height + inset) return;
    await wheelBy(page, Math.max(1, Math.min(48, y - box.height - inset + 4)));
  }
  throw new Error('Trusted wheel never reached the measured response heading');
}

async function assertResponseRest(page: Page) {
  const title = page.locator(responseTitle);
  await expect(title).toHaveCSS('transform', 'none');
  await expect(title).toHaveCSS('opacity', '1');
  expect(await title.evaluate(el => ['::before', '::after'].map(pseudo => getComputedStyle(el, pseudo).content)))
    .toEqual(['none', 'none']);
}

test('A13: the real response heading registers once at its crossing without moving the pair', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await installResponseProbe(page);
  const noMedia = previewTransfers(page);
  await ready(page, '/en/?platform=android');
  const title = page.locator(responseTitle);
  await expect(title).toHaveAccessibleName(en['phase.response']);
  await assertResponseRest(page);
  await approachResponse(page, -20);
  expect(await responseStarts(page), 'No response title entrance above the crossing margin').toBe(0);
  await approachResponse(page, -80);
  if (!review) await expect(page.locator(firstCard + ' .image-fallback')).toBeVisible();

  await expect.poll(() => responseStarts(page)).toBe(1);
  const frames = await title.evaluate((el, id) => {
    const effects = Reflect.get(window, 'responseTitleEffects') as Animation[];
    const animation = effects.find(a => a.id === id)!;
    const effect = animation.effect as KeyframeEffect;
    const time = effect.getTiming();
    const section = el.parentElement!;
    const cards = Array.from(section.querySelectorAll(':scope > .moments > .moment'));
    const surfaces = [...cards, ...section.querySelectorAll(':scope > .moments > .moment > .scene, :scope > .moments .playback button')];
    const sample = (fraction: number) => {
      animation.currentTime = (time.delay ?? 0) + Number(time.duration) * fraction;
      const style = getComputedStyle(el);
      const matrix = style.transform === 'none' ? new DOMMatrixReadOnly() : new DOMMatrixReadOnly(style.transform);
      const glyphs = document.createRange();
      glyphs.selectNodeContents(el);
      return {
        scale: matrix.m11, y: matrix.m42, opacity: Number(style.opacity), text: el.textContent!.trim(),
        textWidth: glyphs.getBoundingClientRect().width,
        position: surfaces.map(item => {
          const box = item.getBoundingClientRect();
          return [box.x, box.y, box.width, box.height];
        }),
      };
    };
    const first = sample(0), middle = sample(.5), last = sample(1);
    sample(.5); // Cancel a real in-flight frame, not an effect already at rest.
    return { first, middle, last, target: effect.target === el && !effect.pseudoElement,
      cards: cards.length, duration: Number(time.duration), delay: time.delay };
  }, responseMotion);
  expect(frames.target).toBe(true);
  expect(frames.duration).toBe(600);
  expect(frames.delay).toBe(0);
  expect(frames.first.scale).toBeCloseTo(.94, 3);
  expect(frames.middle.scale).toBeGreaterThan(frames.first.scale);
  expect(frames.middle.scale).toBeLessThan(frames.last.scale);
  expect(frames.last.scale).toBeCloseTo(1, 3);
  expect(frames.first.y).toBeGreaterThanOrEqual(0);
  expect(frames.first.y).toBeLessThanOrEqual(16);
  expect(frames.last.y).toBe(0);
  expect(frames.first.textWidth).toBeGreaterThan(0);
  expect(frames.last.textWidth).toBeGreaterThan(frames.first.textWidth);
  expect(frames.cards).toBe(3);
  for (const frame of [frames.first, frames.middle, frames.last]) {
    expect(frame.opacity).toBe(1);
    expect(frame.text).toBe(en['phase.response']);
    frame.position.forEach((rect, n) => rect.forEach((v, i) =>
      expect(Math.abs(v - frames.first.position[n][i])).toBeLessThanOrEqual(1)));
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce');
  await expect.poll(() => page.evaluate(id => document.getAnimations().filter(a => a.id === id).length,
    responseMotion)).toBe(0);
  await assertResponseRest(page);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'normal');
  await wheelBy(page, -128);
  await approachResponse(page, -80);
  await twoFrames(page);
  expect(await responseStarts(page), 'Exit and return must not replay the consumed heading').toBe(1);
  noMedia();
});

test('A13: cold reduction consumes the entrance and never replays it after restoring motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await installResponseProbe(page);
  const noMedia = previewTransfers(page);
  await ready(page, '/vi/?platform=windows');
  await approachResponse(page, -80);
  expect(await responseStarts(page)).toBe(0);
  await assertResponseRest(page);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'normal');
  await wheelBy(page, -128);
  await approachResponse(page, -80);
  await twoFrames(page);
  expect(await responseStarts(page)).toBe(0);
  await assertResponseRest(page);
  noMedia();
});

test('A13: direct anchor and fast native jump do not replay the response entrance', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await installResponseProbe(page);
  const noMedia = previewTransfers(page);
  await ready(page, '/en/?platform=windows#companion_response');
  await expect(page.locator(responseTitle)).toBeInViewport();
  await assertResponseRest(page);
  expect(await responseStarts(page)).toBe(0);
  await ready(page, '/en/?platform=android');
  await page.keyboard.press('End');
  await expect(page.locator('#site_footer')).toBeInViewport();
  // A visible footer can precede Chromium finishing the native End scroll.
  await expect.poll(() => page.evaluate(async () => {
    const root = document.scrollingElement!;
    const positions: number[] = [];
    const gaps: number[] = [];
    for (let frame = 0; frame < 3; frame++) {
      if (frame) await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      positions.push(root.scrollTop);
      gaps.push(Math.abs(root.scrollHeight - root.clientHeight - root.scrollTop));
    }
    return Math.max(...gaps, Math.max(...positions) - Math.min(...positions));
  }), { message: 'Native End reaches the live bottom and remains there for two frames' })
    .toBeLessThanOrEqual(1);
  expect(await responseStarts(page), 'Fast native End must skip the response entrance').toBe(0);
  await page.keyboard.press('Home');
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
  await approachResponse(page, -80);
  await twoFrames(page);
  expect(await responseStarts(page)).toBe(0);
  await assertResponseRest(page);
  noMedia();
});

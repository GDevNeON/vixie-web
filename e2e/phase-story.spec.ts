import { expect, test, type Locator, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync } from 'node:fs';
import { en, vi } from '../src/i18n/phase';

const locales = { en, vi };
const names = { android: 'Android', windows: 'Windows' };
const systems = ['android', 'windows'] as const;
const pair = ['contact_before', 'contact_after'] as const;
const scenes = [...pair, 'quiet_workspace', 'wallpaper_contact'] as const;
type OS = keyof typeof names;
type Lang = keyof typeof locales;
type Kind = typeof scenes[number];
const frame = ['wallpaper_intro', 'companion_response', 'device_comparison', 'wallpaper_setup', 'cost_and_download'];
const group = '#companion_response .moments';
const comparison = '#device_comparison';
const setupLink = comparison + ' > a[href$="#wallpaper_setup"]';
const figure = (p: Page, kind: Kind) => p.locator('figure.scene.' + kind);
const radio = (p: Page, os: OS) => p.locator('input[name=compare][value=' + os + ']');
const destination = (lang: Lang, os: OS) => '/' + lang + '/?platform=' + os;
const profile = (project: string) => project.endsWith('desktop') ? 1440 : project.endsWith('tablet') ? 768 : 320;
const viewport = (width: number) => ({ width, height: width === 320 ? 568 : width < 760 ? 844 : 900 });

test.setTimeout(90_000);

// Bind landmark expectations to the reviewed images, not to whatever URL the
// template emits. A withheld source must exercise recovery instead of a skip.
const hashes = {
  android: [
    '26ca0aeb851cd16887242f96d6778f316666f7a8da5e1fdf9354f34cb0163fdc',
    'b55d0cee905b39910a93075473eb51f48e7444d13694f62fb5000670a77156f0',
    'f4aacddc321783752414ba8d5f6e92d1a102bcf89105db2a61bca0d776241425',
    '5ca0057915f40a2eab54fbf081d820e5d683cf95c05d9991e6b86035da11da6d',
  ],
  windows: [
    '91624b58c88afc8d2785d74c3a661073735c019b2b9d002e65df635f4531ceeb',
    'a64417d1fedd838fde4b25932f8aa38761ff53b6e6e446ab4c5b611384c1a3e1',
    'b6362676a170cb4f080d6e2831c9af0e1b7dc95a9d60030ffc358f516f678281',
    '34b4082b832330fa8195e55c4013ef0581470d96a092e50b367d0cc6a08b2a36',
  ],
};
const review = process.env.VIXIE_REVIEW === '1' && process.env.VIXIE_PUBLIC !== '1' &&
  process.env.VERCEL !== '1' && !Object.hasOwn(process.env, 'VERCEL_URL');
const available = new Set<string>();
if (review) for (const os of systems) for (const [i, kind] of scenes.entries()) {
  const file = new URL('../src/assets/phase-01/' + os + '_' + kind + '.webp', import.meta.url);
  try {
    const stat = lstatSync(file, { throwIfNoEntry: false });
    if (stat?.isFile() && stat.size < 2_000_000 &&
        createHash('sha256').update(readFileSync(file)).digest('hex') === hashes[os][i]) {
      available.add(os + '_' + kind);
    }
  } catch { /* Inaccessible input must also produce the text path. */ }
}
const present = (os: OS, kind: Kind) => available.has(os + '_' + kind);

function noPlayback(page: Page) {
  const requests = new Set<string>();
  const errors: string[] = [];
  page.on('pageerror', err => errors.push(err.message));
  page.on('download', item => errors.push(item.url()));
  page.on('request', req => {
    const url = new URL(req.url());
    requests.add(url.href);
    if (req.resourceType() === 'media' || /\.(?:moc3|model3\.json|glb|wasm|webm|mp4|mp3|wav|apk|exe|msi)$/i.test(url.pathname))
      errors.push(url.href);
  });
  return async () => {
    const optional = await page.locator('.contact_after img.wallpaper').evaluate(img =>
      ['data-full-android', 'data-full-windows'].map(key => img.getAttribute(key))
        .filter(Boolean).map(src => new URL(src!, location.href).href));
    expect(optional.filter(url => requests.has(url)), 'No HD transfer on the static route').toEqual([]);
    expect(errors).toEqual([]);
    await expect(page.locator(group + ' .playback')).toHaveCount(1);
    await expect(page.locator(group + ' progress:visible')).toHaveCount(0);
  };
}

async function center(target: Locator) {
  await target.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await expect(target).toBeInViewport();
}

async function open(page: Page, lang: Lang, os: OS, hash = '') {
  await page.goto(destination(lang, os) + hash);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  expect(await page.locator('main > section').evaluateAll(nodes => nodes.map(node => node.id))).toEqual(frame);
  await expect(page.locator('html')).toHaveAttribute('data-os', os);
  await expect(radio(page, os)).toBeChecked();
  const t = locales[lang];
  await expect(page.locator('#companion_response h2')).toHaveAccessibleName(t['phase.response']);
  await expect(page.locator(comparison + ' h2')).toHaveAccessibleName(t['phase.compare']);
  await expect(page.locator(group + ' > article')).toHaveCount(3);
  for (const platform of systems) {
    const option = radio(page, platform);
    await expect(option).toHaveAccessibleName(names[platform]);
    await expect(option).toHaveAccessibleDescription(t[platform === 'android' ? 'phase.androidHint' : 'phase.windowsHint']);
  }
  await expect(page.locator(setupLink)).toHaveAccessibleName(t['phase.setupLink']);
}

async function inspectScene(page: Page, lang: Lang, os: OS, kind: Kind, failed = false) {
  const t = locales[lang];
  const node = figure(page, kind);
  const img = node.locator('img.wallpaper');
  const caption = node.locator('figcaption [data-for=' + os + ']');
  const alt = t[kind === 'contact_before' ? 'phase.beforeAlt' : kind === 'quiet_workspace' ?
    'phase.quietAlt' : os === 'android' ? 'phase.androidEyes' : 'phase.windowsEyes'];
  await center(node);
  await expect(node).not.toHaveAttribute('data-pending');
  await expect(node).toHaveAttribute('data-picture', os);
  await expect(caption).toBeVisible();
  await expect(caption).toHaveText(t['phase.simulation'].replace('{os}', names[os]));
  const src = await img.getAttribute('data-' + os);
  expect(Boolean(src), kind + ' eligibility').toBe(present(os, kind));
  const recovery = node.locator('.image-fallback');
  if (!src || failed) {
    await expect(recovery).toBeVisible();
    await expect(recovery.locator('[data-description]')).toHaveText(alt);
    await expect(img).toBeHidden();
    await expect(node.locator('.fallback-actions a[href$="#wallpaper_setup"]')).toBeVisible();
    await expect(node.locator('.fallback-actions a[href$="#guides"]')).toBeVisible();
    return;
  }
  await expect(recovery).toBeHidden();
  await expect(node).toHaveAttribute('data-ready', os);
  await expect(img).toBeVisible();
  await expect(img).toHaveAttribute('alt', alt);
  await expect.poll(() => img.evaluate((el: HTMLImageElement) =>
    el.complete && el.naturalWidth > 0 ? el.currentSrc : '')).toBe(new URL(src, page.url()).href);
  await expect(node.locator('.launcher[aria-hidden=true] img:visible')).toHaveCount(5);
  await expect(node.locator('.pointer:visible')).toHaveCount(os === 'windows' && kind !== 'quiet_workspace' ? 1 : 0);
  await expect(node.locator('.chat-shape:visible')).toHaveCount(os === 'windows' && kind === 'wallpaper_contact' ? 1 : 0);
  await expect(node.locator('.art :is(a,button,input,textarea,[contenteditable],[tabindex])')).toHaveCount(0);
}

async function captions(page: Page, lang: Lang, os: OS) {
  const t = locales[lang];
  const articles = page.locator(group + ' > article');
  for (const [index, title] of [t['phase.before'], t[os === 'android' ? 'phase.after' : 'phase.click'], t['phase.quiet']].entries()) {
    const article = articles.nth(index);
    await expect(article.locator('.' + scenes[index])).toHaveCount(1);
    await expect(article.locator('.caption h3')).toHaveAccessibleName(title);
  }
  await expect(articles.first().locator('.caption p')).toHaveText(t['phase.sleep'], { useInnerText: true });
  await expect(articles.nth(1).locator('.caption p [data-for=' + os + ']')).toBeVisible();
  await expect(articles.nth(1).locator('.caption p [data-for=' + os + ']'))
    .toHaveText(t[os === 'android' ? 'phase.androidEyes' : 'phase.windowsEyes']);
  await expect(articles.last().locator('.caption p')).toHaveText(t['phase.rest']);
}


// Coordinates are fractions of the reviewed originals. The Android visitor
// approaches the contact rather than holding it; the Windows hand is already
// extended. Test camera registration, not invented motion between those frames.
const landmarks = {
  android: {
    seam: [.2254, .6122], visitor: [.1595, .6444], horizon: [.4, .5133],
    leftEye: [.7035, .3826], rightEye: [.7747, .3256], comparison: [.2734, .5898],
  },
  windows: {
    seam: [.306, .6039], visitor: [.306, .6039], horizon: [.43, .5176],
    leftEye: [.7342, .4023], rightEye: [.797, .352], comparison: [.3542, .6035],
  },
};

async function registration(page: Page, os: OS) {
  const planes = await page.evaluate(({ os, marks, kinds }) => {
    return kinds.map(kind => {
      const scene = document.querySelector('figure.scene.' + kind)!;
      if (!scene.hasAttribute('data-ready')) return null;
      const art = scene.querySelector('.art')!.getBoundingClientRect();
      const image = scene.querySelector<HTMLImageElement>('img.wallpaper')!;
      const box = image.getBoundingClientRect();
      const style = getComputedStyle(image);
      const fit = style.objectFit === 'cover' ? Math.max : Math.min;
      const scale = fit(box.width / image.naturalWidth, box.height / image.naturalHeight);
      const width = scale * image.naturalWidth;
      const height = scale * image.naturalHeight;
      const [x, y] = style.objectPosition.split(' ').map(v => parseFloat(v) / 100);
      const left = box.left - art.left + x * (box.width - width);
      const top = box.top - art.top + y * (box.height - height);
      const project = ([u, v]: number[]) => [left + width * u, top + height * v];
      const compare = kind === 'wallpaper_contact';
      const quiet = kind === 'quiet_workspace';
      const points = (compare ? [marks.comparison] : quiet ? [marks.horizon] :
        [marks.seam, marks.visitor, marks.horizon, marks.leftEye, marks.rightEye]).map(project);
      const errors: string[] = [];
      const target = compare ? (os === 'android' ? [768, 1152] : [960, 640]) : [840, 600];
      if (image.naturalWidth !== target[0] || image.naturalHeight !== target[1]) errors.push('wrong source size');
      if (![left, top, width - art.width, height - art.height, box.width - art.width, box.height - art.height]
        .every(v => Math.abs(v) < 1)) errors.push('crop or letterbox');
      if (style.transform !== 'none' || style.objectFit === 'fill') errors.push('transformed subject');
      for (const [px, py] of points) {
        if (px <= 0 || py <= 0 || px >= art.width || py >= art.height) errors.push('lost landmark');
      }
      const icons = Array.from(scene.querySelectorAll<HTMLElement>('.launcher span'), el => {
        const icon = el.getBoundingClientRect();
        const img = el.querySelector('img')!;
        if (!img.complete || !img.naturalWidth || !icon.width || !icon.height) errors.push('missing launcher');
        if (icon.left < art.left - 1 || icon.right > art.right + 1 ||
          icon.top < art.top - 1 || icon.bottom > art.bottom + 1) errors.push('clipped launcher');
        const dx = icon.left - art.left;
        const dy = icon.top - art.top;
        if (points.some(([px, py]) => px >= dx && px <= dx + icon.width &&
          py >= dy && py <= dy + icon.height)) errors.push('obscured landmark');
        return [dx, dy, icon.width, icon.height];
      });
      for (let i = 1; i < icons.length; i++) {
        const axis = os === 'windows' ? 1 : 0;
        if (icons[i][axis] < icons[i-1][axis] + icons[i-1][axis+2]) errors.push('launcher orientation or overlap');
      }
      if (os === 'windows' && !quiet) {
        // Lucide cursor's tip is (3, 3) on a mirrored 24-unit glyph.
        const glyph = scene.querySelector('.pointer[aria-hidden=true] .glyph')!.getBoundingClientRect();
        const [px, py] = points[0];
        if (Math.hypot(glyph.left + .875 * glyph.width - art.left - px,
          glyph.top + .125 * glyph.height - art.top - py) > 2) errors.push('cursor misses hand');
        if (compare) {
          const chat = scene.querySelector('.chat-shape[aria-hidden=true]')!;
          const rect = chat.getBoundingClientRect();
          if (chat.textContent?.trim() || rect.left < art.left + .6 * art.width ||
            rect.top < art.top + .7 * art.height || rect.right > art.right + 1 ||
            rect.bottom > art.bottom + 1) errors.push('chat not empty and clear');
        }
      }
      return { kind, errors, baseline: art.bottom, offsets: [...points.flat(), ...icons.flat()] };
    });
  }, { os, marks: landmarks[os], kinds: scenes });
  for (const plane of planes) if (plane) expect(plane.errors, os + ' ' + plane.kind).toEqual([]);
  const [before, after] = planes;
  if (!before || !after) return;
  const drift = before.offsets.map((v, i) => Math.abs(v - after.offsets[i]));
  expect(Math.max(...drift), 'registered hand, eyes, horizon and launcher').toBeLessThan(1);
  if (page.viewportSize()!.width >= 1024) {
    expect(Math.abs(before.baseline - after.baseline), 'art baseline').toBeLessThan(1);
  }
}

async function layout(page: Page) {
  expect(await page.evaluate(() => {
    const problems: string[] = [];
    const root = document.documentElement;
    if (root.scrollWidth > root.clientWidth + 1) problems.push('horizontal travel');
    const articles = Array.from(document.querySelectorAll('.moments > article'));
    const [first, next] = articles.map(a => a.getBoundingClientRect());
    if (innerWidth <= 760 && first.bottom > next.top + 1) problems.push('not stacked');
    if (innerWidth >= 1200 && first.right > next.left + 1) problems.push('not paired');
    const visible = (el: Element) => el.getClientRects().length && getComputedStyle(el).visibility === 'visible';
    const scope = document.querySelectorAll('#companion_response, #device_comparison');
    for (const section of scope) {
      const art = Array.from(section.querySelectorAll('.art')).filter(visible).map(el => el.getBoundingClientRect());
      for (const el of section.querySelectorAll('h2,h3,p,figcaption,label,.hint,.secondary,.art,article,fieldset')) {
        if (!visible(el)) continue;
        const b = el.getBoundingClientRect();
        const key = el.className || el.tagName;
        if (b.left < -1 || b.right > root.clientWidth + 1) problems.push('outside: ' + key);
        if (el.matches('article,.art')) continue;
        if (el.clientWidth && el.scrollWidth > el.clientWidth + 1) problems.push('overflow: ' + key);
        if (getComputedStyle(el).overflowY !== 'visible' && el.clientHeight && el.scrollHeight > el.clientHeight + 1) problems.push('clipped: ' + key);
        if (art.some(a => b.left < a.right && b.right > a.left && b.top < a.bottom && b.bottom > a.top))
          problems.push('over art: ' + key);
      }
      for (const el of [section, ...section.querySelectorAll('.comparison,.moment,.scene,.moments')]) {
        if (['sticky', 'fixed'].includes(getComputedStyle(el).position)) problems.push('pinned: ' + el.className);
      }
    }
    return problems;
  })).toEqual([]);
}

async function choose(page: Page, os: OS) {
  const from = os === 'android' ? 'windows' : 'android';
  await radio(page, from).focus();
  await page.keyboard.press(os === 'android' ? 'ArrowLeft' : 'ArrowRight');
  await expect(radio(page, os)).toBeFocused();
  await expect(radio(page, os)).toBeChecked();
  await expect(page.locator('html')).toHaveAttribute('data-os', os);
  expect(new URL(page.url()).searchParams.get('platform')).toBe(os);
}

async function setup(page: Page) {
  const link = page.locator(setupLink);
  await center(link);
  await link.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#wallpaper_setup$/);
  await expect(page.locator('#wallpaper_setup')).toBeInViewport();
}

for (const os of systems) for (const reducedMotion of ['reduce', 'no-preference'] as const) {
  test('R.populated A13 A16: skip, jump past the pair and return · ' + os + ' · ' + reducedMotion,
    async ({ page }) => {
      const staticRoute = noPlayback(page);
      const lang = reducedMotion === 'reduce' ? 'en' : 'vi';
      await page.emulateMedia({ reducedMotion });
      await open(page, lang, os);
      await page.keyboard.press('Tab');
      await expect(page.locator('.skip')).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page.locator('#main')).toBeFocused();
      await center(page.locator('#cost_and_download'));
      await inspectScene(page, lang, os, 'wallpaper_contact');
      for (const kind of ['quiet_workspace', 'contact_after', 'contact_before'] as const)
        await inspectScene(page, lang, os, kind);
      await captions(page, lang, os);
      await registration(page, os);
      await layout(page);
      await expect(radio(page, os)).toBeChecked();
      await setup(page);
      await staticRoute();
    });
}

test('R.overflow: 320 to wide and back without a platform change', async ({ page }, info) => {
  const os = info.project.name.endsWith('phone') ? 'windows' : 'android';
  const staticRoute = noPlayback(page);
  await page.setViewportSize(viewport(320));
  await open(page, 'vi', os);
  for (const width of [320, 1440, 320]) {
    await page.setViewportSize(viewport(width));
    for (const kind of scenes) await inspectScene(page, 'vi', os, kind);
    await captions(page, 'vi', os);
    await registration(page, os);
    await layout(page);
    await expect(radio(page, os)).toBeChecked();
    expect(new URL(page.url()).searchParams.get('platform')).toBe(os);
  }
  await setup(page);
  await staticRoute();
});

test('R.long-text: quiet, simulation and comparison copy wraps clear of artwork at 200%', async ({ page }, info) => {
  const staticRoute = noPlayback(page);
  const width = profile(info.project.name);
  await page.setViewportSize(viewport(width));
  for (const lang of ['en', 'vi'] as const) {
    const os = lang === 'en' ? 'android' : 'windows';
    await open(page, lang, os, '#companion_response');
    for (const kind of scenes) await inspectScene(page, lang, os, kind);
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
      for (const node of document.querySelectorAll(
        '.moments figcaption span, .moments article:last-child .caption p, ' +
        '#device_comparison figcaption span, #device_comparison .lead, .compare .hint')) {
        node.append(' ' + node.textContent);
      }
    });
    await layout(page);
    await setup(page);
    await staticRoute();
  }
});

for (const [index, kind] of pair.entries()) {
  test('R.populated: isolate failed ' + kind + ' without losing its sibling', async ({ page }) => {
    const os = index ? 'windows' : 'android';
    const staticRoute = noPlayback(page);
    await open(page, 'vi', os);
    const img = figure(page, kind).locator('img.wallpaper');
    const src = await img.getAttribute('data-' + os);
    let failures = 0;
    if (src) {
      await page.route(new URL(src, page.url()).href, route => { failures++; return route.abort(); });
      await page.reload();
    }
    await inspectScene(page, 'vi', os, kind, true);
    if (src) expect(failures).toBeGreaterThan(0);
    await inspectScene(page, 'vi', os, pair[1 - index]);
    await inspectScene(page, 'vi', os, 'quiet_workspace');
    await inspectScene(page, 'vi', os, 'wallpaper_contact');
    await captions(page, 'vi', os);
    await setup(page);
    await staticRoute();
  });
}

test('A16: a late decode cannot change the chosen device or pair old art with new text', async ({ page }) => {
  const staticRoute = noPlayback(page);
  await open(page, 'en', 'android', '#device_comparison');
  const affected = ['contact_after', 'wallpaper_contact'] as const;
  for (const kind of affected) await inspectScene(page, 'en', 'android', kind);
  const held = affected.filter(kind => present('windows', kind) && present('android', kind));
  // Delay the real candidate decodes, not the request or the visible image.
  // Reject after reversal so an obsolete failure must not replace a good scene.
  await page.evaluate(kinds => {
    const urls = kinds.map(kind => {
      const img = document.querySelector<HTMLImageElement>('figure.' + kind + ' img.wallpaper')!;
      return new URL(img.dataset.windows!, location.href).href;
    });
    const original = HTMLImageElement.prototype.decode;
    HTMLImageElement.prototype.decode = function () {
      const index = urls.indexOf(this.src);
      if (index < 0) return original.call(this);
      document.documentElement.setAttribute('data-held-' + kinds[index], '');
      return new Promise<void>((_, reject) => window.addEventListener('release-test-image',
        () => reject(new DOMException('Superseded image', 'EncodingError')), { once: true }));
    };
    window.addEventListener('release-test-image', () => { HTMLImageElement.prototype.decode = original; }, { once: true });
  }, held);
  await choose(page, 'windows');
  for (const kind of held) {
    const node = figure(page, kind);
    await center(node);
    await expect(page.locator('html')).toHaveAttribute('data-held-' + kind, '');
    await expect(node).toHaveAttribute('aria-busy', 'true');
    await expect(node).toHaveAttribute('data-picture', 'android');
    await expect(node.locator('img.wallpaper')).toHaveAttribute('alt', en['phase.androidEyes']);
    await expect(node.locator('figcaption [data-for=android]')).toBeVisible();
    await expect(node.locator('.pointer')).toBeHidden();
    if (kind === 'contact_after') await captions(page, 'en', 'android');
  }
  await choose(page, 'android');
  await page.evaluate(async () => {
    window.dispatchEvent(new Event('release-test-image'));
    await new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done())));
  });
  for (const kind of affected) await inspectScene(page, 'en', 'android', kind);
  await captions(page, 'en', 'android');
  await choose(page, 'windows');
  for (const kind of scenes) await inspectScene(page, 'en', 'windows', kind);
  await captions(page, 'en', 'windows');
  await setup(page);
  await staticRoute();
});


async function keyboardClearance(target: Locator) {
  await expect(target).toBeFocused();
  await expect.poll(() => target.evaluate(el => {
    const dock = document.querySelector('.hero .action-bar.docked');
    if (!dock) return ['dock not active'];
    if (!el.matches(':focus-visible')) return ['no keyboard focus'];
    const painted = el.closest('label') ?? el;
    const box = painted.getBoundingClientRect();
    const outline = getComputedStyle(painted);
    const halo = Math.max(6, parseFloat(outline.outlineWidth) + parseFloat(outline.outlineOffset));
    const issues: string[] = [];
    if (outline.outlineStyle === 'none' || !parseFloat(outline.outlineWidth)) issues.push('no focus outline');
    if (box.left < halo - 1 || box.right > document.documentElement.clientWidth - halo + 1 ||
        box.top < halo - 1) issues.push('focus halo clipped by viewport');
    if (box.bottom + halo > dock.getBoundingClientRect().top + 1) issues.push('focus halo under dock');
    return issues;
  }), { message: 'Keyboard target and its 6px halo clear the viewport and dock' }).toEqual([]);
}

for (const lang of ['en', 'vi'] as const) {
  test('A16 R.long-text: keyboard focus clears dock during a delayed portrait decode · ' + lang, async ({ page }) => {
    const staticRoute = noPlayback(page);
    const kind = 'wallpaper_contact';
    await page.setViewportSize({ width: 320, height: 568 });
    await open(page, lang, 'windows', '#device_comparison');
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    await inspectScene(page, lang, 'windows', kind);
    const node = figure(page, kind);
    const picture = node.locator('img.wallpaper');
    const src = await picture.getAttribute('data-android');
    expect(Boolean(src)).toBe(present('android', kind));
    const android = radio(page, 'android');
    const windows = radio(page, 'windows');
    const link = page.locator(setupLink);

    // Seed the starting point in keyboard modality; the arrows and tabs below
    // follow browser focus order. Never recenter the setup link after Tab.
    await page.keyboard.press('Tab');
    await center(windows.locator('..'));
    await windows.focus();
    await keyboardClearance(windows);

    if (src && present('windows', kind)) {
      const url = new URL(src, page.url()).href;
      let requests = 0;
      let release = () => {};
      const held = new Promise<void>(resolve => { release = resolve; });
      await page.route(url, async route => {
        requests++;
        await held;
        await route.continue();
      });
      try {
        // Keep this sequence adjacent, as a visitor may Tab before the next
        // animation frame. No waits on the picture until Tab has landed.
        await page.keyboard.press('ArrowLeft');
        await page.keyboard.press('Tab');
        await expect(android).toBeChecked();
        await expect.poll(() => requests, { message: 'Exact Android derivative request held' }).toBeGreaterThan(0);
        await expect(node).toHaveAttribute('data-picture', 'windows');
        await expect(node).toHaveAttribute('aria-busy', 'true');
        await keyboardClearance(link);
        release();
        await expect(node).toHaveAttribute('data-ready', 'android');
        await expect(node).not.toHaveAttribute('aria-busy');
        await expect.poll(() => picture.evaluate((img: HTMLImageElement) =>
          img.complete && img.naturalHeight > img.naturalWidth ? img.currentSrc : '')).toBe(url);
        await keyboardClearance(link);
        await page.keyboard.press('Shift+Tab');
        await keyboardClearance(android);
      } finally {
        release();
      }
    } else {
      // No matched pair available. Exercise the real focus order for the
      // rendered fallback, not the single-Tab contract of an image-only scene.
      await page.keyboard.press('ArrowLeft');
      await expect(android).toBeChecked();
      await keyboardClearance(android);
      const recovery = node.locator('.image-fallback');
      if (src) {
        await expect(recovery).toBeHidden();
      } else {
        await expect(recovery).toBeVisible();
        await expect(recovery.locator('[data-description]')).toHaveText(locales[lang]['phase.androidEyes']);
        for (const href of ['#wallpaper_setup', '#guides']) {
          await page.keyboard.press('Tab');
          await keyboardClearance(recovery.locator('a[href$="' + href + '"]'));
        }
      }
    }
    await page.keyboard.press('Tab');
    await keyboardClearance(link);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#wallpaper_setup$/);
    await expect(page.locator('#wallpaper_setup')).toBeInViewport();
    await staticRoute();
  });
}


import { copy, setupState } from '../src/components/phase/content';

const instructions = '#wallpaper_setup';
const closing = '#cost_and_download';
const closingLink = closing + ' a[data-download][data-closing-download]';
const result = 'figure.scene.wallpaper_applied';
const resultHash = {
  android: '07849dff3c5890b86ed17d55a3a5566b2e60317293b0ed3b6e4b31992e2dafb6',
  windows: 'cd0fc245336a2c64ff4356646ae2b8c376167c223ef0e3fc6ab262627cfa9c73',
};

function resultSourceAllowed(os: OS) {
  if (!review) return false;
  const file = new URL('../src/assets/phase-01/' + os + '_wallpaper_applied.webp', import.meta.url);
  try {
    const info = lstatSync(file, { throwIfNoEntry: false });
    return !!info?.isFile() && info.size < 2_000_000 &&
      createHash('sha256').update(readFileSync(file)).digest('hex') === resultHash[os];
  } catch { return false; }
}

test('S.partial S.overflow: actual setup evidence gate, per-device zero through three and extra details', () => {
  const counts = [
    [false, false, false], [true, false, false], [true, false, true], [true, true, true],
  ];
  for (const [android, a] of counts.entries()) for (const [windows, w] of counts.entries()) {
    const expected = android === 3 && windows === 3 ? 'complete' : android || windows ? 'partial' : 'empty';
    expect(setupState({ android: a, windows: w }), android + '/' + windows + ' verified').toBe(expected);
  }
  const complete = counts[3];
  expect(setupState({ android: [], windows: [] })).toBe('empty');
  for (const partial of [[true], [true, true], [true, true, true, true], [true, true, true, false]]) {
    expect(setupState({ android: complete, windows: partial })).toBe('partial');
    expect(setupState({ android: partial, windows: complete })).toBe('partial');
  }
  const inherited = [true, true, true];
  delete inherited[1];
  Object.setPrototypeOf(inherited, Object.assign(Object.create(Array.prototype), { 1: true }));
  const malformed = [
    { android: complete },
    { android: complete, windows: ['true', true, true] },
    { android: complete, windows: inherited },
    Object.assign(Object.create({ windows: complete }), { android: complete }),
  ];
  for (const evidence of malformed)
    expect(setupState(evidence as Parameters<typeof setupState>[0])).not.toBe('complete');
});

async function setupContent(page: Page, lang: Lang) {
  const t = locales[lang];
  const section = page.locator(instructions);
  await expect(section).toHaveAttribute('data-setup-state', review ? 'review' : 'empty');
  const title = section.getByRole('heading', { level: 2 });
  await expect(title).toHaveAccessibleName(t[review ? 'phase.mockTitle' : 'phase.waiting']);
  if (!review) {
    await expect(section).not.toHaveAttribute('data-review-setup');
    await expect(section.locator('ol, .setup-result, figure, [id^=step-]')).toHaveCount(0);
    await expect(section.getByText(t['phase.waitBody'], { exact: true })).toBeVisible();
    await expect(section.getByRole('link', { name: t['phase.openHelp'], exact: true }))
      .toHaveAttribute('href', new RegExp('^/' + lang + '/docs/(?:\\?|$)'));
    return;
  }
  await expect(section).toHaveAttribute('data-review-setup', '');
  await expect(section.getByText(t['phase.mockNotice'], { exact: true })).toBeVisible();
  await expect(section.locator('.setup-title').getByRole('link', { name: t['phase.seeGuide'], exact: true }))
    .toHaveAttribute('href', new RegExp('^/' + lang + '/docs/.*#guides$'));
  const list = section.locator('ol');
  await expect(list).toHaveRole('list');
  const items = list.getByRole('listitem');
  await expect(items).toHaveCount(3);
  for (const [index, key] of (['mockChoose', 'mockPreview', 'mockStop'] as const).entries()) {
    const item = items.nth(index);
    await expect(item).toHaveAttribute('id', 'step-' + (index + 1));
    await expect(item.getByRole('heading', { level: 3 })).toHaveAccessibleName(t[`phase.${key}` as const]);
    await expect(item.locator('p')).toHaveText(t[`phase.${key}Body` as const]);
  }
  await expect(section.locator('.setup-result')).toHaveCount(1);
  await expect(section.locator('.setup-result ' + result)).toHaveCount(1);
  await expect(section.locator('figure')).toHaveCount(1);
}

async function currentResultSrc(page: Page, os: OS) {
  const src = await page.locator(result + ' img.wallpaper').getAttribute('data-' + os);
  expect(Boolean(src), os + ' applied source eligibility').toBe(resultSourceAllowed(os));
  return src ? new URL(src, page.url()).href : null;
}

async function resultView(page: Page, lang: Lang, os: OS, failed = false) {
  const scene = page.locator(result);
  const wanted = await currentResultSrc(page, os);
  await center(scene);
  await expect(scene).not.toHaveAttribute('data-pending');
  await expect(scene).toHaveAttribute('data-picture', os);
  const recovery = page.locator(instructions + ' .setup-result .setup-recovery');
  const { t } = copy(lang);
  if (wanted && !failed) {
    await expect(scene).toHaveAttribute('data-ready', os);
    await expect.poll(() => scene.locator('img.wallpaper').evaluate((img: HTMLImageElement) =>
      img.complete && img.naturalWidth > 0 ? img.currentSrc : '')).toBe(wanted);
    await expect(recovery).toBeHidden();
    const label = scene.locator('figcaption [data-for=' + os + ']');
    await expect(label).toBeVisible();
    await expect(label).toHaveText(t('simulation', os));
    await expect(scene.locator('img.wallpaper')).toHaveAttribute('alt', t('applied', os));
  } else {
    await expect(scene.locator('img.wallpaper')).toBeHidden();
    await expect(recovery).toBeVisible();
    const confirmation = recovery.locator('[data-for=' + os + ']');
    await expect(confirmation).toBeVisible();
    await expect(confirmation).toHaveText(t(os === 'android' ? 'androidCheck' : 'windowsCheck'));
    await expect(recovery.getByRole('link')).toHaveAttribute('href',
      new RegExp('^/' + lang + '/docs/(?:\\?|$)'));
  }
}

async function closingState(page: Page, lang: Lang, os: OS) {
  const { t } = copy(lang);
  const section = page.locator(closing);
  const price = section.getByRole('heading', { level: 2 });
  const link = page.locator(closingLink);
  await expect(price).toHaveAccessibleName(t('price'));
  await expect(section.getByText(t('availability'), { exact: true })).toBeVisible();
  await expect(section.locator('#cost-status h3')).toHaveAccessibleName(names[os]);
  await expect(section.locator('#cost-status p')).toHaveText(t('shortPending'));
  await expect(link).toHaveAccessibleName(t('closingDownload', os));
  await expect(link).toHaveAttribute('aria-describedby', 'cost-status');
  await expect(link).not.toHaveAttribute('download');
  const opening = page.locator('#wallpaper_intro .action-bar a[data-download]');
  const href = '/' + lang + '/download/?platform=' + os;
  await expect(opening).toHaveAttribute('href', href);
  await expect(link).toHaveAttribute('href', href);
  expect(await price.evaluate(el => !!(el.compareDocumentPosition(
    document.querySelector('#cost_and_download [data-closing-download]')!) &
    Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
  return link;
}

async function followClosing(page: Page, link: Locator, lang: Lang, os: OS) {
  await center(link);
  await page.keyboard.press('Tab');
  await link.focus();
  await expect(link).toBeFocused();
  if (page.viewportSize()!.width < 760) await keyboardClearance(link);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp('/' + lang + '/download/\\?platform=' + os + '$'));
  await expect(page.locator('html')).toHaveAttribute('data-os', os);
  await expect(page.locator('main h1')).toBeVisible();
}


async function setupLayout(page: Page, checkOrder: boolean) {
  expect(await page.evaluate(checkOrder => {
    const root = document.documentElement;
    const issues: string[] = [];
    if (root.scrollWidth > root.clientWidth + 1) issues.push('page overflows horizontally');
    const setup = document.querySelector('#wallpaper_setup')!;
    const figure = setup.querySelector('.setup-result');
    const list = setup.querySelector('ol');
    if (checkOrder && figure && list) {
      const image = figure.getBoundingClientRect();
      const steps = list.getBoundingClientRect();
      if (innerWidth <= 760 && image.top < steps.bottom - 1) issues.push('result precedes step three');
      if (innerWidth >= 1200 && (image.left < steps.right - 1 || image.top >= steps.bottom))
        issues.push('result not beside steps');
    }
    for (const el of document.querySelectorAll(
      '#wallpaper_setup :is(h2,h3,p,a,figcaption), #cost_and_download :is(h2,h3,p,a)')) {
      if (!el.getClientRects().length || getComputedStyle(el).visibility !== 'visible') continue;
      const box = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      const tag = el.tagName + ' ' + (el.textContent ?? '').trim().slice(0, 50);
      if (box.left < -1 || box.right > root.clientWidth + 1 ||
          (el.clientWidth && el.scrollWidth > el.clientWidth + 1)) issues.push('text overflow: ' + tag);
      if (style.overflowY !== 'visible' && el.clientHeight && el.scrollHeight > el.clientHeight + 1)
        issues.push('text clipped: ' + tag);
    }
    for (const li of setup.querySelectorAll('ol > li')) {
      const h3 = li.querySelector('h3')!.getBoundingClientRect();
      const detail = li.querySelector('p')!.getBoundingClientRect();
      if (h3.bottom > detail.top + 1 || detail.bottom > li.getBoundingClientRect().bottom + 1)
        issues.push('step explanation detached: ' + li.id);
    }
    return issues;
  }, checkOrder)).toEqual([]);
}

for (const lang of ['en', 'vi'] as const) {
  test((review ? 'S.populated ' : 'S.empty ') + 'S.zero-one-many A17 A18: direct setup and truthful closing route · ' + lang,
    async ({ page }, info) => {
      const os = lang === 'en' ? 'android' : 'windows';
      const opposite = os === 'android' ? 'windows' : 'android';
      const watchStatic = noPlayback(page);
      await page.setViewportSize(viewport(profile(info.project.name)));
      await page.emulateMedia({ reducedMotion: lang === 'en' ? 'reduce' : 'no-preference' });
      await open(page, lang, os, instructions);
      await expect(page.locator(instructions)).toBeInViewport();
      await expect(page.locator(instructions + ' h2')).toBeVisible();
      await setupContent(page, lang);
      if (review) await resultView(page, lang, os);
      await setupLayout(page, true);
      await closingState(page, lang, os);
      await choose(page, opposite);
      await setupContent(page, lang);
      if (review) await resultView(page, lang, opposite);
      const link = await closingState(page, lang, opposite);
      await watchStatic();
      await followClosing(page, link, lang, opposite);
    });

  test('S.loading S.error: pending and failed setup result leave steps, Help and Download usable · ' + lang,
    async ({ page }, info) => {
      const os = lang === 'en' ? 'android' : 'windows';
      const opposite = os === 'android' ? 'windows' : 'android';
      const watchStatic = noPlayback(page);
      await page.setViewportSize(viewport(profile(info.project.name)));
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await open(page, lang, os, instructions);
      const first = review ? await currentResultSrc(page, os) : null;
      const costY = () => page.locator(closing).evaluate(el => el.getBoundingClientRect().top + scrollY);
      if (first) {
        let permit = () => {};
        const gate = new Promise<void>(resolve => { permit = resolve; });
        let held = 0;
        await page.route(first, async route => { held++; await gate; await route.continue(); });
        try {
          await page.reload({ waitUntil: 'domcontentloaded' });
          await page.evaluate(() => document.fonts.ready.then(() => undefined));
          await center(page.locator(result));
          await expect.poll(() => held).toBeGreaterThan(0);
          await expect(page.locator(result)).toHaveAttribute('aria-busy', 'true');
          await setupContent(page, lang);
          for (const index of [1, 2, 3]) await center(page.locator('#step-' + index));
          const reserved = await costY();
          await closingState(page, lang, os);
          permit();
          await resultView(page, lang, os);
          expect(Math.abs(await costY() - reserved), 'closing action does not jump on decode').toBeLessThan(2);
        } finally { permit(); }
      } else {
        await setupContent(page, lang);
        if (review) await resultView(page, lang, os);
      }

      const denied = review ? await currentResultSrc(page, opposite) : null;
      let blocked = 0;
      if (denied) await page.route(denied, route => { blocked++; return route.abort(); });
      await choose(page, opposite);
      if (review) await resultView(page, lang, opposite, true);
      if (denied) expect(blocked, 'actual selected-OS result request failed').toBeGreaterThan(0);
      await setupContent(page, lang);
      const link = await closingState(page, lang, opposite);
      await watchStatic();
      await followClosing(page, link, lang, opposite);
    });
}

test('S.long-text: expanded localized setup and pricing copy stays in reading order', async ({ page }, info) => {
  await page.setViewportSize(viewport(profile(info.project.name)));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const lang of ['en', 'vi'] as const) {
    const os = lang === 'en' ? 'android' : 'windows';
    await open(page, lang, os, instructions);
    await setupContent(page, lang);
    if (review) await resultView(page, lang, os);
    const link = await closingState(page, lang, os);
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
      const nodes = document.querySelectorAll(
        '#wallpaper_setup li :is(h3,p), #wallpaper_setup .setup-waiting > .lead, #cost_and_download > :is(h2,p)');
      for (const node of nodes) {
        const base = node.textContent?.trim();
        if (base) node.append(' ' + base + ' ' + base);
      }
    });
    if (review) {
      for (const i of [1, 2, 3]) await center(page.locator('#step-' + i + ' h3'));
    } else {
      await center(page.locator(instructions + ' .setup-waiting > .lead'));
    }
    await setupLayout(page, false);
    await followClosing(page, link, lang, os);
  }
});


for (const lang of ['en', 'vi'] as const) {
  test('A16 A17: late opening decode cannot pull a reader back from setup · ' + lang, async ({ page }) => {
    const from = lang === 'vi' ? 'windows' : 'android';
    const to = from === 'windows' ? 'android' : 'windows';
    const watchStatic = noPlayback(page);
    await page.setViewportSize({ width: 320, height: 568 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page, lang, from, instructions);
    await setupContent(page, lang);
    const scene = page.locator(result);
    const landing = review ? result : instructions + ' h2';
    if (review) await resultView(page, lang, from);

    const applied = review ? await currentResultSrc(page, to) : null;
    let failures = 0;
    if (applied) {
      await page.route(applied, route => { failures++; return route.abort(); });
    }

    const heroSelector = 'figure.opening';
    const opening = page.locator(heroSelector);
    const picture = opening.locator('img.wallpaper');
    if (await picture.getAttribute('data-' + from)) await expect(opening).toHaveAttribute('data-ready', from);
    const raw = await picture.getAttribute('data-' + to);
    const incoming = raw ? new URL(raw, page.url()).href : null;
    if (!review) {
      expect(incoming).toBeNull();
      await expect(picture).not.toHaveAttribute('data-' + from, /\S/);
      await expect(scene).toHaveCount(0);
    }
    let requests = 0;
    let release = () => {};
    const gate = new Promise<void>(resolve => { release = resolve; });
    if (incoming) await page.route(incoming, async route => {
      requests++;
      await gate;
      await route.continue();
    });

    const previous = radio(page, from);
    const chosen = radio(page, to);
    await page.keyboard.press('Tab');
    await center(previous.locator('..'));
    await previous.focus();
    await expect(page.locator('.hero .action-bar.docked')).toBeVisible();
    await keyboardClearance(previous);

    // Observe the genuine derivative commit, so the reader's independent
    // scroll happens between the app scheduling and running focus correction.
    // A withheld opening commits its textual fallback instead of a decode.
    const watch = await page.evaluateHandle(({ heroSelector, landing, to, loaded }) => {
      const hero = document.querySelector(heroSelector)!;
      const destination = document.querySelector(landing)!;
      const radio = document.querySelector('input[name=compare][value=' + to + ']')!;
      const label = radio.closest('label')!;
      const dock = document.querySelector('.hero .action-bar')!;
      const sample = () => {
        const rect = destination.getBoundingClientRect();
        return {
          y: scrollY,
          visible: rect.bottom > 0 && rect.top < dock.getBoundingClientRect().top,
          radioAbove: label.getBoundingClientRect().bottom < 0,
          focused: document.activeElement === radio,
        };
      };
      const state = { before: null as ReturnType<typeof sample> | null, frames: [] as ReturnType<typeof sample>[] };
      const observer = new MutationObserver(() => {
        const attribute = loaded ? 'data-ready' : 'data-picture';
        if (hero.getAttribute(attribute) !== to) return;
        observer.disconnect();
        state.before = sample();
        destination.scrollIntoView({ block: 'center', behavior: 'instant' });
        state.frames.push(sample());
        requestAnimationFrame(() => {
          state.frames.push(sample());
          requestAnimationFrame(() => state.frames.push(sample()));
        });
      });
      observer.observe(hero, { attributes: true, attributeFilter: [loaded ? 'data-ready' : 'data-picture'] });
      return state;
    }, { heroSelector, landing, to, loaded: !!incoming });

    try {
      await page.keyboard.press(to === 'android' ? 'ArrowLeft' : 'ArrowRight');
      await expect(chosen).toBeChecked();
      if (incoming) {
        await expect.poll(() => requests).toBeGreaterThan(0);
        await expect(opening).toHaveAttribute('aria-busy', 'true');
      }
      release();
      await expect.poll(() => watch.evaluate(state => state.frames.length)).toBe(3);
      const { before, frames } = await watch.evaluate(state => state);
      expect(before?.focused).toBe(true);
      expect(before?.radioAbove).toBe(false);
      const travel = frames[0].y - before!.y;
      expect(travel, 'observer reaches a later section').toBeGreaterThan(200);
      for (const frame of frames) {
        expect(frame.focused, 'reading scroll does not move DOM focus').toBe(true);
        expect(frame.radioAbove, 'no correction to offscreen radio').toBe(true);
        expect(frame.visible, 'setup remains above dock').toBe(true);
        expect(frame.y, 'no jump back to the old reading position').toBeGreaterThan(before!.y + travel / 2);
      }
      await expect(chosen).toBeFocused();
      await expect(page.locator(landing)).toBeInViewport();
      if (review) {
        await expect(scene).not.toHaveAttribute('data-pending');
        await expect(scene).toHaveAttribute('data-picture', to);
        await expect(scene.locator('.image-fallback [data-description]')).toBeInViewport();
        const confirmation = page.locator(instructions + ' .setup-recovery [data-for=' + to + ']');
        await expect(confirmation).toBeVisible();
        await expect(confirmation).toHaveText(copy(lang).t(to === 'android' ? 'androidCheck' : 'windowsCheck'));
        if (applied) expect(failures).toBeGreaterThan(0);
      } else {
        await expect(page.locator(instructions).getByRole('link', { name: locales[lang]['phase.openHelp'] })).toBeInViewport();
      }
      await expect(chosen).toBeFocused();
      await watchStatic();
      // The safe build proves the real waiting and keyboard navigation path,
      // not a successful decode of art that is intentionally absent.
      if (!review) await followClosing(page, await closingState(page, lang, to), lang, to);
    } finally {
      release();
      await watch.dispose();
    }
  });
}

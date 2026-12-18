import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { en, vi } from '../src/i18n/phase';

test.setTimeout(120_000);

const copy = { en, vi };
type Locale = keyof typeof copy;
type Platform = 'android' | 'windows';
type Profile = readonly [width: number, height: number, text: 100 | 200];
const sizes: Record<string, Profile[]> = {
  'chromium-phone': [[320, 568, 200], [390, 844, 100]],
  'chromium-tablet': [[844, 390, 100]],
  'chromium-desktop': [[1440, 900, 100]],
};
const profiles = (info: TestInfo) => sizes[info.project.name] ?? Object.values(sizes).flat();
const review = process.env.VIXIE_REVIEW === '1' && process.env.VIXIE_PUBLIC !== '1' &&
  process.env.VERCEL !== '1' && !Object.hasOwn(process.env, 'VERCEL_URL');
const stage = '#wallpaper_intro.hero-wallpaper';
const headline = stage + ' > .hero-copy > h1[data-entrance="title"]';
const field = 'scene:opening';
const type = 'opening';
const chapters = [
  ['#companion_response > h2', 'response', .93],
  ['#device_comparison > h2', 'comparison', .985],
  ['#wallpaper_setup #setup-heading', 'setup', .985],
  ['#cost_and_download > #cost-heading', 'closing', .96],
] as const;

async function frames(page: Page, count = 2) {
  await page.evaluate(async count => {
    for (let i = 0; i < count; i++) await new Promise<void>(done => requestAnimationFrame(() => done()));
  }, count);
}

async function configure(page: Page, [width, height, text]: Profile) {
  await page.setViewportSize({ width, height });
  await page.addInitScript(text => {
    const apply = () => { document.documentElement.style.fontSize = text + '%'; };
    if (document.documentElement) apply();
    else {
      const observer = new MutationObserver(() => {
        if (!document.documentElement) return;
        apply();
        observer.disconnect();
      });
      observer.observe(document, { childList: true });
    }
  }, text);
}

async function visit(page: Page, lang: Locale, os: Platform, hash = '') {
  const response = await page.goto('/' + lang + '/?platform=' + os + hash);
  expect(response?.status()).toBe(200);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await frames(page);
}

type LibraryFrame = {
  time: number; engineVersion: string | null; title: string;
  mode: string; opacity: number; layout: number[]; width: number; height: number;
  scale: number; x: number; y: number; bounds: number[][]; art: Array<[string, string, string, number, number]>;
  ready: boolean; prepared: boolean; harmless: boolean; edgePaint: number;
  pose?: { beat: string; nested: boolean; approved: string; current: string; radius: number; alpha: number; decoded: boolean };
  planes: Array<{ x: number; y: number; width: number; height: number; clip: string }>;
};
type LibraryBeat = { role: string; frames: LibraryFrame[]; from: number; until?: number };

async function observeLibraries(page: Page, escapeOnPaint = false) {
  await page.addInitScript(escapeOnPaint => {
    const records: LibraryBeat[] = [];
    const open = new Map<Element, LibraryBeat>();
    Reflect.set(window, '__legacyLibraryEvidence', records);
    let escapeRequested = false;
    let escapeReceipt: {
      event: KeyboardEvent; live: boolean; beat: string; radius: number; retained: boolean;
    } | undefined;
    const openingState = () => {
      const figure = document.querySelector('#wallpaper_intro figure[data-home-opening]');
      const stage = figure?.querySelector('[data-gsap-cinema="opening"]');
      const answer = stage?.querySelector('img[data-cinema-answer-layer]');
      const mask = answer ? getComputedStyle(answer).clipPath.match(/^circle\(([-\d.]+)px at /) : null;
      return { live: !!stage?.isConnected, beat: stage?.getAttribute('data-cinema-beat') ?? '', radius: mask ? Number(mask[1]) : 0,
        retained: figure?.getAttribute('data-opening-pose') === 'awake' ||
          !!figure?.querySelector('[data-cinema-retained]') };
    };
    let requestedPose: ReturnType<typeof openingState> | undefined;
    if (escapeOnPaint) {
      window.addEventListener('keydown', event => {
        if (event.key === 'Escape' && !escapeReceipt) escapeReceipt = { event, ...openingState() };
      }, { capture: true, passive: true });
      Reflect.set(window, '__legacyOpeningEscapeReceipt', () => {
        if (!escapeReceipt) return null;
        const { event, ...pose } = escapeReceipt;
        return { ...pose, paint: requestedPose, trusted: event.isTrusted, prevented: event.defaultPrevented, key: event.key };
      });
    }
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
      const planes = scene ? [...node.querySelectorAll<HTMLElement>('[data-cinema-plane],[data-cinema-edge]')].map(el => {
        const bounds = el.getBoundingClientRect(), css = getComputedStyle(el);
        return { x: bounds.x + scrollX, y: bounds.y + scrollY, width: bounds.width, height: bounds.height, clip: css.clipPath };
      }) : [];
      const edgePaint = planes.reduce((sum, r) => {
        const stage = node.getBoundingClientRect();
        const x = r.x - scrollX, y = r.y - scrollY;
        return sum + Math.max(0, Math.min(x + r.width, stage.right) - Math.max(x, stage.left)) *
          Math.max(0, Math.min(y + r.height, stage.bottom) - Math.max(y, stage.top));
      }, 0);
      const bounds = [...section.querySelectorAll('.lead,.intro label,.action-bar a,.action-bar button,.moments,.moment,.moment .caption,.moment button,.moment a,figcaption,.opening img.wallpaper')]
        .filter(visible).map(box);
      const art = [...section.querySelectorAll<HTMLImageElement>('img.wallpaper:not(.outgoing)')].filter(img => visible(img) && img.naturalWidth)
        .map(img => [img.currentSrc, getComputedStyle(img).objectFit, getComputedStyle(img).objectPosition, img.naturalWidth, img.naturalHeight] as [string, string, string, number, number]);
      const answer = scene ? node.querySelector<HTMLImageElement>('img[data-cinema-answer-layer]') : null;
      const light = scene ? node.querySelector<HTMLElement>('[data-cinema-contact]') : null;
      const clip = answer ? getComputedStyle(answer).clipPath : '';
      const mask = clip.match(/^circle\(([-\d.]+)px at /);
      const approved = os ? bitmap?.getAttribute('data-cinema-answer-' + os) : null;
      const pose = answer && light ? {
        beat: node.dataset.cinemaBeat ?? '', nested: node.parentElement === bitmap?.parentElement,
        approved: approved ? new URL(approved, document.baseURI).href : '', current: answer.currentSrc,
        radius: mask ? Number(mask[1]) : clip === 'none' ? -1 : -2, alpha: Number(getComputedStyle(light).opacity),
        decoded: answer.complete && answer.naturalWidth > 0,
      } : undefined;
      return {
        time: elapsed, engineVersion, pose,
        title: (visibleTitle.textContent ?? '').replace(/\u00ad/g, '').replace(/\s+/g, ' ').trim(),
        mode: heading.dataset.animeCadence ?? '', opacity: Number(getComputedStyle(heading).opacity),
        layout: [heading.offsetTop, heading.offsetLeft, heading.offsetWidth, heading.offsetHeight],
        width: heading.getBoundingClientRect().width, height: heading.getBoundingClientRect().height, scale: Math.min(...type.map(r => r.scale)),
        x: Math.max(...type.map(r => Math.abs(r.x))), y: Math.max(...type.map(r => Math.abs(r.y))),
        bounds, art, ready, prepared: !!source, edgePaint, planes,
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
      if (escapeOnPaint && !escapeRequested) {
        const titlePaint = records.some(r => r.role === 'opening' && r.frames.length >= 2 &&
          r.frames.some(f => f.scale < .96 || f.x > 4));
        if (titlePaint) {
          const pose = openingState();
          const prepared = [...document.querySelectorAll<HTMLImageElement>(
            '#wallpaper_intro figure[data-home-opening] img.wallpaper:not(.outgoing)')]
            .some(image => !!image.dataset[document.documentElement.dataset.os ?? '']);
          if (!pose.retained && (!prepared || (pose.live && pose.beat === 'answer' && pose.radius > 0))) {
            escapeRequested = true;
            requestedPose = pose;
            const send = Reflect.get(window, '__legacyOpeningEscape') as () => Promise<void>;
            void send();
          }
        }
      }
    };
    requestAnimationFrame(tick);
  }, escapeOnPaint);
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
function verifyOpeningStory(record: LibraryBeat) {
  const frames = record.frames.filter(f => f.engineVersion === '3.15.0' && f.pose);
  expect(frames.length, 'real in-art playback produced intermediate frames').toBeGreaterThan(2);
  expect(frames.at(-1)!.time).toBeLessThanOrEqual(1.025);
  expect(frames.every(f => f.harmless && f.pose!.nested && f.pose!.decoded &&
    f.pose!.current === f.pose!.approved && f.prepared && f.ready)).toBe(true);
  const hand = frames.find(f => f.pose!.beat === 'hand' && f.pose!.alpha >= .3)!;
  const answer = frames.find(f => f.pose!.beat === 'answer' && f.pose!.radius > 0)!;
  expect(hand).toBeTruthy();
  expect(answer).toBeTruthy();
  expect(hand.pose!.radius).toBe(0);
  expect(answer.time).toBeGreaterThan(hand.time);
  expect(answer.pose!.current).not.toBe(hand.art[0][0]);
  return { hand, answer };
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

async function measuredOpening(page: Page) {
  return page.locator(stage).evaluate(hero => {
    const title = hero.querySelector<HTMLElement>('.hero-copy > h1')!;
    const scene = hero.querySelector('[data-gsap-cinema="opening"]');
    const type = getComputedStyle(title);
    const [wallpaper] = hero.querySelectorAll<HTMLImageElement>('.opening img.wallpaper:not(.outgoing)');
    const rect = (node: Element) => {
      const r = node.getBoundingClientRect();
      return [r.left + scrollX, r.top + scrollY, r.width, r.height];
    };
    const visibleCopy = [...title.querySelectorAll<HTMLElement>('[data-for]')]
      .filter(node => node.getClientRects().length && getComputedStyle(node).visibility === 'visible');
    const lines = visibleCopy.flatMap(node => {
      const range = document.createRange();
      range.selectNodeContents(node);
      return Array.from(range.getClientRects()).filter(r => r.width > 0 && r.height > 0);
    });
    const controls = [...hero.querySelectorAll('.intro label,.hero-copy .action-bar a,.hero-copy .action-bar button')]
      .filter(node => node.getClientRects().length && getComputedStyle(node).visibility === 'visible');
    const occ = controls.some(control => {
      const r = control.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      if (x <= 0 || y <= 0 || x >= innerWidth || y >= innerHeight) return false;
      const hit = document.elementFromPoint(x, y);
      return !hit || !control.contains(hit);
    });
    const mast = document.querySelector('header.site-nav--persistent');
    const mastBottom = mast && getComputedStyle(mast).position === 'sticky' ? mast.getBoundingClientRect().bottom : 0;
    return {
      area: scene ? scene.getBoundingClientRect().width * scene.getBoundingClientRect().height : 0,
      opacity: Number(type.opacity), scaleX: parseFloat(type.scale) || 1,
      y: parseFloat(type.translate.split(' ')[1]) || 0, title: rect(title),
      layout: [title.offsetLeft, title.offsetTop, title.offsetWidth, title.offsetHeight],
      axis: [document.documentElement.scrollWidth - document.documentElement.clientWidth, scrollY],
      controls: controls.map(rect), occ,
      art: wallpaper ? { src: wallpaper.currentSrc, natural: [wallpaper.naturalWidth, wallpaper.naturalHeight],
        fit: getComputedStyle(wallpaper).objectFit, position: getComputedStyle(wallpaper).objectPosition,
        bounds: rect(wallpaper), plane: rect(wallpaper.parentElement!) } : null,
      firstLine: lines.some(r => r.top >= mastBottom - 1 && r.bottom <= innerHeight + 1),
      allLines: lines.length > 0 && lines.every(r => r.left >= -1 && r.right <= innerWidth + 1 &&
        r.top + scrollY >= -1 && r.bottom + scrollY <= document.documentElement.scrollHeight + 1),
    };
  });
}

function compareBoxes(before: number[][], after: number[][], message: string) {
  expect(after).toHaveLength(before.length);
  after.forEach((row, i) => row.forEach((value, j) => {
    expect(Math.abs(value - before[i][j]), message).toBeLessThanOrEqual(1);
  }));
}

async function readable(page: Page, lang: Locale, os: Platform) {
  const heading = page.locator(headline);
  await expect(heading).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  await expect(heading).toHaveAccessibleName(copy[lang][os === 'android' ? 'phase.androidTitle' : 'phase.windowsTitle']);
  const snapshot = await measuredOpening(page);
  expect(snapshot.opacity).toBe(1);
  expect(snapshot.firstLine, 'a whole first line paints below sticky chrome in the first view').toBe(true);
  expect(snapshot.allLines, 'actual glyph runs stay within the page, including text enlargement').toBe(true);
  expect(snapshot.axis).toEqual([0, 0]);
  expect(snapshot.occ, 'opening plane must never intercept a visible control').toBe(false);
  return snapshot;
}

test('Cinematic opening: diagonal paint and semantic title visibly move without moving art or controls', async ({ browser }, info) => {
  for (const profile of profiles(info)) for (const lang of ['en', 'vi'] as const) {
    const [width, height, zoom] = profile;
    const os = lang === 'en' ? 'android' : 'windows';
    await test.step(lang + ' ' + width + '×' + height + ' / ' + zoom + '%', async () => {
      const context = await browser.newContext({ baseURL: info.project.use.baseURL, reducedMotion: 'no-preference' });
      try {
        const page = await context.newPage();
        await configure(page, profile);
        let escapeDispatch: Promise<void> | undefined;
        await page.exposeBinding('__legacyOpeningEscape', () => {
          escapeDispatch ??= page.keyboard.press('Escape');
          return escapeDispatch;
        });
        await observeLibraries(page, true);
        const requests: string[] = [];
        page.on('request', request => requests.push(new URL(request.url()).pathname));
        await visit(page, lang, os);
        await expect(page.locator('html')).toHaveCSS('font-size', zoom === 200 ? '32px' : '16px');
        await expect(page.locator('html')).toHaveAttribute('data-motion', 'normal');
        const scene = page.locator(stage + ' [data-home-opening]');
        if (review) await expect(scene).toHaveAttribute('data-ready', os);
        else {
          await expect(scene.locator('img.wallpaper')).not.toHaveAttribute('src');
          expect(requests.filter(s => /\.webp$/i.test(s))).toEqual([]);
        }
        const first = await readable(page, lang, os);
        await expect.poll(() => !!escapeDispatch, { message: 'real live paint requests one trusted Escape' }).toBe(true);
        await escapeDispatch;
        const key = await page.evaluate(() => (Reflect.get(window, '__legacyOpeningEscapeReceipt') as
          () => { live: boolean; retained: boolean; trusted: boolean; prevented: boolean; key: string;
            paint: { live: boolean; beat: string; radius: number; retained: boolean } } | null)());
        expect(key).toMatchObject({ key: 'Escape', trusted: true, prevented: false, retained: false, live: review });
        if (review) {
          expect(key!.paint).toMatchObject({ live: true, beat: 'answer', retained: false });
          expect(key!.paint.radius, 'a real local eye reveal initiates the trusted Escape').toBeGreaterThan(0);
        }
        await expect.poll(() => active(page)).toEqual([]);
        const log = await evidence(page);
        if (review) {
          const { hand, answer } = verifyOpeningStory(beat(log, field));
          compareBoxes(hand.bounds, answer.bounds, 'real hand-to-awake stage never moves touch and click targets');
          expect(answer.art).toEqual(hand.art);
        } else {
          expect(log.some(r => r.role === field)).toBe(false);
          expect(requests.filter(s => /\.webp$/i.test(s))).toEqual([]);
        }
        await expect(scene).not.toHaveAttribute('data-opening-pose', 'awake');
        await expect(scene.locator('[data-cinema-retained]')).toHaveCount(0);
        await expect(scene.locator('img.wallpaper')).toHaveAttribute('alt', copy[lang]['phase.dozing']);
        const typing = verifyType(beat(log, type), .97);
        const copyName = copy[lang][os === 'android' ? 'phase.androidTitle' : 'phase.windowsTitle'];
        expect(typing.every(f => f.title === copyName)).toBe(true);
        const rest = await readable(page, lang, os);
        expect(rest.area).toBe(0);
        expect(rest.scaleX).toBe(1);
        expect(rest.y).toBe(0);
        expect(rest.layout).toEqual(first.layout);
        expect(rest.art).toEqual(first.art);
        compareBoxes(first.controls, rest.controls, 'targets stay fixed after cancellation');
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce');
        expect((await readable(page, lang, os)).area).toBe(0);
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        await expect(page.locator('html')).toHaveAttribute('data-motion', 'normal');
        await frames(page);
        expect((await starts(page)).filter(id => id === field || id === type).sort()).toEqual(review ? [field, type].sort() : [type]);
        expect(await active(page)).toEqual([]);
        expect(requests.filter(s => /\.(?:moc3|model3\.json|glb|vrm|wasm|mp4|webm)$/i.test(s))).toEqual([]);
      } finally { await context.close(); }
    });
  }
});

async function checkpoint(page: Page) {
  return page.evaluate(() => ({
    y: scrollY,
    max: document.documentElement.scrollHeight - innerHeight,
    wheel: document.documentElement.dataset.phaseWheel ?? '',
  }));
}

async function observeWheel(page: Page, initialDelta?: number) {
  await page.evaluate(initialDelta => {
    const seen: Array<{ trusted: boolean; prevented: boolean; delta: number }> = [];
    Reflect.set(window, '__cinematicWheel', seen);
    const series: Array<{ y: number; active: boolean }> = [];
    Reflect.set(window, '__cinematicInitialWheelPaint', series);
    let armed = initialDelta !== undefined;
    window.addEventListener('wheel', event => {
      const trusted = event.isTrusted, delta = event.deltaY;
      // Observe after the whole trusted dispatch, not its capture phase.
      requestAnimationFrame(() => seen.push({ trusted, prevented: event.defaultPrevented, delta }));
      if (!armed || !trusted || delta !== initialDelta) return;
      armed = false;
      function measure() {
        series.push({ y: scrollY, active: document.documentElement.dataset.phaseWheel === 'active' });
        if (series.length < 36) requestAnimationFrame(measure);
      }
      requestAnimationFrame(measure);
    }, { capture: true, passive: true });
  }, initialDelta);
}

async function timeline(page: Page, count: number) {
  return page.evaluate(async count => {
    const seen: Array<{ y: number; active: boolean }> = [];
    for (let i = 0; i < count; i++) {
      await new Promise<void>(done => requestAnimationFrame(() => done()));
      seen.push({ y: scrollY, active: document.documentElement.dataset.phaseWheel === 'active' });
    }
    return seen;
  }, count);
}

async function centeredPointer(page: Page) {
  const { width, height } = page.viewportSize()!;
  await page.mouse.move(Math.round(width / 2), Math.round(height * .66));
}

async function stableAt(page: Page, y: number) {
  await expect.poll(async () => (await checkpoint(page)).wheel).not.toBe('active');
  const remaining = await timeline(page, 24);
  expect(remaining.every(s => !s.active && Math.abs(s.y - y) <= 1), 'no residual wheel interpolation').toBe(true);
}

async function reachHeading(page: Page, selector: string) {
  const heading = page.locator(selector);
  for (let lap = 0; lap < 45; lap++) {
    const current = await heading.evaluate(node => ({ y: scrollY, top: node.getBoundingClientRect().top, height: innerHeight }));
    if (current.top < current.height - 48) {
      expect(current.top, 'normal wheel must cross the chapter threshold, not jump beyond it').toBeGreaterThan(0);
      return;
    }
    await page.mouse.wheel(0, Math.min(200, Math.ceil(current.top - current.height + 70)));
    await expect.poll(async () => (await checkpoint(page)).y).toBeGreaterThan(current.y);
    await expect.poll(async () => (await checkpoint(page)).wheel).not.toBe('active');
    await frames(page);
  }
  throw new Error('Native wheel never reached ' + selector);
}

test('Cinematic chapters: four semantic beats trigger once during actual section entry', async ({ page }, info) => {
  const lang: Locale = info.project.name === 'chromium-desktop' ? 'en' : 'vi';
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await observeLibraries(page);
  await visit(page, lang, 'windows');
  await centeredPointer(page);
  for (const [selector, key, minimum] of chapters) await test.step(key, async () => {
    const locator = page.locator(selector);
    expect(await starts(page)).not.toContain(key);
    await reachHeading(page, selector);
    await expect.poll(async () => (await evidence(page)).some(r => r.role === key &&
      r.frames.length >= 3 && r.frames.some(f => f.scale < minimum))).toBe(true);
    if (key === 'closing') {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce');
    }
    await expect.poll(() => active(page)).not.toContain(key);
    if (key !== 'closing') {
      await expect.poll(async () => (await evidence(page)).find(r => r.role === key)?.until,
        { message: 'the actual geometry observer has seen the semantic tag retire' }).toBeDefined();
    }
    const recorded = beat(await evidence(page), key);
    const painted = verifyType(recorded, minimum);
    const rest = await locator.evaluate(el => {
      const h = el as HTMLElement;
      const css = getComputedStyle(h);
      return { layout: [h.offsetTop, h.offsetLeft, h.offsetWidth, h.offsetHeight],
        scale: css.scale, translate: css.translate, opacity: css.opacity };
    });
    expect(rest).toEqual({ layout: painted[0].layout, scale: 'none', translate: 'none', opacity: '1' });
    if (key !== 'closing') {
      expect(recorded.until).toBeDefined();
      expect(recorded.until! - recorded.from).toBeGreaterThanOrEqual(250);
      expect(recorded.until! - recorded.from).toBeLessThanOrEqual(700);
    }
    expect((await starts(page)).filter(p => p === key)).toEqual([key]);
  });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.keyboard.press('Home');
  await expect.poll(async () => (await checkpoint(page)).y).toBe(0);
  await reachHeading(page, chapters[0][0]);
  expect((await starts(page)).filter(id => id === 'response')).toHaveLength(1);
  expect(await active(page)).toEqual([]);
});

test('Cinematic reduced, deep arrival and document End skip authored beats without stopping native tasks', async ({ page }, info) => {
  const profile = profiles(info)[0];
  await configure(page, profile);
  await observeLibraries(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await visit(page, 'vi', 'android');
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce');
  const rest = await readable(page, 'vi', 'android');
  expect(rest.area).toBe(0);
  expect(rest.scaleX).toBe(1);
  await page.keyboard.press('PageDown');
  await expect.poll(async () => (await checkpoint(page)).y).toBeGreaterThan(0);
  expect(await starts(page)).toEqual([]);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await visit(page, 'en', 'windows', '#device_comparison');
  await expect(page.locator('#device_comparison > h2')).toBeInViewport();
  expect(await starts(page)).toEqual([]);
  await visit(page, 'en', 'android');
  await expect.poll(() => starts(page)).toContain(review ? field : type);
  await page.keyboard.press('End');
  await expect.poll(async () => {
    const scroller = await checkpoint(page);
    return Math.abs(scroller.max - scroller.y);
  }).toBeLessThanOrEqual(1);
  await expect.poll(() => active(page)).toEqual([]);
  expect((await starts(page)).filter(id => id !== field && id !== type)).toEqual([]);
  await expect(page.locator('#footer-language')).toBeInViewport();
});

test.describe('Cinematic JavaScript-off', () => {
  test.use({ javaScriptEnabled: false });

  test('initial EN/VI heading and ordinary guide are readable without animation', async ({ page }, info) => {
    const profile = profiles(info).at(-1)!;
    await page.setViewportSize({ width: profile[0], height: profile[1] });
    for (const lang of ['en', 'vi'] as const) {
      const response = await page.goto('/' + lang + '/?platform=windows', { waitUntil: 'load' });
      expect(response?.status()).toBe(200);
      // With JavaScript off, the static default is Android regardless of query.
      const rest = await readable(page, lang, 'android');
      expect(rest.area).toBe(0);
      expect(rest.scaleX).toBe(1);
      await expect(page.locator(stage + ' img.wallpaper')).not.toHaveAttribute('src');
      const guide = page.locator(stage + ' [data-home-opening] .image-fallback')
        .getByRole('link', { name: copy[lang]['phase.seeGuide'], exact: true });
      await guide.press('Enter');
      await page.waitForURL(url => url.pathname === '/' + lang + '/docs/' && url.hash === '#guides');
      await expect(page.locator('main #guides')).toHaveCount(1);
    }
  });
});

test('Wheel smoothing is bounded, then yields to keyboard, modal, anchor and history', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await visit(page, 'en', 'android');
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'normal');
  await observeWheel(page, 360);
  await centeredPointer(page);
  const first = await checkpoint(page);
  const wheelPaint = () => page.evaluate(() => Reflect.get(window, '__cinematicInitialWheelPaint') as Array<{ y: number; active: boolean }>);
  await page.mouse.wheel(0, 360);
  await expect.poll(async () => (await wheelPaint()).length).toBe(36);
  const series = await wheelPaint();
  const last = await checkpoint(page);
  const traveled = last.y - first.y;
  expect(traveled).toBeGreaterThanOrEqual(250);
  expect(traveled).toBeLessThanOrEqual(370);
  const intermediate = series.filter(s => s.active && s.y > first.y + 2 && s.y < last.y - 2);
  expect(new Set(intermediate.map(s => Math.round(s.y))).size, 'real wheel paint traverses multiple intermediate positions').toBeGreaterThanOrEqual(3);
  const wheel = () => page.evaluate(() => Reflect.get(window, '__cinematicWheel') as Array<{
    trusted: boolean; prevented: boolean; delta: number;
  }>);
  expect((await wheel()).at(-1)).toEqual({ trusted: true, prevented: true, delta: 360 });
  await stableAt(page, last.y);

  // Interrupt a live wheel, rather than testing keyboard only after its tail.
  await page.mouse.wheel(0, 700);
  await expect.poll(async () => (await checkpoint(page)).wheel).toBe('active');
  await page.keyboard.press('End');
  await expect.poll(async () => {
    const p = await checkpoint(page);
    return Math.abs(p.max - p.y);
  }).toBeLessThanOrEqual(1);
  await stableAt(page, (await checkpoint(page)).y);
  await expect(page.locator('#footer-language')).toBeInViewport();
  await page.keyboard.press('Home');
  await expect.poll(async () => (await checkpoint(page)).y).toBe(0);
  await stableAt(page, 0);

  await page.mouse.wheel(0, 64);
  await expect.poll(async () => (await checkpoint(page)).y).toBe(64);
  await stableAt(page, 64);
  expect((await wheel()).at(-1)).toEqual({ trusted: true, prevented: false, delta: 64 });

  await page.mouse.wheel(0, 640);
  await expect.poll(async () => (await checkpoint(page)).wheel).toBe('active');
  await page.keyboard.press('Tab');
  await expect.poll(async () => (await checkpoint(page)).wheel).not.toBe('active');
  expect(await page.evaluate(() => document.activeElement?.matches('a[href],button,input,summary'))).toBe(true);
  await frames(page, 12);
  await stableAt(page, (await checkpoint(page)).y);

  await page.locator('#mast-menu').press('Enter');
  const dialog = page.locator('#sheet:modal');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('[data-close]')).toBeFocused();
  const modalY = (await checkpoint(page)).y;
  await dialog.locator('[data-close]').hover();
  await page.mouse.wheel(0, 260);
  await frames(page, 12);
  expect((await wheel()).at(-1)).toMatchObject({ trusted: true, delta: 260 });
  await stableAt(page, modalY);
  const original = page.url();
  await dialog.locator('a[href="#device_comparison"]').press('Enter');
  await expect(page).toHaveURL(/platform=android#device_comparison$/);
  await expect(dialog).toHaveCount(0);
  const comparison = page.locator('#device_comparison');
  await expect(comparison).toBeFocused();
  expect(await comparison.evaluate(target => target.getBoundingClientRect().top -
    document.querySelector('header.site-nav--persistent')!.getBoundingClientRect().bottom))
    .toBeGreaterThanOrEqual(20);
  const anchorY = (await checkpoint(page)).y;
  await stableAt(page, anchorY);
  await page.goBack();
  await expect(page).toHaveURL(original);
  await expect.poll(async () => Math.abs((await checkpoint(page)).y - modalY)).toBeLessThanOrEqual(2);
  await stableAt(page, (await checkpoint(page)).y);
  await page.goForward();
  await expect(page).toHaveURL(/platform=android#device_comparison$/);
  await expect.poll(async () => Math.abs((await checkpoint(page)).y - anchorY)).toBeLessThanOrEqual(2);
  await stableAt(page, (await checkpoint(page)).y);
});

test('A live wheel stops on reduce; reduced wheel then remains browser-native', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(() => {
    const query = matchMedia('(prefers-reduced-motion: reduce)');
    const events: unknown[] = [];
    const record = (source: string, detail?: unknown) => {
      const root = document.documentElement;
      events.push({ at: performance.now(), source, detail, raw: query.matches,
        motion: root?.getAttribute('data-motion'), wheel: root?.getAttribute('data-phase-wheel'),
        lenis: root?.classList.contains('lenis-smooth') });
    };
    // Retain the actual MQL. No polling, turning preference, or timing hook.
    Reflect.set(window, '__liveReducedWheel', { query, events });
    query.addEventListener('change', event => record('matchMedia:change', event.matches), { passive: true });
    const listen = () => {
      const root = document.documentElement;
      if (!root) return false;
      new MutationObserver(records => {
        for (const change of records) record('attribute', { name: change.attributeName, old: change.oldValue });
      }).observe(root, {
        attributes: true, attributeOldValue: true, attributeFilter: ['data-motion', 'data-phase-wheel', 'class'],
      });
      record('attached');
      return true;
    };
    if (!listen()) {
      const bootstrap = new MutationObserver(() => { if (listen()) bootstrap.disconnect(); });
      bootstrap.observe(document, { childList: true });
    }
  });
  await visit(page, 'vi', 'android');
  await observeWheel(page);
  await centeredPointer(page);
  await page.mouse.wheel(0, 700);
  await expect.poll(async () => (await checkpoint(page)).wheel).toBe('active');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  try {
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce');
  } catch (error) {
    const evidence = await page.evaluate(() => {
      const probe = Reflect.get(window, '__liveReducedWheel') as { query: MediaQueryList; events: unknown[] };
      const root = document.documentElement;
      return { live: matchMedia('(prefers-reduced-motion: reduce)').matches, retained: probe.query.matches,
        y: scrollY, motion: root.getAttribute('data-motion'), wheel: root.getAttribute('data-phase-wheel'),
        lenis: root.classList.contains('lenis-smooth'), events: probe.events };
    }).catch(error => ({ diagnosticError: String(error) }));
    await info.attach('live-reduced-wheel', {
      body: JSON.stringify(evidence, null, 2), contentType: 'application/json',
    }).catch(() => { /* Preserve the original assertion failure. */ });
    throw error;
  }
  await expect.poll(async () => (await checkpoint(page)).wheel).not.toBe('active');
  await frames(page);
  const stopped = (await checkpoint(page)).y;
  expect(stopped).toBeLessThan(700);
  await stableAt(page, stopped);
  const [reducedSamples] = await Promise.all([timeline(page, 30), page.mouse.wheel(0, 400)]);
  const wheel = await page.evaluate(() => Reflect.get(window, '__cinematicWheel') as Array<{
    trusted: boolean; prevented: boolean; delta: number;
  }>);
  expect(wheel.at(-1)).toEqual({ trusted: true, prevented: false, delta: 400 });
  expect(reducedSamples.some(s => s.active)).toBe(false);
  expect((await checkpoint(page)).y).toBeGreaterThan(stopped + 250);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'normal');
  await stableAt(page, (await checkpoint(page)).y);
});

test.describe('Native touch without a wheel owner', () => {
  test.use({ hasTouch: true, isMobile: true });

  test('a trusted touch drag moves the document without starting wheel interpolation', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await visit(page, 'vi', 'windows');
    await page.evaluate(() => {
      const data: Array<{ trusted: boolean; prevented: boolean; wheel: boolean }> = [];
      Reflect.set(window, '__cinematicTouches', data);
      window.addEventListener('touchmove', event => requestAnimationFrame(() => data.push({
        trusted: event.isTrusted, prevented: event.defaultPrevented,
        wheel: document.documentElement.dataset.phaseWheel === 'active',
      })), { passive: true, capture: true });
    });
    const cdp = await page.context().newCDPSession(page);
    const sample = timeline(page, 32);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 195, y: 690 }] });
    for (const y of [650, 610, 570, 530, 490, 450, 410, 370]) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 195, y }] });
      await frames(page, 1);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
    const moves = await page.evaluate(() => Reflect.get(window, '__cinematicTouches') as Array<{
      trusted: boolean; prevented: boolean; wheel: boolean;
    }>);
    expect(moves.length).toBeGreaterThanOrEqual(3);
    expect(moves.every(e => e.trusted && !e.prevented && !e.wheel)).toBe(true);
    expect((await sample).some(s => s.active)).toBe(false);
    await expect.poll(async () => (await checkpoint(page)).y).toBeGreaterThan(120);
  });
});

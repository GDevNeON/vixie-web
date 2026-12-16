import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { vi } from '../src/i18n/phase';

const review = process.env.VIXIE_REVIEW === '1' && process.env.VIXIE_PUBLIC !== '1' &&
  process.env.VERCEL !== '1' && !Object.hasOwn(process.env, 'VERCEL_URL');
const mode = review ? '[review]' : '[safe]';
const platforms = ['android', 'windows'] as const;
type OS = typeof platforms[number];
type Locale = 'en' | 'vi';
const home = (lang: Locale) => '/' + lang + '/?platform=android';
const transfer = (lang: Locale, os: OS, route = 'download') => '/' + lang + '/' + route + '/?platform=' + os;
const action = '#wallpaper_intro a[data-download]';
const hero = '#wallpaper_intro .opening';
const before = '#companion_response .contact_before';
const panel = '#companion_response .playback';
const hd = /^\/_astro\/(android|windows)_contact_after\.[\w-]{8}\.webp$/;
const bytes = { android: 1145760, windows: 1414116 };
const supplemental: Record<string, [number, number][]> = {
  'chromium-phone': [[320, 568], [390, 844]],
  'chromium-tablet': [[820, 1180]],
  'chromium-desktop': [[1024, 768]],
};

type Task = { os: string; commit: number; secondFrame: number | null; stateMatches: boolean };
type Entry = { name: string; start: number; duration: number; interactionId: number | null };
type Lab = {
  paints: { tag: string; start: number; size: number }[];
  shifts: { start: number; value: number; hadInput: boolean }[];
  firstInput: Entry[];
  events: Entry[];
  tasks: Task[];
};

declare global {
  interface Window { __phaseLab: Lab }
}

function observe() {
  const data: Lab = { paints: [], shifts: [], firstInput: [], events: [], tasks: [] };
  window.__phaseLab = data;
  new PerformanceObserver(list => {
    for (const e of list.getEntries()) {
      const p = e as PerformanceEntry & { element?: Element; size: number };
      data.paints.push({ tag: p.element?.tagName ?? 'detached', start: e.startTime, size: p.size });
    }
  }).observe({ type: 'largest-contentful-paint', buffered: true });
  new PerformanceObserver(list => {
    for (const e of list.getEntries()) {
      const s = e as PerformanceEntry & { value: number; hadRecentInput: boolean };
      data.shifts.push({ start: e.startTime, value: s.value, hadInput: s.hadRecentInput });
    }
  }).observe({ type: 'layout-shift', buffered: true });
  for (const type of ['first-input', 'event']) {
    new PerformanceObserver(list => {
      for (const e of list.getEntries()) {
        const i = e as PerformanceEventTiming & { interactionId?: number };
        (type === 'event' ? data.events : data.firstInput).push({
          name: e.name, start: e.startTime, duration: e.duration, interactionId: i.interactionId ?? null,
        });
      }
    }).observe(type === 'event' ? { type, buffered: true, durationThreshold: 16 } as PerformanceObserverInit :
      { type, buffered: true });
  }

  let pressed: number | undefined;
  document.addEventListener('pointerdown', e => {
    if (e.isTrusted && e.target instanceof Element && e.target.closest('.platforms')) {
      pressed = e.timeStamp;
    }
  }, true);
  document.addEventListener('platformchange', () => {
    if (pressed === undefined) return;
    const start = pressed;
    pressed = undefined;
    const os = document.documentElement.dataset.os ?? '';
    const checked = Array.from(document.querySelectorAll<HTMLInputElement>('.platforms input:checked'));
    const entry: Task = {
      os, commit: performance.now() - start, secondFrame: null,
      stateMatches: checked.length === 2 && checked.every(input => input.value === os) &&
        new URL(location.href).searchParams.get('platform') === os &&
        document.querySelector<HTMLAnchorElement>('#wallpaper_intro a[data-download]')?.href.endsWith('?platform=' + os) === true,
    };
    data.tasks.push(entry);
    requestAnimationFrame(() => requestAnimationFrame(() => { entry.secondFrame = performance.now() - start; }));
  });
}

function cls(shifts: Lab['shifts']) {
  let start = -Infinity, previous = -Infinity, session = 0, peak = 0;
  for (const shift of shifts) {
    if (shift.hadInput) continue;
    if (shift.start - previous >= 1000 || shift.start - start >= 5000) {
      session = 0;
      start = shift.start;
    }
    session += shift.value;
    previous = shift.start;
    peak = Math.max(peak, session);
  }
  return peak;
}

function distribution(values: number[]) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return { count: values.length, median: sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2,
    worst: sorted[sorted.length - 1] };
}

type RequestRow = {
  path: string; stage: string; type: string; status?: number;
  cache?: 'memory-or-http' | 'disk' | 'prefetch' | 'service-worker'; wireBytes?: number; failed?: boolean;
};

async function track(page: Page, baseURL: string | undefined) {
  expect(baseURL).toMatch(/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}\/?$/);
  const origin = new URL(baseURL!).origin;
  const session = await page.context().newCDPSession(page);
  const rows: RequestRow[] = [];
  const failures: string[] = [];
  const requests = new Map<string, RequestRow>();
  let stage = 'entry';
  page.on('pageerror', error => failures.push(error.name + ': ' + error.message));
  page.on('download', () => failures.push('Unexpected browser download'));
  session.on('Network.requestWillBeSent', event => {
    const url = new URL(event.request.url);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
    if (url.origin !== origin) failures.push('Nonlocal network request: ' + url.origin);
    const previous = requests.get(event.requestId);
    if (previous && event.redirectResponse) previous.status = event.redirectResponse.status;
    const row: RequestRow = { path: url.pathname, stage, type: event.type ?? 'Other' };
    rows.push(row);
    requests.set(event.requestId, row);
  });
  const mark = (id: string, value: Partial<RequestRow>) => {
    const row = requests.get(id);
    if (row) Object.assign(row, value);
  };
  session.on('Network.requestServedFromCache', e => mark(e.requestId, { cache: 'memory-or-http' }));
  session.on('Network.responseReceived', e => mark(e.requestId, { status: e.response.status, type: e.type,
    ...(e.response.fromDiskCache ? { cache: 'disk' } : e.response.fromPrefetchCache ? { cache: 'prefetch' } :
      e.response.fromServiceWorker ? { cache: 'service-worker' } : {}),
  }));
  session.on('Network.loadingFinished', e => {
    mark(e.requestId, { wireBytes: e.encodedDataLength });
    requests.delete(e.requestId);
  });
  session.on('Network.loadingFailed', e => {
    mark(e.requestId, { failed: true });
    requests.delete(e.requestId);
  });
  await session.send('Network.enable');
  await session.send('Network.setCacheDisabled', { cacheDisabled: false });
  return { session, rows, failures, stage: (next: string) => { stage = next; } };
}

type Ledger = Awaited<ReturnType<typeof track>>;
type Consent = { stage: string; path: string };
async function catalog(page: Page) {
  const light = await page.locator('[data-scene] img.wallpaper').evaluateAll(images => images.flatMap(img =>
    [img.getAttribute('data-android'), img.getAttribute('data-windows')].filter((value): value is string => !!value)));
  expect(light.some(path => hd.test(path))).toBe(false);
  if (!review) expect(light).toEqual([]);
  const poster = page.locator(before + ' img.wallpaper');
  const source = page.locator('.contact_after img.wallpaper');
  const full = { android: await source.getAttribute('data-full-android'), windows: await source.getAttribute('data-full-windows') };
  for (const os of platforms) {
    if (!review) expect(full[os]).toBeNull();
    if (full[os]) {
      expect(hd.exec(full[os]!)?.[1]).toBe(os);
      await expect(source).toHaveAttribute('data-size-' + os, String(bytes[os]));
    }
  }
  const eligible = {
    android: (await poster.getAttribute('data-android')) ? full.android : null,
    windows: (await poster.getAttribute('data-windows')) ? full.windows : null,
  };
  return { light, eligible };
}

function expectOnly(net: Ledger, light: string[], allowed: Consent[] = []) {
  expect(net.failures).toEqual([]);
  const optional = net.rows.filter(({ path, type }) =>
    !light.includes(path) && path !== '/release-news.json' &&
    (['Fetch', 'XHR', 'Media'].includes(type) ||
      /\.(?:webp|jpe?g|avif|png|gif|moc3|model3\.json|motion3\.json|glb|gltf|wasm|mp[34]|webm|wav)$/i.test(path)));
  expect(optional.map(({ stage, path }) => ({ stage, path })), 'Unexpected optional transfer or duplicate attempt').toEqual(allowed);
}

async function selected(page: Page, lang: Locale, os: OS) {
  await expect(page.locator('html')).toHaveAttribute('lang', lang);
  await expect(page.locator('html')).toHaveAttribute('data-os', os);
  await expect(page.locator('input[name=intro]:checked')).toHaveValue(os);
  await expect(page.locator(action)).toHaveAttribute('href', transfer(lang, os));
  const still = page.locator(hero + ' img.wallpaper');
  const src = await still.getAttribute('data-' + os);
  if (src) {
    await expect(page.locator(hero)).toHaveAttribute('data-ready', os);
    await expect(still).toHaveAttribute('src', src);
    await expect(still).toHaveJSProperty('naturalWidth', os === 'android' ? 960 : 1296);
  } else {
    await expect(page.locator(hero + ' .image-fallback [data-description]')).toBeVisible();
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
}

function snapshot(page: Page) {
  return page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming;
    const resources = (performance.getEntriesByType('resource') as PerformanceResourceTiming[])
      .filter(resource => resource.name.startsWith(location.origin + '/'));
    const rows = [nav, ...resources].map(
      ({ name, initiatorType, transferSize, encodedBodySize, decodedBodySize, duration }) =>
        ({ path: new URL(name).pathname, initiatorType, transferSize, encodedBodySize, decodedBodySize, duration }));
    return { ...window.__phaseLab, resources: rows, ttfb: nav.responseStart, dom: nav.domContentLoadedEventEnd,
      load: nav.loadEventEnd, observedThrough: performance.now() };
  });
}

async function choice(page: Page, os: OS, n: number, group = 'intro') {
  await page.locator('input[name=' + group + '][value=' + os + ']').check();
  await page.waitForFunction(i => window.__phaseLab.tasks[i]?.secondFrame != null, n);
}

async function trace(page: Page, baseURL: string | undefined, lang: Locale, label: 'cold' | 'warm-repeat') {
  const net = await track(page, baseURL);
  try {
    expect((await page.goto(home(lang)))?.status()).toBe(200);
    await expect(page.locator('html')).toHaveAttribute('data-shell-ready', '');
    await selected(page, lang, 'android');
    const { light } = await catalog(page);
    await page.evaluate(async () => { await document.fonts.ready; });
    await page.waitForFunction(() => window.__phaseLab.paints.length > 0 && performance.now() >= 1000);
    const entry = await snapshot(page);
    const doc = net.rows.find(row => row.type === 'Document');
    expect(doc).toBeDefined();
    expect(entry.load).toBeGreaterThan(0);
    if (label === 'cold') {
      expect(doc?.cache).toBeUndefined();
      expect(entry.resources[0].transferSize).toBeGreaterThan(0);
    }
    expect(entry.resources[0].encodedBodySize).toBeGreaterThan(0);
    expectOnly(net, light);
    for (const [i, os] of (['windows', 'android'] as const).entries()) {
      net.stage('choose-' + os);
      await choice(page, os, i);
      await selected(page, lang, os);
    }
    await page.waitForFunction(() => window.__phaseLab.firstInput.length > 0);
    const end = await snapshot(page);
    const finalPaint = end.paints.at(-1)!;
    expect(finalPaint.start).toBeGreaterThan(0);
    expect(finalPaint.size).toBeGreaterThan(0);
    expect(end.tasks.map(t => t.os)).toEqual(['windows', 'android']);
    expect(end.tasks.every(t => t.stateMatches && t.commit >= 0 && t.secondFrame! >= t.commit)).toBe(true);
    expectOnly(net, light);
    const sum = (key: 'encodedBodySize' | 'decodedBodySize' | 'transferSize') =>
      entry.resources.reduce((total, item) => total + item[key], 0);
    return { label, metrics: {
      ttfb: entry.ttfb, dom: entry.dom, load: entry.load, lcpCandidate: finalPaint.start,
      clsBeforeTask: cls(entry.shifts), clsThroughTasks: cls(end.shifts),
      firstInput: end.firstInput[0].duration,
      maxEvent: end.events.length ? Math.max(...end.events.map(e => e.duration)) : null,
      maxCommit: Math.max(...end.tasks.map(t => t.commit)),
      maxSecondFrame: Math.max(...end.tasks.map(t => t.secondFrame!)),
      requestCount: net.rows.filter(row => row.stage === 'entry').length,
      cachedCount: net.rows.filter(row => row.stage === 'entry' && row.cache).length,
      encodedBodyBytes: sum('encodedBodySize'), decodedBodyBytes: sum('decodedBodySize'), transferBytes: sum('transferSize'),
    }, entry, end, network: net.rows };
  } finally { await net.session.detach(); }
}

async function evidence(info: TestInfo, name: string, data: unknown) {
  await info.attach(name, { contentType: 'application/json', body: JSON.stringify(data) });
}

test.setTimeout(120_000);
for (const lang of ['en', 'vi'] as const) {
  test(mode + ' QA-06 ' + lang + ' / three matched cold and warm Home lab traces', async ({ browser, baseURL, viewport }, info) => {
    const runs: Awaited<ReturnType<typeof trace>>[] = [];
    for (let i = 0; i < 3; i++) {
      // HTTP cache is isolated by context. Do not clear it globally or use
      // Playwright routing (which would disable the cache) in these samples.
      const context = await browser.newContext({
        viewport, baseURL, locale: lang, colorScheme: 'light', reducedMotion: 'no-preference', serviceWorkers: 'block',
      });
      try {
        await context.addInitScript(observe);
        const fresh = await context.newPage();
        runs.push(await trace(fresh, baseURL, lang, 'cold'));
        const warm = await context.newPage();
        await fresh.close();
        runs.push(await trace(warm, baseURL, lang, 'warm-repeat'));
      } finally { await context.close(); }
    }
    const keys = Object.keys(runs[0].metrics) as (keyof typeof runs[number]['metrics'])[];
    const summary = ['cold', 'warm-repeat'].map(label => {
      const group = runs.filter(run => run.label === label);
      expect(group).toHaveLength(3);
      return { label, ...Object.fromEntries(keys.map(key => [key, distribution(group.flatMap(run => run.metrics[key] ?? []))])) };
    });
    await evidence(info, 'home-lab-' + lang, {
      mode, locale: lang, viewport, profile: info.project.name, browser: browser.version(),
      network: 'loopback, unthrottled; service workers blocked; HTTP cache enabled',
      limits: 'Chromium viewport lab only. Warm is a same-context visit, not assumed cache hit. Entry sizes are Resource Timing, CDP counts and encoded wire lengths are separate. Event Timing threshold 16ms; null means no event reported. Second animation frame is a feedback proxy, not actual presentation. No field p75, field INP, device, or historical comparison.',
      summary, runs,
    });
  });
}

test(mode + ' QA-06 A09 A14 / 20 real OS switches release optional preview resources', async ({ page, baseURL }, info) => {
  const net = await track(page, baseURL);
  await page.addInitScript(observe);
  expect((await page.goto(home('en')))?.status()).toBe(200);
  await expect(page.locator('html')).toHaveAttribute('data-shell-ready', '');
  const { light, eligible } = await catalog(page);
  const allowed: Consent[] = [];
  const probe = await page.evaluateHandle(() => {
    const live = new Set<string>();
    const frames = new Set<number>();
    let created = 0;
    let scheduled = 0;
    let capturing = false;
    const create = URL.createObjectURL.bind(URL), revoke = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = blob => {
      const url = create(blob);
      if (blob instanceof Blob && blob.type === 'image/webp') {
        live.add(url);
        created++;
      }
      return url;
    };
    URL.revokeObjectURL = url => { live.delete(url); revoke(url); };
    const raf = window.requestAnimationFrame.bind(window);
    const cancel = window.cancelAnimationFrame.bind(window);
    const animate = Element.prototype.animate;
    // Track requests from the preview effect's turn and its own callbacks;
    // a production minifier may remove the sampler's source-level name.
    Element.prototype.animate = function (...args) {
      const animation = animate.apply(this, args);
      if (this.classList.contains('reaction')) {
        capturing = true;
        queueMicrotask(() => { capturing = false; });
      }
      return animation;
    };
    window.requestAnimationFrame = callback => {
      if (!capturing) return raf(callback);
      scheduled++;
      const id = raf(time => {
        frames.delete(id);
        capturing = true;
        try { callback(time); } finally { capturing = false; }
      });
      frames.add(id);
      return id;
    };
    window.cancelAnimationFrame = id => { frames.delete(id); cancel(id); };
    return () => ({ live: live.size, created, scheduled, frames: frames.size,
      layers: document.querySelectorAll('.outgoing,.match-seam,.reaction,[data-preview-detail]').length,
      activeEffects: document.getAnimations().filter(effect => /^vixie:(response|match-cut|match-seam)$/.test(effect.id)).length,
    });
  });
  try {
    const objects = await Promise.all(['window', 'document', 'document.querySelector(".playback")'].map(async expression => {
      const { result } = await net.session.send('Runtime.evaluate', { expression, objectGroup: 'phase-lifecycle' });
      expect(result.objectId).toBeDefined();
      return result.objectId!;
    }));
    const listeners = () => Promise.all(objects.map(async objectId =>
      (await net.session.send('DOMDebugger.getEventListeners', { objectId, depth: 0 })).listeners
        .filter(row => ['visibilitychange', 'pagehide', 'pageshow', 'platformchange', 'click'].includes(row.type))
        .map(row => [row.type, row.useCapture, row.scriptId, row.lineNumber, row.columnNumber].join(':')).sort()));
    const initial = await listeners();
    const cleanup = () => probe.evaluate(read => read());
    const control = page.locator(panel + ' [data-play]');
    let os: OS = 'android';
    for (let i = 0; i < 20; i++) {
      const next: OS = os === 'android' ? 'windows' : 'android';
      const path = eligible[os];
      // Exercise both registered frames near the start and end. The other
      // cycles must switch using light media only.
      if (path && (i < 2 || i >= 18)) {
        net.stage('pre-consent-' + i);
        const poster = page.locator(before);
        await poster.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
        await expect(poster).toHaveAttribute('data-ready', os);
        await expect(page.locator(panel)).toHaveAttribute('data-state', 'idle');
        await control.focus();
        await control.hover();
        expectOnly(net, light, allowed);
        const stage = 'load-' + i;
        net.stage(stage);
        allowed.push({ stage, path });
        await control.press('Enter');
        await expect(page.locator(panel)).toHaveAttribute('data-state', 'ready');
        expectOnly(net, light, allowed);
        expect(await cleanup()).toMatchObject({ created: allowed.length, live: 1 });
        net.stage('play-' + i);
        const priorFrames = (await cleanup()).scheduled;
        await control.press('Enter');
        await expect(page.locator(before + ' .reaction')).toBeVisible();
        expect((await cleanup()).scheduled).toBeGreaterThan(priorFrames);
        expectOnly(net, light, allowed);
        if (i >= 18) {
          net.stage('stop-' + i);
          await control.press('Enter');
          await expect(page.locator(panel)).toHaveAttribute('data-state', 'stopped');
          expect(await cleanup()).toMatchObject({ live: 0, frames: 0 });
        }
      }
      net.stage('switch-' + i);
      await choice(page, next, i, 'compare');
      await selected(page, 'en', next);
      await expect.poll(cleanup).toMatchObject({ created: allowed.length, live: 0, frames: 0, layers: 0, activeEffects: 0 });
      expectOnly(net, light, allowed);
      os = next;
    }
    expect(await listeners()).toEqual(initial);
    const lab = await snapshot(page);
    expect(lab.tasks).toHaveLength(20);
    expect(lab.tasks.every(task => task.stateMatches && task.commit >= 0 && task.secondFrame! >= task.commit)).toBe(true);
    for (const os of platforms) {
      if (!eligible[os]) continue;
      const loads = lab.resources.filter(row => row.path === eligible[os] && row.initiatorType === 'fetch');
      expect(loads).toHaveLength(2);
      expect(loads.map(load => load.decodedBodySize)).toEqual([bytes[os], bytes[os]]);
    }
    for (const [width, height] of supplemental[info.project.name] ?? []) {
      net.stage('resize-' + width);
      await page.setViewportSize({ width, height });
      await selected(page, 'en', os);
      const cta = page.locator(action);
      await cta.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
      await expect(cta).toBeInViewport({ ratio: 1 });
      const bounds = await cta.boundingBox();
      expect(bounds?.width).toBeGreaterThanOrEqual(48);
      expect(bounds?.height).toBeGreaterThanOrEqual(48);
    }
    const cleanupAfterResize = await cleanup();
    await expect.poll(cleanup, { message: 'Preview resources retire after resizing' }).toMatchObject({
      created: allowed.length, live: 0, frames: 0, layers: 0, activeEffects: 0,
    });
    expectOnly(net, light, allowed);
    await evidence(info, 'preview-and-reswitch', { mode, optionalLoads: allowed.length,
      lab, listenersBefore: initial, cleanupAfterResize, cleanup: await cleanup(), requests: net.rows,
      commitMs: distribution(lab.tasks.map(task => task.commit)),
      secondFrameMs: distribution(lab.tasks.map(task => task.secondFrame!)),
    });
  } finally {
    await probe.dispose();
    await net.session.send('Runtime.releaseObjectGroup', { objectGroup: 'phase-lifecycle' });
    await net.session.detach();
  }
});

test.describe('No WebGL', () => {
  test(mode + ' QA-05 M.error / optional error only follows an explicit action before and after Back',
    async ({ playwright, baseURL, viewport }, info) => {
      // Keep this Chromium launch separate from the timing and cleanup fixtures.
      const browser = await playwright.chromium.launch({ args: ['--disable-webgl'] });
      try {
        const context = await browser.newContext({ baseURL, viewport });
        const page = await context.newPage();
        const net = await track(page, baseURL);
        const allowed: Consent[] = [];
        let intercepted = 0;
        await page.route(url => hd.test(url.pathname), route => {
          intercepted++;
          return route.fulfill({ status: 503, body: '', headers: { 'cache-control': 'no-store' } });
        });
        const start = home('vi') + '#companion_response';
        expect((await page.goto(start))?.status()).toBe(200);
        const { light, eligible } = await catalog(page);
        const control = page.locator(panel + ' [data-play]');
        for (const attempt of [1, 2]) {
          await expect(page.locator('html')).toHaveAttribute('data-shell-ready', '');
          await selected(page, 'vi', 'android');
          expect(await page.evaluate(() => ['webgl', 'webgl2'].every(id =>
            document.createElement('canvas').getContext(id) === null))).toBe(true);
          expectOnly(net, light, allowed);
          expect(intercepted).toBe(allowed.length);
          if (eligible.android) {
            await expect(page.locator(panel)).toHaveAttribute('data-state', 'idle');
            await control.focus();
            const stage = 'consent-' + attempt;
            net.stage(stage);
            allowed.push({ stage, path: eligible.android });
            await control.press('Enter');
            await expect(page.locator(panel)).toHaveAttribute('data-state', 'retryable');
            const reason = vi['phase.previewUnavailable'].replace('{item}', vi['phase.itemAndroid']);
            await expect(page.locator(panel + ' [data-message]')).toHaveText(reason);
            await expect(control).toHaveAccessibleName(vi['phase.retryItem'].replace('{item}', vi['phase.itemAndroid']));
            await expect(control).toBeEnabled();
            await expect(page.locator(before + ' .reaction')).toHaveCount(0);
            expect(intercepted).toBe(attempt);
          } else {
            await expect(control).not.toBeVisible();
            if (!review) await expect(page.locator(before + ' .image-fallback [data-description]')).toBeVisible();
          }
          expectOnly(net, light, allowed);
          const destination = transfer('vi', 'android', attempt === 1 ? 'download' : 'docs');
          const exit = attempt === 1 ? page.locator(action) : page.locator('footer a[href="' + destination + '"]').first();
          net.stage(attempt === 1 ? 'download' : 'help');
          await expect(exit).toHaveAttribute('href', destination);
          await exit.press('Enter');
          await expect(page).toHaveURL(destination);
          await expect(page.locator('main h1')).toBeVisible();
          if (attempt === 1) {
            net.stage('history');
            await page.goBack();
            await expect(page).toHaveURL(start);
          }
        }
        expectOnly(net, light, allowed);
        await evidence(info, 'no-webgl-history', { mode, intercepted, requests: net.rows,
          note: 'Chromium with WebGL disabled. Real Back; not a claim of BFCache or device parity.',
        });
      } finally {
        await browser.close();
      }
    });
});

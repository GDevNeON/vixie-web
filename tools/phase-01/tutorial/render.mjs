/**
 * Private, silent proof. From the web root, on Node 24:
 * node tools/phase-01/tutorial/render.mjs --frames 0-464 --out test-results/phase-01/tutorial/frames
 * Optional: --platform android|windows --lang vi|en --aspect portrait|landscape
 * Only endpoints, cuts, actions and their neighbors are saved. No encoder or production route.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { lstat, mkdir, mkdtemp, realpath, writeFile } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';
import { endFrame, fps, pilotCopy, pilotShots, validatePilot } from './shots.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const frameRoot = resolve(root, 'test-results/phase-01/tutorial/frames');
const platforms = ['android', 'windows'];
const locales = ['vi', 'en'];
const dimensions = { portrait: [1080, 1920], landscape: [1920, 1080] };
const paths = new Set(['/study.css', '/widgets.mjs', '/shots.mjs', '/timeline.mjs', '/gsap.js']);
for (const face of ['sans', 'mono']) {
  for (const lang of ['latin', 'vietnamese']) {
    for (const weight of face === 'sans' ? [400, 600] : [600]) {
      paths.add('/fonts/ibm-plex-' + [face, lang, weight, 'normal'].join('-') + '.woff2');
    }
  }
}

function options(args) {
  const { values, tokens } = parseArgs({
    args, tokens: true,
    options: Object.fromEntries(['frames', 'out', 'platform', 'lang', 'aspect'].map(key => [key, { type: 'string' }])),
  });
  assert.equal(tokens.length, Object.keys(values).length, 'Do not repeat options');
  const match = /^(0|[1-9]\d{0,2})-(0|[1-9]\d{0,2})$/.exec(values.frames ?? '');
  assert(match, 'Use --frames START-END, inclusive, within 0-464');
  const [first, last] = match.slice(1).map(Number);
  assert(first <= last && last < endFrame && endFrame === 465 && fps === 30, 'Outside the approved pilot prefix');
  const { platform, lang, aspect, out } = values;
  assert(platform === undefined || platforms.includes(platform), 'Invalid --platform');
  assert(lang === undefined || locales.includes(lang), 'Invalid --lang');
  assert(aspect === undefined || Object.hasOwn(dimensions, aspect), 'Invalid --aspect');
  assert(out && !out.split(/[\\/]/).includes('..'), 'Specify a private --out directory');
  const destination = resolve(out);
  const local = relative(frameRoot, destination);
  if (local) {
    for (const part of local.split(sep)) {
      assert(/^[a-zA-Z0-9_-]{1,64}$/.test(part) && !/^(?:con|prn|aux|nul|com\d|lpt\d)$/i.test(part),
        'Use --out test-results/phase-01/tutorial/frames or a named child directory');
    }
  }
  return { first, last, destination, platform, lang, aspect };
}

// Validate every existing ancestor before creating its child. Never overwrite a previous run.
async function privateDirectory(destination) {
  let parent = resolve(root);
  const physicalRoot = await realpath(parent);
  for (const part of relative(root, destination).split(sep)) {
    parent = join(parent, part);
    try {
      await mkdir(parent);
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
    const stat = await lstat(parent);
    assert(stat.isDirectory() && !stat.isSymbolicLink(), 'Refusing a linked output directory');
    assert.equal(await realpath(parent), join(physicalRoot, relative(root, parent)), 'Output escaped private directory');
  }
  return mkdtemp(join(parent, 'proof-'));
}

function samples(sheet, first, last) {
  const frames = new Set([first, last]);
  for (const { startFrame, endFrame: end, actionFrame } of sheet) {
    frames.add(startFrame);
    frames.add(end - 1);
    if (actionFrame !== null) {
      frames.add(actionFrame);
      frames.add(actionFrame + 1);
    }
  }
  return [...frames].filter(frame => frame >= first && frame <= last).sort((a, b) => a - b);
}

function allowed(method, address, entry) {
  if (method !== 'GET') return false;
  if (address === entry.href) return true;
  const url = new URL(address);
  return paths.has(url.pathname) && address === entry.origin + url.pathname;
}

function selfTest() {
  const ok = ['--frames', '0-464', '--out', frameRoot];
  assert.equal(options(ok).last, 464);
  for (const range of ['465-465', '464-465', '1-0', '-1-4', '0.5-30', '0-464\n', '0', '1-2-3']) {
    assert.throws(() => options(['--frames', range, ...ok.slice(2)]));
  }
  for (const out of [root, frameRoot + '-public', frameRoot + '/../other', frameRoot + '/CON', frameRoot + '/f:ads']) {
    assert.throws(() => options([...ok.slice(0, 3), out]));
  }
  for (const pair of [['--platform', 'other'], ['--lang', 'fr'], ['--aspect', 'constructor'], ['--out', frameRoot]]) {
    assert.throws(() => options([...ok, ...pair]));
  }
  const entry = new URL('http://127.0.0.1:44444/?player&render=1');
  assert(allowed('GET', entry.href, entry));
  assert(allowed('GET', entry.origin + '/timeline.mjs', entry));
  assert(!allowed('POST', entry.href, entry));
  for (const url of ['https://example.invalid/gsap.js', 'http://127.0.0.1:44445/gsap.js',
    entry.origin + '/.env', entry.origin + '/shots.mjs?query', entry.href + '&other=1']) {
    assert(!allowed('GET', url, entry));
  }
  for (const platform of platforms) for (const lang of locales) {
    const sheet = validatePilot(pilotShots(platform, lang));
    assert.deepEqual(samples(sheet, 0, 464), [0, 74, 75, 203, 204, 209, 210, 344, 345, 407, 408, 413, 414, 464]);
    assert.deepEqual(samples(sheet, 97, 99), [97, 99]);
    assert.deepEqual(samples(sheet, 464, 464), [464]);
    const bad = structuredClone(sheet);
    bad[1].startFrame--;
    assert.throws(() => validatePilot(bad));
  }
  console.log('PASS private destination, offline request policy, frame limits and four shot sheets.');
}

async function renderVariant(browser, origin, run, options, platform, lang) {
  const aspect = options.aspect ?? (platform === 'android' ? 'portrait' : 'landscape');
  const [width, height] = dimensions[aspect];
  const variant = [platform, lang, aspect].join('-');
  const entry = new URL('/?player&platform=' + platform + '&lang=' + lang + '&aspect=' + aspect + '&render=1', origin);
  const sheet = validatePilot(pilotShots(platform, lang));
  const frames = samples(sheet, options.first, options.last);
  const directory = join(run, variant);
  await mkdir(directory);
  const context = await browser.newContext({
    viewport: { width, height }, deviceScaleFactor: 1, locale: lang,
    serviceWorkers: 'block', acceptDownloads: false, colorScheme: 'light',
  });
  const errors = [];
  try {
    await context.route('**/*', route => {
      const request = route.request();
      if (allowed(request.method(), request.url(), entry)) return route.continue();
      errors.push('Unexpected request blocked');
      return route.abort('blockedbyclient');
    });
    await context.routeWebSocket('**/*', ws => {
      errors.push('Unexpected socket blocked');
      return ws.close();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    page.on('pageerror', error => errors.push(error.message));
    page.on('requestfailed', () => errors.push('Local input failed'));
    page.on('response', response => {
      if (!response.ok()) errors.push('HTTP ' + response.status());
    });
    const capture = page.locator('#capture');
    async function reset() {
      await page.goto(entry.href, { waitUntil: 'load' });
      assert.equal(page.url(), entry.href);
      await page.waitForFunction(() => window.tutorial && typeof window.tutorial.seek === 'function');
      const active = await page.evaluate(async () => {
        await window.tutorial.ready;
        await document.fonts.ready;
        return window.tutorial.sheet;
      });
      assert.deepEqual(active, sheet, 'Browser shot sheet differs from the validated variant');
      assert.deepEqual(errors, []);
    }

    async function snapshot(from, to) {
      const cue = sheet.find(item => item.startFrame <= to && to < item.endFrame);
      const status = await page.evaluate(async ({ from, to }) => {
        const player = window.tutorial;
        for (let frame = from; frame <= to; frame++) await player.seek(frame);
        const box = document.querySelector('#capture');
        await document.fonts.ready;
        await Promise.all([...box.querySelectorAll('img')].map(image => image.decode()));
        const loaded = [...document.fonts].filter(font => font.status === 'loaded');
        return {
          frame: player.frame, tick: box.dataset.frame, scene: box.dataset.scene,
          label: box.querySelector('#pilot-chip')?.innerText,
          active: [...box.querySelectorAll('[data-shot]:not([hidden])')].map(scene => scene.dataset.shot),
          title: box.querySelector('#pilot-cue')?.textContent,
          caption: box.querySelector('#pilot-caption')?.textContent,
          platform: box.dataset.platform, lang: document.documentElement.lang,
          fonts: ['IBM Plex Sans', 'IBM Plex Mono'].every(family => loaded.some(font => font.family.includes(family))),
          media: box.querySelectorAll('video, audio, iframe, object, embed').length,
          text: box.innerText,
        };
      }, { from, to });
      assert.equal(status.frame, to);
      assert.equal(status.tick, String(to));
      assert.equal(status.scene, cue.id);
      assert.deepEqual(status.active, [cue.id], 'Overlapping or absent scenes');
      assert.equal(status.platform, platform);
      assert.equal(status.lang, lang);
      const [instruction, transcript] = pilotCopy[lang][cue.cueKey];
      const caption = cue.id === 'apply' ? pilotCopy[lang].boundary : transcript;
      assert(caption?.trim(), 'Missing pilot caption');
      assert.deepEqual([status.title, status.caption], [instruction, caption]);
      assert(status.label?.includes(pilotCopy[lang].simulation), 'Missing localized simulation label');
      assert(status.fonts, 'Local font not loaded');
      assert.equal(status.media, 0, 'Unexpected media in silent pilot');
      assert(!/\b(?:undefined|null|NaN)\b|[\uFFFD]|[A-Z]:[\\/]|[\w.+-]+@[\w-]+\.[\w-]+/u.test(status.text),
        'Unresolved or private text in frame');
      const png = await capture.screenshot({ type: 'png', scale: 'css', caret: 'hide' });
      assert.equal(png.readUInt32BE(16), width, 'Incorrect output width');
      assert.equal(png.readUInt32BE(20), height, 'Incorrect output height');
      assert.deepEqual(errors, []);
      return { png, hash: createHash('sha256').update(png).digest('hex') };
    }

    // Compare real pixels, not just player state. A fresh document per sample
    // catches dependence on previously visited scenes and partially reset timelines.
    const baseline = new Map();
    for (const frame of frames) {
      await reset();
      const { png, hash } = await snapshot(frame, frame);
      baseline.set(frame, { png, hash });
    }
    await reset();
    let next = 0;
    for (const frame of frames) {
      const { hash } = await snapshot(next, frame);
      assert.equal(hash, baseline.get(frame).hash, variant + ' incremental mismatch at frame ' + frame);
      next = frame + 1;
    }
    for (const frame of [...frames].reverse()) {
      const { hash } = await snapshot(frame, frame);
      assert.equal(hash, baseline.get(frame).hash, variant + ' reverse mismatch at frame ' + frame);
    }
    assert.deepEqual(errors, []);
    for (const [frame, { png }] of baseline) {
      await writeFile(join(directory, String(frame).padStart(5, '0') + '.png'), png, { flag: 'wx' });
    }
    console.log('PASS', variant, frames.length, 'PNG frames; cold, forward and reverse pixel hashes identical.');
  } finally {
    await context.close();
  }
}

async function main(args) {
  if (args.length === 1 && args[0] === '--self-test') return selfTest();
  const parsed = options(args);
  const { startStudy } = await import('./check.mjs');
  const studio = await startStudy();
  let browser;
  try {
    assert(/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/.test(studio.origin), 'Require isolated loopback');
    const run = await privateDirectory(parsed.destination);
    console.log('Private PNG review only:', relative(root, run));
    browser = await chromium.launch();
    for (const platform of parsed.platform ? [parsed.platform] : platforms) {
      for (const lang of parsed.lang ? [parsed.lang] : locales) {
        await renderVariant(browser, studio.origin, run, parsed, platform, lang);
      }
    }
  } finally {
    try { await browser?.close(); } finally { await studio.close(); }
  }
}

await main(process.argv.slice(2));

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, mkdir, realpath, writeFile, rename } from 'node:fs/promises';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { extname, join, relative, isAbsolute } from 'node:path';
import { chromium } from '@playwright/test';
import sharp from 'sharp';
import { icons } from '@iconify-json/fluent-color';
import { vi, en } from '../../../src/i18n/phase.ts';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const output = join(root, 'test-results/phase-01/board');
const types = { '.html': 'text/html', '.mjs': 'text/javascript', '.css': 'text/css',
  '.woff2': 'font/woff2', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml' };
const widths = [390, 1440];
const studies = ['A-wide','A-close','B-wide','B-close'];
const labels = ['wallpaper_intro','companion_response','device_comparison','wallpaper_setup','cost_and_download'];
const revision = execFileSync('git', ['rev-parse','--short','HEAD'], { cwd: root, encoding: 'utf8' }).trim();

async function snapshot() {
  const map = new Map();
  const base = await realpath(root);
  async function local(route, file) {
    const path = await realpath(join(root,file));
    const rel = relative(base,path);
    assert(!isAbsolute(rel) && !rel.startsWith('..'), 'Outside review root: ' + file);
    map.set(route, await readFile(path));
  }
  for (const file of ['index.html','board.css','board.mjs']) await local('/' + file,'tools/phase-01/review/' + file);
  for (const lang of ['latin','vietnamese']) for (const weight of [400,600]) {
    const face = lang + '-' + weight;
    await local('/' + face + '.woff2','node_modules/@fontsource/ibm-plex-sans/files/ibm-plex-sans-' + face + '-normal.woff2');
  }
  await local('/wordmark.svg','src/assets/phase-01/vixie_wordmark.svg');
  const available = {};
  for (const os of ['android','windows']) {
    try {
      await local('/' + os + '.webp','src/assets/phase-01/' + os + '_wallpaper_dozing.webp');
      available[os] = true;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      available[os] = false;
    }
  }
  for (const os of ['android','windows']) for (const kind of ['contact_before','contact_after','quiet_workspace']) {
    const id = os + '-' + kind;
    const raw = '/still-' + id + '.webp';
    try {
      await local(raw,'src/assets/phase-01/' + os + '_' + kind + '.webp');
      // Same review-safe size and WebP quality as the incumbent Scene.
      // Only the in-memory light derivative is ever served; no raw route.
      map.set(raw, await sharp(map.get(raw)).resize({width:840,withoutEnlargement:true}).webp({quality:86}).toBuffer());
      available[id] = true;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      available[id] = false;
    }
  }
  for (const app of ['mail','image','globe','calendar','camera']) {
    const icon = icons.icons[app + '-24'];
    map.set('/' + app + '.svg','<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">' + icon.body + '</svg>');
  }
  const baseline = 'test-results/phase-01/baseline/';
  const input = JSON.parse(await readFile(join(root,baseline,'baseline.json'),'utf8'));
  assert.equal(input.source, '8894129');
  for (const locale of ['vi','en']) for (const w of widths) {
    const id = locale + '-home-' + w;
    const record = input.report.find(row => row.id === id);
    assert.equal(record?.status, 200, 'Missing reference: ' + id);
    assert.deepEqual(record.anchors, labels);
    const file = id + '-opening.png';
    await local('/' + file, baseline + file);
    const png = map.get('/' + file);
    assert.equal(png.readUInt32BE(16), w);
    assert.equal(png.readUInt32BE(20), w === 390 ? 844 : 900);
  }
  const data = { revision, available, en, vi };
  map.set('/fixture.mjs', 'export const {revision,available,en,vi} = ' + JSON.stringify(data) + ';');
  return map;
}

async function listen() {
  const files = await snapshot();
  const server = createServer((req, res) => {
    const deny = status => { res.writeHead(status); res.end(); };
    if (!['GET','HEAD'].includes(req.method)) return deny(405);
    if (req.headers.host !== '127.0.0.1:' + server.address().port) return deny(403);
    const raw = req.url;
    const cell = /^\/\?cell=(A-wide|A-close|B-wide|B-close|sketch|history)&width=(390|1440)$/.test(raw);
    const status = /^\/status\?cell=(A-wide|A-close|B-wide|B-close)&width=(390|1440)&locale=(vi|en)&os=(android|windows)&theme=(light|dark)$/.test(raw);
    const path = raw === '/' || cell || status ? '/index.html' : raw;
    if (!files.has(path)) return deny(404);
    res.writeHead(200, {
      'Content-Type': types[extname(path)], 'Cache-Control': 'no-store',
      'Cross-Origin-Resource-Policy': 'same-origin', 'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'SAMEORIGIN',
      'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; frame-src 'self'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'",
    });
    res.end(req.method === 'HEAD' ? undefined : files.get(path));
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  return { origin: 'http://127.0.0.1:' + server.address().port,
    async close() { const done = once(server,'close'); server.close(); server.closeAllConnections(); await done; } };
}

async function inspect(page, origin, dir) {
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  await page.route('**/*', async route => {
    if (new URL(route.request().url()).origin === origin) return route.continue();
    errors.push('Nonlocal request'); return route.abort();
  });
  await page.goto(origin);
  const controls = key => page.locator('#controls [name=' + key + ']');
  await controls('study').selectOption('all');
  await controls('width').selectOption('both');
  const rows = page.locator('article[data-group="G02"]');
  assert.equal(await rows.count(), 12);
  const keys = await rows.evaluateAll(nodes => nodes.map(n => n.dataset.key));
  assert.deepEqual(keys, [...studies,'sketch','history'].flatMap(s => widths.map(w => 'G02-' + s + '-' + w)));
  // For scroll-length evidence, expose the full study within its own iframe.
  // First-viewport captures below still use the real 390x844 / 1440x900 height.
  async function takeSection(frame, key, selector, filename) {
    const embed = page.locator('[data-key="' + key + '"] iframe');
    const target = frame.locator(selector);
    const initial = await embed.getAttribute('height');
    const h = await target.evaluate(el => Math.ceil(el.getBoundingClientRect().bottom + window.scrollY + 2));
    await embed.evaluate((el, height) => { el.height = height; }, h);
    try {
      await target.evaluate(el => el.ownerDocument.defaultView.scrollTo(0, 0));
      await target.screenshot({path:join(dir,filename)});
    } finally { await embed.evaluate((el, height) => { el.height = height; }, initial); }
  }
  const panels = [];
  for (const key of keys) {
    const frame = page.frameLocator('[data-key="' + key + '"] iframe');
    const w = Number(key.split('-').at(-1));
    if (key.includes('history')) {
      await frame.getByText(/Portrait unavailable/).waitFor();
    } else if (key.includes('sketch')) {
      assert.equal(await frame.locator('body > img').evaluate(async img => { await img.decode(); return img.naturalWidth; }), w);
    } else panels.push({ frame, key, w });
  }
  assert.equal(panels.length, 8);
  await controls('guides').check();
  const report = [];
  for (const os of ['android','windows']) for (const locale of ['vi','en']) for (const theme of ['light','dark']) {
    await controls('os').selectOption(os);
    await controls('locale').selectOption(locale);
    await controls('theme').selectOption(theme);
    for (const { frame,key,w } of panels) {
      await frame.locator('html[lang=' + locale + '][data-theme=' + theme + '][data-os=' + os + '][data-guides]').waitFor();
      await frame.locator('[data-zone=launcher]').waitFor();
      const result = await frame.locator('body').evaluate(async body => {
        await document.fonts.ready;
        const img = body.querySelector('.wallpaper');
        await img.decode();
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const box = body.querySelector('.art').getBoundingClientRect();
        const text = body.querySelector('.message').getBoundingClientRect();
        const marks = [...body.querySelectorAll('[data-zone]')];
        const hand = body.querySelector('[data-zone=hand]').getBoundingClientRect();
        const row = body.querySelector('[data-zone=launcher]').getBoundingClientRect();
        return { width: innerWidth, overflow: document.documentElement.scrollWidth > innerWidth,
          anchors: [...body.querySelectorAll('section')].map(s => s.id),
          safe: marks.every(m => {
            const b = m.getBoundingClientRect();
            return text.right <= b.left || text.left >= b.right || text.bottom <= b.top || text.top >= b.bottom;
          }),
          oneProjection: getComputedStyle(body.querySelector('.opening')).backgroundImage === 'none' &&
            body.querySelectorAll('.opening .wallpaper').length === 1,
          clearance: hand.bottom <= row.top || hand.top >= row.bottom || hand.right <= row.left || hand.left >= row.right,
          zones: marks.map(m => m.dataset.zone),
          cropped: marks.filter(m => {
            const b = m.getBoundingClientRect();
            return b.left < box.left - 1 || b.top < box.top - 1 || b.right > box.right + 1 || b.bottom > box.bottom + 1;
          }).map(m => m.dataset.zone),
          font: [...document.fonts].some(f => f.family === 'Plex' && f.status === 'loaded'),
          os: document.documentElement.dataset.os,
          title: body.querySelector('h1').textContent,
          selected: body.querySelector('input:checked').value,
          aboveArt: innerWidth > 1023 || body.querySelector('.primary').getBoundingClientRect().top <= box.top };
      });
      assert.equal(result.width, w);
      assert.deepEqual(result.anchors, labels);
      assert.deepEqual(result.zones, ['face','eyes','hand','contact','lighthouse','launcher']);
      assert.deepEqual(result.cropped, [], key);
      assert.equal(result.selected, result.os);
      assert(result.clearance, key + ' ' + os + ' hand touches launcher');
      assert.equal(result.title,(locale === 'vi' ? vi : en)['phase.' + result.os + 'Title']);
      assert(result.font && result.safe && result.oneProjection && result.aboveArt && !result.overflow, key + ' ' + os);
      report.push({key,locale,theme,...result});
    }
  }
  await controls('os').selectOption('auto');
  await controls('guides').uncheck();
  await controls('locale').selectOption('vi');
  for (const {frame,key,w} of panels) {
    await frame.locator('html[lang=vi]:not([data-guides])').waitFor();
    await frame.locator('.wallpaper').evaluate(img => img.decode());
    await page.locator('[data-key="' + key + '"] iframe').screenshot({path:join(dir,key + '.png')});
    const switchTo = w === 390 ? 'windows' : 'android';
    await frame.locator('input[value=' + switchTo + ']').check();
    await frame.locator('html[data-os=' + switchTo + ']').waitFor();
    await frame.locator('.primary').press('Enter');
    await frame.locator('#cost_and_download:focus').waitFor();
    assert((await frame.locator('#cost_and_download p').textContent()).includes(switchTo === 'windows' ? 'Windows' : 'Android'));
    const stills = await frame.locator('[data-still]').evaluateAll(async imgs => Promise.all(imgs.map(async img => {
      await img.decode();
      return [img.naturalWidth,img.naturalHeight,img.getAttribute('src'),Boolean(img.alt)];
    })));
    assert.deepEqual(stills, ['contact_before','contact_after','quiet_workspace'].map(kind =>
      [840,600,'/still-' + switchTo + '-' + kind + '.webp',true]));
    if (key.includes('A-wide-')) {
      await takeSection(frame,key,'#companion_response',key + '-response.png');
    }
    await frame.locator('.closing-download').press('Enter');
    await frame.locator('.status-page').waitFor();
    assert.equal(await frame.locator('#status-os').textContent(),switchTo === 'windows' ? 'Windows' : 'Android');
    assert.equal(await frame.locator('.status-page [role=status]').textContent(),
      vi['phase.pending'].replace('{os}',switchTo === 'windows' ? 'Windows' : 'Android'));
    await frame.locator('.status-page summary').press('Enter');
    assert(await frame.locator('.status-page details').evaluate(d => d.open));
    if (key.includes('A-wide-')) {
      await frame.locator('.status-page').screenshot({path:join(dir,key + '-status.png')});
    }
    await frame.locator('#recovery-guide').press('Enter');
    await frame.locator('#wallpaper_setup:focus').waitFor();
    if (w === 390) {
      const menu = frame.locator('.mast summary');
      await menu.press('Enter');
      await frame.locator('.mast details[open]').waitFor();
      await menu.press('Tab');
      assert(await frame.locator('.mast details a:first-child').evaluate(el => document.activeElement === el));
      await frame.locator('.mast details a:first-child').press('Escape');
      await frame.locator('.mast details:not([open]) summary:focus').waitFor();
      await menu.press('Enter');
      const last = frame.locator('.mast details a:last-child');
      await last.press('Tab');
      await frame.locator('.mast details:not([open])').waitFor();
      await frame.locator('input[value=' + switchTo + ']:focus').waitFor();
    }
    await controls('os').selectOption('auto');
  }
  await controls('stress').check();
  await controls('guides').check();
  for (const {frame,key} of panels) {
    await frame.locator('html[data-guides]').waitFor();
    await frame.locator('.wallpaper').evaluate(img => img.decode());
    await frame.locator('.actions a:last-child').press('Shift+Tab');
    await frame.locator('.primary:focus-visible').waitFor();
    assert(await frame.locator('body').evaluate(() => {
      const title = document.querySelector('h1');
      return title.textContent.normalize('NFC').includes('Đưa') &&
        title.scrollWidth <= title.clientWidth && document.documentElement.scrollWidth <= innerWidth &&
        Boolean(document.querySelector('[data-zone=contact]'));
    }), key + ' B10 with art');
    if (key.includes('A-wide-') || key.includes('B-close-')) {
      await takeSection(frame,key,'.opening',key + '-B10-guides.png');
    }
  }
  await controls('guides').uncheck();
  await controls('missing').check();
  await controls('motion').selectOption('on');
  await page.emulateMedia({reducedMotion:'reduce'});
  for (const {frame,key} of panels) {
    const explanation = frame.locator('.absent a[href="#companion_response"]');
    await explanation.waitFor();
    await frame.locator('html').evaluate(el => { el.style.fontSize = '200%'; });
    await frame.locator('html[data-motion=still]').waitFor();
    assert(await frame.locator('body').evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
      !document.querySelector('.wallpaper').hasAttribute('src') &&
      document.querySelector('h1').textContent.normalize('NFC').includes('Đưa')),key);
    if (key.includes('A-wide-')) {
      await takeSection(frame,key,'.opening',key + '-missing-200.png');
    }
    await explanation.press('Enter');
    await frame.locator('#companion_response:focus').waitFor();
    assert((await frame.locator('#companion_response #reaction').textContent()).trim().length > 0);
  }
  for (const {frame} of panels) await frame.locator('html').evaluate(el => { el.style.fontSize = ''; });
  await controls('missing').uncheck();
  await controls('stress').uncheck();
  for (const {frame} of panels) await frame.locator('.wallpaper').evaluate(img => img.decode());
  assert.deepEqual(errors,[]);
  return report;
}

async function verify(origin) {
  for (const path of ['/check.mjs','/src/i18n/phase.ts','/%2e%2e%2fpackage.json','/package.json','/?cell=bad&width=390',
    '/src/assets/phase-01/android_contact_after.webp','/status?cell=A-wide&width=390&locale=vi&os=linux&theme=light']) {
    assert.equal((await fetch(origin + path)).status,404,path);
  }
  assert.equal((await fetch(origin,{method:'POST'})).status,405);
  const dir = join(output, 'G02-' + Date.now() + '-' + process.pid);
  await mkdir(dir,{recursive:true});
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({viewport:{width:1600,height:1040}});
    page.setDefaultTimeout(8000);
    const report = await inspect(page,origin,dir);
    await writeFile(join(dir,'results.json'),JSON.stringify({revision,report},null,2));
    const marker = join(output,'pending-' + process.pid + '.json');
    await writeFile(marker,JSON.stringify({revision,dir:relative(output,dir)}));
    await rename(marker,join(output,'G02.json'));
    console.log('G02 PASS: 8 proposals, 4 references, ' + report.length + ' layout checks. ' + dir);
  } finally { await browser.close(); }
}

const args = process.argv.slice(2).join(' ');
assert(['--serve','--group G02'].includes(args),'Use --serve or --group G02');
const local = await listen();
try {
  if (args === '--serve') {
    console.log('VixieAI private review ' + local.origin + ' (Ctrl+C to close)');
    await new Promise(resolve => { process.once('SIGINT',resolve); process.once('SIGTERM',resolve); });
  } else await verify(local.origin);
} finally { await local.close(); }

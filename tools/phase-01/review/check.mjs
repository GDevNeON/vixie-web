import assert from 'node:assert/strict';
import { execFileSync, fork } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, mkdir, realpath, writeFile, rename } from 'node:fs/promises';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { extname, join, relative, isAbsolute } from 'node:path';
import { chromium } from '@playwright/test';
import sharp from 'sharp';
import { icons } from '@iconify-json/fluent-color';
import { icons as lucide } from '@iconify-json/lucide';
import { vi, en } from '../../../src/i18n/phase.ts';
import { groups, groupIds, fixtureModes, validateManifest } from './groups.mjs';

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
  for (const file of ['index.html','board.css','board.mjs','groups.mjs']) await local('/' + file,'tools/phase-01/review/' + file);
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
  const cursor = lucide.icons['mouse-pointer'].body.replace('fill="none"','fill="#f7f7f5"').replaceAll('currentColor','#101010');
  map.set('/pointer.svg','<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">'+cursor+'</svg>');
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
  const routes = new Set(groups.map(g=>g.route));
  for (const route of routes) for (const locale of ['vi','en']) for (const w of widths) {
    const id = locale + '-' + route + '-' + w;
    const record = input.report.find(row=>row.id===id);
    assert.equal(record?.status,200,'Missing preserved reference: '+id);
    await local('/' + id + '.png',baseline + id + '.png');
    assert.equal(map.get('/' + id + '.png').readUInt32BE(16),w);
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
    const matrix = /^\/\?group=(G01|G0[3-9]|G10)&kind=(proposal|sketch|history)&width=(390|1440)$/.test(raw);
    const path = raw === '/' || cell || status || matrix ? '/index.html' : raw;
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
        const titleRange=document.createRange();
        titleRange.selectNodeContents(body.querySelector('h1'));
        const copyRects=[text,...titleRange.getClientRects(),body.querySelector('.mast').getBoundingClientRect()];
        const marks = [...body.querySelectorAll('[data-zone]')];
        const hand = body.querySelector('[data-zone=hand]').getBoundingClientRect();
        const row = body.querySelector('[data-zone=launcher]').getBoundingClientRect();
        return { width: innerWidth, overflow: document.documentElement.scrollWidth > innerWidth,
          anchors: [...body.querySelectorAll('section')].map(s => s.id),
          safe: marks.every(m => {
            const b = m.getBoundingClientRect();
            return copyRects.every(r=>r.right<=b.left || r.left>=b.right || r.bottom<=b.top || r.top>=b.bottom);
          }),
          nativeImageWidth: img.offsetWidth,
          artWidth: body.querySelector('.art').clientWidth,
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
      if (w===1440 && os==='windows' && key.startsWith('G02-B')) {
        assert.equal(result.nativeImageWidth,w);
        assert.equal(result.artWidth,w);
      }
      report.push({key,locale,theme,...result});
    }
  }
  const full=[];
  await controls('os').selectOption('windows');
  for(const {frame,key,w} of panels.filter(p=>p.w===1440&&p.key.startsWith('G02-B'))) {
    for(const locale of ['en','vi']) for(const theme of ['light','dark']) {
      await controls('locale').selectOption(locale);
      await controls('theme').selectOption(theme);
      for(const stress of [false,true]) {
        await controls('stress').setChecked(stress);
        await frame.locator('html[lang='+locale+'][data-theme='+theme+'][data-os=windows]').waitFor();
        await frame.locator('h1').filter({hasText:stress?/ma\u0300n hi\u0300nh/u:(locale==='vi'?/Nhấp/:/Click/)}).waitFor();
        for(const pct of [100,200]) {
          const info=await frame.locator('html').evaluate(async (root,pct)=>{
            root.style.fontSize=pct+'%';
            await document.fonts.ready;
            await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
            const title=root.querySelector('.message h1'), img=root.querySelector('.wallpaper');
            await img.decode();
            const range=document.createRange();
            range.selectNodeContents(title);
            const rects=[...range.getClientRects(),root.querySelector('.message').getBoundingClientRect(),root.querySelector('.mast').getBoundingClientRect()];
            const marks=[...root.querySelectorAll('.bounds [data-zone]')];
            const intersects=(a,b)=>a.right>b.left&&a.left<b.right&&a.bottom>b.top&&a.top<b.bottom;
            const collisions=marks.filter(mark=>rects.some(r=>intersects(r,mark.getBoundingClientRect()))).map(mark=>mark.dataset.zone);
            const art=root.querySelector('.art').getBoundingClientRect();
            const cropped=marks.filter(mark=>{
              const b=mark.getBoundingClientRect();
              return !b.width || b.left<art.left-1 || b.right>art.right+1 || b.top<art.top-1 || b.bottom>art.bottom+1;
            }).map(mark=>mark.dataset.zone);
            return {native:img.offsetWidth,wide:root.scrollWidth>innerWidth,collisions,cropped,
              title:title.textContent,marks:marks.length};
          },pct);
          assert(info.native===w && !info.wide && info.marks===6 && !info.collisions.length && !info.cropped.length,
            JSON.stringify({key,locale,theme,stress,pct,info}));
          assert.equal(info.title===info.title.normalize('NFD')&&info.title.normalize('NFC').startsWith('Đưa'),stress);
          full.push({key,locale,theme,stress,pct,...info});
        }
        await frame.locator('html').evaluate(root=>{root.style.fontSize='';});
      }
    }
  }
  assert.equal(full.length,32);
  await writeFile(join(dir,'full-B-windows.json'),JSON.stringify(full,null,2),{flag:'wx'});
  await controls('stress').uncheck();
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
    const cues=await frame.locator('.pair .still-surface').evaluateAll(surfaces=>surfaces.map(s=>[
      s.querySelectorAll('.launcher img').length,getComputedStyle(s.querySelector('.pointer')).display !== 'none'
    ]));
    assert.deepEqual(cues,[[5,switchTo==='windows'],[5,switchTo==='windows']]);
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

async function verifyNaturalReading(browser,origin,dir) {
  const page=await browser.newPage({viewport:{width:390,height:844}});
  page.setDefaultTimeout(8000);
  const url=origin+'/?group=G01&kind=proposal&width=390';
  const checks=[];
  try {
    for(const [mode,pct] of [['normal',100],['normal',200],['long',200]]) {
      await page.goto(url);
      await page.locator('html[data-group=G01][lang=vi]').waitFor();
      await page.locator('[data-test=fixture]').selectOption(mode);
      await page.locator('html').evaluate(async (el,pct)=>{
        el.style.fontSize=pct+'%';
        await document.fonts.ready;
        window.scrollTo(0,0);
      },pct);
      // No TOC, rail link or focus moves the active step. This is reading by scroll only.
      await page.locator('#read-step-3').evaluate((step,pct)=>{
        if(pct===100)window.scrollTo(0,document.documentElement.scrollHeight);
        else step.scrollIntoView({block:'start',behavior:'instant'});
      },pct);
      await page.locator('.reading-article[data-active-step="3"]').waitFor();
      await page.locator('.fixture-dock-slot[data-docked] [data-test=direct-language]').press('Enter');
      await page.locator('html[lang=en] .reading-article[data-active-step="3"]').waitFor();
      await page.locator('[data-test=direct-language]:focus').waitFor();
      const layout=await page.locator('#read-step-3').evaluate(step=>{
        const box=step.getBoundingClientRect();
        const bar=document.querySelector('.fixture-dock').getBoundingClientRect();
        return {
          visible: Math.min(innerHeight,bar.top,box.bottom)-Math.max(0,box.top),
          overflow: document.documentElement.scrollWidth>innerWidth,
          lowerThanTop: window.scrollY>0,
          realFont:parseFloat(getComputedStyle(document.documentElement).fontSize),
        };
      });
      assert(layout.visible>=64 && !layout.overflow && layout.lowerThanTop && layout.realFont===pct*0.16,
        JSON.stringify({mode,pct,layout}));
      await page.screenshot({path:join(dir,'G01-natural-'+mode+'-'+pct+'.png')});
      checks.push({mode,pct,step:3,...layout});
    }
    await page.goto(url);
    await page.locator('.mobile-toc summary').press('Enter');
    await page.locator('[data-toc="1"]').press('Enter');
    await page.locator('#read-step-1:focus').waitFor();
    await page.locator('html').evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    assert.equal(await page.locator('.reading-article').getAttribute('data-active-step'),'1');
    await page.locator('#read-step-3').evaluate(step=>step.scrollIntoView({block:'start',behavior:'instant'}));
    await page.locator('.reading-article[data-active-step="3"]').waitFor();
    await writeFile(join(dir,'G01-natural.json'),JSON.stringify(checks,null,2),{flag:'wx'});
  } finally { await page.close(); }
}

async function verifyG01(origin) {
  const dir=join(output,'G01-'+Date.now()+'-'+process.pid);
  await mkdir(dir,{recursive:true});
  const browser=await chromium.launch();
  try {
    await verifyNaturalReading(browser,origin,dir);
    console.log('G01 PASS: 3 natural-scroll locale restores and explicit anchor preserved. '+dir);
  } finally {await browser.close();}
}

async function compareMatrix(page,origin,dir) {
  validateManifest(groups);
  assert.throws(()=>validateManifest(groups.slice(1)),/Missing, duplicate/);
  assert.throws(()=>validateManifest([groups[0],...groups.slice(0,-1)]),/Missing, duplicate/);
  await page.goto(origin);
  const control=key=>page.locator('#controls [name='+key+']');
  const expected=groups.flatMap(({id})=>(id==='G02'?[...studies,'sketch','history']:['history','sketch','proposal'])
    .flatMap(kind=>widths.map(w=>id+'-'+kind+'-'+w)));
  const collect=()=>page.locator('#studies article').evaluateAll(xs=>xs.map(x=>[x.dataset.key,x.querySelector('h2').textContent]));
  const verifyInventory=rows=>{
    assert.deepEqual(rows.map(([id])=>id),expected,'Missing, duplicated or unordered comparison');
    assert.equal(new Set(rows.map(([,name])=>name)).size,expected.length,'Duplicate visible labels');
  };
  const first=await collect();
  verifyInventory(first);
  await page.reload();
  const second=await collect();
  verifyInventory(second);
  assert.deepEqual(first,second,'Regeneration changed inventory');
  assert.throws(()=>verifyInventory(second.slice(1)),/Missing, duplicated/);
  const report=[];
  for (const group of groupIds.filter(id=>id!=='G02')) {
    await control('group').selectOption(group);
    await control('width').selectOption('both');
    const visible=page.locator('#studies article:visible');
    assert.equal(await visible.count(),6);
    for (const w of widths) {
      const part=kind=>page.frameLocator('[data-key="'+group+'-'+kind+'-'+w+'"] iframe');
      await part('history').locator('.fixture[data-kind=history] a').waitFor();
      await part('sketch').locator('.fixture-reference').evaluate(img=>img.decode());
      const frame=part('proposal');
      for (const locale of ['en','vi']) for (const theme of ['light','dark']) {
        await control('locale').selectOption(locale);
        await control('theme').selectOption(theme);
        await frame.locator('html[data-group='+group+'][lang='+locale+'][data-theme='+theme+']').waitFor();
        for (const mode of fixtureModes) {
          await frame.locator('[data-test=fixture]').selectOption(mode);
          await frame.locator('.fixture[data-state='+mode+']').waitFor();
          if(group==='G03' && ['normal','long'].includes(mode)) {
            const loading=locale==='vi'?'Đang tải ảnh xem trước':'Loading preview';
            assert.equal(await frame.locator('.fixture-layout h2').textContent(),loading);
          }
          const geometry=await frame.locator('.fixture').evaluate(async root=>{
            await document.fonts.ready;
            const box=root.getBoundingClientRect();
            const head=root.querySelector('header').getBoundingClientRect();
            const controls=[...root.querySelectorAll('button,a,input,select,summary')].filter(el=>el.getClientRects().length);
            const layout=root.querySelector('.fixture-layout,.fixture-compare');
            return {width:innerWidth,noOverflow:document.documentElement.scrollWidth<=innerWidth,
              heading:root.querySelectorAll('h1').length,
              edges:Math.round(head.left-box.left)===Math.round(box.right-head.right),
              usable:controls.every(el=>{const r=el.getBoundingClientRect(); return r.height>=47 && r.width>=47 && r.right<=innerWidth+1;}),
              columns:layout?getComputedStyle(layout).gridTemplateColumns.split(' ').length:null};
          });
          assert.equal(geometry.width,w);
          assert(geometry.noOverflow && geometry.edges && geometry.usable && geometry.heading===1,
            JSON.stringify({group,w,locale,theme,mode,geometry}));
          if (geometry.columns!==null) assert.equal(geometry.columns,w===390?1:2);
          report.push({group,w,locale,theme,mode,...geometry});
        }
        if(group==='G07' && theme==='light') {
          await frame.locator('.fixture').evaluate(()=>history.replaceState(null,'',location.pathname+location.search));
          await frame.locator('[data-test=fixture]').selectOption('normal');
          await checkGuideReading(frame,w);
        }
        if(group==='G08' && theme==='light') {
          for(const mode of ['minimum','normal']) {
            await frame.locator('[data-test=fixture]').selectOption(mode);
            await checkOpenHelpTopics(frame,locale,mode);
          }
        }
        if(group==='G09' && theme==='light') {
          const dates=frame.locator('.drafts section time');
          assert.equal(await dates.count(),2);
          const expected=new Intl.DateTimeFormat(locale==='vi'?'vi-VN':'en-US',{dateStyle:'long',timeZone:'UTC'});
          for(const [i,day] of ['2026-09-14','2026-09-18'].entries()) {
            assert.equal(await dates.nth(i).getAttribute('datetime'),day);
            assert.equal(await dates.nth(i).textContent(),expected.format(new Date(day+'T00:00:00Z')));
            assert.notEqual(await dates.nth(i).textContent(),day);
          }
        }
      }
      if(group==='G07') await frame.locator('.fixture').evaluate(()=>history.replaceState(null,'',location.pathname+location.search));
      await frame.locator('[data-test=fixture]').selectOption('normal');
      await exercise(page,frame,group,w);
      await control('locale').selectOption('vi');
      await control('theme').selectOption('dark');
      await control('os').selectOption('auto');
      await frame.locator('.fixture').evaluate(el=>{
        if(el.querySelector('[href="#fixture-privacy"]'))sessionStorage.removeItem('vixie-review-example-v1');
        location.replace(location.pathname+location.search);
      });
      await frame.locator('html[data-group='+group+'][lang=vi][data-theme=dark] .fixture[data-state=normal]').waitFor();
      if(group==='G01') {
        const filter=await frame.locator('.fixture-mast img').evaluate(img=>getComputedStyle(img).filter);
        assert.equal(filter,'invert(1)');
      }
      await page.locator('[data-key="'+group+'-proposal-'+w+'"] iframe').screenshot({path:join(dir,group+'-'+w+'.png')});
    }
  }
  assert.equal(report.length,288);
  return report;
}

async function checkOpenHelpTopics(frame,locale,mode) {
  const topics=frame.locator('.fixture-layout > div:first-child > details > summary');
  assert.equal(await topics.count(),mode==='minimum'?1:3);
  const status=frame.locator('.fixture-status');
  const idle=await status.textContent();
  const label=locale==='vi'?'Chủ đề đang mở: ':'Open topics: ';
  const first=(await topics.first().textContent()).trim();
  const exact=text=>status.filter({hasText:new RegExp('^'+text.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'$')}).waitFor();
  await topics.first().press('Enter');
  await exact(label+first);
  if(mode==='normal'){
    const second=(await topics.nth(1).textContent()).trim();
    await topics.nth(1).press('Enter');
    await exact(label+first+' · '+second);
    await topics.nth(1).press('Enter');
    await exact(label+first);
  }
  await topics.first().press('Enter');
  await exact(idle);
}

async function checkGuideReading(frame,w) {
  const search=frame.locator('input[data-test=primary]');
  const result=frame.locator('.fixture-status');
  const before=await result.textContent();
  const contents=frame.locator('.fixture-layout details');
  if(w===390) assert.equal(await contents.getAttribute('open'),null);
  const links=contents.locator('[data-step]');
  assert.equal(await links.count(),3);
  const earlier=await links.nth(1).getAttribute('data-step');
  const expected=await links.last().getAttribute('data-step');
  const query=await links.nth(1).textContent();
  await search.fill(query);
  await contents.locator('[data-step="'+earlier+'"]').press('Enter');
  await frame.locator('#'+earlier+':focus').waitFor();
  // Native same-document fragment change, not the review board's TOC handler.
  await frame.locator('html').evaluate((_,id)=>{location.hash=id;},expected);
  const focused=frame.locator('#'+expected+':focus');
  await focused.waitFor();
  if(w===390) {
    // Reproduce a partially clipped but reachable search box after reading.
    const clipped=await search.evaluate(el=>{
      const before=el.getBoundingClientRect();
      window.scrollBy({top:before.top+15,behavior:'instant'});
      const box=el.getBoundingClientRect();
      return {top:box.top,bottom:box.bottom};
    });
    assert(clipped.top<6 && clipped.bottom>0,JSON.stringify(clipped));
  }
  await search.press('ArrowLeft');
  const halo=await search.evaluate(async el=>{
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const box=el.getBoundingClientRect(), style=getComputedStyle(el);
    const edge=parseFloat(style.outlineWidth)+parseFloat(style.outlineOffset);
    return {active:document.activeElement===el,style:style.outlineStyle,edge,
      fits:box.top>=edge && innerHeight-box.bottom>=edge && box.left>=edge && innerWidth-box.right>=edge};
  });
  assert(halo.active && halo.style==='solid' && halo.edge>=6 && halo.fits,JSON.stringify(halo));
  await search.fill('???');
  assert.notEqual(await result.textContent(),before);
  await frame.locator('[data-test=recover]').press('Enter');
  assert.equal(await search.inputValue(),'');
  await focused.waitFor();
  assert.equal(await focused.evaluate(el=>getComputedStyle(el).outlineStyle),'solid');
}

async function exercise(page,frame,group,w) {
  const primary=frame.locator('[data-test=primary]');
  const result=frame.locator('.fixture-status');
  const isGroup=id=>frame.locator('html[data-group='+id+']').waitFor();
  const recover=frame.locator('[data-test=recover]');
  const before=await result.textContent();
  async function backTo(id) {
    await frame.locator('.fixture').evaluate(()=>history.back());
    await isGroup(id);
  }
  if(group==='G01') {
    assert.equal(await frame.locator('.fixture-dock-slot .fixture-dock').count(),1);
    assert(await frame.locator('[data-test=direct-language]').isVisible());
    if(w===390) {
      const bar=frame.locator('.fixture-dock-slot .fixture-dock');
      await bar.evaluate(el=>{window.reviewDockOriginal=el;window.scrollTo(0,0);});
      await frame.locator('.fixture-dock-slot:not([data-docked])').waitFor();
      assert.equal(await bar.evaluate(el=>getComputedStyle(el).position),'static');
      await bar.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
      await frame.locator('.fixture-dock-slot[data-docked]').waitFor();
      const dock=await bar.evaluate(async el=>{
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        return {same:el===window.reviewDockOriginal,position:getComputedStyle(el).position,
          reserve:parseFloat(getComputedStyle(el.closest('.fixture')).paddingBottom),height:el.offsetHeight};
      });
      assert(dock.same && dock.position==='fixed' && dock.reserve>=dock.height,JSON.stringify(dock));
      await bar.evaluate(()=>window.scrollTo(0,0));
      await frame.locator('.fixture-dock-slot:not([data-docked])').waitFor();
      assert(await bar.evaluate(el=>el===window.reviewDockOriginal));
      await frame.locator('.mobile-toc summary').press('Enter');
    }
    await frame.locator(w===390?'[data-toc="3"]':'[data-step="3"]').press('Enter');
    await frame.locator('#read-step-3:focus').waitFor();
    await primary.press('Enter');
    const dialog=frame.locator('dialog[open]');
    await dialog.waitFor();
    const baseLang=await frame.locator('html').getAttribute('lang');
    await frame.locator('[data-test=navigation-os]').selectOption('windows');
    await frame.locator('.reading-article[data-os=windows]').waitFor();
    assert((await frame.locator('#read-step-1 h2').textContent()).includes('Windows'));
    assert((await frame.locator('[data-footer-download]').getAttribute('href')).endsWith('#windows'));
    await dialog.locator('[data-test=language]').press('Enter');
    await frame.locator('html[lang='+(baseLang==='vi'?'en':'vi')+'] dialog[open] [data-test=language]:focus').waitFor();
    await frame.locator('.reading-article[data-os=windows]').waitFor();
    await dialog.locator('[data-test=language]').press('Escape');
    await frame.locator('dialog[open]').waitFor({state:'hidden'});
    assert(await primary.evaluate(el=>el===document.activeElement),'Menu did not return focus');
    assert.equal(await frame.locator('.reading-article').getAttribute('data-active-step'),'3');
    await primary.press('Enter');
    await frame.locator('[data-test=navigation-os]').selectOption('android');
    await dialog.locator('a[href*="G05"]').press('Enter');
    await isGroup('G05');
    assert((await frame.locator('.fixture-status').textContent()).includes('Android'));
    await backTo('G01');
    return;
  }
  if(group==='G03') {
    const reason=frame.locator('[data-test=reason]');
    await primary.press('Enter');
    assert.equal(await reason.inputValue(),'canceled');
    assert(await recover.evaluate(el=>el===document.activeElement));
    await recover.press('Enter');
    assert.equal(await reason.inputValue(),'ready');
    await frame.locator('.fixture-dock a[href*="G08"]:focus').waitFor();
    await reason.selectOption('closed');
    assert(await primary.isDisabled() && await recover.isDisabled());
    const closed=await frame.locator('.fixture-layout h2').textContent();
    await reason.selectOption('missing');
    assert.notEqual(await frame.locator('.fixture-layout h2').textContent(),closed);
    assert(await frame.locator('.fixture-dock a[href*="G08"]').isVisible());
    assert(await frame.locator('.fixture-dock a[href*="A-wide"]').isVisible());
    assert(!await frame.locator('.recovery-still').isVisible() && !await recover.isVisible());
    if(w===390) {
      await frame.locator('[data-test=fixture]').selectOption('long');
      await reason.selectOption('failed');
      const scaled=await frame.locator('html').evaluate(async root=>{
        root.style.fontSize='200%';
        await document.fonts.ready;
        const picker=root.querySelector('[data-test=reason]').getBoundingClientRect();
        const result={width:innerWidth,scrollWidth:root.scrollWidth,pickerWidth:picker.width};
        root.style.fontSize='';
        return result;
      });
      assert(scaled.scrollWidth<=scaled.width && scaled.pickerWidth<=scaled.width,JSON.stringify(scaled));
    }
    return;
  }
  if(group==='G04') {
    await primary.selectOption('android');
    const android=await result.textContent();
    await primary.selectOption('windows');
    assert.notEqual(await result.textContent(),android);
    assert.equal(await frame.locator('.feature-differences dt').count(),2);
    assert.equal(await frame.locator('[data-device=windows] .launcher img').count(),5);
    assert(await frame.locator('[data-device=windows] .pointer').isVisible());
    const active=frame.locator('.fixture-study[data-active=true]');
    const y=(await active.boundingBox()).y;
    await primary.selectOption('android');
    assert.equal((await active.boundingBox()).y,y);
    const guide=frame.locator('a[href*="G07"]');
    await guide.press('Enter');
    await isGroup('G07');
    assert((await frame.locator('.steps h2').first().textContent()).includes('Android'));
    await backTo('G04');
    return;
  }
  if(group==='G05') {
    const pause=frame.locator('[data-test=pause]');
    await frame.locator('[data-test=fixture]').selectOption('minimum');
    assert(await pause.isDisabled());
    await frame.locator('[data-test=fixture]').selectOption('failed');
    const chosen=await primary.inputValue();
    assert.equal(await pause.getAttribute('aria-pressed'),'true');
    assert((await frame.locator('[data-device-status='+chosen+']').textContent()).includes('Tạm dừng'));
    await frame.locator('[data-test=fixture]').selectOption('normal');
    await primary.selectOption('android');
    await pause.press('Enter');
    assert.equal(await pause.getAttribute('aria-pressed'),'true');
    const paused=await result.textContent();
    assert(paused.includes('Android'));
    assert((await frame.locator('[data-device-status=android]').textContent()).includes('Tạm dừng'));
    assert(!(await frame.locator('[data-device-status=windows]').textContent()).includes('Tạm dừng'));
    await primary.selectOption('windows');
    assert((await result.textContent()).includes('Windows'));
    const winGuide=frame.locator('a[href*="G07"]');
    assert((await winGuide.textContent()).includes('Windows'));
    await winGuide.press('Enter');
    await isGroup('G07');
    assert((await frame.locator('.steps > div').textContent()).includes('W1'));
    await backTo('G05');
    await primary.selectOption('windows');
    assert.equal(await pause.getAttribute('aria-pressed'),'false');
    await primary.selectOption('android');
    if((await pause.getAttribute('aria-pressed'))==='false') await pause.press('Enter');
    assert.equal(await result.textContent(),paused);
    await pause.press('Enter');
    assert.equal(await pause.getAttribute('aria-pressed'),'false');
    assert.notEqual(await result.textContent(),paused);
    await frame.locator('.fixture-sheet summary').first().press('Enter');
    assert(await frame.locator('.fixture-sheet details[open] p').isVisible());
    return;
  }
  if(group==='G06') {
    await primary.selectOption('android');
    assert.notEqual(await result.textContent(),before);
    const headings=[];
    for (const [id,date,version] of [['wallpaper','2026-09-14','A2'],['thumbnail','2026-08-20','A1']]) {
      await frame.locator('a[href$="#'+id+'-step-1"]').press('Enter');
      await isGroup('G07');
      await frame.locator('#'+id+'-step-1:focus').waitFor();
      const head=frame.locator('.steps > div').first();
      assert((await head.textContent()).includes(date) && (await head.textContent()).includes(version));
      headings.push(await head.locator('h2').textContent());
      await backTo('G06');
    }
    assert.notEqual(...headings);
    return;
  }
  if(group==='G07') {
    await checkGuideReading(frame,w);
    return;
  }
  if(group==='G08') {
    const topics=frame.locator('.fixture-layout > div:first-child details');
    const messages=[];
    for(const topic of await topics.all()) {
      await topic.locator('summary').press('Enter');
      messages.push(await topic.locator('p').textContent());
    }
    assert.equal(new Set(messages).size,3);
    const sample=frame.locator('details[data-test=redacted]');
    await sample.locator('summary').press('Enter');
    assert.equal(await sample.locator('.record p').count(),3);
    assert(await sample.locator('.record').isVisible());
    return;
  }
  if(group==='G09') {
    assert.equal(await frame.locator('.drafts section time').count(),2);
    await frame.locator('a[href="#fixture-terms"]').press('Enter');
    await frame.locator('#fixture-terms:focus').waitFor();
    await primary.press('Enter');
    const saved=await result.textContent();
    assert.equal(await result.evaluate(()=>sessionStorage.getItem('vixie-review-example-v1')),'declined');
    await frame.locator('[data-test=fixture]').selectOption('long');
    assert.equal(await result.textContent(),saved);
    await result.evaluate(()=>sessionStorage.removeItem('vixie-review-example-v1'));
    await frame.locator('[data-test=fixture]').selectOption('failed');
    await primary.press('Enter');
    assert.notEqual(await result.textContent(),saved);
    assert.equal(await result.evaluate(()=>sessionStorage.getItem('vixie-review-example-v1')),null);
    await frame.locator('.fixture-layout a[href*="G05"]').press('Enter');
    await isGroup('G05');
    await backTo('G09');
    return;
  }
  if(group==='G10') {
    const exit=frame.locator('.demo-controls a');
    assert(await frame.locator('.demo-controls a').evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight));
    await primary.press('Enter');
    const failure=await result.textContent();
    assert.notEqual(failure,before);
    const zoom=frame.locator('[data-test=zoom]');
    await zoom.press('ArrowRight');
    assert.equal(await zoom.inputValue(),'110');
    assert.equal(await frame.locator('.demo-editor output').textContent(),'110%');
    assert.equal(await result.textContent(),failure);
    await frame.locator('[data-test=framing]').selectOption('left');
    assert.equal(await result.textContent(),failure);
    const input=frame.locator('[data-test=caption]');
    if(w===390) {
      const embedded=page.locator('[data-key="G10-proposal-390"] iframe');
      try {
        await embedded.evaluate(el=>{el.height=560;});
        await frame.locator('[data-test=framing]').press('Tab');
        assert(await input.evaluate(el=>el===document.activeElement));
        await input.evaluate(el=>el.scrollIntoView({block:'center'}));
        await input.fill('Still study');
        assert(await input.evaluate(el=>{
          const b=el.getBoundingClientRect();
          return b.top>=0 && b.bottom<=innerHeight+1;
        }));
        await input.press('Enter');
        assert.equal(await frame.locator('#framing-note').textContent(),'Still study');
        await input.fill('Discard this');
        await input.press('Escape');
        assert.equal(await input.inputValue(),'Still study');
        assert(await frame.locator('[data-test=framing]:focus').isVisible());
      } finally {await embedded.evaluate(el=>{el.height=844;});}
    }
    await recover.press('Enter');
    assert.notEqual(await result.textContent(),failure);
    assert(await primary.evaluate(el=>document.activeElement===el));
    await exit.press('Enter');
    await isGroup('G08');
    await backTo('G10');
  }
}

async function interruptProbe(slug) {
  const global=join(output,'ALL.json');
  const before=await readFile(global).catch(error=>{if(error.code!=='ENOENT')throw error;return null;});
  const dir=join(output,slug,'interrupted');
  await mkdir(dir);
  const last=join(dir,'complete.json');
  const good=JSON.stringify({groups:groupIds,state:'previous complete board'});
  await writeFile(last,good,{flag:'wx'});
  const child=fork(fileURLToPath(import.meta.url),['--interrupt-probe',slug],{windowsHide:true});
  const done=once(child,'exit');
  try {
    const pending=await Promise.race([once(child,'message').then(([m])=>m),done.then(()=>null)]);
    assert.equal(pending,'pending');
    assert.equal(JSON.parse(await readFile(join(dir,'partial.json'),'utf8')).state,'capture incomplete');
  } finally {
    child.kill();
    await done;
  }
  assert.equal(await readFile(last,'utf8'),good);
  const after=await readFile(global).catch(error=>{if(error.code!=='ENOENT')throw error;return null;});
  assert.deepEqual(after,before,'Partial work replaced prior board');
}

async function verify(origin, allGroups) {
  for (const path of ['/check.mjs','/src/i18n/phase.ts','/%2e%2e%2fpackage.json','/package.json','/?cell=bad&width=390',
    '/src/assets/phase-01/android_contact_after.webp','/status?cell=A-wide&width=390&locale=vi&os=linux&theme=light','/?group=G00&kind=proposal&width=390','/?group=G01&kind=installer&width=390']) {
    assert.equal((await fetch(origin + path)).status,404,path);
  }
  assert.equal((await fetch(origin,{method:'POST'})).status,405);
  const prefix = allGroups ? 'ALL' : 'G02';
  const slug = prefix + '-' + Date.now() + '-' + process.pid;
  const dir = join(output,slug);
  await mkdir(dir,{recursive:true});
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({viewport:{width:1600,height:1040}});
    page.setDefaultTimeout(8000);
    if(allGroups)await verifyNaturalReading(browser,origin,dir);
    const matrix = allGroups ? await compareMatrix(page,origin,dir) : [];
    const report = await inspect(page,origin,dir);
    if (allGroups) await interruptProbe(slug);
    await writeFile(join(dir,'results.json'),JSON.stringify({revision,report,matrix},null,2),{flag:'wx'});
    const marker = join(output,'pending-' + slug + '.json');
    await writeFile(marker,JSON.stringify({revision,dir:relative(output,dir)}),{flag:'wx'});
    await rename(marker,join(output,prefix + '.json'));
    console.log(prefix + ' PASS: 8 opening proposals, 4 references, ' + report.length +
      ' opening checks; ' + matrix.length + ' matrix fixture checks. ' + dir);
  } finally { await browser.close(); }
}

const args = process.argv.slice(2).join(' ');
if (/^--interrupt-probe ALL-\d+-\d+$/.test(args) && process.send) {
  const attempt = join(output,args.split(' ')[1],'interrupted','partial.json');
  await writeFile(attempt,JSON.stringify({state:'capture incomplete'}),{flag:'wx'});
  process.send('pending');
  // Hold until the parent interrupts the capture. Never publish from this path.
  process.on('message',()=>{});
} else {
  assert(['--serve','--group G01','--group G02','--all'].includes(args),'Use --serve, --group G01, --group G02 or --all');
  const local = await listen();
  try {
    if (args === '--serve') {
      console.log('VixieAI private review ' + local.origin + ' (Ctrl+C to close)');
      await new Promise(resolve => { process.once('SIGINT',resolve); process.once('SIGTERM',resolve); });
    } else if(args==='--group G01') await verifyG01(local.origin);
    else await verify(local.origin,args==='--all');
  } finally { await local.close(); }
}

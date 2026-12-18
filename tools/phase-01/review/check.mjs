import assert from 'node:assert/strict';
import { execFileSync, fork } from 'node:child_process';
import { createServer, request } from 'node:http';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile, mkdir, realpath, writeFile, rename } from 'node:fs/promises';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { extname, join, relative, isAbsolute } from 'node:path';
import { chromium, expect } from '@playwright/test';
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

const ownerTemplate = Buffer.from('<!-- phase-01-owner-template -->');

async function snapshot(owner) {
  const map = new Map();
  const base = await realpath(root);
  async function local(route, file) {
    const path = await realpath(join(root,file));
    const rel = relative(base,path);
    assert(!isAbsolute(rel) && !rel.startsWith('..'), 'Outside review root: ' + file);
    map.set(route, await readFile(path));
  }
  for (const file of ['index.html','board.css','board.mjs','groups.mjs']) await local('/' + file,'tools/phase-01/review/' + file);
  const index = map.get('/index.html');
  const split = index.indexOf(ownerTemplate);
  assert(split>=0 && index.lastIndexOf(ownerTemplate)===split,'Expected one private owner template');
  const normal = index.subarray(0,split).toString('utf8').replace(/\r\n?/g,'\n');
  assert(normal.endsWith('</html>\n'),'Malformed standard board document');
  map.set('/index.html',Buffer.from(normal.slice(0,-1)+'\r\n'));
  // The normal Board gets its original bytes, even on the owner-mode server.
  const view = owner ? withOwnerView(owner.sourceCopy(index.subarray(split+ownerTemplate.length).toString('utf8')
    .replace(/\r\n?/g,'\n').trimStart()),owner.tutorial,owner.report,owner.site) : null;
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
  return {files:map,view};
}

async function listen(owner) {
  const {files,view} = await snapshot(owner);
  const toPath = raw => {
    const cell = /^\/\?cell=(A-wide|A-close|B-wide|B-close|sketch|history)&width=(390|1440)$/.test(raw);
    const status = /^\/status\?cell=(A-wide|A-close|B-wide|B-close)&width=(390|1440)&locale=(vi|en)&os=(android|windows)&theme=(light|dark)$/.test(raw);
    const matrix = /^\/\?group=(G01|G0[3-9]|G10)&kind=(proposal|sketch|history)&width=(390|1440)$/.test(raw);
    const localTask = /^\/\?group=G0[57]&kind=proposal&width=(390|1440)&locale=(vi|en)$/.test(raw);
    return raw === '/' || cell || status || matrix || localTask ? '/index.html' : raw;
  };
  const server = createServer((req, res) => {
    const deny = status => { res.writeHead(status); res.end(); };
    if (!['GET','HEAD'].includes(req.method)) return deny(405);
    if (req.headers.host !== '127.0.0.1:' + server.address().port) return deny(403);
    if (view && req.url === '/owner/') {
      res.writeHead(200,{
        'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store',
        'Cross-Origin-Resource-Policy':'same-origin','Referrer-Policy':'no-referrer',
        'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY',
        'Content-Security-Policy':"default-src 'none'; style-src 'sha256-"+view.styleHash+
          "'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
      });
      res.end(req.method==='HEAD'?undefined:view.html);
      return;
    }
    const path = toPath(req.url);
    if (!files.has(path)) return deny(404);
    res.writeHead(200, {
      'Content-Type': types[extname(path)], 'Cache-Control': 'no-store',
      'Cross-Origin-Resource-Policy': 'same-origin', 'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'SAMEORIGIN',
      'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; frame-src 'self'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'",
    });
    res.end(req.method === 'HEAD' ? undefined : files.get(path));
  });
  server.listen(owner?.keepOpen && owner.site===ownerSite?43784:0,'127.0.0.1');
  await once(server,'listening');
  return { origin: 'http://127.0.0.1:' + server.address().port,
    allows:raw=>!!view && raw==='/owner/' || files.has(toPath(raw)),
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

// Frozen review app from Plan 11; Board/Owner edits do not change these bytes.
const ownerSite = Object.freeze({
  origin: 'http://127.0.0.1:43783',
  revision: '2d3e72cecf16b8cf66ccc0849fda9bc9e97274cd',
  sourceHash: 'bc87b453964d670fdb4209f7212e755fbae592f813e7c119261aa420ec94bdcf',
  distHash: '217ca04f21bc641d954eec27cc5af5987c4fc68ad0cd3c1a3ec960bc35b47813',
  signature: 'd4ce41670ba388d11b3ddd276251935d4e7f72b75c7aeabd389e35b4f6b75040',
  cohort: 'test-results/phase-01/11-2-final-cohort',
});
const q20OwnerSite = Object.freeze({
  origin: 'http://127.0.0.1:43888',
  revision: '0e8a4bc1dac9ef80c0ada8cd4d0b10cb77e88fa9',
  sourceHash: '4cc81ffd9b34586533a2ef73f76f8243efd73aadf98b0c880ba0c676d71f9101',
  distHash: '21dbc7c2e5dc046c8ee06ddab8ef9deb4f684de6b76cd69d50638fadf1533fac',
  safeHash: '04cbbcf59911a343ff40b51c687cfa46239b96db43e90e44639cce756a2b9ff9',
  qaHash: '36988e107494dd79a5a39e0245a57c8d9d4877d855e46dc48af05219bcdc6d05',
  cohort: 'test-results/phase-01/12-owner-revisions/cohort-q20',
  seals: Object.freeze({
    'build.json': '99c540edb9d6aca3a707732c83839ac78cf699db18d095a665bb94196d87b652',
    'review-manifest.json': '8a264054946d9d3459e74d34bc1371adc83236949cfe93912c6e99706cb64296',
    'safe-manifest.json': 'b47065a7287f352d967913548d606e42c952afc7c164c69ed13f00f3bd9e5632',
    'source-manifest.json': '50c3baf4ec3621b911f7e822aa304ac6c945321f426ac4c550feb1d8b18f94a1',
    'qa-manifest-20261218-0638.json': '85f5dd05528c1032739465dbcb94058b7c01cc6788f1379574fbdad4e867fdec',
    'obligation-union-20261218-0638.json': '4da87bf118c9fad23f36a66b4c187a8fa08ab488d6f39daef578b19f6b401603',
  }),
});
const legacyOutcomePath = ownerSite.cohort+'/owner-outcomes-vi.json';
const legacyOutcomeHash = 'fb29bae33d09bb1fa41cbaf65b400ed244a6aa8c22a5347f611b59d0663919ae';
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const fileHash = /^[0-9a-f]{64}$/;
const languageCodes = ['vi','en'];
const devices = ['android','windows'];
const ownerGroupNames = ['Điều hướng','Trang chủ','Khôi phục','Tính năng','Tải xuống','Khám phá','Hướng dẫn','Trợ giúp và sáng tạo','Chính sách','Dùng thử'];
const ownerGaps = [
  'Bản Docs cũ không có thanh ghim hoặc bước đọc được giữ lại.',
  'Dựng lại từ mã bố cục cũ. Không có chân dung gốc để đối chiếu.',
  'Có trang 404 cũ, không có cùng cách thử lại và báo trạng thái phát hành.',
  'Gần nhất là phần giới thiệu trên Trang chủ; không có trang tương đương cho hai thiết bị.',
  'Tải xuống cũ nằm trong Khám phá, không có trang riêng.',
  'Có trang Khám phá cũ, không có bộ lọc hướng dẫn theo ngày cập nhật.',
  'Có Docs cũ, không có tìm kiếm khôi phục được đúng bước đọc.',
  'Gần nhất là Docs; không có mục Trợ giúp và bàn giao tác phẩm riêng.',
  'Gần nhất là trang chờ; không có tùy chọn chính sách tương đương.',
  'Có trang Dùng thử cũ; không tải phần chạy tương tác của bản cũ.',
];
const escapeOwner = value => value.replace(/[&<>"']/g, ch=>({
  '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;',
})[ch]);

function reviewOrigin(value) {
  assert(typeof value === 'string' && /^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(value), 'Expected exact IPv4 loopback origin with an explicit port');
  assert.equal(new URL(value).origin,value,'Noncanonical owner origin');
  return value;
}

function exactKeys(value, keys) {
  assert(value && typeof value==='object' && !Array.isArray(value),'Expected owner evidence object');
  assert.deepEqual(Object.keys(value).sort(),[...keys].sort(),'Unexpected owner evidence fields');
}
function ownerText(value) {
  assert(typeof value==='string' && value.length>0 && value.length<=320 &&
    !/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/u.test(value),'Invalid owner evidence text');
  return escapeOwner(value);
}

function renderOutcomes(report, archived = false) {
  exactKeys(report,['schema','siteRevision','groups']);
  assert.equal(report.schema,2);
  assert.equal(report.siteRevision,ownerSite.revision);
  const names = {
    navigation:'Điều hướng và bài đọc',home:'Trang chủ',routes:'Các trang chức năng',
    board:'Bảng so sánh',tutorial:'Hướng dẫn trực quan',
  };
  assert(Array.isArray(report.groups));
  assert.deepEqual(report.groups.map(g=>g.id),Object.keys(names));
  const pending=[];
  const audit = '<div class="outcomes">' + report.groups.map(group=>{
    exactKeys(group,['id','rows']);
    assert(Array.isArray(group.rows) && group.rows.length>0 && group.rows.length<=100);
    assert.equal(new Set(group.rows.map(row=>row.name)).size,group.rows.length,'Duplicate scored interface');
    const items = group.rows.map(row=>{
      const issue = Object.hasOwn(row,'issue');
      exactKeys(row,['name','nameVi','current','score','max','disposition',...(issue?['issue','issueVi']:[])]);
      assert.equal(typeof row.current,'boolean');
      assert(['clear','open','unscored'].includes(row.disposition));
      if(row.disposition==='unscored'){
        assert.equal(row.score,null); assert.equal(row.max,null); assert(issue);
      } else {
        assert(Number.isInteger(row.score) && Number.isInteger(row.max) &&
          row.score>=0 && row.score<=row.max && row.max>0 && row.max<=1000);
        assert.equal(row.disposition,100*row.score>95*row.max?'clear':'open');
        if(row.disposition==='open')assert(issue);
      }
      const cohort = archived ? 'Lưu trữ trước Q20' : row.current?'Đợt kiểm tra cuối':'Đợt kiểm tra trước';
      const result = row.disposition==='unscored'?'Chưa chấm' :
        row.score+'/'+row.max+(row.disposition==='clear'?' · Vượt ngưỡng điểm':' · Còn mở');
      const label = ownerText(row.nameVi);
      ownerText(row.name);
      const reason = issue?ownerText(row.issueVi):'';
      if(issue)ownerText(row.issue);
      if(row.disposition!=='clear'){
        pending.push('<li data-pending-score="'+row.disposition+'"><strong>'+label+'</strong> · '+
          result+' <small>('+cohort+')</small><span data-pending-reason>'+reason+'</span></li>');
      }
      return '<li data-disposition="'+row.disposition+'"><strong>'+label+
        '</strong> · '+result+' <small>('+cohort+')</small>'+
        (issue?' <span>'+reason+'</span>':'')+'</li>';
    }).join('');
    return '<details><summary>'+names[group.id]+' ('+group.rows.length+')</summary><ul>'+items+'</ul></details>';
  }).join('')+'</div>';
  return {audit,open:'<details id="owner-open-items"><summary>'+pending.length+' mục và lý do</summary>'+
    '<ul class="open-items">'+pending.join('')+'</ul></details>'};
}

function withOwnerView(source, tutorial, report, site) {
  const app = reviewOrigin(site.origin);
  reviewOrigin(tutorial);
  assert.notEqual(tutorial,app);
  const swap = (key, value) => {
    const pieces = source.split(key);
    assert.equal(pieces.length,2,'Missing or repeated owner view slot: '+key);
    source = pieces.join(value);
  };
  const appLinks = source.match(/\{\{APP\}\}[^"]+/g) ?? [];
  assert.deepEqual(appLinks,[...languageCodes.map(l=>'{{APP}}/'+l+'/docs/reading/?platform=windows'),
    ...languageCodes.map(l=>'{{APP}}/'+l+'/?platform=android'),
    '{{APP}}/vi/?platform=android#device_comparison','{{APP}}/vi/coming-soon/?topic=terms','{{APP}}/vi/404/android/']);
  const tutorialLinks = source.match(/\{\{TUTORIAL\}\}[^"]+/g) ?? [];
  assert.deepEqual(tutorialLinks,[...devices.flatMap(os=>languageCodes.map(l=>'{{TUTORIAL}}/?player&amp;platform='+os+'&amp;lang='+l)),
    ...languageCodes.map(l=>'{{TUTORIAL}}/?lang='+l+'&amp;from=android#character')]);
  const localLinks = new Set(['/','/?group=G03&amp;kind=proposal&amp;width=390']);
  const jumps = new Set(['#open-title','#send-review-title']);
  const linked=[...source.matchAll(/<a\b([^>]+)>/g)].map(([,attrs])=>{
    const href=attrs.match(/\bhref="([^"]+)"/)?.[1];
    if(jumps.has(href)){
      assert(!/\btarget=/.test(attrs),'Owner checklist jumps must stay in the same tab');
    } else {
      assert(appLinks.includes(href)||tutorialLinks.includes(href)||localLinks.has(href),'Unapproved owner destination');
      assert(/\btarget="_blank"/.test(attrs) && /\brel="noopener noreferrer"/.test(attrs) &&
        /\baria-describedby="evidence-tabs"/.test(attrs),'Evidence link lacks safe new-tab or accessible return instructions');
    }
    return href;
  });
  assert.equal(linked.length,appLinks.length+tutorialLinks.length+localLinks.size+jumps.size);
  assert.equal(new Set(linked).size,linked.length,'Duplicate owner destination');
  source=source.replaceAll('{{APP}}',app).replaceAll('{{TUTORIAL}}',tutorial);
  swap('{{REVISION}}',site.revision);
  swap('<!-- OWNER-GAPS -->','<details id="owner-history"><summary>Giới hạn của từng bản đối chiếu cũ</summary><dl>'+
    groups.map(({id},i)=>'<dt>'+id+' · '+ownerGroupNames[i]+'</dt><dd>'+ownerGaps[i]+'</dd>').join('')+'</dl></details>');
  const outcomes=renderOutcomes(report,site===q20OwnerSite);
  swap('<!-- OWNER-OPEN -->',outcomes.open);
  swap('<!-- OWNER-OUTCOMES -->',outcomes.audit);
  const style = [...source.matchAll(/<style>([\s\S]+?)<\/style>/g)];
  assert.equal(style.length,1,'Owner view only allows its static style');
  assert(!/\{\{|\b(?:src|href)\s*=\s*["'](?:\/\/|https:)|<(?:script|iframe|form)\b/i.test(source),'Unexpected owner document dependency');
  return {html:Buffer.from(source),styleHash:createHash('sha256').update(style[0][1]).digest('base64')};
}

async function inspectOwnerBuild() {
  const origin = reviewOrigin(ownerSite.origin);
  const changed = execFileSync('git',['diff','--name-only',ownerSite.revision,'--','.',
    ':(exclude)tools/phase-01/review/check.mjs',':(exclude)tools/phase-01/review/index.html'],{cwd:root,encoding:'utf8'}).trim();
  assert.equal(changed,'','Unexpected tracked changes from the frozen app revision');
  const json = async file=>JSON.parse(await readFile(join(root,file),'utf8'));
  const receipt = await json('test-results/phase-01/output/restored-review.json');
  const cohort = await json(ownerSite.cohort+'/review.json');
  assert.equal(receipt.mode,'review');
  for(const key of ['mode','sourceHash','distHash','signature'])
    assert.equal(cohort[key],key==='mode'?'review':ownerSite[key],'Unexpected frozen cohort '+key);
  const ledger = receipt.roots.dist.sha256;
  assert.equal(receipt.roots.dist.files,64);
  const files = Object.keys(ledger).sort();
  assert.equal(files.length,64);
  assert.deepEqual(files,Object.keys(cohort.files).sort(),'Independent build ledgers disagree');
  for(const path of files){
    assert(/^(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_][A-Za-z0-9_.-]*$/.test(path),'Invalid frozen path');
    assert(fileHash.test(ledger[path]) && ledger[path]===cohort.files[path].sha256,
      'Independent frozen hashes disagree: '+path);
    assert(Number.isSafeInteger(cohort.files[path].bytes) && cohort.files[path].bytes>0,'Invalid frozen byte count');
  }
  async function check(path,file,status=200){
    assert(Object.hasOwn(ledger,file),'Unpinned preview file');
    const response=await fetch(origin+path,{redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(10000)});
    assert.equal(response.status,status,'Unexpected preview status: '+path);
    const bytes=Buffer.from(await response.arrayBuffer());
    assert.equal(bytes.length,cohort.files[file].bytes,'Frozen byte count mismatch: '+path);
    assert.equal(sha256(bytes),ledger[file],'Frozen asset mismatch: '+path);
  }
  for(let i=0;i<files.length;i+=4)
    await Promise.all(files.slice(i,i+4).map(file=>check('/'+(file.endsWith('index.html')?file.slice(0,-10):file),file)));
  await check('/','index.html');
  for(const lang of languageCodes){
    await check('/'+lang+'/?platform=android',lang+'/index.html');
    await check('/'+lang+'/docs/reading/?platform=windows',lang+'/docs/reading/index.html');
  }
  for(const path of ['/owner/','/tools/phase-01/review/','/tools/phase-01/tutorial/']){
    const response=await fetch(origin+path,{redirect:'manual',signal:AbortSignal.timeout(10000)});
    assert.equal(response.status,404,'Private Board path visible on the app: '+path);
    assert(!(await response.text()).includes('id="owner-review"'));
  }
  return {paths:new Set(files.map(path=>'/'+path)),cohort,report:await archivedOutcomes()};
}

async function archivedOutcomes() {
  const outcomes=await readFile(join(root,legacyOutcomePath));
  assert.equal(sha256(outcomes),legacyOutcomeHash,'Owner outcome evidence changed');
  return JSON.parse(outcomes);
}

async function inspectQ20OwnerBuild() {
  const site=q20OwnerSite, origin=reviewOrigin(site.origin);
  const allowedTooling=new Set(['tools/phase-01/review/check.mjs','tools/phase-01/review/q20-owner-copy.mjs',
    'tools/phase-01/review/board.mjs','tools/phase-01/review/groups.mjs',
    'tools/phase-01/tutorial/widgets.mjs','tools/phase-01/tutorial/study.css',
    'tools/phase-01/tutorial/shots.mjs','tools/phase-01/tutorial/check.mjs']);
  const git=args=>execFileSync('git',args,{cwd:root,encoding:'utf8',windowsHide:true});
  assert.equal(git(['merge-base','--is-ancestor',site.revision,'HEAD']),'','Expected accepted app ancestor');
  const changed=git(['diff','--name-only','-z',site.revision,'--','.']).split('\0').filter(Boolean);
  assert(changed.every(name=>allowedTooling.has(name)),'Unexpected tracked difference from accepted Q20: '+changed.filter(name=>!allowedTooling.has(name)));
  const commits=git(['rev-list',site.revision+'..HEAD']).trim().split(/\s+/).filter(Boolean);
  for(const head of commits){
    const files=git(['diff-tree','-m','--no-commit-id','-r','--name-only','-z',head]).split('\0').filter(Boolean);
    assert(files.every(name=>allowedTooling.has(name)),'Only private owner-check tooling may follow the accepted app commit');
  }
  const untracked=git(['ls-files','--others','--exclude-standard','-z','--','.']).split('\0').filter(Boolean);
  assert(untracked.every(name=>allowedTooling.has(name)),'Unexpected untracked files in accepted Q20 checkout');

  const readSealed=async (name, hash)=>{
    assert(fileHash.test(hash) && /^[A-Za-z0-9_.-]+$/.test(name),'Unpinned Q20 receipt');
    const bytes=await readFile(join(root,site.cohort,name));
    assert.equal(sha256(bytes),hash,'Q20 receipt changed: '+name);
    return JSON.parse(bytes);
  };
  const readPinned=name=>readSealed(name,site.seals[name]);
  const [build,review,safe,source,qa,union]=await Promise.all([
    readPinned('build.json'),readPinned('review-manifest.json'),readPinned('safe-manifest.json'),
    readPinned('source-manifest.json'),readPinned('qa-manifest-20261218-0638.json'),
    readPinned('obligation-union-20261218-0638.json'),
  ]);
  const pinnedPath=name=>/^(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_][A-Za-z0-9_.-]*$/.test(name);
  async function verifyInputs(inputs, digest, count) {
    assert.equal(Object.keys(inputs).length,count);
    assert.equal(sha256(JSON.stringify(inputs)),digest,'Q20 input-ledger digest mismatch');
    let queue=[];
    for(const [name,hash] of Object.entries(inputs)){
      assert(/^(?:[A-Za-z0-9_-]+\/|\[lang\]\/)*[A-Za-z0-9_][A-Za-z0-9_.-]*$/.test(name) && fileHash.test(hash),
        'Bad Q20 input: '+name);
      queue.push(readFile(join(root,name)).then(bytes=>assert.equal(sha256(bytes),hash,'Q20 input changed: '+name)));
      if(queue.length===8){await Promise.all(queue);queue=[];}
    }
    await Promise.all(queue);
  }
  assert.equal(source.sourceHash,site.sourceHash);
  assert.equal(source.sourceFiles,120);
  assert.equal(qa.source,site.sourceHash);
  assert.equal(qa.hash,site.qaHash);
  await verifyInputs(source.inputs,site.sourceHash,120);
  await verifyInputs(qa.inputs,site.qaHash,33);

  for(const [manifest,mode,count,images,port,digest,reading] of [
    [review,'review',69,24,43888,site.distHash,['en/docs/reading/index.html','vi/docs/reading/index.html']],
    [safe,'safe',43,0,43889,site.safeHash,[]],
  ]) {
    const {files,...brief}=manifest;
    const expected={mode,sourceHash:site.sourceHash,sourceFiles:120,distHash:digest,fileCount:count,images,reading,port};
    assert.deepEqual(brief,expected);
    assert.deepEqual(build.find(item=>item.mode===mode),expected);
    assert.equal(Object.keys(files).length,count);
    assert.equal(Object.keys(files).filter(name=>name.endsWith('.webp')).length,images);
    assert.deepEqual(Object.keys(files).filter(name=>name.includes('/docs/reading/')),reading);
    assert.equal(sha256(JSON.stringify(files)),digest);
    assert(Object.entries(files).every(([name,hash])=>pinnedPath(name) && fileHash.test(hash)),
      'Unpinned Q20 distribution path or hash');
  }
  assert.equal(build.length,2);
  assert.deepEqual(qa.verified,[
    {mode:'review',port:43888,files:69,dist:site.distHash},
    {mode:'safe',port:43889,files:43,dist:site.safeHash},
  ]);
  assert.equal(union.prod,site.sourceHash);
  assert.equal(union.qa,site.qaHash);
  assert.deepEqual(union.review,{total:369,archivedUntouched:207,rerunAffected:162,
    files:['phase-coverage.spec.ts','phase-errors.spec.ts'],rawFirstFailures:6});
  assert.deepEqual(union.safe,{fresh:357});
  for(const [keys,count] of [[union.unchangedTestIds,207],[union.correctedSuiteTestIds,162],[union.freshSafeIds,357]]){
    assert.equal(keys.length,count);
    assert.equal(new Set(keys).size,count);
  }
  assert.equal(new Set([...union.unchangedTestIds,...union.correctedSuiteTestIds]).size,369);
  assert.deepEqual(Object.keys(union.exactReports).sort(),[
    'review-final-20261218-0638.json','review-focus-20261218-0609.json','safe-final-20261218-0638.json',
  ]);
  const reports=Object.fromEntries(await Promise.all(Object.entries(union.exactReports)
    .map(async ([name,hash])=>[name,await readSealed(name,hash)])));
  for(const [name,count] of [['review-final-20261218-0638.json',162],['safe-final-20261218-0638.json',357]]){
    const report=reports[name],stats=report.stats;
    assert.deepEqual(report.errors,[],'Q20 final report contained global errors');
    assert.deepEqual([stats.expected,stats.skipped,stats.unexpected,stats.flaky],[count,0,0,0],name);
  }

  const files=Object.keys(review.files).sort();
  const localFetch=path=>fetch(origin+path,{redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(10000)});
  async function check(path,name,status=200) {
    assert(Object.hasOwn(review.files,name),'Unpinned Q20 preview file');
    const response=await localFetch(path);
    assert.equal(response.status,status,'Q20 live status: '+path);
    assert.equal(sha256(Buffer.from(await response.arrayBuffer())),review.files[name],'Q20 live bytes: '+path);
  }
  for(let i=0;i<files.length;i+=4)await Promise.all(files.slice(i,i+4).map(name=>check('/'+name,name)));
  await check('/','index.html');
  for(const lang of languageCodes){
    await check('/'+lang+'/?platform=android',lang+'/index.html');
    await check('/'+lang+'/docs/reading/?platform=windows',lang+'/docs/reading/index.html');
  }
  await check('/vi/docs/android/missing/?platform=windows','404.html',404);
  for(const path of ['/owner/','/tools/phase-01/review/','/tools/phase-01/tutorial/','/'+legacyOutcomePath,
    '/'+site.cohort+'/review-manifest.json']){
    const response=await localFetch(path);
    assert.equal(response.status,404,'Private evidence visible on the Q20 app: '+path);
    assert(!(await response.text()).includes('id="owner-review"'));
  }
  return {paths:new Set(files.map(name=>'/'+name)),cohort:review,report:await archivedOutcomes()};
}

function ownerAppPath(url, paths, q20 = false) {
  if(!url.search && paths.has(url.pathname))return true;
  if(url.pathname==='/' && !url.search)return true;
  if(!/^\/(?:vi|en)\/(?:docs\/reading\/|docs\/|download\/|explore\/|demo\/|coming-soon\/|404\/(?:android\/)?)?$/.test(url.pathname))return false;
  const file = url.pathname+'index.html';
  if(!paths.has(file))return false;
  if(!url.search)return true;
  if(/^\/(?:vi|en)\/coming-soon\/$/.test(url.pathname))
    return /^\?(?:platform=(?:android|windows)(?:&topic=(?:terms|privacy|creators))?|topic=(?:terms|privacy|creators)(?:&platform=(?:android|windows))?)$/.test(url.search);
  if(/^\/(?:vi|en)\/docs\/reading\/$/.test(url.pathname)){
    if(q20)return /^\?platform=(?:android|windows)(?:&resume=(?:sheet|actions|mast|footer)-language(?:&parent=part-[0-4])?(?:&expanded=(?:0|1|0%2C1))?(?:&menu=(?:actions|mast)-menu&offset=(?:0|[1-9]\d{0,4}))?)?$/.test(url.search);
    return /^\?platform=(?:android|windows)(?:&resume=(?:sheet|actions|footer)-language(?:&parent=part-[0-4])?(?:&menu=actions-menu&offset=(?:0|[1-9]\d{0,4}))?)?$/.test(url.search);
  }
  return /^\?platform=(?:android|windows)$/.test(url.search);
}

function ownerTutorialPath(url) {
  if(url.pathname==='/')return /^\?(?:player&platform=(?:android|windows)&lang=(?:en|vi)|lang=(?:en|vi)&from=(?:android|windows))$/.test(url.search);
  if(url.search)return false;
  return /^\/(?:study\.css|(?:widgets|shots|timeline)\.mjs|gsap\.js|fonts\/ibm-plex-(?:sans-(?:latin|vietnamese)-(?:400|600)|mono-(?:latin|vietnamese)-600)-normal\.woff2)$/.test(url.pathname);
}

async function probeOwnerRoutes(local,tutorial,site) {
  const result=(origin,path,init)=>fetch(origin+path,{redirect:'manual',signal:AbortSignal.timeout(10000),...init});
  for(const path of ['/owner','/owner/?lang=vi','/owner/?x=1','/owner/%69ndex.html','/owner-outcomes.json','/owner-outcomes-vi.json',
    '/test-results/phase-01/11-2-final-cohort/owner-outcomes.json',
    '/test-results/phase-01/11-2-final-cohort/owner-outcomes-vi.json',
    ...(site===q20OwnerSite?['/q20-owner-copy.mjs','/'+site.cohort+'/review-manifest.json',
      '/'+site.cohort+'/obligation-union-20261218-0638.json']:[])]){
    assert.equal((await result(local,path)).status,404);
  }
  assert.equal((await result(local,'/owner/',{method:'POST'})).status,405);
  const wrongHost=await new Promise((resolve,reject)=>{
    const req=request(local+'/owner/',{headers:{host:'localhost:'+new URL(local).port}},res=>{
      res.resume(); resolve(res.statusCode);
    });
    req.once('error',reject);
    req.setTimeout(10000,()=>req.destroy(Error('Owner Host probe timed out')));
    req.end();
  });
  assert.equal(wrongHost,403);
  for(const path of ['/','/index.html','/?cell=A-wide&width=390','/?group=G03&kind=proposal&width=390']){
    const response=await result(local,path);
    assert.equal(response.status,200);
    const html=await response.text();
    assert(!/(id="owner-review"|phase-01-owner-template|\/owner\/)/.test(html),'Standard Board exposed private entry');
    assert.equal(sha256(html),'1169ff2256555aca08524d30f64d4450c258a8e99790ca55c895e34eb2e95a11','Standard Board bytes changed');
  }
  if(site===q20OwnerSite){
    for(const group of ['G05','G07']){
      const task='/?group='+group+'&kind=proposal&width=';
      for(const width of widths)for(const locale of languageCodes){
        const path=task+width+'&locale='+locale;
        const response=await result(local,path);
        assert.equal(response.status,200,path);
        assert.equal(sha256(await response.text()),'1169ff2256555aca08524d30f64d4450c258a8e99790ca55c895e34eb2e95a11');
        const head=await result(local,path,{method:'HEAD'});
        assert.equal(head.status,200,path);
        assert.equal(await head.text(),'');
      }
      for(const path of [
        task+'390&locale=fr',task+'390&locale=EN',task+'320&locale=vi',task+'390&locale=vi&locale=en',
        task+'390&locale=vi&group='+group,task+'390&locale=vi&os=windows',task+'390&locale=%76i',
        '/?group='+group+'&kind=proposal&locale=vi&width=390','/?group='+group+'&kind=history&width=390&locale=vi',
        '/?group='+group+'&kind=sketch&width=390&locale=en',
      ])assert.equal((await result(local,path)).status,404,path);
    }
    assert.equal((await result(local,'/?group=G04&kind=proposal&width=390&locale=vi')).status,404);
  }
  for(const path of ['/?player&platform=linux&lang=vi','/?player&platform=android&lang=vi&extra=1',
    '/?lang=vi&from=linux','/owner/','/package.json']){
    assert.equal((await result(tutorial,path)).status,404);
  }
}

async function verifyLiveOwnerBoard(browser,page,local,e) {
  const control=(root,name)=>root.locator('#controls select[name='+name+']');
  const fr=(root,group,w)=>root.frameLocator('[data-key="'+group+'-proposal-'+w+'"] iframe');
  const readonly='[data-test=share-address]', openLink='[data-test=share-open]';
  const copy=name=>({
    en:{title:'Local preview link',notice:'Opens only on this computer. The link keeps the language and device, not the paused state. It does not transfer to another device or start an installer.',open:'Open local preview in a new tab',guide:name==='Windows'?'See Windows pre-installation checks':'Open the Android setup guide'},
    vi:{title:'Liên kết xem nội bộ',notice:'Chỉ mở trên máy này. Liên kết giữ ngôn ngữ và thiết bị, không giữ trạng thái tạm dừng. Không chuyển sang thiết bị khác hay mở trình cài đặt.',open:'Mở bản xem nội bộ trong tab mới',guide:name==='Windows'?'Xem kiểm tra trước khi cài Windows':'Mở hướng dẫn thiết lập Android'},
  });
  for(const [locale,w,h] of [['en',390,844],['vi',1440,900]]){
    // Popup documents inherit their browser context's true viewport, not a
    // page-local resize. The shared fixture width is not an emulation knob.
    const context=await browser.newContext({viewport:{width:w,height:h},serviceWorkers:'block',
      acceptDownloads:false,reducedMotion:'reduce'});
    const unexpected=[];
    await context.route('**/*',route=>{
      const req=route.request(), address=new URL(req.url());
      if(req.method()==='GET' && address.origin===local.origin && local.allows(address.pathname+address.search))
        return route.continue();
      unexpected.push(req.method()+' '+req.url());return route.abort('blockedbyclient');
    });
    context.on('page',p=>{
      p.on('pageerror',error=>unexpected.push(error.message));
      p.on('download',item=>unexpected.push('Unexpected download '+item.suggestedFilename()));
    });
    try{
      const checklist=await context.newPage();
      assert.equal((await checklist.goto(local.origin+'/owner/'))?.status(),200);
      await checklist.locator('#owner-compare > summary').press('Enter');
      const [board]=await Promise.all([context.waitForEvent('page'),checklist.locator('#comparison-board').press('Enter')]);
      await e(board).toHaveURL(local.origin+'/');
      await control(board,'group').selectOption('G05');
      await control(board,'width').selectOption(String(w));
      await control(board,'locale').selectOption(locale);
      const source=fr(board,'G05',w);
      for(const os of (w===390?['windows','android']:['android','windows'])){
        const names=copy(os==='windows'?'Windows':'Android')[locale];
        await e(source.locator('html')).toHaveAttribute('lang',locale);
        await source.locator('[data-test=primary]').selectOption(os);
        assert.deepEqual(await source.locator('.fixture').evaluate(()=>[innerWidth,innerHeight]),[w,h]);
        const details=source.locator('details:has('+readonly+')');
        const summary=details.locator('summary');
        await e(summary).toHaveText(names.title);
        if(await details.getAttribute('open')===null)await summary.press('Enter');
        await e(details).toHaveAttribute('open','');
        await e(details.getByText(names.notice,{exact:true})).toBeVisible();
        const share=source.locator(readonly), anchor=source.locator(openLink);
        const sourcePause=source.locator('[data-test=pause]');
        await e(sourcePause).toHaveAttribute('aria-pressed','false');
        await sourcePause.press('Enter');
        await e(sourcePause).toHaveAttribute('aria-pressed','true');
        const url=local.origin+'/?group=G05&kind=proposal&width='+w+'&locale='+locale+'#'+os;
        await e(share).toHaveAttribute('readonly','');
        await e(share).toHaveValue(url);
        await e(anchor).toHaveAttribute('href',url);
        await e(anchor).toHaveAttribute('target','_blank');
        await e(anchor).toHaveAccessibleName(names.open);
        const rel=(await anchor.getAttribute('rel')).split(/\s+/);
        assert(rel.includes('noopener') && rel.includes('noreferrer'));
        const tabs=context.pages();
        const [fresh]=await Promise.all([context.waitForEvent('page'),anchor.press('Enter')]);
        try {
          assert(!tabs.includes(fresh));
          await e(fresh).toHaveURL(url);
          await e(fresh.locator('html')).toHaveAttribute('lang',locale);
          await e(fresh.locator('.fixture')).toHaveAttribute('data-kind','proposal');
          await e(fresh.locator('[data-test=primary]')).toHaveValue(os);
          await e(fresh.locator('.fixture-device-status [data-device-status='+os+']')).toBeVisible();
          assert.deepEqual(await fresh.locator('.fixture').evaluate(()=>[innerWidth,innerHeight,window.opener===null]),[w,h,true]);
          await e(fresh.locator('[data-test=pause]')).toHaveAttribute('aria-pressed','false');
          const guide=fresh.getByRole('link',{name:names.guide,exact:true});
          const path='/?group=G07&kind=proposal&width='+w+'&locale='+locale+'#'+os;
          await e(guide).toBeVisible();
          await e(guide).toHaveAttribute('href',path);
          assert.equal(await guide.getAttribute('target'),null,'G07 guide should follow the ordinary local link');
          const [guideResponse]=await Promise.all([
            fresh.waitForResponse(res=>res.request().isNavigationRequest() && res.url()===local.origin+path.split('#')[0]),
            guide.press('Enter'),
          ]);
          assert.equal(guideResponse.status(),200);
          await e(fresh).toHaveURL(local.origin+path);
          await e(fresh.locator('html')).toHaveAttribute('data-group','G07');
          await e(fresh.locator('html')).toHaveAttribute('lang',locale);
          await e(fresh.locator('.fixture .steps')).toHaveCount(1);
          await e(fresh.locator('.fixture-device-status,[data-test=pause]')).toHaveCount(0);
          const selected=fresh.locator('.steps > div > h2'), english=locale==='en';
          if(os==='windows'){
            await e(selected).toHaveText(english?'Windows · Check the Windows download status':'Windows · Kiểm tra bản tải Windows');
            await e(fresh.locator('#windows-status-step-1 h2')).toHaveText(english?'1. Select Windows':'1. Chọn Windows');
            await e(fresh.locator('#windows-status-step-2 h2')).toHaveText(english?'2. Read the release status':'2. Đọc tình trạng phát hành');
            await e(fresh.locator('#windows-status-step-2 p')).toHaveText(english?
              'Read the release information before looking for an installer. Nothing is available from this example.':
              'Đọc thông tin phát hành trước khi tìm trình cài đặt. Ví dụ này không cung cấp tệp tải.');
            await e(fresh.locator('[download]')).toHaveCount(0);
            await e(fresh.locator('#windows-status-step-3 h2')).toHaveText(english?'3. Return to Help or Download':'3. Quay về Trợ giúp hoặc Download');
          } else {
            await e(selected).toHaveText(english?'Android · Preview a wallpaper in Library':'Android · Xem trước hình nền trong Library');
            await e(fresh.locator('#wallpaper-step-1 h2')).toHaveText(english?'1. Open Library and Wallpaper':'1. Mở Library và chọn Wallpaper');
            await e(fresh.locator('#wallpaper-step-2 h2')).toHaveText(english?'2. Open Wallpaper Detail':'2. Mở Detail của hình nền');
            await e(fresh.locator('#wallpaper-step-3 h2')).toHaveText(english?'3. Review and leave':'3. Kiểm tra rồi rời bản xem trước');
          }
        } finally { await fresh.close(); }
        await board.bringToFront();
        await e(anchor).toBeFocused();
        await e(sourcePause).toHaveAttribute('aria-pressed','true');
        await e(details).toHaveAttribute('open','');
        assert.deepEqual(context.pages(),tabs);
      }
      await board.close();
      await checklist.bringToFront();
      await e(checklist.locator('#comparison-board')).toBeFocused();
      await e(checklist.locator('#owner-compare')).toHaveAttribute('open','');
      assert.deepEqual(unexpected,[]);
    } finally { await context.close(); }
  }

  {
    await control(page,'group').selectOption('G10');
    await control(page,'width').selectOption('390');
    const frame=fr(page,'G10',390);
    const use=key=>frame.locator('[data-test='+key+']');
    const fixture=use('fixture'), zoom=use('zoom'), framing=use('framing'), note=use('caption'), reset=use('framing-reset');
    const caption=frame.locator('#framing-note'), picture=frame.locator('.fixture-stage .still-surface > img');
    const status=frame.locator('.fixture-status');
    const stored=()=>frame.locator('main').evaluate(()=>{
      const entries=state=>Array.from({length:state.length},(_,i)=>state.key(i)).sort().map(key=>[key,state.getItem(key)]);
      return [entries(localStorage),entries(sessionStorage)];
    });
    const state=async()=>{
      const crop=await picture.evaluate(img=>({scale:img.style.scale,origin:img.style.transformOrigin}));
      return [await zoom.inputValue(),await framing.inputValue(),await note.inputValue(),await caption.textContent(),
        await caption.isVisible(),crop.scale,crop.origin];
    };
    await e(fixture).toHaveValue('normal');
    await e.poll(()=>picture.evaluate(img=>img.complete&&img.naturalWidth>0)).toBe(true);
    const storage=await stored(), original=await frame.locator('.fixture').elementHandle();
    assert(original);
    await zoom.press('ArrowRight');
    await framing.selectOption('left');
    await note.pressSequentially('First caption');
    await note.press('Enter');
    await e(framing).toBeFocused();
    await note.fill('');
    await note.pressSequentially('Second draft');
    const adjusted=['110','left','Second draft','First caption',true,'1.1','left center'];
    await e.poll(state).toEqual(adjusted);
    await fixture.selectOption('long');
    assert(!(await original.evaluate(el=>el.isConnected)),'G10 fixture did not genuinely remount');
    await e(fixture).toBeFocused();
    await e(fixture).toHaveValue('long');
    await e.poll(state).toEqual(adjusted);
    await e(frame.locator('.demo-editor output')).toHaveText('110%');
    await note.press('Escape');
    await e(framing).toBeFocused();
    await e.poll(state).toEqual(['110','left','First caption','First caption',true,'1.1','left center']);
    await note.fill('');
    await note.pressSequentially('Third draft');
    const startStatus=await status.textContent();
    await use('primary').press('Enter');
    await e(status).not.toHaveText(startStatus);
    const activeStatus=await status.textContent();
    await reset.press('Enter');
    await e(reset).toBeFocused();
    await e.poll(state).toEqual(['100','center','','',false,'','']);
    await e(frame.locator('.demo-editor output')).toHaveText('100%');
    await e(status).toHaveText(activeStatus);
    await fixture.selectOption('normal');
    await e.poll(state).toEqual(['100','center','','',false,'','']);
    assert.deepEqual(await stored(),storage,'G10 framing must not persist private input in browser storage');
  }
}

async function walkOwner(local, tutorial, paths, report, site) {
  const origin=site.origin, entry=local.origin+'/owner/', q20=site===q20OwnerSite;
  await probeOwnerRoutes(local.origin,tutorial,site);
  const browser=await chromium.launch();
  const checks=[];
  const e=expect.configure({timeout:8000});
  try {
    const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',
      acceptDownloads:false,reducedMotion:'no-preference'});
    const errors=[];
    await context.route('**/*',async route=>{
      const req=route.request();
      const url=new URL(req.url());
      const allowed=req.method()==='GET' && (url.origin===origin ? ownerAppPath(url,paths,q20) :
        url.origin===tutorial ? ownerTutorialPath(url) : url.origin===local.origin ? local.allows(url.pathname+url.search) : false);
      if(allowed)return route.continue();
      errors.push('Unexpected request: '+url.origin+url.pathname+url.search);
      await route.abort('blockedbyclient');
    });
    context.on('page',tab=>{
      tab.setDefaultTimeout(8000);
      tab.on('pageerror',error=>errors.push(error.message));
      tab.on('download',()=>errors.push('Unexpected file download'));
    });
    const portal=await context.newPage();
    let page=portal;
    let evidenceMotion='reduce';
    assert.equal((await portal.goto(entry))?.status(),200);
    const ownerDocument=await portal.locator('#owner-review').elementHandle();
    const awake=()=>page.evaluate(async()=>{
      await document.fonts.ready;
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    });
    const checklistState=()=>portal.evaluate(()=>({
      y:scrollY,focus:document.activeElement?.id,
      disclosures:[...document.querySelectorAll('details[id]')].map(el=>[el.id,el.open]),
      url:location.href,time:performance.timeOrigin,
    }));
    let beforeEvidence;
    const returnToChecklist=async()=>{
      if(page===portal)return;
      const visited=page;
      await visited.close();
      assert(visited.isClosed());
      await portal.bringToFront();
      page=portal;
      await e.poll(checklistState).toEqual(beforeEvidence);
      assert(await ownerDocument.evaluate(el=>el===document.getElementById('owner-review')));
      assert.deepEqual(context.pages(),[portal]);
    };
    const open=async(selector,path)=>{
      await returnToChecklist();
      const link=portal.locator(selector);
      const containing=portal.locator('details[data-evidence]:has('+selector+')');
      const panels=await containing.count();
      assert(panels<=1,'Evidence should have at most one disclosure');
      if(panels===1 && await containing.getAttribute('open')===null){
        const summary=containing.locator(':scope > summary');
        await e(link).toBeHidden();
        await summary.press('Enter');
        await e(summary).toBeFocused();
        await e(containing).toHaveAttribute('open','');
        await e(link).toBeVisible();
      }
      await e(link).toHaveAttribute('target','_blank');
      await link.focus();
      await e(link).toBeFocused();
      beforeEvidence=await checklistState();
      const [visit]=await Promise.all([context.waitForEvent('page'),link.press('Enter')]);
      assert.notEqual(visit,portal);
      assert.deepEqual(context.pages().length,2);
      page=visit;
      await page.emulateMedia({reducedMotion:evidenceMotion});
      await e(page).toHaveURL(path);
      assert(await page.evaluate(()=>window.opener===null),'Evidence tab retained a live opener');
    };
    const switchLanguage=async(selector, locale, resume, hash)=>{
      const pathname='/'+locale+'/docs/reading/';
      const expected=origin+pathname+'?platform=windows'+hash;
      const navigating=page.waitForRequest(req=>req.isNavigationRequest() && new URL(req.url()).pathname===pathname);
      await page.locator(selector).press('Enter');
      const url=new URL((await navigating).url());
      assert.equal(url.searchParams.get('resume'),resume);
      // A request omits the fragment; verify it in the browser's settled URL.
      await e(page).toHaveURL(expected);
      await e(page.locator('html')).toHaveAttribute('lang',locale);
      await e(page.locator('html')).toHaveAttribute('data-os','windows');
      await awake();
      return url;
    };
    const viewportLines=async(selector,last=false)=>e.poll(()=>page.locator(selector).evaluate((element,last)=>{
      const range=document.createRange();
      range.selectNodeContents(element);
      const lines=[...range.getClientRects()].filter(rect=>rect.width>0);
      const line=last?lines.at(-1):lines[0];
      const dock=document.querySelector('.action-bar.docked')?.getBoundingClientRect();
      return !!line && !!dock && line.top>=-1 && line.bottom<=dock.top+1;
    },last)).toBe(true);
    await e(portal.locator('details[data-evidence]:not([open])')).toHaveCount(3);
    await portal.setViewportSize({width:320,height:568});
    await portal.evaluate(()=>{document.documentElement.style.fontSize='200%';});
    await awake();
    const firstFold=await portal.evaluate(()=>{
      const intro=document.querySelector('#reading-brief')?.getBoundingClientRect();
      const links=[...document.querySelectorAll('#article-vi,#article-en')].map(el=>el.getBoundingClientRect());
      return {width:innerWidth,height:innerHeight,font:getComputedStyle(document.documentElement).fontSize,
        scroll:scrollY,fit:document.documentElement.scrollWidth===innerWidth,
        order:!!intro && links.length===2 && links.every(link=>intro.bottom<=link.top),
        full:links.map(link=>link.width>0 && link.height>0 && link.top>=0 && link.bottom<=innerHeight &&
          link.left>=0 && link.right<=innerWidth)};
    });
    assert.deepEqual(firstFold,{width:320,height:568,font:'32px',scroll:0,fit:true,order:true,full:[true,true]},
      'Reading brief and both article actions must fit the initial 320×568 viewport at 200% text');
    await portal.evaluate(()=>{document.documentElement.style.removeProperty('font-size');});
    await portal.setViewportSize({width:390,height:844});
    checks.push('Owner brief precedes both fully visible article actions at 320x568 and 200 percent root text');
    await open('#article-vi',origin+'/vi/docs/reading/?platform=windows');
    await awake();
    assert.deepEqual(await page.evaluate(()=>[innerWidth,innerHeight,scrollY]),[390,844,0]);
    await e(page.locator('main .reading h1')).toHaveText(vi['phase.articleTitle']);
    await e(page.locator('.reading > section')).toHaveCount(5);
    await e(page.locator('.reading > section p')).toHaveCount(10);
    // Actual native wheel input, starting at the top with no preloaded fragment.
    const middle='#paragraph-2-0';
    const distance=await page.locator(middle).evaluate(el=>{
      const box=el.getBoundingClientRect();
      return Math.round(scrollY+box.top+Math.min(74,box.height/2));
    });
    await page.mouse.move(165,360);
    await page.mouse.wheel(0,distance);
    await e(page.locator('.action-bar.docked')).toHaveCount(1);
    await e(page.locator(middle)).toHaveAttribute('data-reading-current','');
    await page.locator('#actions-menu').press('Enter');
    await e(page.locator('#sheet:modal')).toBeVisible();
    await e(page.locator('#sheet-close')).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await e(page.locator('#sheet-language')).toBeFocused();
    const translated=await switchLanguage('#sheet-language','en','sheet-language',middle);
    assert.equal(translated.searchParams.get('menu'),'actions-menu');
    assert.equal(translated.searchParams.get('parent'),'part-2');
    await e(page.locator('#sheet:modal')).toBeVisible();
    await e(page.locator('#sheet-language')).toBeFocused();
    await e(page.locator(middle)).toHaveText(en['phase.articlePathsBody']);
    await page.keyboard.press('Escape');
    await e(page.locator('#sheet:modal')).toHaveCount(0);
    await e(page.locator('#actions-menu')).toBeFocused();
    await viewportLines(middle);
    const backToVi=await switchLanguage('#actions-language','vi','actions-language',middle);
    assert(!backToVi.searchParams.has('menu'));
    await e(page.locator('#actions-language')).toBeFocused();
    await viewportLines(middle);
    checks.push('Real 390x844 VI article top, native mid-scroll, open sheet, EN modal and focus restored, Escape and dock switch to VI');
    const last='#paragraph-4-1';
    const remaining=await page.locator(last).evaluate(el=>Math.round(el.getBoundingClientRect().top-24));
    await page.mouse.move(165,360);
    await page.mouse.wheel(0,remaining);
    await viewportLines(last,true);
    await page.keyboard.press('End');
    await e(page.locator('#site_footer .footer-links > div')).toHaveCount(4);
    await e(page.locator('#site_footer .legal a[href*="topic=privacy"]')).toBeVisible();
    await e(page.locator('#site_footer .legal a[href*="topic=terms"]')).toBeVisible();
    const footerLanguage=page.locator('#footer-language');
    await e(footerLanguage).toBeInViewport({ratio:.99});
    await e(page.locator('#site_footer [data-download]')).toHaveAttribute('href','/vi/download/?platform=windows');
    const previousArticle=page.url();
    const fromFooter=await switchLanguage('#footer-language','en','footer-language',last);
    assert(!fromFooter.searchParams.has('menu'));
    await viewportLines(last,true);
    await e(page.locator('#part-4 :is(a,button)')).toHaveCount(0);
    if(q20){
      const back=page.locator('#part-4 + #reading-back');
      assert.equal(new URL(previousArticle).pathname,'/vi/docs/reading/','N20 must return to the real preceding VI article');
      await e(back).toHaveCount(1);
      await e(back).toHaveAccessibleName(en['phase.articleBack']);
      await e(back).toHaveAttribute('href','/en/docs/?platform=windows');
      assert(await back.evaluate(el=>Boolean(el.compareDocumentPosition(document.getElementById('site_footer')) &
        Node.DOCUMENT_POSITION_FOLLOWING)),'N20 must stay outside the unchanged footer');
      await back.press('Enter');
      await e(page).toHaveURL(previousArticle);
      await page.goForward();
      await e(page).toHaveURL(origin+'/en/docs/reading/?platform=windows'+last);
      await viewportLines(last,true);
    }
    await e(page.locator('#site_footer a[href*="/docs/reading/"]:not([data-language])')).toHaveCount(0);
    await page.locator('.action-bar.docked [data-download]').press('Enter');
    await e(page).toHaveURL(origin+'/en/download/?platform=windows');
    await page.goBack();
    await e(page).toHaveURL(origin+'/en/docs/reading/?platform=windows'+last);
    await viewportLines(last,true);
    checks.push(q20?'Last line above dock, unchanged footer, native language switch and N20 Back then Forward, Windows Download then Back':
      'Last rendered line above dock, four footer groups and policies, footer EN switch, no N20 shortcut, Windows Download then Back');

    evidenceMotion='no-preference';
    await open('#home-en',origin+'/en/?platform=android');
    await e(page.locator('html')).toHaveAttribute('lang','en');
    await open('#home-vi',origin+'/vi/?platform=android');
    await e(page.locator('html')).toHaveAttribute('lang','vi');
    assert.deepEqual(await page.locator('main > section[id]').evaluateAll(nodes=>nodes.map(n=>n.id)),labels);
    const scene=page.locator(q20?'#wallpaper_intro [data-home-opening]':'#wallpaper_intro .opening');
    const lead=page.locator('#wallpaper_intro [data-download]');
    await e(scene).toHaveAttribute('data-ready','android');
    const raw=await scene.locator('img.wallpaper').getAttribute('data-windows');
    assert(raw,'Frozen Windows derivative missing');
    const image=new URL(raw,page.url());
    assert(image.origin===origin && !image.search && !image.hash && paths.has(image.pathname),'Unexpected selected poster URL');
    let releaseFailure, failedRequests=0;
    const held=new Promise(resolve=>{releaseFailure=resolve;});
    const abort=async route=>{failedRequests++; await held; await route.abort('failed');};
    await page.route(image.href,abort);
    try {
      await page.locator('.platforms.intro input[value=windows]').check();
      await e(scene).toHaveAttribute('data-pending','windows');
      if(!q20)await e(scene).toHaveAttribute('data-ready','android');
      await e(scene).toHaveAttribute('aria-busy','true');
      await e(lead).toHaveAttribute('href','/vi/download/?platform=windows');
      releaseFailure();
      await e(scene).toHaveAttribute('data-picture','windows');
      await e(scene).not.toHaveAttribute('data-pending');
      await e(scene).not.toHaveAttribute('data-ready');
      await e(scene.locator('.art.failed')).toHaveCount(1);
      await e(scene.locator('.art.failed')).toBeHidden();
      await e(scene.locator('[data-image-status=unavailable]')).toBeVisible();
      if(q20){
        const fallback=scene.locator('.image-fallback');
        await e(fallback.locator('a')).toHaveCount(1);
        const guide=fallback.getByRole('link',{name:vi['phase.seeGuide'],exact:true});
        await e(guide).toBeVisible();
        await e(guide).toHaveAttribute('href','/vi/docs/?platform=windows#guides');
        await e(fallback.locator('[data-image-status=unavailable]')).toHaveText(vi['phase.imageError'],{useInnerText:true});
        await e(scene.locator('figcaption')).toBeVisible();
        await e(scene.locator('figcaption').locator('[data-for=windows]')).toBeVisible();
      } else await e(scene.locator('.fallback-actions a[href*="/docs/"]')).toBeVisible();
      assert(failedRequests>0,'No selected poster request intercepted');
      await lead.press('Enter');
      await e(page).toHaveURL(origin+'/vi/download/?platform=windows');
      await e(page.locator('html')).toHaveAttribute('data-os','windows');
    } finally {
      releaseFailure();
      await page.unroute(image.href,abort);
    }
    await page.goBack();
    await e(page.locator('html')).toHaveAttribute('data-os','windows');
    checks.push('True Home Android poster, selected Windows image held then failed, explanation/recovery and Windows Download preserved');
    await open('#home-compare',origin+'/vi/?platform=android#device_comparison');
    await e(page.locator('#device_comparison h2')).toBeInViewport();
    await page.emulateMedia({reducedMotion:'reduce'});
    await e(page.locator('html')).toHaveAttribute('data-motion','reduce');
    await page.locator('.platforms.compare input[value=windows]').check();
    await e(page.locator('#device_comparison [data-scene]')).toHaveAttribute('data-ready','windows');
    assert.equal(await page.evaluate(()=>document.getAnimations().filter(anim=>/vixie:match-(?:cut|seam)/.test(anim.id)).length),0);
    if(q20){
      const selected=page.locator('#device_comparison [data-scene] img.wallpaper');
      await e.poll(()=>selected.evaluate(img=>img.complete && img.naturalWidth>0 &&
        img.currentSrc===new URL(img.dataset.windows,location.href).href)).toBe(true);
      await e(page.locator('[data-gsap-cinema],[data-anime-type],[data-cinema-retained]')).toHaveCount(0);
    }
    await open('#waiting',origin+'/vi/coming-soon/?topic=terms');
    await e(page.locator('html')).toHaveAttribute('data-topic','terms');
    await e(page.locator('[data-topic-copy=terms]')).toBeVisible();
    await open('#not-found',origin+'/vi/404/android/');
    await e(page.locator('[data-error-kind=android] .release-actions a[href*="/docs/"]').first()).toBeVisible();
    if(q20){
      await e(page.locator('main h1')).toHaveText(vi['phase.androidMissing']);
      await e(page.locator('main .error-reason[lang=vi]').getByRole('link',{name:vi['phase.openHelp'],exact:true})).toBeVisible();
    }
    checks.push('Home compare and decoded Windows still in reduced motion, named waiting topic and Android recovery');
    evidenceMotion='reduce';
    await open('#comparison-board',local.origin+'/');
    await page.locator('#controls select[name=group]').selectOption('all');
    assert.deepEqual(await page.locator('#studies article:not([hidden])').evaluateAll(nodes=>
      [...new Set(nodes.map(n=>n.dataset.group))].sort()),groupIds);
    await page.locator('#controls select[name=locale]').selectOption('en');
    await e(page.frameLocator('[data-key="G03-proposal-390"] iframe').locator('html')).toHaveAttribute('lang','en');
    if(q20){
      await verifyLiveOwnerBoard(browser,page,local,e);
      checks.push('G05 trusted local-only EN/VI preview tabs and real A2/W1 guide paths; G10 framing/caption continuity, native Reset and no storage');
    }
    await open('#failure-example',local.origin+'/?group=G03&kind=proposal&width=390');
    await page.locator('[data-test=fixture]').selectOption('failed');
    await e(page.locator('[data-test=reason]')).toHaveValue('failed');
    await e(page.locator('[data-test=recover]')).toBeEnabled();
    await e(page.locator('.fixture-status')).toBeVisible();
    await returnToChecklist();
    const history=portal.locator('#owner-history');
    await history.locator('summary').press('Enter');
    await e(history).toHaveAttribute('open','');
    for(const os of devices)for(const lang of languageCodes){
      await open('#tutorial-'+os+'-'+lang,tutorial+'/?player&platform='+os+'&lang='+lang);
      await page.waitForFunction(()=>window.tutorial?.ready);
      assert.equal(await page.evaluate(async()=>window.tutorial.ready),true);
      await returnToChecklist();
      await e(history).toHaveAttribute('open','');
    }
    for(const lang of languageCodes){
      await open(lang==='vi'?'#character':'#character-en',tutorial+'/?lang='+lang+'&from=android#character');
      await e(page.locator('#app[data-branch=character]')).toBeVisible();
    }
    checks.push('Board G01–G10, EN proposal and G03 failure; four Tutorial OS/locale tracks and two separate Character routes');
    await open('#article-en',origin+'/en/docs/reading/?platform=windows');
    assert.deepEqual(await page.evaluate(()=>[innerWidth,innerHeight,scrollY]),[390,844,0]);
    if(q20){
      const back=page.locator('#reading-back');
      await page.keyboard.press('End');
      await e(page.locator('.action-bar.docked')).toHaveCount(1);
      await e(page.locator('#footer-language')).toBeInViewport({ratio:.99});
      await e(back).toHaveAccessibleName(en['phase.articleBackToHelp']);
      await e(back).toHaveAttribute('href','/en/docs/?platform=windows');
      await back.press('Enter');
      await e(page).toHaveURL(origin+'/en/docs/?platform=windows');
      checks.push('Fresh noopener article at native End opens localized Help with preserved Windows choice');
    }
    await returnToChecklist();
    await e(portal.locator('#article-en')).toBeFocused();
    await portal.locator('#jump-send').press('Enter');
    await e(portal).toHaveURL(entry+'#send-review-title');
    await e(portal.locator('#send-review-title')).toBeFocused();
    await e(portal.locator('#owner-review form')).toHaveCount(0);
    await e(portal.locator('#open-title')).toBeVisible();
    const pending=portal.locator('#owner-open-items');
    const summary=pending.locator('summary');
    const expected=report.groups.flatMap(group=>group.rows).filter(row=>row.disposition!=='clear');
    assert.equal(expected.length,11,'Open review count no longer matches the pinned cohort');
    await e(summary).toContainText('11');
    await e(pending.locator('[data-pending-reason]').first()).toBeHidden();
    await summary.press('Enter');
    await e(summary).toBeFocused();
    await e(pending).toHaveAttribute('open','');
    await e(pending.locator('[data-pending-reason]')).toHaveText(expected.map(row=>row.issueVi));
    await e(pending.locator('li[data-pending-score=unscored]').first()).toBeVisible();
    assert(await portal.locator('#open-title').evaluate(el=>!!(el.compareDocumentPosition(
      document.querySelector('#outcomes-title'))&Node.DOCUMENT_POSITION_FOLLOWING)));
    if(q20){
      const evidenceRows=portal.locator('[data-disposition]');
      for(const text of await evidenceRows.allTextContents())assert(text.includes('Lưu trữ trước Q20'));
    }
    checks.push('Keyboard opens collapsed evidence groups and 11 '+(q20?'archived ':'')+'Vietnamese reasons; evidence tabs close to unchanged checklist focus, scroll and disclosures; native feedback jump, no form');
    assert.deepEqual(errors,[],'Local walkthrough had disallowed requests, script errors or downloads');
    return checks;
  } finally { await browser.close(); }
}

async function ownerMain(keepOpen, site = ownerSite) {
  const q20=site===q20OwnerSite;
  const verified=await (q20?inspectQ20OwnerBuild():inspectOwnerBuild());
  const sourceCopy=q20?(await import('./q20-owner-copy.mjs')).ownerQ20Copy:source=>source;
  assert.equal(typeof sourceCopy,'function');
  const {startStudy}=await import('../tutorial/check.mjs');
  const tutorial=await startStudy();
  try {
    const local=await listen({tutorial:reviewOrigin(tutorial.origin),report:verified.report,keepOpen,site,sourceCopy});
    try {
      const checks=await walkOwner(local,tutorial.origin,verified.paths,verified.report,site);
      if(q20)console.log('OWNER Q20 PASS '+JSON.stringify({revision:site.revision,sourceHash:site.sourceHash,
        distHash:site.distHash,qaHash:site.qaHash,matchedFiles:verified.paths.size,checks,archivedOutcomes:ownerSite.revision,
        open:['owner decisions for remaining surfaces','independent missing scores','physical devices','rights','release','host']}));
      else console.log('OWNER PASS '+JSON.stringify({revision:site.revision,distHash:verified.cohort.distHash,
        signature:verified.cohort.signature,matchedFiles:verified.paths.size,checks,
        open:['N20','owner visual and content decisions','independent open scores','physical devices','rights','release','host']}));
      if(keepOpen){
        console.log('VixieAI private owner review '+local.origin+'/owner/ (same Windows computer; Ctrl+C to close)');
        const stop=join(output,'owner-stop-'+randomUUID());
        console.log('OWNER LEASE '+JSON.stringify({pid:process.pid,stop}));
        let timer, done;
        try {
          await new Promise(resolve=>{
            done=resolve;
            process.once('SIGINT',done);process.once('SIGTERM',done);
            timer=setInterval(()=>{if(existsSync(stop))done();},300);
          });
        } finally {
          clearInterval(timer);
          if(done){process.removeListener('SIGINT',done);process.removeListener('SIGTERM',done);}
        }
      }
    } finally { await local.close(); }
  } finally { await tutorial.close(); }
}

const args = process.argv.slice(2).join(' ');
if (['--owner','--owner-q20'].includes(process.argv[2])) {
  assert(process.argv.length===3 || (process.argv.length===4 && process.argv[3]==='--keep-open'),
    'Use --owner [--keep-open] or --owner-q20 [--keep-open] with its frozen local preview');
  await ownerMain(process.argv.length===4,process.argv[2]==='--owner-q20'?q20OwnerSite:ownerSite);
} else if (/^--interrupt-probe ALL-\d+-\d+$/.test(args) && process.send) {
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

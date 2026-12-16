import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';
import { once } from 'node:events';
import { chromium } from '@playwright/test';
import { advance, buildRef, character, copy, pilotCopy, pilotShots, shots, sources, validate, validatePilot, wallpaper } from './shots.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../..');
const files = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/index.html', ['index.html', 'text/html; charset=utf-8']],
  ['/study.css', ['study.css', 'text/css; charset=utf-8']],
  ['/widgets.mjs', ['widgets.mjs', 'text/javascript; charset=utf-8']],
  ['/shots.mjs', ['shots.mjs', 'text/javascript; charset=utf-8']],
  ['/timeline.mjs', ['timeline.mjs', 'text/javascript; charset=utf-8']],
  ['/gsap.js', [resolve(root, 'node_modules/gsap/dist/gsap.min.js'), 'text/javascript; charset=utf-8']],
]);
for (const face of ['sans', 'mono']) {
  for (const weight of face === 'sans' ? [400,600] : [600]) {
    for (const language of ['latin', 'vietnamese']) {
      const family = 'ibm-plex-' + face;
      const name = [family, language, weight, 'normal'].join('-') + '.woff2';
      files.set('/fonts/' + name, [resolve(root, 'node_modules/@fontsource', family, 'files', name), 'font/woff2']);
    }
  }
}

function allowedPath(raw) {
  if (files.has(raw)) return raw;
  const match = /^(\/|\/index\.html)\?player(?:&platform=(?:android|windows))?(?:&lang=(?:en|vi))?(?:&aspect=(?:portrait|landscape))?(?:&render=1)?$/.exec(raw);
  const tracer = /^(\/|\/index\.html)\?lang=(?:en|vi)&from=(?:android|windows)$/.exec(raw);
  return match?.[1] ?? tracer?.[1];
}

// No generic directory server, project artifact tree, remote requests or catch-all fallback.
export async function startStudy() {
  const allowed = new Map();
  for (const [url, [path, type]] of files) {
    allowed.set(url, { bytes: await readFile(resolve(here, path)), type });
  }
  const server = createServer((request, response) => {
    const file = allowed.get(allowedPath(request.url));
    if (request.headers.host !== server.address().address + ':' + server.address().port ||
        request.method !== 'GET' || !file) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, {
      'Content-Type': file.type,
      'Content-Security-Policy': "default-src 'none'; style-src 'self'; script-src 'self'; font-src 'self'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    }).end(file.bytes);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    origin: 'http://127.0.0.1:' + server.address().port,
    close: () => new Promise((done, reject) => {
      server.close(error => error ? reject(error) : done());
      server.closeAllConnections();
    }),
  };
}

function checkShots() {
  for (const locale of ['en', 'vi']) {
    for (const branch of ['wallpaper', 'character']) {
      const script = validate(shots(branch, locale), branch);
      for (const cue of script) {
        assert.equal(cue.buildRef, buildRef);
        assert.equal(cue.sourceWidget, sources[cue.id]);
      }
    }
  }
  function mutate(index, patch) {
    const sheet = shots('wallpaper', 'en');
    Object.assign(sheet[index], patch);
    return () => validate(sheet, 'wallpaper');
  }
  assert.throws(mutate(1, { predecessor: 'companion' }), /predecessor/);
  assert.throws(mutate(1, { itemId: character.id }), /itemId/);
  assert.throws(mutate(1, { startFrame: 209 }), /startFrame/);
  assert.throws(mutate(0, { targetId: 'favorite' }), /targetId/);
  assert.throws(mutate(2, { evidenceLevel: 'device-approved' }), /evidenceLevel/);
  assert.throws(mutate(2, { nextState: 'activated' }), /nextState/);
  assert.throws(() => advance('library', 'select-wallpaper', character), /Unverified/);
  assert.throws(() => advance('companion', 'open-apply', wallpaper), /Unverified/);
  assert.throws(() => advance('apply', 'activate', wallpaper), /Unverified/);
  assert.throws(() => advance('detail', 'open-apply', character), /Unverified/);
  const fake = shots('character', 'en');
  fake[1].nextState = 'apply';
  assert.throws(() => validate(fake,'character'), /nextState/);
  assert.equal(advance('library', 'select-character', character), 'companion');
  assert.equal(advance('library', 'select-wallpaper', wallpaper), 'detail');
  assert.equal(advance('detail', 'open-apply', wallpaper), 'apply');
  const broken = shots('wallpaper', 'en');
  delete broken[1];
  assert.throws(() => validate(broken, 'wallpaper'), /schema/);
  assert.equal(shots('character', 'en')[1].itemId, null);
  assert.equal(shots('wallpaper', 'en').at(-1).endFrame, 465);
}

async function target(page, id) {
  const locator = page.locator('[data-target="' + id + '"]');
  await locator.scrollIntoViewIfNeeded();
  const point = await locator.evaluate(async button => {
    const { targetPoint } = await import('./widgets.mjs');
    const point = targetPoint(button);
    if (document.elementFromPoint(point.x, point.y)?.closest('button') !== button) {
      throw Error('Action point occluded: ' + button.dataset.target);
    }
    return point;
  });
  await page.touchscreen.tap(point.x, point.y);
}

async function geometry(page, expectedWidth) {
  const columns = expectedWidth >= 1060 ? 3 : expectedWidth >= 620 ? 2 : 1;
  const mobile = columns === 1;
  const result = await page.evaluate(() => {
    const bounds = selector => document.querySelector(selector).getBoundingClientRect().toJSON();
    return {
      grid: bounds('.grid'), first: bounds('.object'), art: bounds('.art'),
      next: bounds('.sample-c'), favorite: bounds('.favorite'),
      columns: getComputedStyle(document.querySelector('.grid')).gridTemplateColumns.split(' ').length,
    };
  });
  const { grid, first, art, favorite, next } = result;
  const near = (a, b) => assert.ok(Math.abs(a - b) < .06, a + ' != ' + b);
  near(grid.width, expectedWidth);
  assert.equal(result.columns, columns);
  near(first.width, (expectedWidth - columns + 1) / columns);
  near(first.height, mobile ? 166 : 304);
  near(art.width, mobile ? .42 * first.width : first.width);
  near(art.height, mobile ? 166 : 155);
  near(favorite.top - first.top, mobile ? 8 : 10);
  near(first.right - favorite.right, mobile ? 8 : 10);
  near(favorite.height, mobile ? 34 : 36);
  near(favorite.width, favorite.height);
  near(mobile ? next.top - first.bottom : next.left - first.right, 1);
}

async function visibleBetweenBars(page, selector) {
  const hidden = await page.locator(selector).evaluateAll(elements => {
    if (!elements.length) throw Error('Nothing to inspect');
    return elements.filter(element => {
      const box = element.getBoundingClientRect();
      const x = box.left + box.width / 2;
      return [box.top + 1, box.bottom - 1].some(y => !element.contains(document.elementFromPoint(x, y)));
    }).map(el => el.textContent.trim());
  });
  assert.deepEqual(hidden, [], 'Obscured content: ' + hidden.join(', '));
}

async function tabTo(page, id) {
  // The simulated app gets focus after a route change. Traverse real stops,
  // including the horizontally scrollable tab strip, without forcing focus.
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('Tab');
    const current = await page.evaluate(() => document.activeElement.dataset.target);
    if (current === id) {
      await visibleBetweenBars(page, ':focus');
      return;
    }
  }
  assert.fail('Keyboard target not reached: ' + id);
}

async function checkLibrary(page, origin) {
  page.setDefaultTimeout(5000);
  const app = page.locator('#app');
  const state = async id => {
    await page.locator('#app[data-screen="' + id + '"]').waitFor();
    assert.ok(await page.locator('#notice').isVisible());
    assert.ok((await page.locator('#source').textContent()).includes(sources[id].split('#')[1]));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), id + ' overflows');
  };
  const open = page.locator('[data-target="open-apply"]');
  for (const [width, targetWidth] of [[651,619],[652,620],[1200,1059],[1200,1060]]) {
    await page.setViewportSize({ width, height: 990 });
    await page.goto(origin);
    await state('library');
    await page.evaluate(() => document.fonts.ready);
    // Grid breakpoints use layout space, not viewport. Constrain the route to exact
    // logical px for the two wide probes (4vw insets otherwise yield fractions).
    if (targetWidth > 1000) {
      await page.locator('.route').evaluate((route, w) => {
        route.style.maxWidth = (w + 96) + 'px';
      }, targetWidth);
    }
    await geometry(page, targetWidth);
    await page.locator('.signal-night .favorite').click();
    await state('library');
    assert.equal(await page.locator('#caption').textContent(), copy.en.favorite);
    await target(page, 'select-wallpaper');
    await state('detail');
    assert.equal(await app.locator('[data-item]').getAttribute('data-item'), wallpaper.id);
    assert.ok(await app.getByText('Ready to apply', {exact:true}).isVisible());
    assert.equal(await open.textContent(), 'Apply wallpaper');
    await target(page, 'open-apply');
    await state('apply');
    assert.equal(await app.locator('[data-item]').getAttribute('data-item'), wallpaper.id);
    assert.ok(await app.getByText('HOME SCREEN', {exact:true}).isVisible());
    assert.equal(await app.getByText('APPLY NOW', {exact:true}).getAttribute('aria-disabled'), 'true');
    await app.getByText('APPLY NOW', {exact:true}).dispatchEvent('click');
    await state('apply');
    const maxWidth = width >= 1200 ? 1100 : width >= 900 ? 900 : 720;
    for (const selector of ['.apply','.stop']) {
      const box = await app.locator(selector).boundingBox();
      assert.equal(box.width, Math.min(width, maxWidth));
      assert.equal(box.x, (width - box.width) / 2);
    }
    await app.locator('[data-target="cancel-arrow"]').click();
    await state('detail');
    await target(page, 'open-apply');
    await app.getByRole('button', { name:'CANCEL' }).click();
    await state('detail');
    await app.locator(width <= 720 ? '[data-target="back-arrow"]' : '[data-target="back"]').click();
    await state('library');
    await target(page, 'select-character');
    await state('companion');
    assert.equal(await app.locator('[data-item], [data-target="open-apply"]').count(), 0);
    assert.doesNotMatch(await app.innerText(), /apply|clover/i);
    assert.ok(await app.getByText('No active companion').isVisible());
    console.log('Grid, hit targets, detail and separate branches OK:', targetWidth);
  }
  const output = resolve(root, 'test-results/phase-01/tutorial');
  await mkdir(output, { recursive: true });
  for (const width of [320,390,720,721,899,900,1440]) {
    const appearance = width === 1440 ? 'dark' : 'light';
    await page.emulateMedia({ colorScheme: appearance });
    const capture = async (screen) => {
      if (![320,390,721,1440].includes(width)) return;
      await page.evaluate(() => document.fonts.ready);
      const name = [screen, width, appearance].join('-');
      const pair = screen === 'apply' || screen === 'detail';
      assert.equal(await page.evaluate(() => window.scrollY), 0);
      await page.screenshot({ path: resolve(output, name + '.png'), fullPage: !pair });
      if (!pair) return;
      if (width <= 390) {
        await visibleBetweenBars(page, screen === 'detail'
          ? '.identity, .ready, [data-target="open-apply"]' : '.sample, .tile[data-item], .stop button');
      }
      if (width === 1440 && screen === 'detail') await visibleBetweenBars(page, '[data-target="open-apply"]');
      if (width <= 390 && screen === 'detail') {
        await page.locator('.intro').evaluate(node => node.scrollIntoView({block:'center'}));
        await visibleBetweenBars(page, '.intro strong, .intro p');
        await page.screenshot({path: resolve(output, name + '-middle.png')});
      }
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await page.screenshot({ path: resolve(output, name + '-bottom.png') });
      if (width <= 390) {
        await visibleBetweenBars(page, screen === 'detail'
          ? '.ranges p, .track, .modes, [data-target="open-apply"]'
          : '.tile.chosen, .tile.chosen ~ .tile, .stop button');
      }
    };
    await page.setViewportSize({ width, height: 844 });
    await page.goto(origin);
    await state('library');
    await page.locator('#language').click();
    assert.equal(await page.locator('#notice').textContent(), copy.vi.notice);
    await page.evaluate(() => document.fonts.ready);
    for (const control of await page.locator('.tools button').all()) {
      const {width, height} = await control.boundingBox();
      assert.ok(width >= 48 && height >= 48);
    }
    await capture('library');
    await page.locator('[data-target="select-wallpaper"]').press('Enter');
    await state('detail');
    await capture('detail');
    if (width > 720 && width < 900) {
      assert.equal(await open.count(), 0);
      assert.equal(await page.locator('#caption').textContent(), copy.vi.gap);
    } else {
      assert.ok(await open.isVisible());
      await tabTo(page, 'back');
      await tabTo(page, 'open-apply');
      await page.keyboard.press('Enter');
      await state('apply');
      assert.equal(await page.locator('#caption').textContent(), copy.vi.applyText);
      await capture('apply');
      await tabTo(page, 'cancel');
    }
    await page.locator('#restart').press('Enter');
    await state('library');
    await page.locator('[data-target="select-character"]').press('Enter');
    await state('companion');
    await capture('companion');
  }
  await page.setViewportSize({width:390, height:844});
  await page.emulateMedia({colorScheme:'light'});
  await page.goto(origin + '/?lang=vi&from=android#character');
  await state('library');
  for (const locale of ['vi', 'en']) {
    const [first] = shots('character', locale);
    const cue = copy[locale][first.cueKey];
    const transcript = copy[locale][first.transcriptKey];
    assert.match(cue, /Clover/);
    assert.doesNotMatch(cue + transcript, /Sea Glass/);
    assert.equal(await page.locator('#cue').textContent(), cue);
    assert.equal(await page.locator('#caption').textContent(), transcript);
    await page.locator('#language').click();
  }
  assert.equal(await app.locator('button:enabled').count(), 1);
  for (const item of [character, wallpaper]) {
    const content = await app.locator('.' + item.id + ' .art').evaluate(art => getComputedStyle(art, '::after').content);
    assert.equal(content === 'none', item !== character);
  }
  await page.screenshot({path:resolve(output,'character-390-light.png'), fullPage:true});
  await target(page, 'select-character');
  await state('companion');
  assert.equal(await app.locator('[data-item], [data-target="open-apply"]').count(), 0);
  assert.ok(await page.evaluate(() => [...document.fonts].some(font => font.status === 'loaded')));
}

async function checkPilot(context, origin) {
  const page = await context.newPage();
  for (const platform of ['android','windows']) for (const locale of ['vi','en']) {
    const expected = validatePilot(pilotShots(platform,locale));
    const aspect = platform === 'android' ? 'portrait' : 'landscape';
    const size = aspect === 'portrait' ? {width:1080,height:1920} : {width:1920,height:1080};
    await page.setViewportSize(size);
    const url = origin + '/?player&platform=' + platform + '&lang=' + locale + '&aspect=' + aspect + '&render=1';
    await page.goto(url);
    await page.evaluate(() => window.tutorial.ready);
    assert.equal(await page.locator('#pilot-chip').textContent(),pilotCopy[locale].simulation);
    assert.deepEqual(await page.locator('#capture').boundingBox(),{x:0,y:0,...size});
    const take = frame => page.evaluate(n => {
      const api = window.tutorial;
      api.seek(n);
      const scene = document.querySelector('#capture .pilot-scene:not([hidden])');
      return {
        frame:api.frame, scene:scene.dataset.shot,
        text:document.querySelector('#pilot-cue').textContent,
        camera:scene.querySelector('.camera')?.style.transform,
        pointer:scene.querySelector('.film-pointer')?.outerHTML,
      };
    },frame);
    const probes = [0,74,75,202,203,204,209,210,344,345,406,407,408,413,414,464];
    const direct = [];
    for (const frame of probes) direct.push(await take(frame));
    assert.deepEqual(direct.map(item => item.scene),probes.map(frame =>
      expected.find(shot => frame >= shot.startFrame && frame < shot.endFrame).id));
    for (const order of [probes,[...probes].reverse()]) {
      await page.goto(url);
      await page.evaluate(() => window.tutorial.ready);
      for (const frame of order) {
        await page.evaluate(n => {
          const api = window.tutorial;
          const step = Math.sign(n - api.frame);
          for (let i = api.frame; i !== n; i += step) api.seek(i);
        },frame);
        assert.deepEqual(await take(frame),direct[probes.indexOf(frame)],platform+' '+locale+' seek '+frame);
      }
    }
    for (const shot of expected.filter(shot => shot.targetId)) {
      await take(shot.actionFrame);
      const hit = await page.evaluate(targetId => {
        const scene = document.querySelector('.pilot-scene:not([hidden])');
        const pointer = scene.querySelector('.film-pointer');
        const point = pointer.getBoundingClientRect();
        const target = scene.querySelector('[data-target="' + targetId + '"]');
        const visual = target.querySelector('.art') ?? target;
        const favorite = scene.querySelector('.signal-night .favorite');
        const within = el => {
          const rect = el?.getBoundingClientRect();
          return !!rect && point.x >= rect.left && point.x <= rect.right && point.y >= rect.top && point.y <= rect.bottom;
        };
        return [within(target),within(visual),within(scene),within(favorite),Number(pointer.style.opacity)>.8];
      },shot.targetId);
      assert.deepEqual(hit,[true,true,true,false,true],platform+' '+shot.id+' hit');
      if (platform === 'android' && shot.id === 'action') {
        const active = page.locator('#capture .pilot-scene:not([hidden])');
        const {y,height} = await active.locator('.intro strong').boundingBox();
        const bar = await active.locator('.mobile-actions').boundingBox();
        assert.ok(y+height <= bar.y, 'Android heading must finish above action bar');
      }
    }
    await take(464);
    const apply = page.locator('.pilot-scene:not([hidden])');
    assert.equal(await apply.getByText('HOME SCREEN',{exact:true}).count(),platform === 'android' ? 1 : 0);
    assert.equal(await apply.getByText('ENABLE WALLPAPER',{exact:true}).count(),platform === 'windows' ? 1 : 0);
    assert.equal(await apply.getByText('APPLY NOW',{exact:true}).getAttribute('aria-disabled'),'true');
    if (platform === 'android') {
      const voice = await apply.locator('.tile.lab').boundingBox();
      const bar = await apply.locator('.stop').boundingBox();
      assert.ok(voice.y+voice.height <= bar.y, 'Android Apply sections must clear its action bar');
    }
    if (platform === 'windows') {
      const {y,height} = await apply.locator('.engine-enable').boundingBox();
      const bar = await apply.locator('.stop').boundingBox();
      const title = await apply.locator('.ghost strong').boundingBox();
      const clip = await apply.boundingBox();
      assert.ok(y+height <= bar.y && title.y >= clip.y, 'Windows title and engine must both clear the crop');
    }
    assert.equal(await page.locator('#capture').getAttribute('inert'),'');
    assert.ok(await page.evaluate(() => [-1,465,203.5,'203'].every(frame => {
      try { window.tutorial.seek(frame); return false; } catch (error) { return error instanceof RangeError; }
    })));
    console.log('Pilot',platform,locale,'0–464 seek, target and platform checks OK');
  }
  await page.setViewportSize({width:390,height:844});
  await page.goto(origin+'/?player&platform=android&lang=vi');
  await page.evaluate(() => window.tutorial.ready);
  assert.equal(await page.locator('#pilot-play').isDisabled(),true);
  assert.equal(await page.locator('#pilot-cards li').count(),5);
  assert.ok(await page.locator('#pilot-links a[href="/?lang=vi&from=android#character"]').isVisible());
  assert.equal(await page.locator('#pilot-replay').textContent(),pilotCopy.vi.restart);
  await page.locator('#pilot-cards button[value="345"]').press('Enter');
  await page.locator('#pilot-next').press('Enter');
  assert.equal(await page.locator('#capture').getAttribute('data-frame'),'414');
  assert.ok(await page.locator('#pilot-next').isDisabled());
  assert.ok(await page.locator('#pilot-seek').evaluate(slider => document.activeElement === slider));
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth),390);
  for (const [selector,key,frame] of [
    ['#pilot-seek','End',464],['#pilot-replay','Enter',0],['#pilot-next','Enter',75],
    ['#pilot-cards button[value="210"]','Enter',210],
  ]) {
    await page.locator(selector).press(key);
    assert.equal(await page.locator('#capture').getAttribute('data-frame'),String(frame));
  }
  assert.ok(await page.evaluate(() => {
    const view = document.getElementById('pilot-viewport');
    const bounds = view.getBoundingClientRect();
    return document.activeElement === view && bounds.top >= -1 && bounds.bottom <= innerHeight + 1;
  }), 'Storyboard choice brings preview into view and places focus there');
  await page.screenshot({path:resolve(root,'test-results/phase-01/tutorial/player-390-vi-storyboard-jump.png')});
  await page.locator('#pilot-return').press('Enter');
  assert.ok(await page.locator('#pilot-seek').evaluate(slider => document.activeElement === slider));
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.waitForFunction(label => document.getElementById('pilot-replay').textContent === label,pilotCopy.vi.replay);
  await page.locator('#pilot-play').press('Enter');
  await page.waitForFunction(() => window.tutorial.frame>213);
  await page.locator('#pilot-play').press('Enter');
  assert.equal(await page.locator('#pilot-play').textContent(),pilotCopy.vi.play);
  const directory = resolve(root, 'test-results/phase-01/tutorial');
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.locator('#pilot-cards button').last().press('Enter');
  await page.evaluate(() => window.scrollTo(0,0));
  await page.screenshot({path:resolve(directory,'player-390-vi-controls.png')});
  await page.locator('#pilot-board-title').scrollIntoViewIfNeeded();
  await page.screenshot({path:resolve(directory,'player-390-vi-storyboard.png')});
  for (const [platform,logicalW] of [['android',390],['windows',1200]]) {
    await page.goto(origin+'/?player&platform='+platform+'&lang=vi');
    await page.evaluate(() => window.tutorial.ready);
    const inspect = page.locator('#pilot-inspect');
    await inspect.press('Enter');
    const viewport = page.locator('#pilot-viewport');
    assert.equal(await inspect.getAttribute('aria-pressed'),'true');
    assert.equal(await viewport.evaluate(view => document.activeElement === view && view.scrollWidth > view.clientWidth),true);
    const deviceWidth = (await page.locator('.pilot-device').boundingBox()).width;
    assert.ok(Math.abs(deviceWidth - logicalW)<.05,'Inspection is 1:1 logical pixels');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth),390);
    await viewport.press('ArrowRight');
    await viewport.press('Escape');
    assert.equal(await inspect.getAttribute('aria-pressed'),'false');
    assert.ok(await inspect.evaluate(button => document.activeElement === button));
    await page.locator('#pilot-cards button').last().press('Enter');
    await inspect.press('Enter');
    if (platform === 'android') {
      const endpoint = page.locator('.pilot-scene:not([hidden]) .stop [aria-disabled="true"]');
      assert.equal(await endpoint.textContent(),'APPLY NOW');
      const inside = await endpoint.evaluate(element => {
        const bounds = element.getBoundingClientRect();
        const view = document.getElementById('pilot-viewport');
        const port = view.getBoundingClientRect();
        return element.closest('[inert]') !== null &&
          bounds.left >= Math.max(port.left, 0) - 1 &&
          bounds.right <= Math.min(port.left + view.clientWidth, innerWidth) + 1 &&
          bounds.top >= Math.max(port.top, 0) - 1 &&
          bounds.bottom <= Math.min(port.top + view.clientHeight, innerHeight) + 1;
      });
      assert.ok(inside,'Android inspection opens with inert APPLY NOW fully in view');
    }
    await page.screenshot({path:resolve(directory,'player-390-vi-inspect-'+platform+'.png')});
  }
  await checkReciprocalLinks(page,origin);
  await page.close();
  await checkStaticFallback(context,origin);
}

async function checkReciprocalLinks(page,origin) {
  for (const [platform,locale,character] of [
    ['android','en',false], ['android','vi',true], ['windows','vi',false], ['windows','en',true],
  ]) {
    const pilotURL = '/?player&platform=' + platform + '&lang=';
    const tracerURL = lang => '/?lang=' + lang + '&from=' + platform + (character ? '#character' : '');
    const otherLocale = locale === 'vi' ? 'en' : 'vi';
    await page.goto(origin + pilotURL + locale);
    await page.evaluate(() => window.tutorial.ready);
    const forward = page.locator('#pilot-links').getByRole('link',{name:pilotCopy[locale][character ? 'companion' : 'tracer'],exact:true});
    assert.equal(await forward.getAttribute('href'),tracerURL(locale));
    await forward.press('Enter');
    await page.waitForURL(origin + tracerURL(locale));
    await page.locator('#app[data-branch="' + (character ? 'character' : 'wallpaper') + '"]').waitFor();
    assert.equal(await page.locator('html').getAttribute('lang'),locale);
    assert.equal(await page.locator('#notice').textContent(),copy[locale].notice);
    const back = page.locator('#study-return');
    assert.equal(await back.textContent(),copy[locale].returnToStoryboard);
    assert.equal(await back.getAttribute('href'),pilotURL + locale);
    if (character) {
      await page.locator('[data-target="select-character"]').press('Enter');
      await page.locator('#app[data-screen="companion"]').waitFor();
    }
    await page.locator('#language').press('Enter');
    await page.waitForURL(origin + tracerURL(otherLocale));
    assert.equal(await page.locator('html').getAttribute('lang'),otherLocale);
    assert.equal(await back.textContent(),copy[otherLocale].returnToStoryboard);
    await back.press('Enter');
    await page.waitForURL(origin + pilotURL + otherLocale);
    await page.evaluate(() => window.tutorial.ready);
    assert.equal(await page.locator('#capture').getAttribute('data-platform'),platform);
    assert.equal(await page.locator('html').getAttribute('lang'),otherLocale);
  }
}

async function checkStaticFallback(context,origin) {
  const page = await context.newPage();
  await page.setViewportSize({width:390,height:844});
  let fault = 'request';
  const failedTimeline = 'intentional local timeline init failure';
  await page.route(origin + '/gsap.js',route => fault === 'request' ? route.abort('failed') : route.fulfill({
    status:200,
    contentType:'text/javascript',
    body:'window.gsap={timeline(){window.timelineTestEntered=true;throw new Error(' + JSON.stringify(failedTimeline) + ')}};',
  }));
  async function assertFallback(locale) {
    const url = '/?player&platform=windows&lang=' + locale;
    await page.goto(origin + url);
    assert.equal(await page.evaluate(() => window.tutorial.ready),false);
    assert.equal(await page.locator('html').getAttribute('lang'),locale);
    assert.equal(await page.locator('#pilot-hint').textContent(),
      pilotCopy[locale].simulation + ' · ' + pilotCopy[locale].motionUnavailable);
    assert.ok(await page.locator('#pilot-controls').isHidden());
    assert.ok(await page.locator('#pilot-preview').isHidden());
    assert.ok(await page.locator('#pilot-board').isVisible());
    assert.equal(await page.locator('#pilot-cards li').count(),5);
    assert.equal(await page.locator('#pilot-cards button').count(),0);
    assert.equal(await page.locator('#pilot-cards li').last().locator('p').textContent(),pilotCopy[locale].windows[1]);
    assert.equal(await page.locator('#pilot-links').getByRole('link',{name:pilotCopy[locale].retry,exact:true}).getAttribute('href'),url);
    const route = '/?lang=' + locale + '&from=windows';
    assert.equal(await page.locator('#pilot-links').getByRole('link',{name:pilotCopy[locale].tracer,exact:true}).getAttribute('href'),route);
    assert.equal(await page.locator('#pilot-links').getByRole('link',{name:pilotCopy[locale].companion,exact:true}).getAttribute('href'),route + '#character');
    assert.equal(await page.evaluate(() => typeof window.tutorial.seek),'undefined');
  }
  for (const locale of ['en','vi']) await assertFallback(locale);
  fault = 'timeline';
  for (const locale of ['en','vi']) {
    await assertFallback(locale);
    assert.equal(await page.evaluate(() => window.timelineTestEntered),true);
  }
  await page.goto(origin + '/?player&platform=windows&lang=en&render=1');
  const error = await page.evaluate(() => window.tutorial.ready.then(
    () => null, failure => failure.message,
  ));
  assert.equal(error,failedTimeline);
  assert.ok(await page.locator('#capture').isHidden());
  assert.ok(await page.locator('#pilot-board').isHidden());
  assert.equal(await page.evaluate(() => typeof window.tutorial.seek),'undefined');
  console.log('Localized static fallback works for request and post-load init failures; render fails closed.');
  await page.close();
}

export async function verifyLibrary({all = false} = {}) {
  checkShots();
  const server = await startStudy();
  let browser;
  try {
    for (const path of ['/check.mjs','/.env','/src/pages/index.astro','/widgets.mjs?debug','/%2e%2e/package.json']) {
      const res = await fetch(server.origin + path);
      assert.equal(res.status, 404);
      await res.text();
    }
    browser = await chromium.launch();
    const context = await browser.newContext({ serviceWorkers:'block', reducedMotion:'reduce', hasTouch:true });
    const errors = [];
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== server.origin || !allowedPath(url.pathname + url.search)) {
        errors.push('Unexpected request: ' + url.pathname);
        return route.abort();
      }
      return route.continue();
    });
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(e.message));
    page.on('response', response => { if (!response.ok()) errors.push(response.status() + ': ' + response.url()); });
    await checkLibrary(page, server.origin);
    if (all) {
      await page.close();
      context.on('page', page => page.on('pageerror', e => errors.push(e.message)));
      for (const platform of ['android','windows']) {
        const bad = pilotShots(platform,'en');
        bad[4].nextState = 'activated';
        assert.throws(() => validatePilot(bad),/nextState/);
      }
      for (const path of [
        '/?player&platform=ios','/gsap.js?unauthorized','/?player&lang=ru','/?player&render=1&extra=1',
        '/?lang=ru&from=android','/?lang=vi&from=ios','/?lang=vi&from=windows&profile=demo',
        '/?lang=vi&lang=en&from=android','/?lang=en&from=https://example.invalid','/?player&platform=android&lang=vi&profile=demo',
      ]) {
        const res = await fetch(server.origin+path);
        assert.equal(res.status,404);
        await res.text();
      }
      await checkPilot(context,server.origin);
    }
    assert.deepEqual(errors, []);
    console.log(all
      ? 'PASS private pilot (Android/Windows, VI/EN) and Android Library tracer. No device activation.'
      : 'PASS Android Library tracer. Source-only simulation; no device activation.');
  } finally {
    try { await browser?.close(); } finally { await server.close(); }
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (['--library','--all'].includes(process.argv[2])) await verifyLibrary({all:process.argv[2] === '--all'});
  else if (process.argv[2] === '--serve') {
    const server = await startStudy();
    console.log('Private study:', server.origin);
    process.once('SIGINT', server.close);
  } else throw Error('Use --library, --all or --serve');
}

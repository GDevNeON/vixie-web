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

const staticMarker = '<!-- native static study -->';
const staticText = {
  en: {
    title: 'Library walkthrough',
    notice: 'JavaScript is off. This text-only storyboard does not change your device.',
    language: 'Language', links: 'Other examples',
    companionTitle: 'Companion (Android)',
    companionEnd: 'This separate example ends in Companion.',
  },
  vi: {
    title: 'Hướng dẫn sử dụng Library',
    notice: 'JavaScript đang tắt. Bảng phân cảnh dạng văn bản này không thay đổi thiết bị của bạn.',
    language: 'Ngôn ngữ', links: 'Ví dụ khác',
    companionTitle: 'Companion (Android)',
    companionEnd: 'Ví dụ riêng này dừng ở Companion.',
  },
};

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, character => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;',
  })[character]);
}

function nativeStudy(template, kind, platform, locale) {
  const c = pilotCopy[locale];
  const t = staticText[locale];
  const viewPlatform = kind === 'player' ? platform : 'android';
  const platformTitle = value => value === 'android' ? 'Android' : 'Windows';
  const languageTitle = value => value === 'en' ? 'English' : 'Tiếng Việt';
  const playerURL = (p,l) => '/?player&platform=' + p + '&lang=' + l;
  const tracerURL = l => '/?lang=' + l + '&from=' + platform;
  const href = (url, label, language, current = false) =>
    '<a href="' + escapeHtml(url) + '"' +
    (language ? ' lang="' + escapeHtml(language) + '" hreflang="' + escapeHtml(language) + '"' : '') +
    (current ? ' aria-current="page"' : '') + '>' + escapeHtml(label) + '</a>';
  const nav = (className,label,links) =>
    '<nav class="' + className + '" aria-label="' + escapeHtml(label) + '">' + links + '</nav>';
  const languageLinks = fragment => nav('static-language',t.language,
    ['vi','en'].map(l => href(tracerURL(l) + fragment, languageTitle(l), l, l === locale)).join(''));
  const frame = value => String(value).padStart(3,'0');
  const cues = validatePilot(pilotShots(viewPlatform,locale));
  const rows = cues.map(shot => {
    const [title,description] = c[shot.cueKey];
    const evidence = c.source + ': ' + shot.sourceWidget + ' · f' + frame(shot.startFrame) + '–' + frame(shot.endFrame - 1);
    return '<li><h3>' + escapeHtml(title) + '</h3><p>' + escapeHtml(description) + '</p><small>' +
      escapeHtml(evidence) + '</small></li>';
  }).join('');
  const variantLinks = kind === 'player' ? nav('static-variants',c.variant,
    ['android','windows'].flatMap(p => ['vi','en'].map(l =>
      href(playerURL(p,l),platformTitle(p) + ' · ' + languageTitle(l),l,p === platform && l === locale))).join('')) : '';
  const character = kind === 'tracer' ?
    '<section id="character" aria-labelledby="static-companion-title">' +
      '<h2 id="static-companion-title">' + escapeHtml(t.companionTitle) + '</h2>' +
      languageLinks('#character') + '<p>' + escapeHtml(copy[locale].companionText) + '</p>' +
      '<p>' + escapeHtml(t.companionEnd) + '</p>' +
      nav('static-links',t.links,href(tracerURL(locale),c.tracer)) + '</section>' : '';
  const localLinks = kind === 'player' ?
    href(tracerURL(locale),c.tracer) + href(tracerURL(locale) + '#character',c.companion) :
    href(tracerURL(locale) + '#character',c.companion);
  const title = kind === 'player' ? c.name : t.title;
  const html = '<noscript><main id="tutorial-static" data-view="' + kind + '" lang="' + locale + '">' +
    '<header class="static-top"><p class="static-badge">' + escapeHtml(platformTitle(viewPlatform) + ' · ' + c.simulation) +
    '</p><h1>' + escapeHtml(title) + '</h1><p class="static-note">' + escapeHtml(t.notice) + '</p></header>' +
    variantLinks +
    '<section id="static-storyboard" aria-labelledby="static-story-title"><h2 id="static-story-title">' +
      escapeHtml(c.transcript) + '</h2>' + (kind === 'tracer' ? languageLinks('') : '') +
      '<ol class="static-scenes">' + rows + '</ol>' + nav('static-links',t.links,localLinks) + '</section>' +
    character + (kind === 'tracer' ? nav('static-return',t.links,
      href(playerURL(platform,locale),copy[locale].returnToStoryboard)) : '') + '</main></noscript>';
  return Buffer.from(template.replace(staticMarker, () => html)
    .replace('<html lang="en">','<html lang="' + locale + '">')
    .replace(/<title>[^<]*<\/title>/, () => '<title>VixieAI · ' + escapeHtml(title) + '</title>'));
}

function staticDocumentKey(raw) {
  // Only called on a validated HTML request. Fragments are resolved by :target.
  const query = raw.indexOf('?');
  const params = new URLSearchParams(query < 0 ? '' : raw.slice(query + 1));
  if (params.get('render') === '1') return null;
  const player = params.has('player');
  const platform = (player ? params.get('platform') : params.get('from')) === 'windows' ? 'windows' : 'android';
  const locale = params.get('lang') === 'vi' ? 'vi' : 'en';
  return [player ? 'player' : 'tracer',platform,locale].join(':');
}

// No generic directory server, project artifact tree, remote requests or catch-all fallback.
export async function startStudy() {
  const allowed = new Map();
  for (const [url, [path, type]] of files) {
    allowed.set(url, { bytes: await readFile(resolve(here, path)), type });
  }
  const template = allowed.get('/').bytes.toString('utf8');
  if (template.split(staticMarker).length !== 2) throw Error('Expected one native study slot');
  const staticDocuments = new Map();
  for (const kind of ['player','tracer']) {
    for (const platform of ['android','windows']) {
      for (const locale of ['en','vi']) {
        staticDocuments.set([kind,platform,locale].join(':'),nativeStudy(template,kind,platform,locale));
      }
    }
  }
  const server = createServer((request, response) => {
    const path = allowedPath(request.url);
    const file = allowed.get(path);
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
    });
    const html = path === '/' || path === '/index.html';
    response.end(html ? staticDocuments.get(staticDocumentKey(request.url)) ?? file.bytes : file.bytes);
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

const passiveControl = 'a[href], button, input, select, textarea, summary, [tabindex], [contenteditable], ' +
  '[data-target], [role=button], [role=link], [role=checkbox], [role=radio], [role=switch], ' +
  '[role=slider], [role=spinbutton], [role=combobox], [role=textbox], [role=tab], [role^=menuitem]';

async function tracerState(page) {
  return page.evaluate(() => {
    const app = document.querySelector('#app');
    return {
      url:location.href, screen:app.dataset.screen, branch:app.dataset.branch,
      items:[...app.querySelectorAll('[data-item]')].map(el => el.dataset.item),
      targets:[...app.querySelectorAll('button[data-target]')].map(el => [el.dataset.target,el.disabled]),
      cue:document.querySelector('#cue').textContent,
      caption:document.querySelector('#caption').textContent,
    };
  });
}

async function checkReferenceCues(page, origin) {
  const cases = {
    'library-refresh':['Refresh',''],
    'detail-test-lab':['Test Lab',''],
    'detail-reset':['Reset',''],
    'apply-test-lab':['OPEN TEST LAB',' > div'],
    'companion-refresh':['Refresh',''],
  };
  const probe = async (locale, width, ids) => {
    const app = page.locator('#study #app');
    const expected = await tracerState(page);
    const stamp = [width,locale,expected.screen].join(' ');
    const labelText = locale === 'en' ? 'Reference only' : 'Chỉ để minh họa';
    assert.equal(await app.evaluate(node => document.activeElement === node),true,stamp+' starts at tracer focus');
    const controls = await app.locator('button[data-target]:visible:enabled').all();
    for (const control of controls) {
      const targetId = await control.getAttribute('data-target');
      if (width === 390 && expected.screen === 'detail' && targetId === 'open-apply') {
        const rail = app.locator('.detail > .workspace > div.tabs.mono');
        await page.keyboard.press('Tab');
        assert.ok(await rail.evaluate(node =>
          document.activeElement === node && !node.hasAttribute('tabindex') &&
          node.scrollWidth > node.clientWidth && ['auto','scroll'].includes(getComputedStyle(node).overflowX) &&
          !node.closest('[data-study-reference]') && !node.querySelector('[data-study-reference]')),
        stamp+' Tab reaches the genuine scrollable detail tab-label rail before Apply');
      }
      await page.keyboard.press('Tab');
      assert.ok(await control.evaluate(node => document.activeElement === node),
        stamp+' Tab follows the real control sequence: '+targetId);
    }
    await page.keyboard.press('Tab');
    assert.ok(await page.locator('#study-return').evaluate(node => document.activeElement === node),stamp+' no extra focus stop');
    assert.deepEqual(await tracerState(page),expected,stamp+' Tab does not change the simulated screen');
    for (const id of ids) {
      const [legacy,wrap] = cases[id];
      const cueSelector = '[data-study-reference="' + id + '"]';
      const cue = app.locator(cueSelector);
      const label = app.locator(cueSelector + wrap + ' > small[data-study-reference-label]');
      assert.equal(await cue.count(),1,stamp+' '+id);
      assert.equal(await label.count(),1,stamp+' '+id+' label');
      assert.equal(await label.getAttribute('lang'),locale);
      assert.equal((await label.textContent()).trim(),labelText);
      assert.ok((await cue.innerText()).includes(legacy),stamp+' preserves Flutter reference text');
      assert.ok(await label.isVisible(),stamp+' label is not tooltip-only');
      const ax = (await cue.ariaSnapshot()).toLocaleLowerCase(locale);
      assert.ok(ax.includes(labelText.toLocaleLowerCase(locale)),stamp+' disclosure remains in the accessibility tree');
      assert.doesNotMatch(ax,/(?:^|\n)\s*-\s*(?:button|link|checkbox|radio|switch|slider|spinbutton|combobox|textbox|tab|menuitem)\b/u);
      assert.ok(await cue.evaluate((el, controls) =>
        !el.matches(controls + ', [title]') && !el.querySelector(controls + ', [title]') &&
        !el.closest('button, a[href],[contenteditable]') && getComputedStyle(el).cursor === 'default' &&
        getComputedStyle(el).backgroundColor === 'rgba(0, 0, 0, 0)' &&
        getComputedStyle(el).backgroundImage === 'none' && getComputedStyle(el).boxShadow === 'none',passiveControl),
      stamp+' '+id+' is passive markup and paint');
      await label.scrollIntoViewIfNeeded();
      const point = await label.evaluate((el,controls) => {
        for (let node = el; node; node = node.parentElement) {
          const style = getComputedStyle(node);
          if (Number(style.opacity) === 0 || style.visibility !== 'visible') return null;
        }
        const cue = el.closest('[data-study-reference]');
        const box = el.getBoundingClientRect();
        const x = box.left + box.width / 2, y = box.top + box.height / 2;
        const hit = document.elementFromPoint(x,y);
        return box.width > 0 && box.height > 0 && hit && cue.parentElement.contains(hit) && !hit.closest(controls)
          ? {x,y} : null;
      },passiveControl.replace(', [tabindex]',''));
      assert.ok(point,stamp+' '+id+' physically visible; no action underneath');
      await page.mouse.move(point.x,point.y);
      await page.mouse.down();
      try {
        assert.deepEqual(await tracerState(page),expected,stamp+' '+id+' mouse hold has no effect');
      } finally {
        await page.mouse.up();
      }
      assert.deepEqual(await tracerState(page),expected,stamp+' '+id+' click has no effect');
      if (width === 390) {
        await page.touchscreen.tap(point.x,point.y);
        assert.deepEqual(await tracerState(page),expected,stamp+' '+id+' touch has no effect');
      }
      assert.ok(await cue.evaluate(el => !el.contains(document.activeElement)),stamp+' '+id+' cannot take focus');
    }
  };
  for (const width of [390,1440]) for (const locale of ['en','vi']) {
    await page.setViewportSize({width,height:844});
    const url = origin + '/?lang=' + locale + '&from=android';
    await page.goto(url);
    await page.locator('#restart').press('Enter');
    if (width === 1440) await probe(locale,width,['library-refresh']);
    await page.locator('[data-target="select-wallpaper"]').press('Enter');
    await probe(locale,width,['detail-test-lab','detail-reset']);
    await page.locator('[data-target="open-apply"]').press('Enter');
    await probe(locale,width,['apply-test-lab']);
    await page.goto(url + '#character');
    await page.locator('#app[data-branch="character"][data-screen="library"]').waitFor();
    await page.locator('[data-target="select-character"]').press('Enter');
    await probe(locale,width,['companion-refresh']);
  }
  console.log('PASS visible EN/VI reference-only labels, no pointer, touch, or keyboard activation.');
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
    assert.equal(await page.locator('#capture :is([data-study-reference],[data-study-reference-label])').count(),0);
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
  await checkPlayerControlLayout(page,origin);
  await page.close();
  await checkStaticFallback(context,origin);
}

async function checkPlayerControlLayout(page,origin) {
  for (const size of [320,390]) for (const locale of ['en','vi']) {
    const c = pilotCopy[locale];
    await page.setViewportSize({width:size,height:844});
    await page.emulateMedia({reducedMotion:'no-preference'});
    await page.goto(origin + '/?player&platform=android&lang=' + locale);
    await page.evaluate(() => window.tutorial.ready);
    const tag = size + 'px ' + locale;
    const anchors = page.locator('#pilot-variants > a');
    assert.equal(await anchors.count(),4);
    const slots = [];
    for (const [i,[platform,lang]] of [['android','vi'],['android','en'],['windows','vi'],['windows','en']].entries()) {
      const anchor = anchors.nth(i);
      const box = await anchor.boundingBox();
      assert.ok(box && box.height >= 48 && box.width >= 48,tag+' link target');
      slots.push(box);
      assert.equal(await anchor.getAttribute('href'),'/?player&platform=' + platform + '&lang=' + lang);
      assert.equal(await anchor.getAttribute('hreflang'),lang);
      assert.equal(await anchor.textContent(),(platform === 'android' ? 'Android' : 'Windows') + ' · ' +
        (lang === 'vi' ? 'Tiếng Việt' : 'English'));
      assert.equal(await anchor.getAttribute('aria-current'),platform === 'android' && lang === locale ? 'page' : null);
    }
    const near = (a,b,note) => assert.ok(Math.abs(a-b)<=1,tag+' '+note+': '+a+' vs '+b);
    near(slots[0].y,slots[1].y,'first profile row');
    near(slots[2].y,slots[3].y,'second profile row');
    near(slots[0].x,slots[2].x,'first profile column');
    near(slots[1].x,slots[3].x,'second profile column');
    near(slots[0].width,slots[1].width,'balanced profile links');
    assert.ok(slots[2].y >= slots[0].y + slots[0].height,tag+' distinct profile rows');

    const selectors = ['#pilot-controls','#pilot-play','#pilot-next','#pilot-replay','#pilot-seek','#pilot-count','#pilot-viewport'];
    const geometry = () => page.evaluate(selectors => {
      if (document.documentElement.scrollWidth > innerWidth) throw new Error('Player overflows phone width');
      return selectors.map(selector => {
        const rect = document.querySelector(selector).getBoundingClientRect();
        return [rect.left+scrollX,rect.top+scrollY,rect.width,rect.height];
      });
    },selectors);
    const rest = await geometry();
    const stable = async state => {
      const actual = await geometry();
      for (const [i,bounds] of actual.entries()) for (const [j,measure] of bounds.entries()) {
        near(measure,rest[i][j],state+' '+selectors[i]+' dimension '+j);
      }
    };
    const play = page.locator('#pilot-play');
    const replay = page.locator('#pilot-replay');
    const seek = page.locator('#pilot-seek');
    const next = page.locator('#pilot-next');
    const stage = page.locator('#capture');
    const liveCue = page.locator('#pilot-live-cue');
    const output = page.locator('#pilot-count');
    const hint = page.locator('#pilot-hint');
    assert.equal(await page.locator('#pilot-frame').textContent(),c.position);
    assert.equal(await seek.getAttribute('min'),'0');
    assert.equal(await seek.getAttribute('max'),'464');
    assert.equal(await seek.evaluate(input => input.step || '1'),'1');
    assert.ok(rest[4][2]>=48 && rest[4][3]>=48,tag+' native scrubber is a full 48px target');
    const format = number => locale === 'vi' ? number.replace('.',',') : number;
    const assertPosition = async (frame,elapsed,seconds) => {
      assert.equal(await stage.getAttribute('data-frame'),String(frame),tag+' exact seek');
      assert.equal(await seek.inputValue(),String(frame));
      assert.equal(await output.textContent(),elapsed+' / 00:15');
      const accessible = locale === 'en'
        ? format(seconds)+' seconds of 15.50 seconds; frame '+frame+', last frame 464'
        : format(seconds)+' giây trên 15,50 giây; khung hình '+frame+', khung cuối 464';
      assert.equal(await seek.getAttribute('aria-valuetext'),accessible);
    };
    await assertPosition(0,'00:00','0.00');
    for (const [frame,elapsed,seconds] of [
      [29,'00:00','0.97'],[30,'00:01','1.00'],[203,'00:06','6.77'],[464,'00:15','15.47'],
    ]) {
      await page.evaluate(frame => window.tutorial.seek(frame),frame);
      await assertPosition(frame,elapsed,seconds);
      await stable('elapsed position '+frame);
    }
    await seek.press('Home');
    await seek.press('ArrowRight');
    await assertPosition(1,'00:00','0.03');
    await seek.press('ArrowLeft');
    await assertPosition(0,'00:00','0.00');
    await seek.press('End');
    await assertPosition(464,'00:15','15.47');
    await seek.press('Home');
    await assertPosition(0,'00:00','0.00');
    const compactHint = () => hint.evaluate(el =>
      el.getBoundingClientRect().height <= parseFloat(getComputedStyle(el).lineHeight)+1);
    assert.equal(await hint.textContent(),c.inert);
    assert.ok(await compactHint(),tag+' normal hint fits one readable line');
    assert.ok(await replay.isHidden() && await replay.isDisabled());
    assert.ok(rest[3][2]>=48 && rest[3][3]>=48,tag+' reserves the Replay slot');
    assert.ok(await liveCue.isHidden(),tag+' no duplicate cue in the normal panel');
    await play.press('Enter');
    await page.waitForFunction(() => window.tutorial.frame>1);
    assert.equal(await play.textContent(),c.pause);
    assert.ok(await replay.isVisible() && await replay.isEnabled());
    await stable('running');
    await play.press('Enter');
    assert.equal(await play.textContent(),c.play);
    await stable('paused');

    // Reach the real final frame using Play, not a no-op terminal click.
    await page.evaluate(() => window.tutorial.seek(463));
    await play.press('Enter');
    await page.waitForFunction(() => window.tutorial.frame===464);
    assert.ok(await play.isDisabled() && await next.isDisabled() && await replay.isEnabled(),tag+' Replay alone repeats the terminal run');
    assert.ok(await replay.evaluate(button => document.activeElement === button),tag+' terminal focus transfers to Replay');
    assert.equal(await page.locator('#pilot-status').textContent(),c.android.join(' '));
    assert.equal(await page.locator('#pilot-cards li').count(),5);
    await stable('terminal');
    await replay.press('Enter');
    assert.equal(await play.textContent(),c.pause);
    assert.ok(await play.evaluate(button => document.activeElement === button),tag+' Replay hands focus to Pause');
    await page.waitForFunction(() => window.tutorial.frame>1);
    const waitMotion = (matches,replayLabel) => page.waitForFunction(({matches,replayLabel,playLabel}) =>
      matchMedia('(prefers-reduced-motion: reduce)').matches === matches &&
      document.getElementById('pilot-replay').textContent === replayLabel &&
      document.getElementById('pilot-play').disabled === matches &&
      document.getElementById('pilot-play').textContent === playLabel,
    {matches,replayLabel,playLabel:c.play});
    const holds = async state => {
      const frames = await page.evaluate(async () => {
        const before = window.tutorial.frame;
        for (let i=0;i<3;i++) await new Promise(requestAnimationFrame);
        return [before,window.tutorial.frame];
      });
      assert.equal(frames[0],frames[1],tag+' no implicit playback: '+state);
    };
    await page.emulateMedia({reducedMotion:'reduce'});
    await waitMotion(true,c.restart);
    assert.equal(await hint.textContent(),c.static);
    assert.ok(await compactHint(),tag+' reduced-motion hint fits one line');
    assert.ok(await page.locator('#pilot-inspect-chip').isVisible(),tag+' reduced motion still clearly labeled as simulation');
    assert.ok(await seek.evaluate(input => document.activeElement===input),tag+' preference change moves focus away from disabled playback');
    await holds('switch to reduced mid-play');
    await stable('reduced');
    await page.emulateMedia({reducedMotion:'no-preference'});
    await waitMotion(false,c.replay);
    await holds('relax preference while paused; no replay');
    await stable('normal idle');
    await page.emulateMedia({reducedMotion:'reduce'});
    await waitMotion(true,c.restart);
    await holds('reduce while paused');
    await page.evaluate(() => window.tutorial.seek(414));
    await replay.press('Enter');
    assert.equal(await stage.getAttribute('data-frame'),'0');
    assert.ok(await replay.isHidden() && await replay.isDisabled());
    assert.ok(await seek.evaluate(input => document.activeElement === input),tag+' reduced Restart restores range focus');
    await stable('reduced restart');
    const inspect = page.locator('#pilot-inspect');
    assert.equal(await inspect.textContent(),c.inspect);
    await inspect.press('Enter');
    assert.ok(await liveCue.isVisible());
    assert.equal(await page.locator('#pilot-inspect-hint').textContent(),c.inspectHint);
    await page.locator('#pilot-viewport').press('Escape');
    assert.ok(await inspect.evaluate(button => document.activeElement===button));
    assert.ok(await liveCue.isHidden());
    await stable('return to overview');
  }
  console.log('PASS 320/390 player controls in EN/VI: elapsed time, precise seek, stable placement and focus handoffs.');
}

async function nativeLinkFootprint(link, href, tag, fullRow = false) {
  await link.scrollIntoViewIfNeeded();
  const actual = await link.evaluate(a => {
    const {left,right,top,bottom,width,height} = a.getBoundingClientRect();
    const row = a.parentElement;
    const rowBox = row.getBoundingClientRect();
    const style = getComputedStyle(row);
    const contentLeft = rowBox.left + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft);
    const contentRight = rowBox.right - parseFloat(style.borderRightWidth) - parseFloat(style.paddingRight);
    const x = (left+right)/2, y = (top+bottom)/2;
    const points = [[x,y],[left+3,y],[right-3,y],[x,top+3],[x,bottom-3]];
    return {
      tag:a.tagName, href:a.getAttribute('href'), role:a.getAttribute('role'), width,height,
      left,right,contentLeft,contentRight,
      hits:points.map(([x,y]) => document.elementFromPoint(x,y)?.closest('a') === a),
      offText:{x:right-3,y},
    };
  });
  assert.equal(actual.tag,'A',tag+' native anchor');
  assert.equal(actual.role,null,tag+' native link semantics');
  assert.equal(actual.href,href,tag+' exact destination');
  assert.ok(actual.width >= 48 && actual.height >= 48,tag+' 48px target: '+JSON.stringify(actual));
  assert.deepEqual(actual.hits,[true,true,true,true,true],tag+' center and edges expose the actual link');
  if (fullRow) {
    assert.ok(Math.abs(actual.left-actual.contentLeft) <= 1 && Math.abs(actual.right-actual.contentRight) <= 1,
      tag+' compact link reaches both footer content edges: '+JSON.stringify(actual));
  }
  return actual.offText;
}

async function checkReciprocalLinks(page,origin) {
  for (const [platform,locale,character,width,viaTouch] of [
    ['android','en',false,320,true], ['android','vi',true,390,false],
    ['windows','vi',false,390,true], ['windows','en',true,320,false],
  ]) {
    await page.setViewportSize({width,height:844});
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
    const tag = [platform,otherLocale,width,character?'Companion':'Wallpaper'].join(' ');
    const edge = await nativeLinkFootprint(back,pilotURL+otherLocale,tag,true);
    if (viaTouch) {
      await page.touchscreen.tap(edge.x,edge.y);
    } else {
      for (let i = 0; i < 12 && !await back.evaluate(a => document.activeElement === a); i++) {
        await page.keyboard.press('Tab');
      }
      assert.ok(await back.evaluate(a =>
        document.activeElement === a && a.matches(':focus-visible') && getComputedStyle(a).outlineStyle !== 'none' &&
        parseFloat(getComputedStyle(a).outlineWidth) >= 2),tag+' trusted Tab keeps visible focus');
      await page.keyboard.press('Enter');
    }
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

export async function checkNoScript(browser,origin) {
  const context = await browser.newContext({
    javaScriptEnabled:false, serviceWorkers:'block', reducedMotion:'reduce',
    viewport:{width:390,height:844},
  });
  const unexpected = [];
  await context.route('**/*', route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin || !allowedPath(url.pathname + url.search) || request.resourceType() === 'script') {
      unexpected.push(request.url());
      return route.abort();
    }
    return route.continue();
  });
  const page = await context.newPage();
  const staticView = page.locator('#tutorial-static');
  const frame = value => String(value).padStart(3,'0');
  const native = async locale => {
    assert.ok(await staticView.isVisible());
    assert.equal(await page.locator('html').getAttribute('lang'),locale);
    assert.equal(await staticView.getAttribute('lang'),locale);
    for (const id of ['study','pilot','capture']) assert.ok(await page.locator('#' + id).isHidden());
    assert.equal(await page.locator('button:visible, input:visible, [role=button]:visible').count(),0);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  };
  const storyboard = async (platform,locale) => {
    const c = pilotCopy[locale];
    const items = staticView.locator('.static-scenes > li:visible');
    const expected = validatePilot(pilotShots(platform,locale));
    assert.equal(await items.count(),5);
    for (const [index,shot] of expected.entries()) {
      const [title,description] = c[shot.cueKey];
      const item = items.nth(index);
      assert.equal(await item.locator('h3').textContent(),title);
      assert.equal(await item.locator('p').textContent(),description);
      assert.equal(await item.locator('small').textContent(),
        c.source + ': ' + shot.sourceWidget + ' · f' + frame(shot.startFrame) + '–' + frame(shot.endFrame-1));
    }
  };
  try {
    for (const platform of ['android','windows']) {
      for (const locale of ['en','vi']) {
        const url = '/?player&platform=' + platform + '&lang=' + locale;
        const document = await page.goto(origin + url);
        assert.equal(document.status(),200);
        await native(locale);
        assert.equal(await staticView.getAttribute('data-view'),'player');
        assert.equal(await staticView.locator('.static-top h1').textContent(),pilotCopy[locale].name);
        await storyboard(platform,locale);
        const selected = staticView.locator('.static-variants a[aria-current=page]');
        assert.equal(await selected.getAttribute('href'),url);
        assert.equal(await staticView.locator('.static-variants a').count(),4);
      }
    }
    // Native link from Windows keeps its return platform, while the tracer stays Android.
    const library = '/?lang=vi&from=windows';
    await staticView.getByRole('link',{name:pilotCopy.vi.tracer,exact:true}).press('Enter');
    await page.waitForURL(origin + library);
    await native('vi');
    assert.equal(await staticView.getAttribute('data-view'),'tracer');
    assert.match(await staticView.locator('.static-badge').textContent(),/^Android/);
    await storyboard('android','vi');
    await staticView.getByRole('link',{name:pilotCopy.vi.companion,exact:true}).press('Enter');
    await page.waitForURL(origin + library + '#character');
    assert.ok(await staticView.locator('#static-storyboard').isHidden());
    const companion = staticView.locator('#character');
    assert.ok(await companion.isVisible());
    assert.match(await companion.innerText(),/Companion/);
    assert.doesNotMatch(await companion.innerText(),/Apply|ENABLE WALLPAPER/iu);
    await companion.getByRole('link',{name:'English',exact:true}).press('Enter');
    await page.waitForURL(origin + '/?lang=en&from=windows#character');
    await native('en');
    assert.ok(await companion.isVisible());
    assert.match(await companion.innerText(),/without passing a character ID/);
    const back = staticView.getByRole('link',{name:copy.en.returnToStoryboard,exact:true});
    await nativeLinkFootprint(back,'/?player&platform=windows&lang=en','script-off Windows EN');
    await back.press('Enter');
    await page.waitForURL(origin + '/?player&platform=windows&lang=en');
    await native('en');
    await storyboard('windows','en');
    await staticView.locator('.static-variants a[href="/?player&platform=android&lang=vi"]').press('Enter');
    await page.waitForURL(origin + '/?player&platform=android&lang=vi');
    await native('vi');
    await storyboard('android','vi');
    await page.goto(origin + '/#character');
    await native('en');
    assert.ok(await staticView.locator('#character').isVisible());
    assert.deepEqual(unexpected,[]);
    console.log('PASS native JS-off storyboard, Android tracer and isolated Companion, with local profile links.');
  } finally {
    await context.close();
  }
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
    await checkReferenceCues(page,server.origin);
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
        '/?player&platform=windows&lang=%76i','/?player&platform=android&lang=vi%22%3E','/?lang=en&from=windows&render=1',
      ]) {
        const res = await fetch(server.origin+path);
        assert.equal(res.status,404);
        await res.text();
      }
      await checkPilot(context,server.origin);
      await checkNoScript(browser,server.origin);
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

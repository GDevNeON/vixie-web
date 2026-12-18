/**
 * Phase 01: inspect the bytes that could ship, not the source inclusion flags.
 * Node 24, from vixie-web. The matrix owns dist and .vercel/output exclusively.
 *   --matrix                             local build + negative controls
 *   --scan-only [default|review|public]   read a completed build, never build
 *   --self-test                          in-memory control and negatives
 */
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer, request } from 'node:http';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync,
  rmdirSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { parse } from 'parse5';
import { icons as lucide } from '@iconify-json/lucide';
import { icons as fluent } from '@iconify-json/fluent-color';
import { en, vi } from '../../src/i18n/phase.ts';

const root = resolve(import.meta.dirname, '../..');
const evidence = join(root, 'test-results/phase-01/output');
const adapter = join(root, '.vercel/output');
const dist = join(root, 'dist');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const dictionaries = { en, vi };
const locales = Object.keys(dictionaries);
const safeStatic = [
  'favicon.ico', 'favicon.svg', 'release-news.json',
  'licenses/lucide.txt', 'licenses/fluent-color.txt', 'licenses/animejs.txt',
  'fonts/ibm-plex-sans-OFL.txt', 'fonts/ibm-plex-mono-OFL.txt',
  ...['latin', 'vietnamese'].flatMap(subset =>
    ['sans-400', 'sans-600', 'mono-400'].map(face => {
      const [family, weight] = face.split('-');
      return 'fonts/ibm-plex-' + family + '-' + subset + '-' + weight + '-normal.woff2';
    })),
];
const pages = [
  'index.html', '404.html',
  ...locales.flatMap(lang => ['', '404/', '404/android/', 'coming-soon/', 'demo/', 'docs/', 'download/', 'explore/']
    .map(route => lang + '/' + route + 'index.html')),
];
const articles = locales.map(lang => lang + '/docs/reading/index.html');
const homeSections = ['wallpaper_intro', 'companion_response', 'device_comparison', 'wallpaper_setup', 'cost_and_download'];

// Independent review inventory from 8894129: [light width, SHA-256 original].
// Nothing in this table is cleared for public use, including renamed copies.
const privateSources = {
  android_contact_after: [840, 'b55d0cee905b39910a93075473eb51f48e7444d13694f62fb5000670a77156f0'],
  android_contact_before: [840, '26ca0aeb851cd16887242f96d6778f316666f7a8da5e1fdf9354f34cb0163fdc'],
  android_quiet_workspace: [840, 'f4aacddc321783752414ba8d5f6e92d1a102bcf89105db2a61bca0d776241425'],
  android_wallpaper_applied: [768, '07849dff3c5890b86ed17d55a3a5566b2e60317293b0ed3b6e4b31992e2dafb6'],
  android_wallpaper_contact: [768, '5ca0057915f40a2eab54fbf081d820e5d683cf95c05d9991e6b86035da11da6d'],
  android_wallpaper_dozing: [960, '1e1486dbb34ffec09c159c55d8ecbc6ea0998f07664576c20a737d3a2295fe01'],
  windows_contact_after: [840, 'a64417d1fedd838fde4b25932f8aa38761ff53b6e6e446ab4c5b611384c1a3e1'],
  windows_contact_before: [840, '91624b58c88afc8d2785d74c3a661073735c019b2b9d002e65df635f4531ceeb'],
  windows_quiet_workspace: [840, 'b6362676a170cb4f080d6e2831c9af0e1b7dc95a9d60030ffc358f516f678281'],
  windows_wallpaper_applied: [960, 'cd0fc245336a2c64ff4356646ae2b8c376167c223ef0e3fc6ab262627cfa9c73'],
  windows_wallpaper_contact: [960, '34b4082b832330fa8195e55c4013ef0581470d96a092e50b367d0cc6a08b2a36'],
  windows_wallpaper_dozing: [1296, '37fb840da2ccf6cba2c2df3d0c9c0514917b7c808c1c7a237b0cb5706e366e96'],
};
const originals = new Set(Object.values(privateSources).map(([, digest]) => digest));
let reviewed;
async function expectedArt() {
  if (reviewed) return reviewed;
  const { default: sharp } = await import('sharp');
  const catalog = new Map();
  for (const [stem, [width, digest]] of Object.entries(privateSources)) {
    const file = join(root, 'src/assets/phase-01', stem + '.webp');
    if (!lstatSync(file, { throwIfNoEntry: false })?.isFile()) continue;
    const bytes = readFileSync(file);
    if (hash(bytes) !== digest) continue;
    // Match the pinned Astro/Sharp quality and resize, never trust a hashed filename.
    const light = await sharp(bytes).rotate().resize({ width }).webp({ quality: 86 }).toBuffer();
    catalog.set(stem, { original: digest, light: hash(light) });
  }
  return reviewed = catalog;
}

// Icon.astro emits percent-encoded Lucide masks and Fluent app glyphs.
// Only these exact decoded bytes from the locked packages can be inlined.
const previewIcons = new Set(['image-down', 'square', 'play', 'rotate-cw', 'undo-2', 'arrow-left']);
function iconCatalog() {
  const result = new Map();
  function add(set, name) {
    const icon = set.icons[name];
    const size = icon.width ?? set.width ?? 24;
    const variants = [icon.body];
    if (name === 'mouse-pointer') {
      variants[0] = icon.body.replace('stroke-width="2"', 'stroke-width="1.5"');
      variants.push(variants[0].replace('fill="none"', 'fill="currentColor"'));
    }
    for (const body of variants) {
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + size + ' ' + size + '">' + body + '</svg>';
      result.set(hash(svg), name);
    }
  }
  for (const name of ['arrow-down', 'arrow-right', 'arrow-up-right', 'check', 'chevron-down', 'download',
    'globe', 'menu', 'message-circle', 'monitor', 'moon', 'mouse-pointer', 'rotate-ccw', 'smartphone', 'sun', 'x']) add(lucide, name);
  for (const name of ['calendar', 'camera', 'globe', 'image', 'mail']) add(fluent, name + '-24');
  for (const name of previewIcons) add(lucide, name);
  return result;
}
const icons = iconCatalog();
const privateCopy = Object.values(dictionaries).flatMap(dict =>
  ['chooseBody', 'applyBody', 'androidCheck', 'windowsCheck', 'mockNotice', 'mockTitle', 'mockChooseBody', 'mockPreviewBody', 'mockStopBody', 'articlePathsBody', 'articlePreview', 'articleResultBody', 'setup']
    .map(key => dict['phase.' + key].split('.').slice(0, key === 'mockNotice' ? 2 : 1).join('.')));

function filesUnder(directory, prefix = '') {
  assert(lstatSync(directory).isDirectory(), 'Expected a real output directory: ' + directory);
  const files = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const name = prefix + entry.name;
    if (entry.isDirectory()) files.push(...filesUnder(join(directory, entry.name), name + '/'));
    else {
      assert(entry.isFile(), 'Linked or special output: ' + name);
      files.push(name);
    }
  }
  return files.sort();
}

function normalize(text) {
  return text.replace(/\\u([\da-f]{4})|\\x([\da-f]{2})|&#x([\da-f]+);|&#(\d+);/gi,
    (_, u, x, entity, decimal) => String.fromCodePoint(decimal ? Number(decimal) : parseInt(u || x || entity, 16)))
    .replace(/\\\//g, '/').replace(/%([a-f\d]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&(?:quot|apos|amp);/g, ' ').normalize('NFC');
}

function readGsapNotices() {
  const dependency = join(root, 'node_modules', 'gsap');
  const { version } = JSON.parse(readFileSync(join(dependency, 'package.json'), 'utf8'));
  assert.equal(version, '3.15.0', 'Review changed GSAP distribution notices before scanning');
  return ['gsap-core.js', 'CSSPlugin.js'].map(file => {
    const notice = readFileSync(join(dependency, file), 'utf8').match(/\/\*![\s\S]{1,1200}?\*\//)?.[0];
    assert(notice?.includes('https://gsap.com/standard-license'), 'Missing pinned vendor notice: ' + file);
    return notice;
  });
}

function animationReferenceText(name, text) {
  if (!/^_astro\/phase-gsap-cinema\.[\w-]{8}\.js$/.test(name)) return text;
  const canonical = value => value.replace(/\s+/g, ' ');
  const matchedNotices = new Set(readGsapNotices().map(canonical));
  // Preserve the notices in the browser bundle. Only exclude exact text
  // from the URL-reference check; all other scanner checks see every byte.
  return text.replace(/\/\*![\s\S]{1,1200}?\*\//g, part => matchedNotices.has(canonical(part)) ? '' : part)
    .replace(/" not found\. https:\/\/gsap\.com"/g, '" not found."');
}

function checkText(name, raw, audit) {
  const fail = why => { throw new Error(name + ': ' + why); };
  // Strip only positively identified icons before checking any other data URLs.
  const withoutIcons = raw.replace(/data:image\/svg\+xml,([^\s"'&<>]+)/g, (_, encoded) => {
    const digest = hash(decodeURIComponent(encoded));
    const icon = icons.get(digest);
    if (!icon) fail('unlisted inline SVG');
    if (!audit.review && previewIcons.has(icon)) fail('review-only preview icon');
    audit.inline.set(digest, icon);
    return '';
  });
  const text = normalize(withoutIcons);
  if (/\bdata:(?:[\w.+-]+\/[\w.+-]+)?(?:;[^,\s"'<>]+)?,|;base64,/i.test(text)) fail('unapproved inline data');
  if (/(?:\/|\\)(?:src\/assets|tools\/phase-01|cinematic-world|test-results|\.planning|tokens|__private__|screenshots?|models?)(?:\/|\\|\b)|sourceMappingURL|VIXIE_(?:PUBLIC|REVIEW)|VERCEL_URL|file:\/\/|PRIVATE_CANARY/i.test(text))
    fail('private path or build marker');
  if (/\.(?:glb|gltf|vrm|fbx|moc3|model3\.json|wasm|webm|mov|mp4|m4v|ogv|apk|aab|exe|msi|msix|zip|gif|png|jpe?g|avif|psd)\b|(?:["'\/])[\w./-]+\.(?:map|astro|tsx?|dart)(?=["'#?\s<>])/i.test(text))
    fail('unapproved source, media or installer URL');
  if (!name.startsWith('licenses/') && !name.endsWith('-OFL.txt')) {
    for (const [, host] of animationReferenceText(name, text).matchAll(/https?:\/\/([^/"'\s()<>]+)/gi)) {
      if (!['localhost:4321', 'phase-01.invalid', 'schema.org', 'www.w3.org', 'react.dev', 'tailwindcss.com'].includes(host))
        fail('unexpected external reference');
    }
  }
  if (!audit.review) {
    if (/docs\/reading\b|data-review-setup|data-setup-state=["']?(?:complete|review)|phase\.(?:chooseBody|applyBody|mock[A-Z]|article[A-Z]|androidCheck|windowsCheck)|\b(?:android|windows)_(?:wallpaper_|contact_|quiet_)|\.webp\b/i.test(text))
      fail('private article, mock steps or artwork URL');
    if (privateCopy.some(copy => text.includes(copy))) fail('unverified instruction text');
  }
}

function attr(node, name) {
  return node?.attrs?.find(a => a.name === name)?.value;
}
function children(node, match) {
  const results = [];
  for (const child of node.childNodes ?? []) {
    if (match(child)) results.push(child);
    results.push(...children(child, match));
  }
  return results;
}
const tags = (node, tag) => children(node, child => child.tagName === tag);
const words = node => children(node, n => n.nodeName === '#text').map(n => n.value).join(' ').replace(/\s+/g, ' ').trim();

function checkPage(name, raw, audit) {
  const page = parse(raw);
  if (name === '404.html' || /^(?:en|vi)\/404\/(?:android\/)?index\.html$/.test(name)) checkErrorPage(page, name);
  const [lang] = name.split('/');
  const t = dictionaries[lang];
  if (t) assert.equal(attr(tags(page, 'html')[0], 'lang'), lang, name + ': wrong language');
  for (const node of children(page, n => n.attrs)) {
    for (const { name: key, value } of node.attrs) {
      if (!['src', 'href', 'poster', 'data-android', 'data-windows', 'data-full-android', 'data-full-windows'].includes(key)) continue;
      if (!value || value.startsWith('#') || value.startsWith('data:image/svg+xml,')) continue;
      const url = new URL(value, 'http://localhost:4321/' + name);
      assert(['http://localhost:4321', 'https://phase-01.invalid'].includes(url.origin), name + ': unexpected external URL');
      if (url.pathname.startsWith('/_astro/') || url.pathname.startsWith('/fonts/') || url.pathname.startsWith('/favicon.'))
        assert(audit.files.has(url.pathname.slice(1)), name + ': missing local asset ' + url.pathname);
    }
  }
  if (articles.includes(name)) {
    assert.equal(attr(tags(page, 'body')[0], 'data-page'), 'reading', name + ': missing article');
    const main = tags(page, 'main')[0];
    assert(main && tags(main, 'h1').length === 1 && tags(main, 'p').length >= 10, name + ': short reading sample');
  }
  if (!t || name !== lang + '/index.html') return;
  const sections = tags(page, 'section').filter(n => homeSections.includes(attr(n, 'id')));
  assert.deepEqual(sections.map(n => attr(n, 'id')), homeSections, name + ': incomplete Home frame');
  const [, , , setup, closing] = sections;
  assert.equal(attr(setup, 'data-setup-state'), audit.review ? 'review' : 'empty', name + ': setup evidence');
  assert(words(closing).includes(t['phase.price']) && tags(closing, 'a').some(a => attr(a, 'href')?.startsWith('/' + lang + '/download/')),
    name + ': pricing or Download missing');
  if (audit.review) {
    assert(children(page, n => attr(n, 'data-review-setup') !== undefined).length > 0, name + ': unmarked mock');
    assert.equal(tags(setup, 'ol').length, 1, name + ': review sequence missing');
    assert.equal(tags(setup, 'li').length, 3, name + ': incomplete mock');
    assert(words(setup).includes(t['phase.mockNotice']), name + ': mock not disclosed');
  } else {
    assert(words(setup).includes(t['phase.waiting']), name + ': waiting title missing');
    assert.equal(tags(setup, 'ol').length, 0, name + ': unverified setup');
    assert(tags(setup, 'a').some(a => attr(a, 'href')?.startsWith('/' + lang + '/docs/')), name + ': no Help exit');
    for (const panel of children(page, n => attr(n, 'class')?.split(/\s+/).includes('playback'))) {
      assert(attr(panel, 'hidden') !== undefined && attr(panel, 'data-item') === undefined &&
        attr(panel, 'data-labels') === undefined && tags(panel, 'button').length === 0,
      name + ': review-only preview controls');
    }
  }
  const scenes = tags(page, 'figure').filter(n => attr(n, 'data-scene') !== undefined);
  assert(scenes.length >= 5, name + ': missing scene slots');
  for (const scene of scenes) {
    const picture = tags(scene, 'img').find(n => attr(n, 'class')?.split(/\s+/).includes('wallpaper'));
    assert(picture && children(scene, n => attr(n, 'data-description') !== undefined).some(n => words(n)),
      name + ': missing fallback description');
    const kind = attr(scene, 'class').split(/\s+/).find(k => Object.hasOwn(privateSources, 'android_' + k));
    assert(kind, name + ': unknown scene');
    for (const os of ['android', 'windows']) {
      const stem = os + '_' + kind;
      const item = audit.art.get(stem);
      const actual = attr(picture, 'data-' + os);
      const optional = attr(picture, 'data-full-' + os);
      if (item) {
        assert.equal(audit.digests[actual?.slice(1)], item.light, name + ': incorrect light image ' + stem);
        if (kind === 'contact_after') assert.equal(audit.digests[optional?.slice(1)], item.original, name + ': wrong optional image ' + stem);
        else assert(!optional, name + ': unexpected full-size URL');
      } else {
        assert(!actual && !optional && !attr(picture, 'src'), name + ': unavailable media exposed');
      }
    }
  }
}

function checkFile(name, bytes, audit) {
  const digest = hash(bytes);
  audit.digests[name] = digest;
  assert(bytes.length, 'Empty output: ' + name);
  assert(!originals.has(digest) || (audit.review && name.endsWith('.webp')), 'Private original in ' + name);
  if (safeStatic.includes(name)) {
    assert.equal(digest, hash(readFileSync(join(root, 'public', name))), 'Static content altered: ' + name);
    if (name.endsWith('.woff2') || name.endsWith('.ico')) return;
  } else if (/^_astro\/vixie_wordmark\.[\w-]+\.svg$/.test(name)) {
    assert.equal(digest, hash(readFileSync(join(root, 'src/assets/phase-01/vixie_wordmark.svg'))), 'Unexpected wordmark');
  } else if (audit.review && name.endsWith('.webp')) {
    const stem = /^_astro\/(\w+)\.[\w-]+\.webp$/.exec(name)?.[1];
    const item = audit.art.get(stem);
    assert(item && [item.light, item.original].includes(digest), 'Unexpected review image: ' + name);
    assert(!audit.images.has(digest), 'Duplicate review image: ' + name);
    audit.images.add(digest);
    return;
  } else if (name === 'api/status') {
    assert.deepEqual(JSON.parse(bytes), { live: false, model: 'openrouter/free' }, 'Unexpected API status');
  } else if (!pages.includes(name) && !(audit.review && articles.includes(name))) {
    assert(/^_astro\/[\w.-]+\.[\w-]{8}\.(?:css|js)$/.test(name), 'Unexpected output: ' + name);
  }
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  checkText(name, text, audit);
  if (name.endsWith('.html')) checkPage(name, text, audit);
}

function scan(directory, review, art) {
  const files = new Set(filesUnder(directory));
  const audit = { files, review, art, inline: new Map(), images: new Set(), digests: Object.create(null) };
  for (const name of [...safeStatic, ...pages, 'api/status', ...(review ? articles : [])])
    assert(files.has(name), 'Required output absent: ' + name);
  // Hash assets before checking references from pages.
  for (const name of [...files].sort((a, b) => Number(a.endsWith('.html')) - Number(b.endsWith('.html'))))
    checkFile(name, readFileSync(join(directory, name)), audit);
  for (const suffix of ['.js', '.css'])
    assert([...files].some(name => name.endsWith(suffix)), 'No emitted ' + suffix + ' bundle');
  for (const [stem, item] of art) {
    assert(audit.images.has(item.light) && audit.images.has(item.original), 'Missing review image: ' + stem);
  }
  return { files: files.size, sha256: audit.digests, inlineSvg: Object.fromEntries(audit.inline), webp: audit.images.size };
}

// Pinned @astrojs/vercel 9.0.5, static Build Output API v3. Keep this
// verification contract independent of the producer in astro.config.mjs.
function expectedOutputRoutes() {
  return [
    { handle: 'filesystem' },
    {
      src: '^/_astro/(.*)$',
      headers: { 'cache-control': 'public, max-age=31536000, immutable' },
      continue: true,
    },
    ...['en', 'vi'].flatMap(lang => [
      { src: '^/' + lang + '/docs/android(?:/.*)?$', caseSensitive: true, dest: '/' + lang + '/404/android/index.html', status: 404 },
      { src: '^/' + lang + '(?:/.*)?$', caseSensitive: true, dest: '/' + lang + '/404/index.html', status: 404 },
    ]),
    { src: '^/.*$', dest: '/404.html', status: 404 },
  ];
}

function outputRouter(config, files) {
  assert.equal(config.version, 3, 'Expected Vercel Build Output API v3');
  assert.deepEqual(config.routes, expectedOutputRoutes(), 'Unexpected static Vercel routes or precedence');
  const paths = new Map();
  const add = (path, file) => {
    assert(!paths.has(path), 'Ambiguous static path: ' + path);
    paths.set(path, file);
  };
  for (const file of files) add('/' + file, file);
  for (const file of files) {
    if (file === 'index.html' || file.endsWith('/index.html')) {
      const path = '/' + file.slice(0, -'index.html'.length);
      add(path, file);
      if (path !== '/') add(path.slice(0, -1), file);
    }
  }
  const routes = config.routes.slice(1).map(rule => {
    if (rule.dest) assert(paths.has(rule.dest), 'Missing audited error destination: ' + rule.dest);
    return { ...rule, test: new RegExp(rule.src, rule.caseSensitive ? '' : 'i') };
  });
  return rawTarget => {
    // Path only. Never decode or map a request pathname to an OS path.
    const query = rawTarget.indexOf('?');
    const path = query < 0 ? rawTarget : rawTarget.slice(0, query);
    const exact = paths.get(path);
    if (exact) return { status: 200, file: exact };
    for (const rule of routes) {
      if (rule.test.test(path) && !rule.continue) return { status: rule.status, file: paths.get(rule.dest) };
    }
    return { status: 404, file: '404.html' };
  };
}

function checkErrorPage(page, file) {
  const lang = file.startsWith('vi/') ? 'vi' : 'en';
  const android = file.endsWith('/android/index.html');
  const rootError = file === '404.html';
  const sections = children(page, node => attr(node, 'data-error-document') !== undefined);
  const mains = tags(page, 'main');
  const headings = tags(page, 'h1');
  const heading = dictionaries[lang][android ? 'phase.androidMissing' : 'phase.notFound'];
  assert.equal(attr(tags(page, 'html')[0], 'lang'), lang, file + ': wrong error language');
  const titles = tags(page, 'title');
  assert.equal(titles.length, 1, file + ': expected one document title');
  assert.equal(words(titles[0]), heading + ' | VixieAI', file + ': wrong error title');
  assert.equal(mains.length, 1, file + ': expected one main landmark');
  assert.equal(sections.length, 1, file + ': expected one recovery section');
  assert(tags(mains[0], 'section').includes(sections[0]), file + ': recovery outside main');
  assert.equal(attr(sections[0], 'data-error-document'), lang, file + ': wrong recovery locale');
  assert.equal(attr(sections[0], 'data-error-kind'), android ? 'android' : 'unknown', file + ': wrong recovery kind');
  assert.equal(headings.length, 1, file + ': expected one h1');
  assert(tags(sections[0], 'h1').includes(headings[0]), file + ': heading outside recovery');
  assert.equal(words(headings[0]), heading, file + ': wrong heading');
  const reasons = children(sections[0], node => attr(node, 'data-error-reason') !== undefined);
  assert.deepEqual(reasons.map(node => attr(node.parentNode, 'lang')), rootError ? ['en', 'vi'] : [lang], file + ': wrong reason locales');
  for (const reason of reasons) {
    const group = reason.parentNode;
    const locale = attr(group, 'lang');
    const t = dictionaries[locale];
    assert.equal(words(reason), t[android ? 'phase.androidMissingBody' : 'phase.missing'], file + ': wrong reason');
    const links = tags(group, 'a');
    assert.deepEqual(links.map(link => attr(link, 'href')), ['/' + locale + '/docs/', '/' + locale + '/', '/' + locale + '/download/?platform=android'], file + ': wrong Help/Home/Download targets or order');
    assert.deepEqual(links.map(words), [t['phase.openHelp'], t['phase.back'], t['phase.download']], file + ': wrong exit labels');
  }
}

function outputRouteCases(image) {
  const rootError = '404.html';
  return [
    ['/', 200, 'index.html'],
    ['/favicon.svg', 200, 'favicon.svg'],
    ['/' + image, 200, image],
    ...['en', 'vi'].flatMap(lang => {
      const localizedError = lang + '/404/index.html';
      const androidError = lang + '/404/android/index.html';
      return [
        ['/' + lang + '/docs/', 200, lang + '/docs/index.html'],
        ['/' + lang + '/404/', 200, localizedError],
        ['/' + lang + '/404/android/', 200, androidError],
        ['/' + androidError, 200, androidError],
        ['/' + lang + '/docs/android/missing/', 404, androidError],
        ['/' + lang + '/docs/android?bad=%zz&VIXIE_ROUTE_QUERY_CANARY', 404, androidError],
        ['/' + lang + '/unknown/?target=/docs/android/&VIXIE_ROUTE_QUERY_CANARY', 404, localizedError],
        ['/' + lang + '/docs/androidish/missing/', 404, localizedError],
        ['/' + lang + '/docs/android%2Fmissing/', 404, localizedError],
        ['/' + lang + '/docs/%zz/', 404, localizedError],
        ['/' + lang + '/docs/reading/', 404, localizedError],
        ['/' + lang + '/VIXIE_ROUTE_PATH_CANARY' + 'x'.repeat(2048), 404, localizedError],
      ];
    }),
    ...['/unknown/', '/fr/docs/android/missing/', '/vietnam/', '/EN/', '//vi/docs/android/missing/',
      '/_astro/missing.js', '/%76i/docs/android/missing/', '/%2fvi/404/index.html',
      '/en%5c404%5cindex.html'].map(path => [path, 404, rootError]),
    ['/vi/%2e%2e/404.html', 404, 'vi/404/index.html'],
  ];
}

function routeSelfTest() {
  const image = '_astro/vixie_wordmark.fixture.svg';
  const checks = outputRouteCases(image);
  const files = [...new Set(checks.map(([, , file]) => file))];
  const config = { version: 3, routes: expectedOutputRoutes() };
  const route = outputRouter(config, files);
  for (const [target, status, file] of checks)
    assert.deepEqual(route(target), { status, file }, 'Route fixture: ' + target.slice(0, 120));
  const corruptions = [
    ['fallback before localized', routes => routes.splice(2, 0, routes.pop())],
    ['200 error rewrite', routes => { routes[2].status = 200; }],
    ['redirect', routes => { routes[2].headers = { Location: 'https://example.invalid/' }; }],
    ['no filesystem', routes => routes.shift()],
    ['locale swapped', routes => { routes[2].dest = routes[4].dest; }],
    ['case-insensitive locale', routes => { delete routes[3].caseSensitive; }],
    ['general before Android', routes => { [routes[2], routes[3]] = [routes[3], routes[2]]; }],
  ];
  for (const [label, corrupt] of corruptions) {
    const clone = structuredClone(config);
    corrupt(clone.routes);
    assert.throws(() => outputRouter(clone, files), /Unexpected static Vercel routes/, label);
  }
  assert.throws(() => outputRouter(config, files.filter(file => file !== 'vi/404/index.html')),
    /Missing audited error destination/, 'missing dest file');
  return ['static route precedence', ...corruptions.map(([label]) => label), 'missing dest file'];
}

function getOutputResponse(port, target) {
  return new Promise((resolve, reject) => {
    // Explicit options preserve raw encoded targets; fetch(URL) normalizes some.
    const req = request({ host: '127.0.0.1', port, path: target, agent: false }, res => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('error', reject);
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, bytes: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    req.setTimeout(5_000, () => req.destroy(new Error('Local output probe timed out')));
    req.end();
  });
}

async function probeOutputRoutes(staticDir, audited, route) {
  const image = Object.keys(audited.sha256).find(file => /^_astro\/vixie_wordmark\.[\w-]+\.svg$/.test(file));
  assert(image, 'Missing emitted wordmark for asset control');
  const cases = outputRouteCases(image);
  const fixtures = new Map();
  for (const file of new Set(cases.map(([, , file]) => file))) {
    assert(Object.hasOwn(audited.sha256, file), 'Probe expected unaudited file: ' + file);
    const bytes = readFileSync(join(staticDir, file));
    assert.equal(hash(bytes), audited.sha256[file], 'Probe file changed after audit: ' + file);
    fixtures.set(file, bytes);
  }
  const type = file => file.endsWith('.svg') ? 'image/svg+xml' : 'text/html; charset=utf-8';
  const server = createServer((req, res) => {
    const { status, file } = route(req.url ?? '/');
    const bytes = fixtures.get(file);
    if (req.method !== 'GET' || !bytes) return res.writeHead(500).end();
    res.writeHead(status, { 'content-type': type(file), 'content-length': bytes.length }).end(bytes);
  });
  const listening = once(server, 'listening');
  server.listen(0, '127.0.0.1');
  await listening;
  try {
    const { port } = server.address();
    for (const [target, status, file] of cases) {
      const result = await getOutputResponse(port, target);
      const label = 'Local output model ' + target.slice(0, 120);
      assert.equal(result.status, status, label + ': wrong status');
      assert.equal(result.headers['content-type'], type(file), label + ': wrong content type');
      assert.equal(result.headers.location, undefined, label + ': unexpected redirect');
      assert.equal(result.headers['content-disposition'], undefined, label + ': unexpected download');
      assert.equal(hash(result.bytes), audited.sha256[file], label + ': wrong audited response bytes');
      assert(!/VIXIE_ROUTE_(?:PATH|QUERY)_CANARY/.test(result.bytes.toString('utf8')), label + ': target echoed');
    }
    return { scope: 'local raw HTTP model, not live Vercel', cases: cases.length };
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
}

function marker(file) {
  const stat = lstatSync(file, { bigint: true, throwIfNoEntry: false });
  return stat ? [stat.ino, stat.mtimeNs, stat.ctimeNs].join(':') : null;
}

function outputMarkers() {
  return new Map(['dist/index.html', '.vercel/output/static/index.html', '.vercel/output/config.json']
    .map(name => [name, marker(join(root, name))]));
}

async function inspect(mode, previous, probe = false) {
  const review = mode === 'review';
  const deployed = !review && mode !== 'default';
  const art = review ? await expectedArt() : new Map();
  const report = { mode, roots: {} };
  const fresh = name => {
    const current = marker(join(root, name));
    assert(current, 'Missing build marker: ' + name);
    if (previous) assert.notEqual(current, previous.get(name), 'Stale build marker: ' + name);
  };
  if (!deployed || (existsSync(dist) && readdirSync(dist).length)) {
    fresh('dist/index.html');
    report.roots.dist = scan(dist, review, art);
  }
  if (deployed) {
    fresh('.vercel/output/static/index.html');
    fresh('.vercel/output/config.json');
    for (const file of filesUnder(adapter))
      assert(file === 'config.json' || file.startsWith('static/'), 'Unexpected adapter output: ' + file);
    const config = readFileSync(join(adapter, 'config.json'), 'utf8');
    const parsed = JSON.parse(config);
    checkText('config.json', config, { review: false, inline: new Map() });
    report.configSha256 = hash(config);
    const staticDir = join(adapter, 'static');
    const served = scan(staticDir, false, art);
    const route = outputRouter(parsed, Object.keys(served.sha256));
    if (probe) report.routeProbe = await probeOutputRoutes(staticDir, served, route);
    if (report.roots.dist) assert.deepEqual(served.sha256, report.roots.dist.sha256, 'Adapter tree differs from dist');
    report.roots['.vercel/output/static'] = served;
  } else if (previous) {
    for (const name of ['.vercel/output/static/index.html', '.vercel/output/config.json'])
      assert.equal(marker(join(root, name)), previous.get(name), 'Local build unexpectedly wrote adapter output');
  }
  return report;
}

// The negative controls invoke the real file validator, never a toy regex.
// --self-test is read-only. --matrix repeats with disposable files outside both outputs.
function selfTest(onDisk = false) {
  const directory = onDisk ? mkdtempSync(join(evidence, 'fixture-')) : null;
  const preview = lucide.icons.play;
  const size = preview.width ?? lucide.width ?? 24;
  const previewSvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + size + ' ' + size + '">' + preview.body + '</svg>';
  const back = lucide.icons['arrow-left'];
  const backSize = back.width ?? lucide.width ?? 24;
  const backSvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + backSize + ' ' + backSize + '">' + back.body + '</svg>';
  const fixtures = [
    ['control', 'index.html', '<!doctype html><html lang="en"><body>VixieAI</body></html>'],
    ['private file only', 'private-screen.png', 'synthetic', /Unexpected output/],
    ['prohibited URL only', 'index.html', '<a href="/vi/docs/reading/">guide</a>', /private article/],
    ['escaped token link', 'index.html', '<script>const u="\\u002fen\\u002ftokens/"</script>', /private path/],
    ['chunk setup leak', 'index.html', '<script>window.text="phase.mockNotice"</script>', /mock steps/],
    ['translated preview copy', 'index.html', en['phase.applyBody'], /instruction text/],
    ['inline screenshot', 'index.html', '<img src="data:image/png;base64,iVBORw0KGgo=">', /inline data/],
    ['inline SVG not in catalog', 'index.html', '<img src="data:image/svg+xml,%3Csvg%2F%3E">', /unlisted inline SVG/],
    ['review preview icon', 'index.html', '<img src="data:image/svg+xml,' + encodeURIComponent(previewSvg) + '">', /review-only preview icon/],
    ['private article Back glyph', 'index.html', '<img src="data:image/svg+xml,' + encodeURIComponent(backSvg) + '">', /review-only preview icon/],
    ['altered favicon', 'favicon.ico', 'synthetic', /Static content altered/],
    ['draft installer', 'index.html', '<a href="/download/app.apk">Download</a>', /installer URL/],
  ];
  const passed = routeSelfTest();
  const gsapChunk = '_astro/phase-gsap-cinema.q11proof.js';
  const [gsapCore, gsapCss] = readGsapNotices();
  fixtures.push(
    ['pinned animation notices', gsapChunk, gsapCore + '\n' + gsapCss + '\n" not found. https://gsap.com";'],
    ['vendor origin request is not a notice', gsapChunk, gsapCore + '\nfetch("https://gsap.com/unapproved")', /external reference/],
    ['animation notice in unrelated chunk', '_astro/wrong.q11proof.js', gsapCore, /external reference/],
  );
  try {
    for (const [label, name, input, rejection] of fixtures) {
      const audit = { review: false, inline: new Map(), digests: {}, files: new Set([name]) };
      const path = directory && join(directory, name);
      if (path) writeFileSync(path, input, { flag: 'wx' });
      try {
        const exercise = () => checkFile(name, path ? readFileSync(path) : Buffer.from(input), audit);
        if (rejection) assert.throws(exercise, rejection, label + ' failed');
        else exercise();
        passed.push(label);
      } finally {
        if (path) unlinkSync(path);
      }
    }
  } finally {
    if (directory) rmdirSync(directory);
  }
  return passed;
}

const deployment = process.env.VERCEL === '1' || Object.hasOwn(process.env, 'VERCEL_URL')
  || process.env.VIXIE_PUBLIC === '1';
const reviewFlag = { VIXIE_REVIEW: '1' };
const cases = [
  ['default', {}],
  ['review', reviewFlag],
  ['public', { VIXIE_PUBLIC: '1' }],
  ['conflict-public', { ...reviewFlag, VIXIE_PUBLIC: '1' }],
  ['conflict-vercel', { ...reviewFlag, VERCEL: '1' }],
  ['conflict-url', { ...reviewFlag, VERCEL_URL: 'phase-01.invalid' }],
  ['conflict-empty-url', { ...reviewFlag, VERCEL_URL: '' }],
];

async function buildAndCheck(mode, flags, label = mode) {
  const previous = outputMarkers();
  const env = { ...process.env, CI: '1', ASTRO_TELEMETRY_DISABLED: '1' };
  // The review preference is local only. Never remove deployment markers.
  delete env.VIXIE_REVIEW;
  Object.assign(env, flags);
  console.log('[output] building ' + label);
  const child = spawnSync(process.execPath, [join(root, 'node_modules/astro/astro.js'), 'build'], {
    cwd: root, env, stdio: 'inherit', windowsHide: true,
  });
  if (child.error) throw child.error;
  assert.equal(child.status, 0, label + ': Astro build failed' + (child.signal ? ' (' + child.signal + ')' : ''));
  const report = await inspect(mode, previous, true);
  writeFileSync(join(evidence, label + '.json'), JSON.stringify(report, null, 2) + '\n');
  console.log('[output] PASS ' + label + ': ' + Object.keys(report.roots).join(', '));
}

async function matrix() {
  assert(!deployment && !process.env.VERCEL_ENV && !process.env.VERCEL_DEPLOYMENT_ID,
    'Refusing --matrix in a deployment environment. Run only in a local, unmarked shell.');
  mkdirSync(evidence, { recursive: true });
  const controls = selfTest(true);
  console.log('[output] PASS ' + controls.length + ' isolated controls');
  try {
    for (const [mode, flags] of cases) await buildAndCheck(mode, flags);
  } finally {
    await buildAndCheck('review', reviewFlag, 'restored-review');
  }
  console.log('[output] PASS matrix; fresh local review restored. No deployment performed.');
}

async function main() {
  assert.equal(process.versions.node.split('.')[0], '24', 'Use the project Node 24 runtime');
  const [command, mode, ...extra] = process.argv.slice(2);
  if (command === '--matrix' && !mode) return matrix();
  if (command === '--self-test' && !mode) {
    const passed = selfTest();
    console.log('[output] PASS ' + passed.length + ' isolated controls: ' + passed.join(', '));
    return;
  }
  if (command === '--scan-only' && !extra.length) {
    const selected = mode ?? (deployment ? 'public' : process.env.VIXIE_REVIEW === '1' ? 'review' : 'default');
    assert(['review', 'default', 'public'].includes(selected), 'Unknown scan mode');
    assert(!deployment || selected === 'public', 'Deployment requires public scan mode');
    const report = await inspect(selected);
    for (const [name, result] of Object.entries(report.roots))
      console.log('[output] PASS ' + selected + ' ' + name + ': ' + result.files + ' files, ' +
        Object.keys(result.inlineSvg).length + ' approved icons, ' + result.webp + ' WebP files');
    return;
  }
  throw new Error('Usage: check-output.mjs --matrix | --self-test | --scan-only [default|review|public]');
}
main().catch(error => {
  console.error('[output] FAIL ' + error.message);
  process.exitCode = 1;
});

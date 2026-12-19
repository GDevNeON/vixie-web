// @ts-check
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'astro/config';

import react from '@astrojs/react';

import mdx from '@astrojs/mdx';

import vercel from '@astrojs/vercel';

import tailwindcss from '@tailwindcss/vite';

// A deployment marker always wins, including an empty host URL.
const deployment = process.env.VERCEL === '1' || Object.hasOwn(process.env, 'VERCEL_URL') || process.env.VIXIE_PUBLIC === '1';
const review = !deployment && process.env.VIXIE_REVIEW === '1';

// Local review inventory at 8894129, NOT publication clearance. Never glob raw
// sources: even a hidden or tree-shaken import can emit files during a build.
const privateArt = {
  android_contact_after: 'b55d0cee905b39910a93075473eb51f48e7444d13694f62fb5000670a77156f0',
  android_contact_before: '26ca0aeb851cd16887242f96d6778f316666f7a8da5e1fdf9354f34cb0163fdc',
  android_quiet_workspace: 'f4aacddc321783752414ba8d5f6e92d1a102bcf89105db2a61bca0d776241425',
  android_wallpaper_applied: '07849dff3c5890b86ed17d55a3a5566b2e60317293b0ed3b6e4b31992e2dafb6',
  android_wallpaper_contact: '5ca0057915f40a2eab54fbf081d820e5d683cf95c05d9991e6b86035da11da6d',
  android_wallpaper_dozing: '1e1486dbb34ffec09c159c55d8ecbc6ea0998f07664576c20a737d3a2295fe01',
  windows_contact_after: 'a64417d1fedd838fde4b25932f8aa38761ff53b6e6e446ab4c5b611384c1a3e1',
  windows_contact_before: '91624b58c88afc8d2785d74c3a661073735c019b2b9d002e65df635f4531ceeb',
  windows_quiet_workspace: 'b6362676a170cb4f080d6e2831c9af0e1b7dc95a9d60030ffc358f516f678281',
  windows_wallpaper_applied: 'cd0fc245336a2c64ff4356646ae2b8c376167c223ef0e3fc6ab262627cfa9c73',
  windows_wallpaper_contact: '34b4082b832330fa8195e55c4013ef0581470d96a092e50b367d0cc6a08b2a36',
  windows_wallpaper_dozing: '37fb840da2ccf6cba2c2df3d0c9c0514917b7c808c1c7a237b0cb5706e366e96',
};
const artRoot = new URL('./src/assets/phase-01/', import.meta.url);
const mediaId = 'virtual:vixie-media';
const previewId = 'virtual:vixie-preview';

function selectedMedia() {
  /** @type {string[]} */
  const imports = [];
  /** @type {string[]} */
  const entries = [];
  if (review) {
    for (const [stem, expected] of Object.entries(privateArt)) {
      const name = stem + '.webp';
      const file = new URL(name, artRoot);
      try {
        const info = lstatSync(file, { throwIfNoEntry: false });
        if (!info?.isFile() || !info.size || info.size > 2_000_000) continue;
        const hash = createHash('sha256').update(readFileSync(file)).digest('hex');
        if (hash !== expected) continue;
        const id = 'source' + imports.length;
        imports.push(`import ${id} from '/src/assets/phase-01/${name}'`);
        entries.push(`${stem}: {source: ${id}, bytes: ${info.size}}`);
      } catch {
        // Missing or unreadable art degrades one scene, never the whole page.
        continue;
      }
    }
  }
  return [...imports, `export const review = ${review}`, `export const sources = {${entries.join(',')}}`].join(';\n');
}

/** @type {import('astro').AstroIntegration} */
const phaseMedia = {
  name: 'vixie-media',
  hooks: {
    'astro:config:setup'({ updateConfig }) {
      updateConfig({
        vite: {
          plugins: [{
            name: 'vixie-media:catalog',
            resolveId(id) { if (id === mediaId || id === previewId) return '\0' + id; },
            load(id, options) {
              // Do not compile the optional client processor, or its path
              // contracts, into a default or deployment-shaped build.
              if (id === '\0' + previewId) return review && !options?.ssr
                ? "export { playback } from '/src/scripts/playback.ts'; export { approvedCinemaSource } from '/src/scripts/review-cinema-policy.ts';"
                : 'export function playback() { return () => {}; } export function approvedCinemaSource() { return false; }';
              if (id !== '\0' + mediaId) return;
              if (!options?.ssr) throw new Error('The media catalog is server-only.');
              return selectedMedia();
            }
          }]
        }
      });
    },
    'astro:config:done'({ injectTypes }) {
      injectTypes({
        filename: 'catalog.d.ts',
        content: `declare module 'virtual:vixie-media' {
          export const review: boolean;
          export const sources: Partial<Record<string, { source: import('astro').ImageMetadata; bytes: number }>>;
        }
        declare module 'virtual:vixie-preview' {
          export function playback(settle: (img: HTMLImageElement) => void): () => void;
          export function approvedCinemaSource(source: URL, origin: string, os: 'android' | 'windows', use: 'opening' | 'response' | 'response-before'): boolean;
        }`
      });
    }
  }
};

// Astro copies publicDir independently of Vite in some build modes. Stage
// only runtime inputs, before either builder can discover the legacy archive.
function publicTree() {
  const root = fileURLToPath(new URL('.', import.meta.url));
  const files = [
    'favicon.ico', 'favicon.svg', 'release-news.json',
    'licenses/fluent-color.txt', 'licenses/lucide.txt', 'licenses/animejs.txt',
    'fonts/ibm-plex-sans-OFL.txt', 'fonts/ibm-plex-mono-OFL.txt',
    ...['latin', 'vietnamese'].flatMap(script => [
      `fonts/ibm-plex-mono-${script}-400-normal.woff2`,
      `fonts/ibm-plex-sans-${script}-300-normal.woff2`,
      `fonts/ibm-plex-sans-${script}-400-normal.woff2`,
      `fonts/ibm-plex-sans-${script}-600-normal.woff2`,
    ]),
  ];
  const digest = createHash('sha256');
  const inputs = files.map(name => {
    const file = join(root, 'public', name);
    if (!lstatSync(file).isFile() || realpathSync(file) !== file) {
      throw new Error('Unexpected static input: ' + name);
    }
    const bytes = readFileSync(file);
    digest.update(name).update('\0').update(bytes);
    return { name, bytes };
  });
  const relative = './.astro/vixie-public-' + digest.digest('hex').slice(0, 20);
  const stage = join(root, relative);
  for (const path of [join(root,'.astro'), stage, join(stage,'fonts'), join(stage,'licenses')]) {
    mkdirSync(path, { recursive: true });
    if (!lstatSync(path).isDirectory() || realpathSync(path) !== path) {
      throw new Error('Invalid static staging directory');
    }
  }
  for (const { name, bytes } of inputs) {
    const file = join(stage, name);
    if (!existsSync(file)) writeFileSync(file, bytes, { flag: 'wx' });
    if (!lstatSync(file).isFile() || !readFileSync(file).equals(bytes)) {
      throw new Error('Unexpected staged file: ' + name);
    }
  }
  const entries = readdirSync(stage, { recursive: true, withFileTypes: true });
  if (entries.length !== inputs.length + 2 || entries.some(item => item.isSymbolicLink())) {
    throw new Error('Unexpected content in the static staging directory');
  }
  return relative;
}

// The adapter has written Build Output API v3 before later build:done hooks.
// Generate only the four additional error routes for its known static shape.
/** @type {import('astro').AstroIntegration} */
const localizedStaticErrors = {
  name: 'vixie:localized-static-errors',
  hooks: {
    'astro:build:done': ({ dir }) => {
      const file = new URL('./.vercel/output/config.json', import.meta.url);
      const output = JSON.parse(readFileSync(file, 'utf8'));
      const fallback = { src: '^/.*$', dest: '/404.html', status: 404 };
      const baseline = [
        { handle: 'filesystem' },
        { src: '^/_astro/(.*)$', headers: { 'cache-control': 'public, max-age=31536000, immutable' }, continue: true },
        fallback,
      ];
      assert.equal(output.version, 3, 'Unexpected Vercel build output version');
      assert.deepEqual(output.routes, baseline, 'Unexpected Vercel static routing shape');
      const misses = ['en', 'vi'].flatMap(lang => [
        { src: '^/' + lang + '/docs/android(?:/.*)?$', caseSensitive: true, dest: '/' + lang + '/404/android/index.html', status: 404 },
        { src: '^/' + lang + '(?:/.*)?$', caseSensitive: true, dest: '/' + lang + '/404/index.html', status: 404 },
      ]);
      for (const { dest } of [...misses, fallback]) {
        assert(lstatSync(new URL(dest.slice(1), dir)).isFile(), 'Missing static error document: ' + dest);
      }
      output.routes = [...baseline.slice(0, -1), ...misses, fallback];
      writeFileSync(file, JSON.stringify(output, null, '\t') + '\n');
    },
  },
};

// https://astro.build/config
export default defineConfig({
  site: process.env.VERCEL_URL ? 'https://' + process.env.VERCEL_URL : 'http://localhost:4321',
  output: 'static',
  publicDir: publicTree(),
  trailingSlash: 'ignore',
  adapter: deployment ? vercel() : undefined,
  i18n: {
    defaultLocale: 'en',
    locales: ['en', 'vi'],
    routing: {
      prefixDefaultLocale: true,
      redirectToDefaultLocale: false,
    },
  },

  integrations: [react(), mdx(), phaseMedia, ...(deployment ? [localizedStaticErrors] : [])],

  vite: {
    plugins: [tailwindcss()]
  }
});

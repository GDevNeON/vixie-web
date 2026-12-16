// @ts-check
import { defineConfig } from 'astro/config';

import react from '@astrojs/react';

import mdx from '@astrojs/mdx';

import vercel from '@astrojs/vercel';

import tailwindcss from '@tailwindcss/vite';

// Local sketches use Astro's static dist. Only deployment builds need a Vercel bundle.
const deployment = process.env.VERCEL === '1' || !!process.env.VERCEL_URL || process.env.VIXIE_PUBLIC === '1';

// https://astro.build/config
export default defineConfig({
  site: process.env.VERCEL_URL ? 'https://' + process.env.VERCEL_URL : 'http://localhost:4321',
  output: 'static',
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

  integrations: [react(), mdx()],

  vite: {
    plugins: [tailwindcss()]
  }
});

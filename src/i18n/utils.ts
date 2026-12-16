/**
 * src/i18n/utils.ts — Phase 2 Task 0-2 (FOUN-07 foundation, covers V3).
 * Recipe helpers per Astro i18n docs (02-RESEARCH.md §1.4, B04 pitfall note:
 * `getLangFromUrl` / `useTranslations` are project-authored, NOT Astro
 * exports — no `astro:i18n` import here).
 */
import { ui, defaultLang } from './ui';

export type UIDict = Record<keyof typeof ui['vi'], string>;
export const _enCoversDefault: UIDict = ui.en;

type Locale = keyof typeof ui;

function isLocale(value: string): value is Locale {
  return Object.hasOwn(ui, value);
}

export function getLangFromUrl(url: URL): Locale {
  const [, lang] = url.pathname.split('/');
  return isLocale(lang) ? lang : defaultLang;
}

export function useTranslations(lang: Locale) {
  const table: UIDict = ui[isLocale(lang) ? lang : defaultLang];
  return function t(key: keyof UIDict, vars?: Record<string, string>): string {
    if (!Object.hasOwn(table, key) || typeof table[key] !== 'string') {
      throw new Error(`Missing translation: ${lang}.${key}`);
    }

    // Replace every occurrence once, treating values as literal text, not templates.
    return table[key].replace(/\{([\w.-]+)\}/g, (_, name: string) => {
      if (!vars || !Object.hasOwn(vars, name) || typeof vars[name] !== 'string') {
        throw new Error(`Missing placeholder: ${name} in ${lang}.${key}`);
      }
      return vars[name];
    });
  };
}

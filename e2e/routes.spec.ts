import { expect, test as base, type Locator, type Page } from '@playwright/test';
import { en, vi } from '../src/i18n/phase';
import { languages } from '../src/i18n/ui';

const test = base.extend({
  page: async ({ page, baseURL }, use) => {
    const unexpected: string[] = [];
    const origin = new URL(baseURL!).origin;
    page.on('pageerror', error => unexpected.push(error.message));
    page.on('download', download => unexpected.push(download.url()));
    page.on('popup', popup => unexpected.push(popup.url()));
    await page.context().route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin || url.pathname.startsWith('/api/') ||
          /\.(apk|aab|exe|msi|msix(?:bundle)?|appinstaller|zip)$/i.test(url.pathname)) {
        unexpected.push(url.href);
        return route.abort();
      }
      return route.continue();
    });
    await use(page);
    expect(unexpected).toEqual([]);
  },
});


test('/tokens is excluded from the build', async ({ page }) => {
  expect((await page.goto('/en/tokens'))?.status()).toBe(404);
  await expect(page.locator('header')).toBeVisible();
  await expect(page.locator('footer')).toBeVisible();
  await expect(page.locator('h1')).toContainText('Page not found');
});

test('/docs renders Help in shared shell', async ({ page }) => {
  await page.goto('/en/docs');
  await expect(page.locator('header')).toBeVisible();
  await expect(page.locator('footer')).toBeVisible();
  await expect(page.locator('h1')).toContainText('Help');
});

test('unknown route serves 404 with live home link', async ({ page }) => {
  const res = await page.goto('/duong-dan-khong-ton-tai-xyz');
  expect(res?.status()).toBe(404);
  await expect(page.locator('h1')).toContainText('Page not found');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('a:has-text("Back to home")')).toBeVisible();
});

const copy = { en, vi };
type Locale = keyof typeof copy;
const devices = { android: 'Android', windows: 'Windows' };
type OS = keyof typeof devices;
const locales = ['en', 'vi'] as const;
const systems = ['android', 'windows'] as const;
const review = process.env.VIXIE_REVIEW === '1' && process.env.VIXIE_PUBLIC !== '1' &&
  process.env.VERCEL !== '1' && !Object.hasOwn(process.env, 'VERCEL_URL');

// Independent of the app's link builder. Each allowed task is exercised below.
function routes(lang: Locale, js: boolean, os: OS = 'windows') {
  const root = '/' + lang + '/';
  const query = js ? '?platform=' + os : '';
  const topic = (key: string) => root + 'coming-soon/?topic=' + key + (js ? '&platform=' + os : '');
  return {
    home: root + query, demo: root + 'demo/' + query, docs: root + 'docs/' + query,
    compare: root + query + '#device_comparison', setup: root + query + '#wallpaper_setup',
    response: root + query + '#companion_response', explore: root + 'explore/' + query,
    guides: root + 'docs/' + query + '#guides', trouble: root + 'docs/' + query + '#troubleshooting',
    updates: root + 'explore/' + query + '#releases',
    download: root + 'download/?platform=' + (js ? os : 'android'),
    creators: topic('creators'), privacy: topic('privacy'), terms: topic('terms'),
  };
}

const hrefs = (scope: Locator) => scope.locator('a').evaluateAll(links => links.map(a => a.getAttribute('href')));

async function open(page: Page, path: string, lang: Locale, title: string, js: boolean, status = 200) {
  // A cold entry, including for two successive fragments of the same page.
  if (page.url() !== 'about:blank') await page.goto('about:blank');
  const response = await page.goto(path);
  expect(response?.status(), path).toBe(status);
  expect(response?.request().redirectedFrom()).toBeNull();
  await expect(page).toHaveURL(path);
  if (js) await expect(page.locator('html')).toHaveAttribute('data-shell-ready', '');
  await expect(page.locator('html')).toHaveAttribute('lang', lang);
  await expect(page.locator('h1')).toHaveCount(1);
  await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName(title);
  await expect(page.locator('a[download], a[target="_blank"], a:not([href])')).toHaveCount(0);
  const hash = new URL(page.url()).hash;
  if (hash) {
    await expect(page.locator(hash)).toHaveCount(1);
    await expect(page.locator(hash + ':target')).toBeInViewport();
  }
}

async function shell(page: Page, lang: Locale, js: boolean, os: OS = 'windows') {
  const link = routes(lang, js, os);
  const other = lang === 'en' ? 'vi' : 'en';
  const url = new URL(page.url());
  const home = url.pathname === '/' + lang + '/';
  const compare = home ? '#device_comparison' : link.compare;
  const nav = [compare, link.demo, link.docs, link.explore];
  const topic = url.searchParams.get('topic');
  const language = '/' + other + url.pathname.slice(3) +
    (js ? '?' + (topic ? 'topic=' + topic + '&' : '') + 'platform=' + os + url.hash : '');
  const footer = page.locator('#site_footer');
  await expect(footer).toBeVisible();
  expect(await hrefs(footer)).toEqual([link.trouble, link.home, link.compare, link.demo, link.download,
    link.explore, link.updates, link.guides, link.trouble, link.docs, link.creators, link.privacy, link.terms, language]);
  expect(await hrefs(page.locator('header nav'))).toEqual(nav);
  await expect(page.locator('.skip')).toHaveAttribute('href', '#main');
  await expect(page.locator('main#main')).toBeVisible();
  const allowed = new Set([...Object.values(link), language, '#main']);
  if (home) {
    allowed.add('#device_comparison');
    allowed.add('#wallpaper_setup');
  }
  if (js) {
    const opener = page.locator('[data-menu]:visible').first();
    await opener.press('Enter');
    const sheet = page.getByRole('dialog');
    await expect(sheet).toBeVisible();
    expect(await hrefs(sheet)).toEqual([link.home, ...nav, link.trouble, link.creators, link.download, language]);
    await expect(sheet.getByRole('link')).toHaveCount(9);
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
  } else {
    await expect(page.locator('[data-menu]:visible, #sheet:visible')).toHaveCount(0);
    const plain = page.locator('.plain-nav');
    const windows = '/' + lang + '/download/?platform=windows';
    allowed.add(windows);
    expect(await hrefs(plain)).toEqual([link.download, windows, link.docs]);
    await expect(plain.getByRole('link')).toHaveCount(3);
  }
  // Also check hidden fallback/disclosure anchors. Never visit arbitrary hrefs.
  const all = await hrefs(page.locator('body'));
  expect(all.filter(href => !href || !allowed.has(href)), page.url()).toEqual([]);
}

for (const js of [true, false]) {
  for (const lang of locales) {
    const t = copy[lang];
    const link = routes(lang, js);
    const homeTitle = t[js ? 'phase.windowsTitle' : 'phase.androidTitle'];
    const prefix = '/' + lang + '/';

    test.describe(lang + (js ? ' enhanced' : ' native'), () => {
      test.use({ javaScriptEnabled: js, locale: lang, reducedMotion: 'reduce' });

      test('root resolves browser locale or offers four plain choices', async ({ page }) => {
        if (js) {
          await page.goto('/?platform=windows#wallpaper_intro', { waitUntil: 'commit' });
          await expect(page).toHaveURL(link.home + '#wallpaper_intro');
          await expect(page.locator('html')).toHaveAttribute('lang', lang);
          await expect(page.locator('h1')).toHaveAccessibleName(homeTitle);
          return;
        }
        expect((await page.goto('/'))?.status()).toBe(200);
        await expect(page.locator('h1')).toHaveAccessibleName('VixieAI');
        await expect(page.getByRole('link')).toHaveCount(4);
        const choices = page.locator('main a[hreflang="' + lang + '"]');
        await expect(choices).toHaveText([languages[lang], t['phase.download'] + ' \u00b7 ' + languages[lang]]);
        await expect(choices.first()).toHaveAttribute('href', prefix);
        await expect(choices.last()).toHaveAttribute('href', prefix + 'download/');
        await choices.last().press('Enter');
        await expect(page).toHaveURL(prefix + 'download/');
        await expect(page.locator('h1')).toHaveAccessibleName(t['phase.downloadTitle']);
      });

      test('Home landmarks retain reading order, heading levels and exits', async ({ page }) => {
        const fragments = [
          ['wallpaper_intro', homeTitle], ['companion_response', t['phase.response']],
          ['device_comparison', t['phase.compare']],
          ['wallpaper_setup', t[review ? 'phase.mockTitle' : 'phase.waiting']],
          ['cost_and_download', t['phase.price']],
        ] as const;
        await open(page, link.home, lang, homeTitle, js);
        await shell(page, lang, js);
        expect(await page.locator('main > section').evaluateAll(nodes => nodes.map(n => n.id)))
          .toEqual(fragments.map(([id]) => id));
        await expect(page.locator('[data-closing-download]')).toHaveAttribute('href', link.download);
        await expect(page.locator('#device_comparison > a')).toHaveAttribute('href', '#wallpaper_setup');
        const setup = page.locator('#wallpaper_setup');
        await expect(setup).toHaveAttribute('data-setup-state', review ? 'review' : 'empty');
        const notice = setup.locator(review ? '.setup-notice' : '.setup-waiting > .lead');
        await expect(notice).toBeVisible();
        await expect(notice).toHaveText(t[review ? 'phase.mockNotice' : 'phase.waitBody']);
        const cta = setup.locator(review ? '.setup-title > a.primary' : '.setup-waiting > a.secondary');
        const destination = review ? link.guides : link.docs;
        await expect(cta).toBeVisible();
        await expect(cta).toHaveAccessibleName(t[review ? 'phase.seeGuide' : 'phase.openHelp']);
        await expect(cta).toHaveAttribute('href', destination);
        await cta.press('Enter');
        await expect(page).toHaveURL(destination);
        if (js) await expect(page.locator('html')).toHaveAttribute('data-shell-ready', '');
        await expect(page.locator('main h1')).toHaveAccessibleName(t['phase.help']);
        if (review) {
          await expect(page.locator('#guides:target h2')).toHaveAccessibleName(t['phase.guides']);
        }
        for (const [id, heading] of fragments) {
          await open(page, link.home + '#' + id, lang, homeTitle, js);
          const section = page.locator('main > section:target');
          await expect(section.getByRole('heading', { level: id === 'wallpaper_intro' ? 1 : 2 }))
            .toHaveAccessibleName(heading);
        }
      });

      test('Help, guides and troubleshooting work without a modal sheet', async ({ page }) => {
        if (js) await page.addInitScript(() => {
          Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { value: undefined });
        });
        await open(page, link.docs, lang, t['phase.help'], js);
        await shell(page, lang, js);
        if (js) {
          await open(page, link.demo, lang, t['phase.demoWait'], js);
          await page.locator('[data-menu]:visible').first().press('Enter');
          const help = page.locator('#sheet[open][data-inline]').getByRole('link', { name: t['phase.help'], exact: true });
          await expect(help).toHaveAttribute('href', link.docs);
          await help.press('Enter');
          await expect(page).toHaveURL(link.docs);
          await expect(page.locator('main h1')).toHaveAccessibleName(t['phase.help']);
          await expect(page.locator('#sheet')).toBeHidden();
        }
        await page.locator('a.skip').press('Enter');
        await expect(page.locator('main#main:target')).toBeFocused();
        await open(page, link.guides, lang, t['phase.help'], js);
        await expect(page.locator('#guides:target h2')).toHaveAccessibleName(t['phase.guides']);
        expect(await hrefs(page.locator('#guides'))).toEqual([link.setup, link.compare]);
        await open(page, link.trouble, lang, t['phase.help'], js);
        await expect(page.locator('#troubleshooting:target h2')).toHaveAccessibleName(t['phase.trouble']);
        const details = page.locator('#troubleshooting details');
        await expect(details).toHaveCount(2);
        for (const [index, [label, reason, destination]] of ([
          [t['phase.previewHelp'], t['phase.previewAnswer'], link.response],
          [t['phase.noDownload'], t['phase.noDownloadBody'], link.download],
        ] as const).entries()) {
          const disclosure = details.nth(index);
          const summary = disclosure.locator('summary');
          await expect(summary).toHaveText(label);
          await summary.press(index === 0 ? 'Space' : 'Enter');
          await expect(summary).toBeFocused();
          await expect(disclosure.locator('p')).toBeVisible();
          await expect(disclosure.locator('p')).toHaveText(reason);
          await expect(disclosure.getByRole('link')).toHaveAttribute('href', destination);
        }
      });

      test('Explore has honest news and native legacy Download recovery', async ({ page }) => {
        await open(page, link.explore, lang, t['phase.explore'], js);
        await shell(page, lang, js);
        await open(page, link.updates, lang, t['phase.explore'], js);
        await expect(page.locator('#releases:target h2')).toHaveAccessibleName(t['phase.updates']);
        await expect(page.getByRole('status')).toHaveText(t['phase.news']);
        expect(await hrefs(page.locator('#releases'))).toEqual([link.download, link.docs]);
        await open(page, link.explore + '#download', lang, t['phase.explore'], js);
        const legacy = page.locator('a#download:target');
        await expect(legacy).toHaveAttribute('href', link.download);
        await expect(legacy).toHaveText(t['phase.download']);
        await legacy.press('Enter');
        await expect(page).toHaveURL(link.download);
        await expect(page.locator('h1')).toHaveAccessibleName(t['phase.downloadTitle']);
      });

      test('Download has two unconfirmed device facts, not a broken route or an installer', async ({ page }) => {
        for (const os of systems) {
          const path = prefix + 'download/?platform=' + os;
          await open(page, path, lang, t['phase.downloadTitle'], js);
          await shell(page, lang, js, os);
          await expect(page.locator('[data-error-document], main [download]')).toHaveCount(0);
          await expect(page.locator('[data-news-message]')).toHaveText(t['phase.news']);
          for (const device of systems) {
            const status = page.locator('[data-status="' + device + '"]');
            await expect(status).toBeVisible();
            await expect(status).toHaveText(t['phase.unverified'].replace('{os}', devices[device]));
          }
          if (js) await expect(page.getByRole('radio', { name: devices[os], exact: true })).toBeChecked();
          else await expect(page.locator('main').getByRole('radio')).toHaveCount(0);
          const exits = routes(lang, js, os);
          expect(await hrefs(page.locator('.release-actions'))).toEqual([exits.setup, exits.docs]);
          await open(page, path + '#releases', lang, t['phase.downloadTitle'], js);
          await expect(page.locator('h2#releases:target')).toHaveAccessibleName(t['phase.updates']);
        }
      });

      test('Demo and waiting pages distinguish pending policies from working actions', async ({ page }) => {
        await page.setViewportSize({ width: 320, height: 640 });
        await open(page, link.demo, lang, t['phase.demoWait'], js);
        await shell(page, lang, js);
        await expect(page.locator('main .lead')).toHaveText(t['phase.demoBody']);
        await expect(page.getByRole('link', { name: t['phase.example'], exact: true })).toHaveAttribute('href', link.response);
        const waiting = [
          [prefix + 'coming-soon/' + (js ? '?platform=windows' : ''), t['phase.waitBody'], null],
          [link.terms, t['phase.termsWait'], t['phase.termsOfUseTitle']],
          [link.privacy, t['phase.privacyWait'], t['phase.privacy']],
          [link.creators, t['phase.creatorsWait'], t['phase.creatorGuideTitle']],
        ] as const;
        for (const [path, reason, topicTitle] of waiting) {
          const heading = js && topicTitle ? topicTitle : t['phase.waiting'];
          await open(page, path, lang, heading, js);
          const title = (js && topicTitle ? heading + ' \u00b7 ' + t['phase.waitingUnavailable'] : heading) + ' | VixieAI';
          await expect(page).toHaveTitle(title);
          await shell(page, lang, js);
          const main = page.getByRole('main');
          await expect(main.locator('[data-topic-copy]:visible')).toHaveText(js ? reason : t['phase.waitBody']);
          if (!js) {
            await expect(main.locator('noscript .waiting-topics > li')).toHaveCount(3);
            for (const [, pending] of waiting.slice(1)) {
              await expect(main.locator('noscript').getByText(pending, { exact: true })).toBeVisible();
            }
          }
          expect(await hrefs(main)).toEqual([link.docs, link.download]);
          await expect(main.getByRole('link')).toHaveCount(2);
          expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        }
      });

      test('localized error documents are addressable; real misses keep their 404', async ({ page }) => {
        for (const [suffix, title] of [['404/', t['phase.notFound']], ['404/android/', t['phase.androidMissing']]]) {
          await open(page, prefix + suffix + (js ? '?platform=windows' : ''), lang, title, js);
          await shell(page, lang, js);
          expect(await hrefs(page.locator('main'))).toEqual([link.docs, link.home, link.download]);
        }
        if (review) {
          await open(page, prefix + 'docs/reading/' + (js ? '?platform=windows' : ''), lang, t['phase.articleTitle'], js);
          await shell(page, lang, js);
          await expect(page.locator('main .reading .label')).toHaveText(t['phase.articleLabel']);
        }
        for (const suffix of ['tokens/', 'missing/', 'docs/android/missing/', ...(review ? [] : ['docs/reading/'])]) {
          const android = js && suffix.startsWith('docs/android/');
          const locale = js ? lang : 'en';
          await open(page, prefix + suffix + (js ? '?platform=windows' : ''), locale,
            copy[locale][android ? 'phase.androidMissing' : 'phase.notFound'], js, 404);
          const block = page.locator('.error-reason[lang="' + lang + '"]');
          await expect(block.locator('[data-error-reason]')).toHaveText(t[android ? 'phase.androidMissingBody' : 'phase.missing']);
          expect(await hrefs(block)).toEqual([link.docs, link.home, link.download]);
          await expect(page.locator('[data-status], .reading')).toHaveCount(0);
        }
      });
    });
  }
}

test('sample API is a static, offline response, not a navigable page', async ({ request }) => {
  const response = await request.get('/api/status', { maxRedirects: 0 });
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ live: false, model: 'openrouter/free' });
});

// Independent acceptance ledger. An owner-selector manifest is not a test result.
// Anchors below select existing test bodies AND executed expect statements.
import { strict as assert } from 'node:assert';

export const STATE_IDS = [
  'N.loading', 'N.error', 'N.overflow', 'N.long-text',
  'L.loading', 'L.error', 'L.overflow', 'L.long-text',
  'H.empty', 'H.loading', 'H.error', 'H.populated', 'H.overflow', 'H.long-text',
  'C.loading', 'C.error', 'C.overflow', 'C.long-text',
  'R.empty', 'R.loading', 'R.error', 'R.populated', 'R.overflow', 'R.long-text',
  'S.empty', 'S.loading', 'S.error', 'S.populated', 'S.partial', 'S.overflow', 'S.zero-one-many', 'S.long-text',
  'D.empty', 'D.loading', 'D.error', 'D.populated', 'D.partial', 'D.overflow', 'D.zero-one-many', 'D.long-text',
  'M.empty', 'M.loading', 'M.error', 'M.populated', 'M.overflow', 'M.long-text',
  'E.loading', 'E.error', 'E.overflow', 'E.long-text',
] as const;
export type StateId = typeof STATE_IDS[number];
export type EvidenceMode = 'safe' | 'review';
export const PROJECTS = ['chromium-phone', 'chromium-tablet', 'chromium-desktop'] as const;
type Suite = 'shell' | 'locale' | 'stills' | 'opening' | 'tracer' | 'story' | 'release' | 'media' | 'errors' | 'i18n';
type Nonempty<T> = readonly [T, ...T[]];
export type Proof = {
  readonly spec: string;
  readonly declaration: string;
  readonly assertions: Nonempty<string>;
  readonly mode: EvidenceMode | 'both';
  readonly projects: 'all' | 'phone';
  readonly variant?: string;
};
type Open = {
  readonly status: 'manual-open' | 'source-blocked' | 'owner-open';
  readonly detail: string;
};
type StateCase = { readonly proofs: Nonempty<Proof>; readonly open?: Open };

function proof(suite: Suite, declaration: string, assertions: Nonempty<string>,
  mode: Proof['mode'] = 'both', projects: Proof['projects'] = 'all', variant?: string): Proof {
  return { spec: 'e2e/' + (suite === 'i18n' ? '' : 'phase-') + suite + '.spec.ts',
    declaration, assertions, mode, projects, variant };
}

function row(proofs: Nonempty<Proof>, detail?: string, status: Open['status'] = 'manual-open'): StateCase {
  return { proofs, ...(detail ? { open: { status, detail } } : {}) };
}

export const STATE_CASES: Readonly<Record<StateId, StateCase>> = {
  "N.loading": row([
    proof("shell", "test('N.loading: skip, Download, language and footer work before fonts, media or enhancement', async ({ page }, info) => {",
      [
        "await expect.poll(() => held.has(src)).toBe(true);",
        "await expect(page.locator('.skip')).toBeFocused();",
        "await expect(page.locator('main#main')).toBeFocused();",
        "await expect(link).toBeFocused();",
        "expect(await page.evaluate(() => document.fonts.status)).toBe('loading');"
      ]),
    proof("shell", "test('N.loading: first-fold Home language works without scripting', async ({ page }, info) => {",
      [
        "await expect(link).toHaveText(languages.vi);",
        "await expect(link).toBeInViewport({ ratio: .99 });",
        "await expect(page).toHaveURL(/\\/vi\\/(?:[?#].*)?$/);"
      ]),
  ]),
  "N.error": row([
    proof("shell", "test('N.error: unavailable or denied showModal leaves ordinary document links, not a focus trap', async ({ browser, baseURL }, info) => {",
      [
        "await expect(inline).toBeVisible();",
        "await expect(opener).toBeFocused();",
        "await expect(page).toHaveURL(/\\/vi\\/docs\\/\\?platform=android$/);"
      ]),
    proof("errors", "test('E.error: ' + lang + ' cold Android miss: real 404, Help first, ' + colorScheme, async ({ page }) => {",
      [
        "expect(response?.status()).toBe(status);",
        "await expect(section.getByRole('heading', { level: 1 })).toHaveText(heading);",
        "await expect(page.locator('body')).toHaveAttribute('data-page', 'docs');"
      ]),
  ]),
  "N.overflow": row([
    proof("shell", "test('N.overflow: wrapped 200% dock clears article, footer, focus and visual keyboard; sheet scrolls across rotation', async ({ page }, info) => {",
      [
        "await expect.poll(() => element.evaluate((el, lastLine) => {",
        "expect(await dialog.evaluate(el => el.scrollHeight > el.clientHeight && el.clientHeight <= innerHeight * .78 + 1)).toBe(true);",
        "await expect(page.locator('#sheet-language')).toBeInViewport({ ratio: .99 });",
        "expect(await page.evaluate(() => window.scrollY)).toBe(scrollY);"
      ]),
  ], "Real browser zoom and physical mobile keyboard still need checking; fixture uses enlarged CSS type and a simulated visual viewport."),
  "N.long-text": row([
    proof("shell", "test('N.long-text: 320px preserves Download, full language and the wrapping Vietnamese creator label', async ({ page }, info) => {",
      [
        "await expect(page.locator(download)).toHaveText((lang === 'vi' ? vi : en)['phase.download']);",
        "await expect(page.locator(language)).toHaveText(other);",
        "await expect(creator).toHaveText((lang === 'vi' ? vi : en)['phase.creator']);",
        "expect(await creator.evaluate(el => {",
        "await expect(page).toHaveURL(new RegExp('/' + lang + '/download/\\\\?platform=android$'));"
      ]),
  ]),
  "L.loading": row([
    proof("i18n", "test('L.loading: direct Vietnamese HTML is localized while CSS waits and art fails', async ({ page }) => {",
      [
        "await expect.poll(() => heldStyles).toBeGreaterThan(0);",
        "expect(html).toContain(vi['phase.androidTitle']);",
        "await expect(page.locator('h1')).toHaveAccessibleName(vi['phase.androidTitle']);"
      ]),
    proof("i18n", "test('L.loading: root exposes both locale and Download destinations without a redirect', async ({ page }) => {",
      [
        "await expect(page).toHaveURL('/');",
        "await expect(page.getByRole('link', { name: languages[lang], exact: true })).toHaveAttribute('href', '/' + lang + '/');",
        "await expect(page.locator('h1')).toHaveAccessibleName(vi['phase.androidTitle']);"
      ]),
  ], "Localized response under CSS delay plus post-release DOM is not a first-paint witness. Root's stable no-script fallback is tested, not its brief active preference interval."),
  "L.error": row([
    proof("i18n", "test('L.error: denied reads fall back to browser order and keep Android on language switch', async ({ page }) => {",
      [
        "await expect(page).toHaveURL('/vi/?platform=android#wallpaper_intro');",
        "await expect(page.locator('input[name=\"intro\"]:checked')).toHaveValue('android');"
      ]),
    proof("i18n", "test('L.error: denied writes do not block language navigation or change Android', async ({ page }) => {",
      [
        "await expect(page.locator('input[name=\"download\"]:checked')).toHaveValue('android');",
        "expect(await page.evaluate(() => localStorage.getItem('vixie.locale'))).toBe('vi');",
        "await expect(page).toHaveURL('/vi/');"
      ]),
  ]),
  "L.overflow": row([
    proof("locale", "test('L.overflow: translate middle reading position and restore the open sheet and its language focus', async ({ page }) => {",
      [
        "await expect(page.locator(hash)).toHaveText(vi['phase.articlePathsBody']);",
        "await expect(link).toHaveAccessibleName(languages.en);",
        "await expect(link).toBeFocused();",
        "await expect.poll(() => sheet.evaluate((el, offset) =>",
        "await expect.poll(() => paragraph.evaluate(el => {"
      ], "review"),
  ]),
  "L.long-text": row([
    proof("locale", "test('L.long-text: destination names and real theme radios fit 320px at 200%', async ({ page }) => {",
      [
        "await expect(switcher).toHaveText(languages[other]);",
        "await expect(label).toHaveText(name);",
        "expect(await control.evaluate(el => {",
        "await expect(root).toHaveAttribute('data-theme', theme);"
      ]),
  ]),
  "H.empty": row([
    proof("stills", "test((eligible('android', hero) ? 'Static description or review poster' : 'H.empty WEB-11 empty') +",
      [
        "await expect(fallback.locator('[data-description]')).toHaveText(description(lang, kind, os));",
        "await expect(nav.locator('a[href=\"' + status(lang, platform) + '\"]')).toBeVisible();",
        "await expect(page).toHaveURL(status(lang, os));"
      ], "safe", "all", "H.empty"),
  ], "Public fallback does not pass the visual opening gate."),
  "H.loading": row([
    proof("stills", "test('H.loading: the opening reserves space before the first bitmap arrives', async ({ page }) => {",
      [
        "await expect.poll(() => requested.has(src(hero, os))).toBe(true);",
        "await expect(opening.locator('img.wallpaper[data-android]')).toHaveJSProperty('complete', false);",
        "await expect(intro.locator('h1')).toHaveAccessibleName(strings[lang][os === 'android' ? 'phase.androidTitle' : 'phase.windowsTitle']);",
        "await expect(intro.getByText(devices[platform], { exact: true })).toBeVisible();",
        "await expect(download).toBeVisible();",
        "expect(await footprint(opening)).toEqual(pending);"
      ], "review"),
  ], "Pending art test checks attached/actionable controls, not simultaneous first-fold geometry while decode is held."),
  "H.error": row([
    proof("stills", "test('H.error: a cold light failure exposes the description and a working guide', async ({ page }) => {",
      [
        "await expect(fallback.locator('[data-description]')).toHaveText(description(lang, kind, os));",
        "await expect(figure.locator('img.wallpaper:visible')).toHaveCount(0);",
        "await expect(page).toHaveURL(new RegExp('/' + lang + '/docs/\\\\?platform=' + os + '#guides$'));"
      ], "review"),
    proof("stills", "test('H.error: a failed replacement has the chosen label and switching back recovers', async ({ page }) => {",
      [
        "await expect(fallback.locator('[data-description]')).toHaveText(description(lang, kind, os));",
        "await expect(figure.locator('img.wallpaper:visible')).toHaveCount(0);",
        "await expect.poll(() => image.evaluate((img: HTMLImageElement) =>"
      ], "review"),
  ]),
  "H.populated": row([
    proof("opening", "test('H.populated', async ({ page }, info) => {",
      [
        "await expect(scene.locator('img.wallpaper')).toHaveAttribute('alt', t['phase.dozing']);",
        "expect(issues, os + ', ' + JSON.stringify(page.viewportSize())).toEqual([]);"
      ], "review"),
  ], "Decoded image, icon and annotated landmark geometry are technical checks. Rendered dozing, hand and silhouette require visual judgment; rights and art approval remain separate."),
  "H.overflow": row([
    proof("opening", "test('H.overflow', async ({ page }, info) => {",
      [
        "expect(await page.evaluate(() => document.fonts.status)).toBe('loading');",
        "expect(issues, os + ', ' + JSON.stringify(page.viewportSize())).toEqual([]);"
      ], "review"),
    proof("opening", "test('A11: the local cut protects both eyes and hand or stays absent without a pair', async ({ page }, info) => {",
      [
        "expect(c, layer + ' width').toBeGreaterThan(0);",
        "expect(a >= x + w || x >= a + c || b >= y + h || y >= b + d,"
      ], "review"),
  ], "Eyes and hand checked during edge motion; launcher plus artwork-to-copy clearance at maximum travel not independently measured."),
  "H.long-text": row([
    proof("opening", "test('H.long-text', async ({ page }, info) => {",
      [
        "expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe(percent === 200 ? '32px' : '16px');",
        "expect(issues, os + ', ' + JSON.stringify(page.viewportSize())).toEqual([]);",
        "await expect(page.locator('h1')).toHaveAccessibleName(text);",
        "expect(await title.textContent()).toBe(text);"
      ]),
  ]),
  "C.loading": row([
    proof("tracer", "test('C.loading: Android Download works while the opening bitmap and status feed are pending', async ({ page }) => {",
      [
        "await expect.poll(() => held.has(new URL(feedPath, page.url()).href)).toBe(true);",
        "await expect(intro.getByRole('radio', { name: new RegExp(device) })).toBeEnabled();",
        "await expect(page.locator('a[download]')).toHaveCount(0);",
        "await expect(page.locator(primary)).toHaveAttribute('href', androidStatus);"
      ]),
    proof("tracer", "test('C.loading: Android Download works while the opening bitmap and status feed are pending', async ({ page }) => {",
      [
        "await expect.poll(() => held.has(bitmap)).toBe(true);",
        "await expect(picture).toHaveJSProperty('complete', false);",
        "await expect.poll(() => held.has(new URL(feedPath, page.url()).href)).toBe(true);"
      ], "review"),
    proof("opening", "test('C.loading: native choice and named Download work before the module loads', async ({ page }, info) => {",
      [
        "await expect.poll(() => held.has(moduleURL)).toBe(true);",
        "await expect.poll(() => page.evaluate(() => document.readyState)).toBe('interactive');",
        "await expect(at(page, 'android')).not.toBeChecked();",
        "await expect(page.locator(download)).toBeInViewport();"
      ]),
  ]),
  "C.error": row([
    proof("opening", "test('C.error', async ({ page }, info) => {",
      [
        "expect(await page.evaluate(() => localStorage.getItem('vixie.platform'))).toBe('obsolete');",
        "await expect(page.locator('[name=\"download\"]:checked')).toHaveValue(os);",
        "await expect(page.locator('[data-status=\"' + key + '\"]')).toHaveText(unknown(key));",
        "await expect(page.locator('a[download]')).toHaveCount(0);",
        "expect(failed).toBeGreaterThanOrEqual(4);"
      ]),
  ]),
  "C.overflow": row([
    proof("opening", "test('C.overflow', async ({ page }, info) => {",
      [
        "expect(issues, os + ', ' + JSON.stringify(page.viewportSize())).toEqual([]);",
        "await expect(slot.locator('.comparison-link')).toBeVisible();",
        "expect(wrapped).toEqual({ width: 287, below: true });"
      ]),
  ]),
  "C.long-text": row([
    proof("opening", "test('C.long-text', async ({ page }, info) => {",
      [
        "expect(issues, os + ', ' + JSON.stringify(page.viewportSize())).toEqual([]);",
        "await expect(choice).toBeChecked();",
        "await expect(choice).toHaveAccessibleDescription(hint);",
        "await expect(page.locator(download)).toHaveAccessibleDescription(longStatus);",
        "await expect(page.locator(download)).toHaveAccessibleName(t['phase.download'] + '"
      ]),
  ], "The selected Compare hint is checked by accessible description, not by glyph-line bounds; opening options and status get geometry."),
  "R.empty": row([
    proof("stills", "test((empty ? 'H.empty WEB-11 empty ' : '') + (noPair ? 'R.empty ' : '') +",
      [
        "await expect(fallback.locator('[data-description]')).toHaveText(description(lang, kind, os));",
        "await expect(figure.locator('img.wallpaper:visible')).toHaveCount(0);",
        "await expect(page.locator('#device_comparison h2')).toBeInViewport();",
        "await expect(page.locator('input[name=\"compare\"]:checked')).toHaveValue(os);"
      ], "safe", "all", "R.empty"),
  ]),
  "R.loading": row([
    proof("stills", "test('R.loading: both frames reserve matching space; the explanation and comparison work now', async ({ page }) => {",
      [
        "await expect.poll(() => requested.has(src(kind, os))).toBe(true);",
        "await expect(figure).toHaveAttribute('aria-busy', 'true');",
        "expect(Math.abs(first.width - second.width)).toBeLessThanOrEqual(1);",
        "expect(Math.abs(first.height - second.height)).toBeLessThanOrEqual(1);",
        "await expect(page.locator('#device_comparison h2')).toBeInViewport();"
      ], "review"),
  ]),
  "R.error": row([
    proof("stills", "test('R.error: ' + missing + ' unavailable; unaffected poses and exits survive', async ({ page }) => {",
      [
        "await expect(fallback.locator('[data-description]')).toHaveText(description(lang, kind, os));",
        "await expect(figure.locator('img.wallpaper:visible')).toHaveCount(0);",
        "await expect.poll(() => image.evaluate((img: HTMLImageElement) =>",
        "await expect(page.locator('#device_comparison h2')).toBeInViewport();"
      ], "review", "all", "contact_before unavailable"),
    proof("stills", "test('R.error: ' + missing + ' unavailable; unaffected poses and exits survive', async ({ page }) => {",
      [
        "await expect(fallback.locator('[data-description]')).toHaveText(description(lang, kind, os));",
        "await expect(figure.locator('img.wallpaper:visible')).toHaveCount(0);",
        "await expect.poll(() => image.evaluate((img: HTMLImageElement) =>",
        "await expect(page.locator('#device_comparison h2')).toBeInViewport();"
      ], "review", "all", "contact_after unavailable"),
  ]),
  "R.populated": row([
    proof("story", "test('R.populated A13 A16: skip, jump past the pair and return",
      [
        "await expect.poll(() => img.evaluate((el: HTMLImageElement) =>",
        "await expect(node.locator('.launcher[aria-hidden=true] img:visible')).toHaveCount(5);",
        "expect(Math.max(...drift), 'registered hand, eyes, horizon and launcher').toBeLessThan(1);",
        "await expect(page.locator('#wallpaper_setup')).toBeInViewport();"
      ], "review"),
  ], "Windows source hand is identical: 63,245 changed RGB pixels, all in the face rectangle (01-07-SUMMARY.md:96). Registration is not motion proof. Android contact/gaze and fast physical swipe require rendered/device review; current witness jumps to and back from closing.", "source-blocked"),
  "R.overflow": row([
    proof("story", "test('R.overflow: 320 to wide and back without a platform change', async ({ page }, info) => {",
      [
        "expect(await page.evaluate(() => {",
        "await expect(radio(page, os)).toBeChecked();",
        "expect(new URL(page.url()).searchParams.get('platform')).toBe(os);"
      ]),
  ], "Explicit pixel geometry and no platform change across resizes are checked. Add fast native scroll-only witness for both initial platform choices."),
  "R.long-text": row([
    proof("story", "test('R.long-text: quiet, simulation and comparison copy wraps clear of artwork at 200%', async ({ page }, info) => {",
      [
        "expect(await page.evaluate(() => {",
        "await expect(page.locator('#wallpaper_setup')).toBeInViewport();"
      ]),
    proof("story", "test('A16 R.long-text: keyboard focus clears dock during a delayed portrait decode",
      [
        "await expect.poll(() => target.evaluate(el => {",
        "await expect(page).toHaveURL(/#wallpaper_setup$/);"
      ]),
  ], "Geometry checks wrapping around the image, not contact-pixel semantics."),
  "S.empty": row([
    proof("story", "test((review ? 'S.populated ' : 'S.empty ') + 'S.zero-one-many A17 A18: direct setup and truthful closing route",
      [
        "await expect(title).toHaveAccessibleName(t[review ? 'phase.mockTitle' : 'phase.waiting']);",
        "await expect(section.locator('ol, .setup-result, figure, [id^=step-]')).toHaveCount(0);",
        "await expect(section.getByText(t['phase.waitBody'], { exact: true })).toBeVisible();",
        "await expect(section.getByRole('link', { name: t['phase.openHelp'], exact: true }))",
        "await expect(section.locator('#cost-status p')).toHaveText(t('shortPending'));",
        "await expect(link).toHaveAttribute('href', href);"
      ], "safe"),
  ], "Honest waiting path tested; public setup acceptance remains open."),
  "S.loading": row([
    proof("story", "test('S.loading S.error: pending and failed setup result leave steps, Help and Download usable",
      [
        "await expect.poll(() => held).toBeGreaterThan(0);",
        "await expect(page.locator(result)).toHaveAttribute('aria-busy', 'true');",
        "await expect(items).toHaveCount(3);",
        "expect(Math.abs(await costY() - reserved), 'closing action does not jump on decode').toBeLessThan(2);"
      ], "review"),
  ], "Only marked mock steps under held image; no verified native steps."),
  "S.error": row([
    proof("story", "test('S.loading S.error: pending and failed setup result leave steps, Help and Download usable",
      [
        "await expect(confirmation).toHaveText(t(os === 'android' ? 'androidCheck' : 'windowsCheck'));",
        "if (denied) expect(blocked, 'actual selected-OS result request failed').toBeGreaterThan(0);",
        "await expect(page.locator('html')).toHaveAttribute('data-os', os);"
      ], "review"),
  ], "Only marked mock and recovery under failed selected-OS image; no verified native setup."),
  "S.populated": row([
    proof("story", "test((review ? 'S.populated ' : 'S.empty ') + 'S.zero-one-many A17 A18: direct setup and truthful closing route",
      [
        "await expect(section.getByText(t['phase.mockNotice'], { exact: true })).toBeVisible();",
        "await expect(items).toHaveCount(3);",
        "await expect(item.locator('p')).toHaveText(t[`phase.${key}Body` as const]);",
        "await expect(section.locator('figure')).toHaveCount(1);",
        "await expect(link).toHaveAttribute('href', href);",
        "expect(await price.evaluate(el => !!(el.compareDocumentPosition("
      ], "review"),
  ], "Three internal mock steps stop before system activation. Verified Android/Windows device, correct app paths, Apply/result, pricing and owner acceptance remain open.", "owner-open"),
  "S.partial": row([
    proof("story", "test('S.partial S.overflow: actual setup evidence gate, per-device zero through three and extra details', () => {",
      [
        "expect(setupState({ android: a, windows: w }), android + '/' + windows + ' verified').toBe(expected);",
        "expect(setupState({ android: complete, windows: partial })).toBe('partial');",
        "expect(setupState({ android: partial, windows: complete })).toBe('partial');"
      ]),
  ], "Logic plus 64 synthetic AstroContainer render rows in 07-2-ssr/evidence.json (child components stubbed). No integrated partial Help + independent pricing variation, no native or owner proof."),
  "S.overflow": row([
    proof("story", "test('S.partial S.overflow: actual setup evidence gate, per-device zero through three and extra details', () => {",
      [
        "expect(setupState({ android: a, windows: w }), android + '/' + windows + ' verified').toBe(expected);",
        "expect(setupState({ android: [], windows: [] })).toBe('empty');",
        "expect(setupState({ android: complete, windows: partial })).toBe('partial');",
        "expect(setupState({ android: partial, windows: complete })).toBe('partial');",
        "expect(setupState(evidence as Parameters<typeof setupState>[0])).not.toBe('complete');"
      ]),
    proof("story", "test((review ? 'S.populated ' : 'S.empty ') + 'S.zero-one-many A17 A18: direct setup and truthful closing route",
      [
        "await expect(items).toHaveCount(3);",
        "await expect(item).toHaveAttribute('id', 'step-' + (index + 1));",
        "await expect(item.locator('p')).toHaveText(t[`phase.${key}Body` as const]);"
      ], "review"),
  ], "Logic rejects extra evidence and partial lists; synthetic/mock render is not a verified complete flow or proof extra details live in Guides."),
  "S.zero-one-many": row([
    proof("story", "test((review ? 'S.populated ' : 'S.empty ') + 'S.zero-one-many A17 A18: direct setup and truthful closing route",
      [
        "expect(await page.evaluate(checkOrder => {",
        "await expect(page.locator('html')).toHaveAttribute('data-os', os);"
      ], "review"),
    proof("story", "test((review ? 'S.populated ' : 'S.empty ') + 'S.zero-one-many A17 A18: direct setup and truthful closing route",
      [
        "await expect.poll(() => target.evaluate(el => {",
        "await expect(page.locator('html')).toHaveAttribute('data-os', os);"
      ], "review", "phone"),
  ], "Review-order/cost/CTA geometry is not approved setup."),
  "S.long-text": row([
    proof("story", "test('S.long-text: expanded localized setup and pricing copy stays in reading order', async ({ page }, info) => {",
      [
        "expect(await page.evaluate(checkOrder => {",
        "await expect(page.locator('html')).toHaveAttribute('data-os', os);"
      ]),
  ], "Expanded review and waiting copy use synthetic stress text; verified price details remain open."),
  "D.empty": row([
    proof("release", "test('D.empty D.zero-one-many: zero announcements identify where to check and keep setup', async ({ page }) => {",
      [
        "await expect(hint).toHaveText(fact(lang, os, states[os]), { useInnerText: true });",
        "await expect(rows).toHaveCount(expected.length);",
        "await expect(page.locator('[data-news-message]')).toHaveText(vi['phase.news']);",
        "await expect(page.locator(setup)).toHaveAccessibleName(vi['phase.setupLink']);"
      ]),
  ]),
  "D.loading": row([
    proof("release", "test('D.loading D.populated A10: the response belongs to the current platform, not the initial one', async ({ page }) => {",
      [
        "await expect(hint).toHaveText(fact(lang, os, states[os]), { useInnerText: true });",
        "await expect(input).toHaveAccessibleDescription(fact(lang, key, states[key]));",
        "await expect(page.locator(setup)).toBeVisible();",
        "await expect(page.locator('[download]')).toHaveCount(0);"
      ]),
    proof("release", "test('D.loading D.error: a delayed or missing picture cannot revoke a confirmed fact or hide setup', async ({ page }) => {",
      [
        "await expect(figure).toHaveAttribute('data-pending', 'windows');",
        "await expect(hint).toHaveText(fact(lang, os, states[os]), { useInnerText: true });",
        "await expect(page.locator(setup)).toBeVisible();",
        "await expect(page.locator('[download]')).toHaveCount(0);"
      ], "review"),
  ]),
  "D.error": row([
    proof("release", "test('D.error A10 A19: repeated retry keeps known facts, discards stale response, honors latest OS', async ({ page }) => {",
      [
        "await expect(message).toHaveText(vi['phase.newsError']);",
        "await expect(message).toHaveAttribute('role', 'status');",
        "expect((await aborted).failure()?.errorText).toContain('ERR_ABORTED');",
        "await expect(retry).toBeHidden();",
        "await expect(current).toBeFocused();"
      ]),
    proof("release", "test('D.loading D.error: a delayed or missing picture cannot revoke a confirmed fact or hide setup', async ({ page }) => {",
      [
        "await expect(figure.locator('.image-fallback')).toBeVisible();",
        "await expect(figure.getByText(vi['phase.imageError'], { exact: true })).toBeVisible();",
        "await expect(page).toHaveURL('/vi/?platform=windows#wallpaper_setup');"
      ], "review"),
  ]),
  "D.populated": row([
    proof("release", "test('D.populated D.overflow D.zero-one-many D.long-text A10: UTC dates, tie order, plain long titles - ' + lang, async ({ page }) => {",
      [
        "await expect(time).toHaveAttribute('datetime', item.date);",
        "await expect(time).toHaveText(dated(lang, item.date));",
        "await expect(row.locator('.release-meta')).toContainText(names[item.platform]);",
        "await expect(row.locator('.release-title')).toHaveText(item[lang].trim());"
      ]),
    proof("release", "test('D.loading D.populated A10: the response belongs to the current platform, not the initial one', async ({ page }) => {",
      [
        "await expect(marker).toHaveText(t['phase.selected']);",
        "await expect(hint).toHaveText(fact(lang, os, states[os]), { useInnerText: true });",
        "await expect(updates).toContainText(news[0].en);",
        "await expect(updates).toContainText(news[1].en);"
      ]),
  ], "Verified fixture records only. Selected text marker is allowed by UI-SPEC.md:136; no real release is established."),
  "D.partial": row([
    proof("release", "test(name + ': Home and Download agree before and after arrow selection - ' + lang, async ({ page }) => {",
      [
        "await expect(line).toHaveText(status, { useInnerText: true });",
        "expect((await line.boundingBox())!.y).toBeGreaterThanOrEqual(button.y + button.height - 1);",
        "await expect(hint).toHaveText(fact(lang, os, states[os]), { useInnerText: true });",
        "await expect(page.locator('[download]')).toHaveCount(0);"
      ], "both", "all", "Android open"),
    proof("release", "test('D.populated D.overflow D.zero-one-many D.long-text A10: UTC dates, tie order, plain long titles - ' + lang, async ({ page }) => {",
      [
        "await expect(rows).toHaveCount(expected.length);",
        "await expect(row.locator('.release-title')).toHaveText(item[lang].trim());"
      ]),
    proof("release", "test(name + ': Home and Download agree before and after arrow selection - ' + lang, async ({ page }) => {",
      [
        "await expect(line).toHaveText(status, { useInnerText: true });",
        "expect((await line.boundingBox())!.y).toBeGreaterThanOrEqual(button.y + button.height - 1);",
        "await expect(hint).toHaveText(fact(lang, os, states[os]), { useInnerText: true });",
        "await expect(page.locator('[download]')).toHaveCount(0);"
      ], "both", "all", "Windows open"),
  ], "Split facts and undated rejection are exercised across two separate fixtures; no supported installer claim."),
  "D.overflow": row([
    proof("release", "test('D.populated D.overflow D.zero-one-many D.long-text A10: UTC dates, tie order, plain long titles - ' + lang, async ({ page }) => {",
      [
        "await expect(rows).toHaveCount(expected.length);",
        "await expect(row.locator('.release-title')).toHaveText(item[lang].trim());",
        "await expect(page.locator('h2#releases')).toHaveCount(1);"
      ]),
    proof("release", "test('D.empty D.zero-one-many: zero announcements identify where to check and keep setup', async ({ page }) => {",
      [
        "await expect(rows).toHaveCount(expected.length);",
        "await expect(page.locator('[data-news-message]')).toHaveText(vi['phase.news']);"
      ]),
  ]),
  "D.zero-one-many": row([
    proof("release", "test('D.populated D.overflow D.zero-one-many D.long-text A10: UTC dates, tie order, plain long titles - ' + lang, async ({ page }) => {",
      [
        "await expect(rows).toHaveCount(expected.length);",
        "expect(errors).toEqual([]);",
        "await expect(exit).toBeFocused();",
        "await expect.poll(() => exit.evaluate(link => {"
      ], "both", "phone"),
    proof("release", "test(name + ': Home and Download agree before and after arrow selection - ' + lang, async ({ page }) => {",
      [
        "expect(group.y + group.height).toBeLessThanOrEqual((await figure.boundingBox())!.y + 1);"
      ], "both", "phone"),
    proof("release", "test('D.empty D.zero-one-many: zero announcements identify where to check and keep setup', async ({ page }) => {",
      [
        "await expect(rows).toHaveCount(expected.length);",
        "await expect(page.locator('[data-news-message]')).toHaveText(vi['phase.news']);"
      ]),
  ]),
  "D.long-text": row([
    proof("release", "test('D.long-text A19: enlarged facts and Selected remain whole on both platforms', async ({ page }) => {",
      [
        "expect(issues, lang + ' / ' + os).toEqual([]);"
      ]),
    proof("release", "test('D.populated D.overflow D.zero-one-many D.long-text A10: UTC dates, tie order, plain long titles - ' + lang, async ({ page }) => {",
      [
        "await expect(row.locator('.release-meta')).toContainText(names[item.platform]);",
        "await expect(row.locator('.release-title')).toHaveText(item[lang].trim());",
        "expect(errors).toEqual([]);"
      ], "both", "phone"),
  ]),
  "M.empty": row([
    proof("media", "test('M.empty: no optional action or transfer, accessible poster description and real exits',",
      [
        "await expect(item.panel).toBeHidden();",
        "await expect(description).toHaveText(t['phase.beforeAlt']);",
        "expect(requests).toEqual([]);"
      ], "safe"),
    proof("stills", "test('M.empty: withholding only the optional source preserves the usable poster', async ({ page }) => {",
      [
        "await expect.poll(() => image.evaluate((img: HTMLImageElement) =>",
        "await expect(page.locator('.playback [data-play]:visible')).toHaveCount(0);"
      ], "review"),
  ]),
  "M.loading": row([
    proof("media", "test('M.loading M.populated A14 A15: measured transfer, decode, deliberate Play and Stop',",
      [
        "await expect(item.panel).toHaveAttribute('data-state', 'requesting');",
        "await expect(item.play).toHaveAccessibleName(t['phase.cancel']);",
        "expect(text).toBe(Math.floor(100 * value / total) + '%');"
      ], "review"),
    proof("media", "test('M.loading M.populated: each example needs its own choice; reduced Play is a still, Reset is local',",
      [
        "await expect(item.status).toHaveText(t['phase.ready']);",
        "await expect(sibling.play).toHaveAccessibleName(untouched.load);",
        "await expect(sibling.frame).toHaveCount(0);"
      ], "review"),
    proof("media", "test('M.loading QA-05 encoding A15: honest transfer versus first decode (' + mode + ')',",
      [
        "await expect(item.play).toHaveAccessibleName(t['phase.cancel']);",
        "await expect.poll(() => readers.evaluate(p => p.count())).toEqual({ total: 1, locked: 1 });",
        "await expect(item.status).toHaveText(t['phase.preparing'].replace('{item}', name));",
        "await expect(item.meter).toHaveJSProperty('max', body.length);"
      ], "review", "all", "(known)"),
    proof("media", "test('M.loading QA-05 encoding A15: honest transfer versus first decode (' + mode + ')',",
      [
        "await expect(item.play).toHaveAccessibleName(t['phase.cancel']);",
        "await expect(item.output).toBeHidden();",
        "await expect(item.status).toHaveText(t['phase.preparing'].replace('{item}', name));"
      ], "review", "all", "(unknown)"),
    proof("media", "test('M.loading QA-05 encoding A15: honest transfer versus first decode (' + mode + ')',",
      [
        "await expect(item.play).toHaveAccessibleName(t['phase.cancel']);",
        "await expect(item.output).toBeHidden();",
        "await expect(item.status).toHaveText(t['phase.preparing'].replace('{item}', name));"
      ], "review", "all", "(compressed)"),
  ]),
  "M.error": row([
    proof("media", "test('M.error A14: unsupported animation leaves the still, reason, focus and exits without Retry', async ({ page }) => {",
      [
        "await expect(item.panel).toHaveAttribute('data-state', 'unsupported');",
        "await expect(item.status).toHaveText(t['phase.unsupported']);",
        "await expect(item.play).toBeHidden();"
      ], "review"),
    proof("media", "test('M.error QA-05 empty: known bad responses cannot signal ready, and native Retry succeeds',",
      [
        "await expect(item.status).toHaveText(reason);",
        "expect(await item.panel.evaluate(panel => {",
        "if (mode === 'interrupted') expect(await attempt.closed).toBe('aborted');"
      ], "review"),
    proof("media", "test('QA-05 concurrency: cancelled headers, reader and old decode cannot take over an immediate retry',",
      [
        "expect(await unopened.closed).toBe('aborted');",
        "expect(await opposite.closed).toBe('aborted');",
        "await expect(item.frame).toHaveAttribute('src', frame!);"
      ], "review"),
    proof("media", "test('M.error QA-05 idempotency: decoder rejection is not render-ready, repeated stages announce once, Retry works',",
      [
        "await expect(item.status).toHaveText(reason);",
        "expect(await probe.evaluate(p => p.count())).toMatchObject({ urls: 0, made: 1, effects: 0 });"
      ], "review"),
  ]),
  "M.populated": row([
    proof("media", "test('M.loading M.populated A14 A15: measured transfer, decode, deliberate Play and Stop',",
      [
        "await expect(item.frame).toHaveCount(0);",
        "await expect(item.frame).toHaveJSProperty('naturalWidth', sources[os].width);",
        "expect(await item.frame.evaluate(el => {",
        "await expect(item.still).toHaveJSProperty('currentSrc', poster);",
        "await expect(item.still).toHaveCSS('opacity', '1');"
      ], "review"),
    proof("media", "test('M.loading M.populated: each example needs its own choice; reduced Play is a still, Reset is local',",
      [
        "await expect(sibling.play).toHaveAccessibleName(untouched.load);",
        "await expect(current.frame).toHaveCSS('opacity', '1');",
        "await expect(sibling.frame).toHaveCount(0);"
      ], "review"),
  ], "Second item's independent load is tested, but equally visible affordances are not measured together."),
  "M.overflow": row([
    proof("media", "test('M.overflow M.long-text A14: wrapped loading controls leave scrolling, cancellation and exits usable',",
      [
        "await expect(item.play).toHaveAccessibleName(t['phase.cancel']);",
        "expect(await item.panel.evaluate(panel => {",
        "await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(top);",
        "await expect(help).toHaveAttribute('href', '/' + lang + '/docs/?platform=' + os);",
        "await expect(download).toHaveAttribute('href', '/' + lang + '/download/?platform=' + os);"
      ], "review"),
  ]),
  "M.long-text": row([
    proof("media", "test('M.overflow M.long-text A14: wrapped loading controls leave scrolling, cancellation and exits usable',",
      [
        "expect(await item.play.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);",
        "expect(await item.panel.evaluate(panel => {"
      ], "review"),
    proof("media", "test('M.long-text M.error A15: delayed failure at 320px/200% keeps the existing Retry focus clear of the dock',",
      [
        "await expect(item.status).toHaveText(reason);",
        "expect(await item.panel.evaluate(panel => {",
        "await expect.poll(() => button.evaluate(el => {",
        "expect(Math.abs(await landmarkTop() - top), 'Late Retry failure keeps the downstream visual anchor')"
      ], "review"),
  ]),
  "E.loading": row([
    proof("errors", "test('E.loading: ' + lang + ' ' + kind + ' template is an addressable document', async ({ page }) => {",
      [
        "expect(response?.status()).toBe(status);",
        "await expect(section.getByRole('heading', { level: 1 })).toHaveText(heading);",
        "await expect(reason).toHaveText(t[kind === 'android' ? 'phase.androidMissingBody' : 'phase.missing']);",
        "await expect(link).toHaveAttribute('href', '/' + locale + '/' + suffix + query);"
      ]),
    proof("errors", "test('E.loading: ' + lang + ' missing route: preview returns bilingual HTML at status 404', async ({ page }) => {",
      [
        "await expect(section.getByRole('heading', { level: 1 })).toHaveText(heading);",
        "await expect(link).toHaveAttribute('href', '/' + locale + '/' + suffix + query);",
        "await expect(page.locator('body')).toHaveAttribute('data-page', 'docs');"
      ]),
  ]),
  "E.error": row([
    proof("errors", "test('E.error: ' + lang + ' cold Android miss: real 404, Help first, ' + colorScheme, async ({ page }) => {",
      [
        "expect(response?.status()).toBe(status);",
        "await expect(section.getByRole('heading', { level: 1 })).toHaveText(heading);",
        "await expect(page.locator('body')).toHaveAttribute('data-page', 'docs');"
      ]),
    proof("errors", "test('E.error: Only confirmed path segments choose locale and guide: ' + path, async ({ page }) => {",
      [
        "expect(response?.status()).toBe(status);",
        "expect(response?.headers()['content-type']).toMatch(/^text\\/html\\b/i);",
        "await expect(link).toHaveAttribute('href', '/' + locale + '/' + suffix + query);"
      ]),
    proof("errors", "test('E.error: Rejected translation keeps bilingual exits: ' + problem, async ({ page }) => {",
      [
        "await expect(page).toHaveURL(path);",
        "expect(requests).toEqual(expected ? [new URL(expected, page.url()).href] : []);",
        "await expect(section.locator('.error-reason')).toHaveCount(bilingual ? 2 : 1);",
        "await expect(link).toHaveAttribute('href', '/' + locale + '/' + suffix + query);"
      ]),
  ], "Astro preview/local adapter model only, not live host proof."),
  "E.overflow": row([
    proof("errors", "test('E.overflow E.long-text A02 A19: 200% recovery for ' +",
      [
        "expect(rows[i].top).toBeGreaterThanOrEqual(rows[i - 1].bottom - 1);",
        "await expect(page.locator('.action-bar')).toHaveCSS('position', 'fixed');",
        "await expect.poll(() => link.evaluate((el, keyboard) => {",
        "expect(response.status()).toBe(200);"
      ], "both", "phone"),
    proof("errors", "test('E.overflow: tap the intended local exit at 200% text', async ({ page }, info) => {",
      [
        "await expect.poll(() => link.evaluate((el, keyboard) => {",
        "expect(response.status()).toBe(200);"
      ], "both", "phone"),
  ]),
  "E.long-text": row([
    proof("errors", "test('A long miss stays private and readable without storage', async ({ page }) => {",
      [
        "await expect(page.locator('body')).not.toContainText('link-sentinel');",
        "expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);"
      ]),
    proof("errors", "test('E.overflow E.long-text A02 A19: 200% recovery for ' +",
      [
        "expect(violations).toEqual([]);",
        "if (sample.bilingual) await expect(page.locator('body')).not.toContainText('link-sentinel');"
      ], "both", "phone", "long bilingual fallback"),
  ]),
};

// Inventory completeness only. Even a valid inventory may be entirely untested.
export function assertStateContract(runbook?: string): void {
  const ids = [...new Set(STATE_IDS)].sort();
  assert.equal(STATE_IDS.length, 50);
  assert.equal(ids.length, 50);
  assert.deepEqual(Object.keys(STATE_CASES).sort(), ids);
  if (runbook !== undefined) {
    const rows = [...runbook.matchAll(/^\| ([NLHCRSDME]\.[a-z-]+) \| 01-\d{2} \|/gm)].map(m => m[1]);
    assert.deepEqual(rows.sort(), ids, 'Ledger IDs must exactly match canonical 01-ACCEPTANCE.md');
  }
  for (const [id, entry] of Object.entries(STATE_CASES)) {
    assert.ok(entry.proofs.length > 0, id + ': missing witness');
    const keys = new Set<string>();
    for (const spec of entry.proofs) {
      const key = JSON.stringify([spec.spec, spec.declaration, spec.mode, spec.projects, spec.variant]);
      assert.ok(!keys.has(key), id + ': duplicate witness ' + key);
      keys.add(key);
      assert.ok(spec.declaration.startsWith('test(') && spec.assertions.length > 0, id + ': missing body/assertions');
      assert.equal(new Set(spec.assertions).size, spec.assertions.length, id + ': duplicate target assertion');
      for (const target of spec.assertions) assert.match(target, /\bexpect[.(]/, id + ': not an assertion anchor');
    }
    if (entry.open) assert.ok(entry.open.detail.trim().length > 0, id + ': missing disposition');
  }
}

export type CaseEvidence = {
  readonly spec: string;
  readonly declaration: string;
  readonly project: string;
  readonly titles: readonly string[];
  readonly title: string;
  readonly assertionAnchors: readonly string[];
};

export type RunEvidence = {
  readonly version: 1;
  readonly pair: string;
  readonly mode: EvidenceMode;
  readonly sourceHash: string;
  readonly distHash: string;
  readonly startedAt: number;
  readonly endedAt: number;
  readonly completed: boolean;
  readonly tests: readonly CaseEvidence[];
};

// Names locate the case, never award evidence. The successful test must have
// executed every listed source assertion, in one result, on each required project.
export function missingWitnesses(run: RunEvidence): readonly string[] {
  const missing: string[] = [];
  for (const id of STATE_IDS) for (const proof of STATE_CASES[id].proofs) {
    if (proof.mode !== 'both' && proof.mode !== run.mode) continue;
    for (const project of proof.projects === 'phone' ? ['chromium-phone'] : PROJECTS) {
      const matched = run.tests.filter(t => t.project === project && t.spec === proof.spec &&
        t.declaration.startsWith(proof.declaration) && (!proof.variant || t.title.includes(proof.variant)));
      if (!matched.some(t => proof.assertions.every(target => t.assertionAnchors.includes(target)))) {
        missing.push([id, run.mode, project, proof.spec, proof.variant ?? proof.declaration].join(' | '));
      }
    }
  }
  return missing;
}

export function auditStateEvidence(runs: readonly RunEvidence[]) {
  assertStateContract();
  assert.equal(runs.length, 2, 'Supply one fresh safe and one fresh review receipt');
  const [safe, review] = [...runs].sort((a, b) => a.mode === 'safe' ? -1 : b.mode === 'safe' ? 1 : 0);
  assert.ok(safe.mode === 'safe' && review.mode === 'review', 'Safe and review receipts required');
  assert.ok(safe.pair && safe.pair === review.pair, 'Receipts do not belong to one run pair');
  assert.equal(safe.sourceHash, review.sourceHash, 'Source changed between modes');
  assert.notEqual(safe.distHash, review.distHash, 'Safe and review outputs must be distinct');
  for (const run of [safe, review]) {
    assert.equal(run.version, 1, 'Unknown receipt format');
    assert.ok(run.completed, 'Run did not pass: ' + run.mode);
    assert.match(run.sourceHash, /^[0-9a-f]{64}$/);
    assert.match(run.distHash, /^[0-9a-f]{64}$/);
    assert.ok(Number.isSafeInteger(run.startedAt) && Number.isSafeInteger(run.endedAt) &&
      run.startedAt > 0 && run.endedAt >= run.startedAt && run.endedAt <= Date.now(), 'Invalid timestamps');
  }
  assert.ok(safe.endedAt <= review.startedAt || review.endedAt <= safe.startedAt, 'Shared build runs overlapped');
  const missing = [...missingWitnesses(safe), ...missingWitnesses(review)];
  const open = STATE_IDS.flatMap(id => STATE_CASES[id].open ? [{ id, ...STATE_CASES[id].open }] : []);
  const titlesMissingId = STATE_IDS.filter(id => !runs.some(run =>
    STATE_CASES[id].proofs.some(proof => run.tests.some(test => test.spec === proof.spec &&
      test.declaration.startsWith(proof.declaration) && test.title.includes(id) &&
      proof.assertions.every(anchor => test.assertionAnchors.includes(anchor))))));
  return { missing, open, titlesMissingId,
    accepted: missing.length === 0 && titlesMissingId.length === 0 && open.length === 0 };
}

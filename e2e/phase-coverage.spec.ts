import { expect, test, type Locator, type Page, type Route } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { phaseStream } from './fixtures/phase-stream';
import { assertStateContract } from './fixtures/phase-states';
import { languages } from '../src/i18n/ui';
import { en, vi } from '../src/i18n/phase';
import { auditVisualOwners, assertVisualOwners, unseenVisualOwners, type VisualAudit } from './fixtures/phase-audit';
import { phaseOwners, ownersForMode, type PhaseRoute } from './fixtures/phase-owners';

const review = process.env.VIXIE_REVIEW === '1' && process.env.VIXIE_PUBLIC !== '1' &&
  process.env.VERCEL !== '1' && !Object.hasOwn(process.env, 'VERCEL_URL');
const entries = ownersForMode(review);
const dockLanguage = '#actions-language.dock-language[data-language]';

async function ready(page: Page, path: string) {
  await page.goto(path);
  await expect(page.locator('html')).toHaveAttribute('data-shell-ready', '');
  await page.evaluate(async () => { await document.fonts.ready; });
}

async function freeze(page: Page, ids: string[]) {
  await page.addInitScript(ids => {
    const descriptor = Object.getOwnPropertyDescriptor(Animation.prototype, 'id')!;
    Object.defineProperty(Animation.prototype, 'id', {
      ...descriptor,
      set(this: Animation, id: string) {
        descriptor.set!.call(this, id);
        if (!ids.includes(id)) return;
        this.pause();
        this.currentTime = 0;
      },
    });
  }, ids);
}

async function dock(page: Page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await ready(page, '/en/?platform=windows');
  const y = await page.locator('#device_comparison').evaluate(el => el.getBoundingClientRect().top);
  expect(y).toBeGreaterThan(0);
  await wheelBy(page, Math.ceil(y) + 6);
  await expect(page.locator('.hero .action-bar')).toHaveCSS('position', 'fixed');
  await expect(page.locator('#device_comparison > h2')).toBeInViewport();
  return page.locator(dockLanguage);
}

async function localeStyle(link: Locator) {
  return link.evaluate(el => {
    const css = getComputedStyle(el);
    const glyph = getComputedStyle(el.querySelector('.glyph')!);
    const text = Array.from(el.childNodes).find(n => n.nodeType === Node.TEXT_NODE && n.textContent?.trim())!;
    const range = document.createRange();
    range.selectNodeContents(text);
    const rect = range.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    const halo = parseFloat(css.outlineWidth) + parseFloat(css.outlineOffset);
    return {
      text: text.textContent!.trim(), line: css.textDecorationLine,
      travel: glyph.transform === 'none' ? 0 : new DOMMatrixReadOnly(glyph.transform).m41,
      ring: css.outlineStyle, width: parseFloat(css.outlineWidth), edge: glyph.color,
      clearance: Math.min(box.top, box.left, innerWidth - box.right, innerHeight - box.bottom) - halo,
      geometry: [box.left, box.top, box.width, box.height, rect.left, rect.top, rect.width, rect.height],
    };
  });
}

for (const motion of ['no-preference', 'reduce'] as const) {
  test('A04 A05: real Home dock language, target, no underline, glyph and locale resume / ' + motion, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: motion });
    await freeze(page, ['vixie:dock']);
    const link = await dock(page);
    const row = page.locator('.hero .action-bar');
    const glide = await row.evaluate(el => {
      const effects = el.getAnimations().filter(a => a.id === 'vixie:dock');
      return effects.map(a => {
        const sample = (progress: number) => {
          a.currentTime = Number(a.effect!.getComputedTiming().duration) * progress;
          const value = getComputedStyle(el).transform;
          return value === 'none' ? 0 : new DOMMatrixReadOnly(value).m42;
        };
        const frames = [sample(0), sample(.5), sample(1)];
        a.finish();
        return frames;
      });
    });
    if (motion === 'reduce') expect(glide).toEqual([]);
    else {
      expect(glide).toHaveLength(1);
      const [[start, mid, end]] = glide;
      expect(start).toBeCloseTo(6);
      expect(mid).toBeGreaterThan(end);
      expect(mid).toBeLessThan(start);
      expect(end).toBeCloseTo(0);
    }

    await expect(link).toHaveAccessibleName(languages.vi);
    await expect(link).toHaveAttribute('href', '/vi/?platform=windows');
    await expect(link.locator('.glyph')).toBeVisible();
    const before = await localeStyle(link);
    expect(before.text).toBe(languages.vi);
    expect(before.travel).toBe(0);
    expect(before.line).not.toContain('underline');
    expect(before.geometry.slice(-2).every(n => n > 0)).toBe(true);

    // Freeze only actual transitions dispatched by this link / its own globe.
    await link.evaluate(el => {
      const control = new AbortController();
      Reflect.set(el, 'freezeCSS', control);
      el.addEventListener('transitionrun', event => {
        const prop = (event as TransitionEvent).propertyName;
        if (event.target !== el && event.target !== el.querySelector('.glyph')) return;
        if (event.target !== el.querySelector('.glyph') || prop !== 'transform') return;
        for (const effect of (event.target as Element).getAnimations()) {
          if (!(effect instanceof CSSTransition) || effect.transitionProperty !== prop) continue;
          effect.pause();
          effect.currentTime = Number(effect.effect!.getComputedTiming().duration) / 2;
        }
      }, { signal: control.signal });
    });
    await link.hover();
    const paused = () => link.evaluate(el => el.getAnimations({ subtree: true }).filter(
      (a): a is CSSTransition => a instanceof CSSTransition && a.playState === 'paused'
    ).map(a => a.transitionProperty).sort());
    if (motion === 'reduce') expect(await paused()).toEqual([]);
    else {
      await expect.poll(paused).toEqual(['transform']);
      const middle = await localeStyle(link);
      expect(middle.travel).toBeGreaterThan(0);
      expect(middle.travel).toBeLessThan(2);
      expect(middle.line).not.toContain('underline');
    }
    await link.evaluate(el => {
      Reflect.get(el, 'freezeCSS').abort();
      for (const a of el.getAnimations({ subtree: true }))
        if (a instanceof CSSTransition && a.playState === 'paused') a.finish();
    });
    const hovered = await localeStyle(link);
    expect(hovered.line).not.toContain('underline');
    expect(hovered.travel).toBeCloseTo(motion === 'reduce' ? 0 : 2);
    expect(hovered.text).toBe(before.text);
    hovered.geometry.forEach((v, i) => expect(Math.abs(v - before.geometry[i])).toBeLessThanOrEqual(1));

    await page.mouse.move(1, 1);
    await row.locator('a[data-download]').focus();
    await page.keyboard.press('Tab');
    await expect(link).toBeFocused();
    const focused = await localeStyle(link);
    expect(focused.line).not.toContain('underline');
    expect(focused.ring).toBe('solid');
    expect(focused.width).toBeGreaterThanOrEqual(2);
    expect(focused.clearance).toBeGreaterThanOrEqual(-1);
    await expect.poll(async () => (await localeStyle(link)).travel).toBeCloseTo(motion === 'reduce' ? 0 : 2);
    await expect(link).toHaveAccessibleName(languages.vi);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL('/vi/?platform=windows#device_comparison');
    await expect(page.locator('#device_comparison > h2')).toBeInViewport();
    await expect(link).toBeFocused();
    await expect(link).toHaveAccessibleName(languages.en);
  });
}

test('A04: visible unregistered text, glyph, pseudo and focus trap invalidate a clean real sample', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const link = await dock(page);
  const sample = () => page.evaluate(auditVisualOwners, { entries, route: 'home' as const, state: 'docked' });
  const clean = await sample();
  expect(clean.nodes.some(n => n.owner === 'A04' && n.target.startsWith('#actions-language::text('))).toBe(true);
  expect(clean.nodes.some(n => n.owner === 'A04' && n.target.startsWith('#actions-language > '))).toBe(true);

  // The injected visual lives inside a mapped dock. No ancestor selector or
  // aria-hidden exemption may let it inherit the dock's owner's coverage.
  await link.evaluate(el => {
    const item = document.createElement('span');
    item.id = 'orphan';
    item.textContent = 'X';
    item.setAttribute('aria-hidden', 'true');
    el.append(item);
    const css = document.createElement('style');
    css.textContent = '#orphan::after{content:"!"}';
    document.head.append(css);
  });
  await expect(page.locator('#orphan')).toBeInViewport();
  const orphan = await sample();
  expect(orphan.issues).toEqual(expect.arrayContaining([
    'unowned #orphan', 'unowned #orphan::text(0)', 'unowned #orphan::after',
  ]));
  expect(() => assertVisualOwners(orphan)).toThrow(/unowned #orphan/);

  await page.locator('#orphan').evaluate(el => el.remove());
  const globe = link.locator('.glyph');
  await globe.evaluate(el => el.setAttribute('tabindex', '0'));
  await globe.focus();
  await expect(globe).toBeFocused();
  const focused = await sample();
  expect(focused.issues.some(issue => issue.startsWith('passive control #actions-language > '))).toBe(true);
  expect(() => assertVisualOwners(focused)).toThrow(/passive control/);
  assertVisualOwners(clean);
});

test('A20: native disclosure exposes newly visible orphan text without auditing hidden content', async ({ page }) => {
  await ready(page, '/en/docs/');
  const summary = page.locator('#troubleshooting details > summary').first();
  const detail = summary.locator('..');
  await expect(detail).not.toHaveAttribute('open');
  await detail.evaluate(el => {
    // A paragraph in Help already has an A20 owner. Use an unregistered
    // authored element, so this fixture cannot pass with known copy only.
    const child = document.createElement('small');
    child.id = 'disclosure-probe';
    child.textContent = 'Visible only after opening.';
    el.append(child);
  });
  const sample = () => page.evaluate(auditVisualOwners, { entries, route: 'docs' as const, state: 'native-disclosure' });
  const closed = await sample();
  expect(closed.issues.some(issue => issue.includes('#disclosure-probe'))).toBe(false);
  await summary.press('Enter');
  await expect(page.locator('#disclosure-probe')).toBeVisible();
  const open = await sample();
  expect(open.issues).toEqual(expect.arrayContaining([
    'unowned #disclosure-probe', 'unowned #disclosure-probe::text(0)',
  ]));
  expect(() => assertVisualOwners(open)).toThrow(/unowned #disclosure-probe/);
});

test('A04 A06 A21: current destination, two task groups and pending footer context are truthful', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  for (const lang of ['en', 'vi'] as const) {
    const t = lang === 'en' ? en : vi;
    await ready(page, '/' + lang + '/docs/?platform=windows');
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    const opener = page.locator('#actions-menu');
    await opener.press('Enter');
    const sheet = page.locator('#sheet');
    await expect(sheet).toBeVisible();
    await expect(page.locator('#sheet-close')).toBeFocused();
    const groups = sheet.locator('.sheet-task-list');
    await expect(groups).toHaveCount(2);
    await expect(groups.nth(0)).toHaveAccessibleName(t['phase.product']);
    await expect(groups.nth(1)).toHaveAccessibleName(t['phase.menuResources']);
    const links = sheet.locator('nav a');
    await expect(links).toHaveCount(7);
    await expect(links).toHaveText([
      t['phase.home'], t['phase.compare'], t['phase.try'], t['phase.help'],
      t['phase.explore'], t['phase.trouble'], t['phase.creator'],
    ]);
    const active = sheet.locator('nav a[aria-current=page]');
    await expect(active).toHaveCount(1);
    await expect(active).toHaveAccessibleName(t['phase.help']);
    await expect(active).toHaveCSS('text-decoration-line', 'none');
    await expect(active).toHaveCSS('font-weight', '600');
    await expect.poll(() => active.evaluate(el => {
      const dot = getComputedStyle(el, '::before');
      return dot.content !== 'none' && dot.content !== 'normal' && dot.width === '5px' && dot.height === '5px' &&
        dot.borderRadius === '50%' && dot.backgroundColor !== 'rgba(0, 0, 0, 0)';
    })).toBe(true);
    for (const item of await links.all()) {
      await page.keyboard.press('Tab');
      await expect(item).toBeFocused();
      await expect.poll(() => item.evaluate(el => {
        const box = el.getBoundingClientRect(), css = getComputedStyle(el);
        const halo = parseFloat(css.outlineWidth) + parseFloat(css.outlineOffset);
        const top = el.closest('dialog')!.querySelector('.sheet-top')!.getBoundingClientRect().bottom;
        return box.height >= 48 && css.outlineStyle !== 'none' && halo >= 6 &&
          box.top >= top + halo && box.bottom + halo <= innerHeight &&
          box.left >= halo && box.right + halo <= innerWidth;
      })).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(opener).toBeFocused();
    const footer = page.locator('#site_footer');
    const creator = footer.getByRole('link', { name: t['phase.creator'], exact: true });
    const terms = footer.getByRole('link', { name: t['phase.terms'], exact: true });
    const privacy = footer.getByRole('link', { name: t['phase.privacy'], exact: true });
    await expect(footer.locator('#footer-creator-pending')).toBeVisible();
    await expect(creator).toHaveAccessibleDescription(t['phase.creatorsWait']);
    await expect(footer.locator('#footer-policies-pending')).toBeVisible();
    await expect(terms).toHaveAccessibleDescription(t['phase.policiesPendingLabel']);
    await expect(privacy).toHaveAccessibleDescription(t['phase.policiesPendingLabel']);
    await terms.press('Enter');
    await expect(page).toHaveURL('/' + lang + '/coming-soon/?topic=terms&platform=windows');
    await expect(page.locator('main h1')).toHaveAccessibleName(t['phase.termsOfUseTitle']);
    await expect(page.locator('#site_footer [aria-current=page], #sheet nav [aria-current=page]')).toHaveCount(0);
  }
});

const privateRoutes: PhaseRoute[] = ['board', 'tutorial'];
const publicEntries = entries.filter(e => e.routes.some(route => !privateRoutes.includes(route)));

test('phase contract: 50 state obligations are registered, without presuming any outcomes', () => {
  assertStateContract();
  expect(new Set(phaseOwners.map(e => e.id)).size, 'Entry IDs must distinguish concrete targets').toBe(phaseOwners.length);
  for (const e of phaseOwners) {
    expect([e.event, e.animation, e.micro, e.reduced, e.expected, e.property].every(field => field.trim().length), e.id).toBe(true);
    expect(e.selector, e.id).not.toMatch(/^(?:\*|html \*|body \*|main \*)$/);
  }
});

test('coverage rejects a registry entry that never resolves to a visible surface', async ({ page }) => {
  await ready(page, '/en/');
  const example = entries.find(e => e.selector === '#actions-language')!;
  expect(example, 'Fixture must extend a real mapped surface').toBeDefined();
  const ghost = { ...example, id: 'test:dead-owner', selector: '#test-not-rendered' };
  const record = await page.evaluate(auditVisualOwners, {
    entries: [...entries, ghost], route: 'home' as const, state: 'negative-dead-selector',
  });
  expect(unseenVisualOwners([ghost], [record])).toEqual([ghost.id]);
});

function version(page: Page, state: string) {
  return new URL(page.url()).pathname + '@' + (page.viewportSize()?.width ?? 'default') +
    ':' + (review ? 'review' : 'safe') + ':' + state;
}

async function record(page: Page, route: PhaseRoute, state: string, reports: VisualAudit[]) {
  reports.push(await page.evaluate(auditVisualOwners, { entries, route, state: version(page, state) }));
}

const responsePanel = '#companion_response .playback';
const picture = '#wallpaper_intro .opening';
const storyAnchor = '#companion_response';
const playSelector = responsePanel + ' button[data-play]';

async function action(page: Page, selector: string) {
  const item = page.locator(selector);
  await item.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await item.click();
}

async function recordResponseFilm(page: Page, reports: VisualAudit[], placement:'wide'|'compact'|'zoom') {
  const sample = { entries, route:'home' as const, state:version(page,'actual-'+placement+'-standalone-response') };
  const film = page.locator(responseFilm);
  const aperture = page.locator(responseWindow);
  const note = page.locator(responseNote);
  const original = () => page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('#companion_response > .moments > .moment[data-order="0"], #companion_response > .moments > .moment[data-order="1"]')]
      .map(card => {
        const img = card.querySelector<HTMLImageElement>('figure > .art > img.wallpaper:not(.outgoing)')!;
        const box = card.getBoundingClientRect();
        return { alt:img.alt, source:img.dataset.android, heading:card.querySelector<HTMLElement>(':scope > .caption > h3')!.innerText,
          box:[box.left+scrollX,box.top+scrollY,box.width,box.height] };
      }));
  await expect(film).toHaveAccessibleName(vi['phase.responseIllustration']);
  await expect(note).toHaveText(vi['phase.responseIllustrationStatic']);
  await expect(note).toBeVisible();
  await expect(aperture).not.toHaveAttribute('data-response-film-ready');
  await expect(page.locator('#companion_response > .moments :is([data-gsap-cinema="response"],canvas[data-cinema-response-shot],canvas[data-response-film-still])')).toHaveCount(0);
  const before = await original();
  const beforeLayout = await page.evaluate(responseFilmLayout);
  const structure = await film.evaluate(el => {
    const h2 = el.previousElementSibling!, moments = el.nextElementSibling!;
    const r = el.getBoundingClientRect(), h = h2.getBoundingClientRect(), m = moments.getBoundingClientRect();
    const caption = el.querySelector('figcaption')!.getBoundingClientRect();
    const windowBox = el.querySelector('[data-response-film-window]')!.getBoundingClientRect();
    return { direct:h2.matches('h2') && moments.matches('.moments'),
      left:r.right <= h.left+1 && Math.min(r.bottom,h.bottom) > Math.max(r.top,h.top),
      below:h.bottom <= r.top+1, rowEnds:r.bottom <= m.top+1,
      captionSeparate:caption.bottom <= windowBox.top+1 || caption.right <= windowBox.left+1 };
  });
  expect(structure.direct && structure.rowEnds && structure.captionSeparate).toBe(true);
  expect(placement === 'wide' ? structure.left : placement === 'compact' ? structure.below : structure.left || structure.below,
    'Dedicated film sits left on wide or below where true reflow requires').toBe(true);
  const originalUnchanged = async () => {
    const current = await original();
    expect(current).toHaveLength(2);
    expect(current.map(({box,...identity}) => identity)).toEqual(before.map(({box,...identity}) => identity));
    for (const [i,card] of current.entries()) card.box.forEach((value,axis) =>
      expect(Math.abs(value-before[i].box[axis]),'Native card position and size stay independent').toBeLessThanOrEqual(1));
  };
  await record(page,'home','standalone-response-note-before-entry',reports);
  await page.evaluate(({ sample }) => {
    const figure = document.querySelector<HTMLElement>('#companion_response > figure[data-response-film]')!;
    const windowBox = figure.querySelector<HTMLElement>(':scope > [data-response-film-window]')!;
    const caption = figure.querySelector<HTMLElement>(':scope > figcaption#response-film-label')!;
    const measure = Reflect.get(window,'__measureBeforeScene') as typeof measureBeforeScene;
    const capture = Reflect.get(window,'__liveOwnerAudit') as typeof auditVisualOwners;
    const trace = {
      live:null as VisualAudit|null, still:null as VisualAudit|null, sameCanvas:false, eligible:false, decoded:false,
      inert:false, remainedStandalone:false, captionVisible:false, noteQuiet:false, retainedDecorative:false,
      beats:[] as string[], signatures:[] as string[], alienStage:false,
      activeLayout:null as FilmLayout|null, retainedLayout:null as FilmLayout|null,
    };
    Reflect.set(window,'__actualResponseFilm',trace);
    const layout = Reflect.get(window,'__responseFilmLayout') as typeof responseFilmLayout;
    const pixels = new OffscreenCanvas(4,1).getContext('2d',{willReadFrequently:true});
    let painted:HTMLCanvasElement|null = null;
    let frame = 0;
    function listen() {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const stage = windowBox.querySelector<HTMLElement>(':scope > [data-gsap-cinema="response"][data-cinema-response-form="standalone"]');
        const canvas = stage?.querySelector<HTMLCanvasElement>(':scope > canvas[data-cinema-response-shot="before"]');
        trace.alienStage ||= !!document.querySelector('#companion_response > .moments :is([data-gsap-cinema="response"],canvas[data-cinema-response-shot],canvas[data-response-film-still])');
        if (stage && canvas && windowBox.hasAttribute('data-response-film-ready') && canvas.width > 0 &&
            canvas.height > 0 && canvas.checkVisibility({opacityProperty:true,visibilityProperty:true}) &&
            Number(getComputedStyle(canvas).opacity) > .035) {
          const beat = stage.getAttribute('data-cinema-beat');
          if (pixels && beat && !trace.beats.includes(beat)) {
            const points = [[.19,.22],[.41,.64],[.75,.46],[.80,.73]];
            for (const [[x,y],i] of points.map((point,index)=>[point,index] as const)) {
              pixels.drawImage(canvas,Math.floor(canvas.width*x),Math.floor(canvas.height*y),1,1,i,0,1,1);
            }
            const rgba = pixels.getImageData(0,0,4,1).data;
            const rgb = points.map((_,i)=>[...rgba.slice(i*4,i*4+3)].join(','));
            if (new Set(rgb).size > 1) { trace.beats.push(beat); trace.signatures.push(rgb.join(';')); }
          }
          const live = trace.live ?? capture(sample);
          const known = sample.entries.filter(entry => entry.selector.includes('[data-cinema-response-form="standalone"]'));
          if (!trace.live && known.length && known.every(entry => live.seen.includes(entry.id))) {
            const scene = measure();
            const c = canvas.getBoundingClientRect(), a = windowBox.getBoundingClientRect();
            const cards = [...document.querySelectorAll('#companion_response > .moments > .moment')]
              .map(el => el.getBoundingClientRect());
            painted = canvas;
            trace.live = live;
            trace.eligible = !!scene?.standalone && scene.shots.every(shot => shot?.eligible);
            trace.decoded = !!scene?.pictures.every(img => img.decoded && img.natural?.[0] === 840 && img.natural[1] === 600);
            trace.inert = stage.inert && stage.getAttribute('aria-hidden') === 'true' &&
              stage.querySelectorAll('canvas').length === 1;
            trace.remainedStandalone = c.left >= a.left-1 && c.right <= a.right+1 && c.top >= a.top-1 && c.bottom <= a.bottom+1 &&
              cards.every(r => !(c.left < r.right-.5 && c.right > r.left+.5 && c.top < r.bottom-.5 && c.bottom > r.top+.5));
            trace.captionVisible = caption.checkVisibility({opacityProperty:true,visibilityProperty:true}) &&
              caption.getBoundingClientRect().bottom <= c.top+1;
            trace.noteQuiet = Number(getComputedStyle(windowBox.querySelector('[data-response-film-note]')!).opacity) === 0;
            trace.activeLayout = layout();
          }
        }
        const still = windowBox.querySelector<HTMLCanvasElement>(':scope > canvas[data-response-film-still="awake"][data-motion-owner="A13"]');
        if (still && still.checkVisibility({opacityProperty:true,visibilityProperty:true}) && still.width && still.height) {
          trace.sameCanvas = still === painted;
          trace.retainedDecorative = still.inert && still.getAttribute('aria-hidden') === 'true' &&
            windowBox.hasAttribute('data-response-film-ready') && !stage;
          trace.retainedLayout = layout();
          trace.still = capture({ ...sample, state:sample.state + '-retained' });
          observer.disconnect();
        } else if (stage) listen();
      });
    }
    const observer = new MutationObserver(listen);
    observer.observe(windowBox,{childList:true,subtree:true,attributes:true,
      attributeFilter:['style','data-cinema-beat','data-response-film-ready']});
  }, { sample });
  const geometry = await approachBeforeScene(page);
  type FilmPaint = { live:VisualAudit|null; still:VisualAudit|null; sameCanvas:boolean; eligible:boolean; decoded:boolean;
    inert:boolean; remainedStandalone:boolean; captionVisible:boolean; noteQuiet:boolean; retainedDecorative:boolean;
    beats:string[]; signatures:string[]; alienStage:boolean; activeLayout:FilmLayout|null; retainedLayout:FilmLayout|null };
  const captured = () => page.evaluate(() => Reflect.get(window,'__actualResponseFilm') as FilmPaint);
  await expect.poll(async () => (await captured()).still !== null, {
    message:'Real '+placement+' standalone figure paints then naturally holds one canvas: ' + JSON.stringify(geometry),
  }).toBe(true);
  const value = await captured();
  expect(value.live).not.toBeNull();
  expect(value.sameCanvas && value.eligible && value.decoded && value.inert && value.remainedStandalone &&
    value.captionVisible && value.noteQuiet && value.retainedDecorative).toBe(true);
  expect(value.alienStage,'No duplicate stage or canvas ever enters the native cards').toBe(false);
  expect(value.beats,'Each phase actually paints the single real film canvas').toEqual(['hand','contact','reaction','rest']);
  expect(new Set(value.signatures).size,'Real source pixels change between distinct optical phases').toBeGreaterThan(1);
  assertFilmGeometry(beforeLayout,value.activeLayout!);
  assertFilmGeometry(value.activeLayout!,value.retainedLayout!);
  expect(value.retainedLayout!.cards.map(card=>({src:card.src,transfers:card.transfers})))
    .toEqual(value.activeLayout!.cards.map(card=>({src:card.src,transfers:card.transfers})));
  reports.push(value.live!,value.still!);
  await originalUnchanged();
  for (const [i,card] of before.entries()) {
    const native = page.locator('#companion_response > .moments > .moment[data-order="'+i+'"]');
    await expect(native.getByRole('img',{name:card.alt,exact:true})).toHaveCount(1);
    await expect(native.getByRole('heading',{level:3,name:card.heading,exact:true})).toHaveCount(1);
  }
  if (placement !== 'compact') return;
  const still = page.locator(responseFilmStill);
  const nativeStill = await still.elementHandle();
  const held = await page.evaluate(responseFilmLayout);
  expect(held.reserved && held.ready).toBe(true);
  await page.emulateMedia({reducedMotion:'reduce'});
  await expect(page.locator(responseStage)).toHaveCount(0);
  await expect(still).toBeVisible();
  expect(await still.evaluate((el,original) => el === original,nativeStill)).toBe(true);
  await nativeStill?.dispose();
  await expect(aperture).toHaveAttribute('data-response-film-ready','');
  await expect(note).toHaveCSS('opacity','0');
  assertFilmGeometry(held,await page.evaluate(responseFilmLayout));
  await originalUnchanged();
  await page.emulateMedia({reducedMotion:'no-preference'});
}

function captureAnimeRunOwners(elements: typeof entries, isReview: boolean) {
  const capture = Reflect.get(window, '__liveOwnerAudit') as typeof auditVisualOwners;
  let frame: number | undefined;
  const schedule = () => {
    if (frame !== undefined) return;
    frame = requestAnimationFrame(() => {
      frame = undefined;
      const route = document.querySelector('main#main > .reading') ? 'reading' :
        document.querySelector('main#main > .utility.help > #guides') ? 'docs' :
        document.querySelector('#wallpaper_intro.hero-wallpaper') ? 'home' : null;
      if (!route) return;
      const required = elements.filter(entry => entry.routes.includes(route) && (route === 'docs'
        ? entry.selector.includes('[data-anime-type="utility-guides"][data-anime-cadence="whole"]')
        : route === 'reading' ? entry.selector.includes('[data-anime-cadence="whole"]')
        : entry.selector.includes('[data-anime-run=')));
      if (!required.length) return;
      const shifted = (run: Element) => {
        const bounds = run.getBoundingClientRect();
        if (!bounds.width || !bounds.height || bounds.bottom <= 0 || bounds.top >= innerHeight ||
            bounds.right <= 0 || bounds.left >= innerWidth ||
            !run.checkVisibility({ opacityProperty:true, visibilityProperty:true, contentVisibilityAuto:true })) return false;
        const css = getComputedStyle(run);
        return (css.translate !== 'none' && Math.abs(parseFloat(css.translate)) > .5) ||
          (css.scale !== 'none' && Math.abs(parseFloat(css.scale) - 1) > .005);
      };
      if (!required.every(entry => [...document.querySelectorAll(entry.selector)].some(shifted))) return;
      const report = capture({ entries: elements, route,
        state: location.pathname + '@' + innerWidth + ':' + (isReview ? 'review' : 'safe') +
          (route === 'home' ? ':actual-live-Anime-runs' : ':actual-live-editorial-whole') });
      if (!required.every(entry => report.seen.includes(entry.id))) return;
      Reflect.set(window, '__realAnimeRunReport', report);
      observer.disconnect();
    });
  };
  const observer = new MutationObserver(schedule);
  observer.observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-anime-type', 'data-anime-run', 'style'] });
}

type OpeningOwnerTrace = {
  title: VisualAudit | null;
  records: VisualAudit[];
  beats: string[];
  starts: number;
  shots: string[];
  shotMounted: boolean;
  shotIntrusions: string[];
  matteMounted:number;
  matteRetired:number;
  matteSamples:Record<string,{ rgb:string; box:number[]; artwork:number[]; clear:boolean }>;
  decoded: { opening: string; answer: string; selected: string } | null;
  retained: { src: string; base: string; alt: string; expectedAlt: string; decorative: boolean } | null;
};

function captureOpeningOwners(elements: typeof entries, isReview: boolean, stageSelector: string) {
  const capture = Reflect.get(window, '__liveOwnerAudit') as typeof auditVisualOwners;
  const scoped = elements.filter(entry => entry.selector.includes('data-gsap-cinema="opening"') ||
    entry.selector.includes('data-cinema-retained="awake"') || entry.selector.includes('data-cinema-matte="windows"'));
  const mattePath = '#wallpaper_intro > canvas[data-cinema-shot][data-cinema-matte="windows"][data-motion-owner="A11"]';
  const trace: OpeningOwnerTrace = { title: null, records: [], beats: [], starts: 0, shots: [], shotMounted:false,
    shotIntrusions:[], matteMounted:0, matteRetired:0, matteSamples:{}, decoded: null, retained: null };
  const matteNodes = new WeakSet<Element>();
  const pixels = new OffscreenCanvas(8,1).getContext('2d',{willReadFrequently:true});
  Reflect.set(window, '__openingOwnerTrace', trace);
  const surfacesSeen = new Set<string>();
  const started = new WeakSet<Element>();
  const noteStage = (stage: Element) => {
    if (!started.has(stage)) { started.add(stage); trace.starts++; }
  };
  let frame = 0;
  const visible = (el: Element) => {
    const b = el.getBoundingClientRect();
    return b.width > 0 && b.height > 0 && b.bottom > 0 && b.top < innerHeight &&
      b.right > 0 && b.left < innerWidth &&
      el.checkVisibility({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true });
  };
  const paint = (where: string) => capture({ entries: elements, route: 'home',
    state: location.pathname + '@' + innerWidth + ':' + (isReview ? 'review' : 'safe') + ':' + where });
  const absolute = (raw?: string) => raw ? new URL(raw, document.baseURI).href : '';
  const moves = (node: Element) => {
    const css = getComputedStyle(node);
    const parts = (v: string) => v === 'none' ? [] : v.split(/\s+/).map(x => parseFloat(x));
    return parts(css.translate).some(n => Math.abs(n) > .5) ||
      parts(css.scale).some(n => Math.abs(n - 1) > .005);
  };
  const sample = () => {
    frame = 0;
    const title = document.querySelector('#wallpaper_intro > .hero-copy > h1[data-anime-type="opening"]');
    if (!trace.title && title && visible(title) && Number(getComputedStyle(title).opacity) === 1 &&
        [title, ...title.querySelectorAll('[data-for] > [data-anime-run]')]
          .some(el => visible(el) && moves(el))) trace.title = paint('actual-opening-type');

    const stage = document.querySelector(stageSelector);
    if (stage) noteStage(stage);
    if (stage && visible(stage)) {
      const beat = stage.getAttribute('data-cinema-beat');
      if (beat && !trace.beats.includes(beat)) trace.beats.push(beat);
      const matte = document.querySelector<HTMLCanvasElement>(mattePath);
      const shot = stage.querySelector<HTMLCanvasElement>(':scope > canvas[data-cinema-shot]') ?? matte;
      const shotName = shot?.dataset.cinemaShot;
      if (shot) trace.shotMounted = true;
      if (shot && shotName && visible(shot) && Number(getComputedStyle(shot).opacity) > .04) {
        const box = shot.getBoundingClientRect();
        if (shot.width > 0 && shot.height > 0 && !trace.shots.includes(shotName)) trace.shots.push(shotName);
        const stageRoot = stage.closest('#wallpaper_intro')!;
        if (shot === matte && pixels && shot.width && shot.height && !trace.matteSamples[shotName]) {
          const points = [[.16,.22],[.40,.18],[.68,.22],[.82,.39],[.78,.70],[.55,.79],[.23,.72],[.46,.53]];
          for (const [[x,y],i] of points.map((point,index) => [point,index] as const)) {
            pixels.drawImage(shot,Math.floor(shot.width*x),Math.floor(shot.height*y),1,1,i,0,1,1);
          }
          const rgba = pixels.getImageData(0,0,8,1).data;
          const colors = points.map((_,i) => [...rgba.slice(i*4,i*4+3)].join(','));
          const art = stage.closest('figure[data-home-opening]')?.querySelector(':scope > .art');
          const a = art?.getBoundingClientRect();
          const caption = stageRoot.querySelector('figure[data-home-opening] > figcaption');
          const c = caption?.getBoundingClientRect();
          if (new Set(colors).size > 1 && a && c) {
            trace.matteSamples[shotName] = { rgb:colors.join(';'), box:[box.left,box.top,box.right,box.bottom],
              artwork:[a.left,a.top,a.right,a.bottom],
              clear:box.width >= 179.5 && box.height >= 89.5 && box.top >= a.bottom+7.5 &&
                box.bottom <= c.top-7.5 && shot.inert && shot.getAttribute('aria-hidden') === 'true' &&
                getComputedStyle(shot).pointerEvents === 'none' };
          }
        }
        const text = [...stageRoot.querySelectorAll('.opening-context, .hero-copy > h1, .hero-copy > .lead, #availability, figcaption')];
        const controls = [...stageRoot.querySelectorAll('.intro label, .action-bar :is(a[href],button), .launcher, .cmyk > i'),
          ...document.querySelectorAll('.site-nav')];
        const intersects = (r: DOMRect) =>
          Math.min(box.right,r.right) - Math.max(box.left,r.left) > .5 &&
          Math.min(box.bottom,r.bottom) - Math.max(box.top,r.top) > .5;
        const blocked = controls.filter(el => visible(el) && intersects(el.getBoundingClientRect()));
        for (const owner of text) {
          const walker = document.createTreeWalker(owner,NodeFilter.SHOW_TEXT);
          for (let child = walker.nextNode(); child; child = walker.nextNode()) {
            if (!child.textContent?.trim() || !child.parentElement || !visible(child.parentElement)) continue;
            const range = document.createRange();
            range.selectNodeContents(child);
            if ([...range.getClientRects()].some(intersects)) { blocked.push(owner); break; }
          }
        }
        for (const overlap of blocked) {
          const label = overlap.id || overlap.tagName + '.' + Array.from(overlap.classList).join('.');
          if (!trace.shotIntrusions.includes(label)) trace.shotIntrusions.push(label);
        }
        if (box.height < 89.5 || box.top < -.5 || box.bottom > innerHeight + .5 ||
            box.left < -.5 || box.right > innerWidth + .5) {
          const label = 'out-of-band ' + box.width + '×' + box.height + '@' + box.left + ',' + box.top;
          if (!trace.shotIntrusions.includes(label)) trace.shotIntrusions.push(label);
        }
      }
      const figure = stage.closest<HTMLElement>('figure[data-home-opening]');
      const selected = document.documentElement.dataset.os;
      const base = figure?.querySelector<HTMLImageElement>(':scope > .art > img.wallpaper');
      const answer = stage.querySelector<HTMLImageElement>(':scope > img[data-cinema-answer-layer]');
      if (figure && base && answer && (selected === 'android' || selected === 'windows') &&
          figure.dataset.ready === selected && figure.dataset.picture === selected &&
          base.complete && answer.complete && base.naturalWidth > 0 && answer.naturalWidth > 0 &&
          base.currentSrc === absolute(base.dataset[selected]) &&
          answer.currentSrc === absolute(base.getAttribute('data-cinema-answer-' + selected) ?? undefined) &&
          base.currentSrc !== answer.currentSrc && stage.hasAttribute('inert') &&
          stage.getAttribute('aria-hidden') === 'true') {
        trace.decoded ??= { opening: base.currentSrc, answer: answer.currentSrc, selected };
      }
    }
    const retained = document.querySelector<HTMLImageElement>(
      '#wallpaper_intro > .hero-art > figure[data-opening-pose="awake"] > .art > img[data-cinema-retained="awake"]');
    if (retained && visible(retained) && retained.naturalWidth > 0) {
      const base = retained.parentElement?.querySelector<HTMLImageElement>(':scope > img.wallpaper');
      trace.retained = { src:retained.currentSrc, base:base?.currentSrc ?? '', alt:base?.alt ?? '',
        expectedAlt:base?.getAttribute('data-cinema-alt-' + document.documentElement.dataset.os) ?? '',
        decorative: retained.alt === '' && retained.getAttribute('aria-hidden') === 'true' && retained.inert };
    }
    const fresh = scoped.filter(entry => !surfacesSeen.has(entry.id) &&
      [...document.querySelectorAll(entry.selector)].some(visible));
    if (fresh.length) {
      const report = paint('actual-opening-art-' + (stage?.getAttribute('data-cinema-beat') ?? 'retained'));
      report.seen.forEach(id => surfacesSeen.add(id));
      trace.records.push(report);
    }
    if (title || stage) schedule();
  };
  function schedule() { if (!frame) frame = requestAnimationFrame(sample); }
  new MutationObserver(records => {
    for (const record of records) {
      if (record.type !== 'childList' || !(record.target instanceof Element) ||
          !record.target.closest('#wallpaper_intro')) continue;
      for (const node of record.addedNodes) {
        if (node instanceof Element && node.matches('[data-gsap-cinema="opening"]')) noteStage(node);
        if (node instanceof HTMLCanvasElement && record.target.id === 'wallpaper_intro' &&
            node.matches('[data-cinema-shot][data-cinema-matte="windows"][data-motion-owner="A11"]') && !matteNodes.has(node)) {
          matteNodes.add(node);
          trace.matteMounted++;
        }
      }
      for (const node of record.removedNodes) {
        if (node instanceof Element && matteNodes.has(node)) trace.matteRetired++;
      }
    }
    if (records.some(record => record.type === 'childList' ||
      record.target instanceof Element && !!record.target.closest('#wallpaper_intro'))) schedule();
  }).observe(document, { subtree: true, childList: true, attributes: true,
    attributeFilter: ['data-cinema-beat', 'data-cinema-shot', 'data-anime-type', 'data-opening-pose', 'data-ready', 'style'] });
}

const openingTrace = (page: Page) => page.evaluate(() =>
  Reflect.get(window, '__openingOwnerTrace') as OpeningOwnerTrace);

async function recordOpening(page: Page, reports: VisualAudit[], compact = false, selected:'android'|'windows' = 'android') {
  await expect.poll(async () => (await openingTrace(page)).title !== null, {
    message: 'Real full-opacity Home title paints a non-neutral Anime frame in this mode',
  }).toBe(true);
  await expect(page.locator('#wallpaper_intro > .hero-copy > h1[data-anime-type="opening"]')).toHaveCount(0);
  if (review) {
    await expect.poll(async () => (await openingTrace(page)).retained !== null, {
      message: 'Fresh REVIEW pair decodes then paints hand, answer, rest and retained awake art',
    }).toBe(true);
    const trace = await openingTrace(page);
    expect(trace.starts).toBe(1);
    expect(trace.beats).toEqual(['hand','answer','rest']);
    expect(trace.shots, 'A mounted cutaway actually paints both hand and eyes, never a partial decorative frame')
      .toEqual(compact || trace.shotMounted ? ['hand','answer'] : []);
    expect(trace.shotIntrusions, 'The original-photo cutaway stays clear of actual ink, controls and viewport edges')
      .toEqual([]);
    expect(trace.decoded, 'Both real derivatives decode for the same native OS').not.toBeNull();
    expect(trace.decoded!.selected).toBe(selected);
    if (compact && selected === 'windows') {
      expect(trace.matteMounted).toBe(1);
      expect(trace.matteRetired).toBe(1);
      expect(Object.keys(trace.matteSamples)).toEqual(['hand','answer']);
      expect(trace.matteSamples.hand.rgb).not.toBe(trace.matteSamples.answer.rgb);
      for (const [beat,painted] of Object.entries(trace.matteSamples)) {
        expect(painted.clear, 'Windows '+beat+' stays wholly below original art and above the caption: '+JSON.stringify(painted)).toBe(true);
      }
      await expect(page.locator('#wallpaper_intro > canvas[data-cinema-matte="windows"]')).toHaveCount(0);
    } else {
      expect(trace.matteMounted).toBe(0);
    }
    expect(trace.retained).toEqual({
      src: trace.decoded!.answer, base: trace.decoded!.opening, alt:trace.retained!.expectedAlt,
      expectedAlt:trace.retained!.expectedAlt, decorative:true,
    });
    expect(trace.retained!.alt).not.toBe('');
    await expect(page.locator(openingStage)).toHaveCount(0);
    await expect(page.getByRole('img', { name:trace.retained!.alt, exact:true })).toHaveCount(1);
  } else {
    await expect(page.locator('#wallpaper_intro :is([data-gsap-cinema="opening"],[data-cinema-retained="awake"],canvas[data-cinema-shot])')).toHaveCount(0);
    await expect(page.locator('#wallpaper_intro img:is([data-cinema-answer-android],[data-cinema-answer-windows])')).toHaveCount(0);
    const trace = await openingTrace(page);
    expect(trace.starts).toBe(0);
    expect(trace.beats).toEqual([]);
    expect(trace.records).toEqual([]);
  }
  const trace = await openingTrace(page);
  reports.push(trace.title!, ...trace.records);
}

async function cinematicOwnerSamples(page: Page, reports: VisualAudit[]) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'no-preference', forcedColors: 'none' });
  // Register the same browser-only scanner before the page mounts. The
  // recorder does not alter the stage, the animation clock, or input.
  await page.addInitScript({ content:
    'Reflect.set(window, "__liveOwnerAudit", (' + auditVisualOwners.toString() + '));' +
    '(' + captureAnimeRunOwners.toString() + ')(' + JSON.stringify(entries) + ',' + JSON.stringify(review) + ');' +
    '(' + captureOpeningOwners.toString() + ')(' + JSON.stringify(entries) + ',' +
      JSON.stringify(review) + ',' + JSON.stringify(openingStage) + ');',
  });
  await installResponseProbe(page);
  await ready(page, '/vi/?platform=android');
  await recordOpening(page, reports);
  await approachResponse(page, -80);
  await expect(page.locator(responseType)).toBeVisible();
  await record(page, 'home', 'actual-response-heading', reports);
  await expect(page.locator(responseType)).toHaveCount(0);
  if (review) await recordResponseFilm(page,reports,'wide');
  else {
    await approachBeforeScene(page);
    await twoFrames(page);
    expect((await responsePaint(page)).scenes, 'SAFE never starts a response artwork stage').toBe(0);
    await expect(page.locator(firstCard + ' .image-fallback')).toBeVisible();
  }
  await expect(page.locator(responseStage)).toHaveCount(0);
  const compareTitle = '#device_comparison > h2';
  const compareRole = compareTitle + '[data-anime-type="comparison"]';
  const compareSample = { entries, route: 'home' as const, state: version(page, 'actual-comparison-type') };
  await page.evaluate(({ sample, selector }) => {
    const heading = document.querySelector(selector)!;
    const capture = Reflect.get(window, '__liveOwnerAudit') as typeof auditVisualOwners;
    const trace = { report: null as VisualAudit | null, checkpoints: [] as unknown[], trustedWheels: 0 };
    Reflect.set(window, '__comparisonOwnerCapture', trace);
    const control = new AbortController();
    const { signal } = control;
    let frame: number | undefined;
    let last = '';
    function inspect() {
      frame = undefined;
      const rect = heading.getBoundingClientRect();
      const mast = document.querySelector('.site-nav--persistent');
      const dock = document.querySelector('.action-bar.docked');
      const top = Math.max(0, mast && getComputedStyle(mast).position === 'sticky' ? mast.getBoundingClientRect().bottom : 0);
      const bottom = Math.min(innerHeight - 48, (dock?.getBoundingClientRect().top ?? innerHeight) - 2);
      const mode = heading.getAttribute('data-anime-type');
      const cadence = heading.getAttribute('data-anime-cadence');
      const css = getComputedStyle(heading);
      const actors = [heading, ...heading.querySelectorAll(':scope > [data-anime-run]')];
      const motion = actors.map(el => {
        const style = getComputedStyle(el);
        return [style.translate, style.scale];
      });
      const stamp = [Math.round(scrollY), mode, cadence, css.visibility].join(':');
      if (last !== stamp && trace.checkpoints.length < 100) {
        last = stamp;
        trace.checkpoints.push({ time: Math.round(performance.now()), y: scrollY, title: [rect.top, rect.bottom],
          band: [top, bottom], mode, cadence, motion, opacity: css.opacity,
          motionPreference: document.documentElement.dataset.motion,
          wheel: document.documentElement.dataset.phaseWheel,
          focus: document.activeElement?.id || document.activeElement?.tagName || null });
      }
      const moving = motion.some(([translate, scale]) =>
        translate !== 'none' && translate.split(' ').some(value => Math.abs(parseFloat(value)) > .2) ||
        scale !== 'none' && scale.split(' ').some(value => Math.abs(parseFloat(value) - 1) > .005));
      if (mode !== 'comparison' || css.visibility !== 'visible' || Number(css.opacity) <= 0 || !moving ||
          rect.width <= 0 || rect.height <= 0 || rect.right <= 0 || rect.left >= innerWidth ||
          Math.min(rect.bottom, bottom) <= Math.max(rect.top, top)) return;
      const report = capture(sample);
      const owner = sample.entries.find(entry => entry.owner === 'A16' && entry.selector === selector && !entry.pseudo);
      if (!owner || !report.seen.includes(owner.id)) return;
      trace.report = report;
      observer.disconnect();
      control.abort();
    }
    function schedule() {
      if (frame === undefined) frame = requestAnimationFrame(inspect);
    }
    const observer = new MutationObserver(schedule);
    observer.observe(heading, { subtree: true, childList: true, attributes: true,
      attributeFilter: ['data-anime-type', 'data-anime-cadence', 'style'] });
    document.addEventListener('wheel', event => { if (event.isTrusted) trace.trustedWheels++; },
      { capture: true, passive: true, signal });
    window.addEventListener('scroll', schedule, { passive: true, signal });
    schedule();
  }, { sample: compareSample, selector: compareTitle });
  await approachResponse(page, -80, compareTitle);
  const comparisonCapture = () => page.evaluate(() =>
    Reflect.get(window, '__comparisonOwnerCapture') as { report: VisualAudit | null; checkpoints: unknown[]; trustedWheels: number });
  try {
    await expect.poll(async () => (await comparisonCapture()).report !== null, {
      message: 'Actual Anime comparison heading paints in the unoccluded viewport during native wheel traversal',
    }).toBe(true);
  } catch (error) {
    const evidence = await comparisonCapture();
    throw new Error('No live A16 comparison paint captured: ' + JSON.stringify(evidence), { cause: error });
  }
  const witnessed = await comparisonCapture();
  expect(witnessed.trustedWheels).toBeGreaterThan(0);
  reports.push(witnessed.report!);
  await expect(page.locator(compareRole)).toHaveCount(0);
  const capturedRuns = () => page.evaluate(() =>
    (Reflect.get(window, '__realAnimeRunReport') ?? null) as VisualAudit | null);
  let runs = await capturedRuns();
  if (review) {
    // This actual compact Android composition has a clear status-to-launcher
    // band. The observer never changes layout or inserts a shot.
    await page.setViewportSize({ width: 390, height: 844 });
    await ready(page, '/vi/?platform=android');
    await recordOpening(page, reports, true);
    runs ??= await capturedRuns();
    await recordResponseFilm(page,reports,'compact');
    for (const lang of ['en','vi']) {
      await ready(page,'/'+lang+'/?platform=windows');
      await recordOpening(page,reports,true,'windows');
    }
  }
  if (!runs) {
    // Real layout may choose whole-copy on the wide fixture. Use the actual
    // compact English layout, with no synthetic wrapping or seeded nodes.
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await ready(page, '/en/?platform=android');
      await expect.poll(async () => (await openingTrace(page)).title !== null, {
        message: 'Fresh compact Home actually paints its Anime title',
      }).toBe(true);
      await expect(page.locator('#wallpaper_intro > .hero-copy > h1[data-anime-type="opening"]')).toHaveCount(0);
      runs = await capturedRuns();
      if (runs) break;
    }
  }
  expect(runs, 'An actual rendered Anime run was audited while present').not.toBeNull();
  reports.push(runs!);
}

async function mediaSamples(page: Page, baseURL: string, reports: VisualAudit[]) {
  const file = new URL('../src/assets/phase-01/android_contact_after.webp', import.meta.url);
  const bytes = readFileSync(file);
  expect(createHash('sha256').update(bytes).digest('hex')).toBe(
    'b55d0cee905b39910a93075473eb51f48e7444d13694f62fb5000670a77156f0',
  );
  const proxy = await phaseStream(baseURL, 'android', bytes);
  try {
    await ready(page, proxy.origin + '/en/?platform=android' + storyAnchor);
    const panel = page.locator(responsePanel);
    const before = page.locator('.contact_before[data-scene]');
    await expect(before).toHaveAttribute('data-ready', 'android');
    await expect(panel).toHaveAttribute('data-state', 'idle');
    const light = await before.locator('img.wallpaper').getAttribute('src');
    expect(light).toBeTruthy();
    await record(page, 'home', 'idle-eligible', reports);
    expect(proxy.requests).toEqual([]);

    const interrupted = proxy.hold('interrupted');
    await action(page, playSelector);
    expect(await interrupted.requested).toContain('android_contact_after.');
    await expect(panel).toHaveAttribute('data-state', 'requesting');
    await expect(panel.locator('[data-message]')).not.toHaveText('');
    await record(page, 'home', 'requesting', reports);
    interrupted.chunk();
    await expect(panel).toHaveAttribute('data-state', 'receiving');
    const meter = panel.locator('progress');
    await expect(meter).toHaveJSProperty('max', bytes.length);
    await expect(meter).toHaveJSProperty('value', 65_536);
    await expect(panel.locator('output')).toHaveJSProperty('value', Math.floor(65_536 * 100 / bytes.length) + '%');
    await record(page, 'home', 'receiving-known-length', reports);
    interrupted.release();
    await expect(panel).toHaveAttribute('data-state', 'retryable');
    await expect(panel.locator('[data-message]')).not.toHaveText('');
    await expect(panel.locator('[data-symbol="rotate-cw"] > .glyph')).toBeVisible();
    await record(page, 'home', 'retryable-after-stream-interrupt', reports);

    await page.evaluate(() => {
      const decode = HTMLImageElement.prototype.decode;
      const done = Promise.withResolvers<void>();
      Reflect.set(window, 'finishReviewDecode', () => done.resolve());
      HTMLImageElement.prototype.decode = async function () {
        if (this.src.startsWith('blob:')) await done.promise;
        return decode.call(this);
      };
    });
    const retry = proxy.hold('known');
    await action(page, playSelector);
    expect(await retry.requested).toBe(proxy.requests[0]);
    retry.release();
    await expect(panel).toHaveAttribute('data-state', 'decoding');
    await record(page, 'home', 'waiting-for-real-decoder', reports);
    await page.evaluate(() => Reflect.get(window, 'finishReviewDecode')());
    await expect(panel).toHaveAttribute('data-state', 'ready');
    await expect(panel.locator('button[data-reset]')).toBeVisible();
    await record(page, 'home', 'ready-to-play', reports);
    await action(page, playSelector);
    await expect(panel).toHaveAttribute('data-state', 'playing');
    await expect(before.locator('img.reaction')).toBeVisible();
    await expect(before.locator('img.reaction')).toHaveJSProperty('complete', true);
    await record(page, 'home', 'response-confirmed', reports);
    await action(page, playSelector);
    await expect(panel).not.toHaveAttribute('data-state', 'playing');
    await expect(before.locator('img.reaction')).toBeHidden();
    await expect(before.locator('img.wallpaper')).toHaveAttribute('src', light!);
    await record(page, 'home', 'restored-still', reports);
    expect(proxy.requests).toHaveLength(2);
  } finally {
    await proxy.close();
  }
}

async function reviewOpeningSamples(page: Page, reports: VisualAudit[]) {
  const script = Promise.withResolvers<void>();
  const bitmap = Promise.withResolvers<void>();
  const scripts = '**/_astro/*.js';
  let delayed = false;
  let opened = false;
  const holdScript = async (route: Route) => {
    if (route.request().resourceType() === 'script') {
      opened = true;
      await script.promise;
    }
    await route.continue();
  };
  const holdImage = async (route: Route) => {
    delayed = true;
    await bitmap.promise;
    await route.abort('failed');
  };
  await page.route(scripts, holdScript);
  try {
    await page.goto('/vi/?platform=android', { waitUntil: 'commit' });
    await expect.poll(() => opened).toBe(true);
    await expect(page.locator(picture)).toHaveAttribute('data-ready', 'android');
    const scene = page.locator(picture);
    // Use the live declared derivative URL. A fake substituted poster would
    // satisfy neither the initial decode nor the actual held failure path.
    const raw = await scene.locator('img.wallpaper').getAttribute('data-windows');
    expect(raw, 'Review Windows opening derivative must be present').toBeTruthy();
    const url = new URL(raw!, page.url());
    const intercept = url.href;
    await page.route(intercept, holdImage);
    try {
      await action(page, '.platforms.intro label:has(input[value=windows])');
      await expect.poll(() => delayed).toBe(true);
      await expect(scene).toHaveAttribute('data-pending', 'windows');
      await expect(scene.locator('[data-image-status=loading]')).toBeVisible();
      await expect(page.locator('.hero [data-download]')).toHaveAttribute('href', '/vi/download/?platform=windows');
      await assertOpeningContext(page, 'vi', 'windows', 'app');
      await record(page, 'home', 'early-new-poster-held', reports);
      bitmap.resolve();
      await expect(scene).toHaveAttribute('data-unavailable', 'windows');
      await expect(scene.locator('[data-image-status=unavailable]')).toBeVisible();
      expect(await scene.locator('[data-description]').innerText()).not.toBe('');
      await assertOpeningContext(page, 'vi', 'windows', 'app');
      await assertOpeningRecovery(page, 'vi', 'windows', 'failed');
      await record(page, 'home', 'early-new-poster-failed', reports);
    } finally {
      await page.unroute(intercept, holdImage);
    }
  } finally {
    bitmap.resolve();
    script.resolve();
    // Let the held request finish in its own document before unregistering
    // the handler. The following media sample belongs to a different origin.
    try { await page.waitForLoadState('domcontentloaded'); }
    finally { await page.unroute(scripts, holdScript); }
  }
}

test('A01–A21: actual fallback, restored, news, error, sheet and content visual ownership', async ({
  page, browser, baseURL,
}, info) => {
  test.setTimeout(180_000);
  const reports: VisualAudit[] = [];
  await cinematicOwnerSamples(page, reports);
  await page.setViewportSize({ width:390, height:844 });
  for (const route of review ? ['docs','reading'] as const : ['docs'] as const) {
    await ready(page, '/vi/docs/' + (route === 'reading' ? 'reading/' : '') + '?platform=android');
    const liveReport = () => page.evaluate(() =>
      (Reflect.get(window, '__realAnimeRunReport') ?? null) as VisualAudit | null);
    await expect.poll(async () => (await liveReport())?.route, {
      message: 'The actual nonneutral A20 heading paint in ' + route + ' is required, not settled text',
    }).toBe(route);
    reports.push((await liveReport())!);
  }
  const noScript = await browser.newContext({ baseURL, javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
  try {
    const plain = await noScript.newPage();
    expect((await plain.goto('/'))?.status()).toBe(200);
    await expect(plain.locator('.locale-links a')).toHaveCount(4);
    await record(plain, 'root', 'no-script-locale', reports);
    for (const [route, path] of [
      ['home', '/vi/'], ['waiting', '/vi/coming-soon/'], ['error', '/definitely-not-a-localized-destination/'],
    ] as const) {
      await plain.goto(path);
      await expect(plain.locator('main h1')).toBeVisible();
      await expect(plain.locator('noscript .plain-nav a')).toHaveCount(3);
      if (route === 'home') {
        if (review) {
          await expect(plain.locator(responseFilm)).toHaveAccessibleName(vi['phase.responseIllustration']);
          await expect(plain.locator(responseNote)).toHaveText(vi['phase.responseIllustrationStatic']);
          await expect(plain.locator(responseNote)).toHaveCSS('opacity','1');
        } else await expect(plain.locator(responseFilm)).toHaveCount(0);
        await expect(plain.locator(responseStage)).toHaveCount(0);
      }
      await plain.keyboard.press('Tab');
      await expect(plain.locator('a.skip')).toBeFocused();
      await record(plain, route, 'no-script-keyboard', reports);
    }
  } finally {
    await noScript.close();
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'no-preference', colorScheme: 'light' });
  await freeze(page, ['vixie:match-seam', 'vixie:match-cut']);
  await ready(page, '/en/?platform=android');
  const opening = page.locator(picture);
  if (review) {
    await expect(opening).toHaveAttribute('data-ready', 'android');
    await action(page, '.platforms.intro label:has(input[value=windows])');
    await expect(opening).toHaveAttribute('data-ready', 'windows');
    await expect(opening.locator('.match-seam')).toBeVisible();
    await opening.evaluate(el => {
      for (const animation of el.getAnimations({ subtree: true }))
        if (animation.id === 'vixie:match-seam' || animation.id === 'vixie:match-cut')
          animation.currentTime = Number(animation.effect!.getComputedTiming().duration) / 2;
    });
    await record(page, 'home', 'real-os-replacement-mid', reports);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(opening.locator('.match-seam, img.outgoing')).toHaveCount(0);
    await expect(opening.locator('img.wallpaper')).toBeVisible();
    await expect(page.locator('#wallpaper_setup .setup-notice')).toBeVisible();
  } else {
    await expect(opening.locator('.image-fallback [data-image-status=unavailable]')).toBeVisible();
    await expect(page.locator('#wallpaper_setup .setup-waiting')).toBeVisible();
    await expect(page.locator(playSelector)).toHaveCount(0);
  }
  await record(page, 'home', review ? 'review-rendered' : 'safe-no-approved-art', reports);

  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  await dock(page);
  await page.locator('#actions-menu').click();
  const sheet = page.locator('#sheet');
  await expect(sheet).toBeVisible();
  expect(await sheet.evaluate(el => el.matches(':modal'))).toBe(true);
  await expect(page.locator('#sheet-close')).toBeFocused();
  await record(page, 'home', 'modal-forced-colors', reports);
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect(page.locator('#actions-menu')).toBeFocused();
  await record(page, 'home', 'docked-restored-focus', reports);
  await page.emulateMedia({ forcedColors: 'none' });

  for (const lang of ['en', 'vi']) {
    await page.setViewportSize(lang === 'en' ? { width: 1440, height: 900 } : { width: 390, height: 844 });
    for (const [route, path] of [
      ['home', '/'], ['docs', '/docs/'], ['download', '/download/'], ['explore', '/explore/'],
      ['demo', '/demo/'], ['waiting', '/coming-soon/'], ['error', '/404/android/'],
      ...(review ? [['reading', '/docs/reading/']] as const : []),
    ] as const) {
      let requestNumber = 0;
      const feed = new URL('/release-news.json', baseURL).href;
      const intercept = (request: Route) => {
        if (++requestNumber === 1) return request.fulfill({ status: 503, body: '' });
        return request.fulfill({ json: { platforms: { android: 'available', windows: 'unverified' }, news: [
          { platform: 'android', date: '2026-04-05', verified: true, en: 'Verified release note', vi: 'Ghi chú đã xác minh' },
        ] } });
      };
      if (route === 'download' || route === 'explore') await page.route(feed, intercept);
      try {
        const query = route === 'waiting' ? '?platform=android&topic=creators' : '?platform=android';
        await ready(page, '/' + lang + path + query);
        await expect(page.locator('html')).toHaveAttribute('lang', lang);
        await expect(page.locator('main h1')).toBeVisible();
        await record(page, route, 'rest-' + lang, reports);
        if (route === 'download') {
          await page.locator('#actions-menu').press('Enter');
          await expect(page.locator('#sheet:modal #sheet-download, #sheet:modal #sheet-language')).toHaveCount(0);
          await record(page, route, 'menu-without-download-or-language-' + lang, reports);
          await page.keyboard.press('Escape');
        }
        if (route === 'docs') {
          const summary = page.locator('#troubleshooting summary').first();
          await summary.press('Enter');
          await expect(page.locator('#troubleshooting details[open] p')).toBeVisible();
          await record(page, route, 'native-disclosure-' + lang, reports);
        }
        if (route === 'download' || route === 'explore') {
          await expect(page.locator('[data-news-retry]')).toBeVisible();
          await record(page, route, 'news-retry-' + lang, reports);
          await action(page, '[data-news-retry]');
          await expect(page.locator('[data-news-list] time')).toHaveAttribute('datetime', '2026-04-05');
          await expect(page.locator('[data-news-list] .release-title')).toHaveText(
            lang === 'en' ? 'Verified release note' : 'Ghi chú đã xác minh',
          );
          await record(page, route, 'verified-news-' + lang, reports);
        }
      } finally {
        if (route === 'download' || route === 'explore') await page.unroute(feed, intercept);
      }
    }
  }
  if (review) {
    const early = await browser.newContext({ baseURL, serviceWorkers: 'block',
      viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
    try { await reviewOpeningSamples(await early.newPage(), reports); }
    finally { await early.close(); }
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await mediaSamples(page, baseURL!, reports);
  }

  // Board/tutorial coverage is executed on the separate private loopback
  // harnesses by the integrator. No public fixture can prematurely clear it.
  const unseen = unseenVisualOwners(publicEntries, reports);
  const issues = reports.flatMap(r => r.issues.map(issue => r.route + '/' + r.state + ': ' + issue));
  await info.attach('local-owner-coverage', {
    body: JSON.stringify({ reports, unseen }, null, 2), contentType: 'application/json',
  });
  expect([...new Set(issues)].slice(0, 30), issues.length + ' visual issues; see audit attachment').toEqual([]);
  expect(unseen, 'Registry targets not actually visible in any fixture in this mode').toEqual([]);
});

test.describe('touch dock locale', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });

  test('A04: touch activates the real locale destination without persistent glyph travel', async ({ page }) => {
    await ready(page, '/vi/?platform=android#device_comparison');
    await expect(page.locator('.hero .action-bar')).toHaveCSS('position', 'fixed');
    const link = page.locator(dockLanguage);
    await expect(link).toHaveAccessibleName(languages.en);
    const box = await link.boundingBox();
    expect(box, 'Dock locale touch target').not.toBeNull();
    expect(box!.width).toBeGreaterThanOrEqual(44);
    expect(box!.height).toBeGreaterThanOrEqual(44);
    const state = await localeStyle(link);
    expect(state.travel).toBe(0);
    await page.touchscreen.tap(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await expect(page).toHaveURL('/en/?platform=android#device_comparison');
    expect((await localeStyle(link)).travel).toBe(0);
    await expect(link).toHaveAccessibleName(languages.vi);
  });
});

const openingContext = '#wallpaper_intro > .hero-copy > p.opening-context.label';
const homeOpening = '#wallpaper_intro > .hero-art > figure.opening[data-home-opening]';
const contextVariant = (os: 'android' | 'windows', kind: 'app' | 'illustration') =>
  openingContext + ' > span[data-for=' + os + '] > span[data-opening-context=' + kind + ']';

async function assertOpeningContext(page: Page, lang: 'en' | 'vi', os: 'android' | 'windows',
  kind: 'app' | 'illustration' | 'withheld') {
  const t = lang === 'en' ? en : vi;
  const phrase = t[kind === 'illustration' ? 'phase.openingGesture' :
    kind === 'withheld' ? 'phase.openingGestureWithheld' : 'phase.openingGestureNoArt'];
  const context = page.locator(openingContext);
  const selected = page.locator(contextVariant(os, kind === 'withheld' ? 'app' : kind));
  await expect(context).toBeVisible();
  await expect(selected).toBeVisible();
  await expect(selected).toHaveText(phrase);
  await expect(context.locator('[data-opening-context]:visible')).toHaveCount(1);
  await expect(context.locator('a[href],button,input,[tabindex],[contenteditable]')).toHaveCount(0);
  await expect(page.locator(openingContext + ' + h1')).toBeVisible();
  await expect(page.locator(homeOpening + ' > figcaption > span[data-for=' + os + ']'))
    .toHaveText(t['phase.openingCaption'].replace('{os}', os === 'android' ? 'Android' : 'Windows'));
}

test('A08: Opening context names the app and only identifies an available illustration', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const lang of ['en', 'vi'] as const) {
    for (const os of ['android', 'windows'] as const) {
      await ready(page, '/' + lang + '/?platform=' + os);
      if (review) {
        await expect(page.locator(picture)).toHaveAttribute('data-ready', os);
        await expect(page.locator(picture)).toHaveAttribute('data-picture', os);
      } else {
        await assertOpeningRecovery(page, lang, os, 'withheld');
      }
      await assertOpeningContext(page, lang, os, review ? 'illustration' : 'withheld');
    }
  }
});

async function assertOpeningRecovery(page: Page, lang: 'en' | 'vi', os: 'android' | 'windows',
  reason: 'withheld' | 'failed', enhanced = true) {
  const t = lang === 'en' ? en : vi;
  const fallback = page.locator(homeOpening + ' > .image-fallback');
  const cause = fallback.locator('[data-image-status=unavailable]:visible');
  const guides = fallback.getByRole('link', { name: t['phase.seeGuide'], exact: true });
  await expect(cause).toHaveText(t[reason === 'withheld' ? 'phase.openingWithheld' : 'phase.imageError'],
    { useInnerText: true });
  await expect(fallback.getByRole('link')).toHaveCount(1);
  await expect(guides).toHaveAttribute('href', '/' + lang + '/docs/' + (enhanced ? '?platform=' + os : '') + '#guides');
  await expect(fallback.locator('[data-description]')).not.toHaveText('');
}

test.describe('opening context before enhancement', () => {
  test.use({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });

  test('A08 A11: the no-script opening states withholding, not a fake failure or rendered illustration', async ({ page }) => {
    for (const lang of ['en', 'vi'] as const) {
      expect((await page.goto('/' + lang + '/'))?.status()).toBe(200);
      await assertOpeningContext(page, lang, 'android', review ? 'app' : 'withheld');
      await assertOpeningRecovery(page, lang, 'android', 'withheld', false);
    }
  });
});

const responseTitle = '#companion_response > h2';
const responseType = responseTitle + '[data-anime-type="response"]';
const firstCard = '#companion_response > .moments > .moment[data-order="0"]';
const responseFilm = '#companion_response > figure[data-response-film]';
const responseWindow = responseFilm + ' > [data-response-film-window]';
const responseNote = responseWindow + ' > [data-response-film-note]';
const responseFilmStill = responseWindow + ' > canvas[data-response-film-still="awake"]';
const responseStage = responseWindow + ' > [data-gsap-cinema="response"][data-cinema-response-form="standalone"]';
const openingStage = '#wallpaper_intro.hero-wallpaper > .hero-art > figure[data-home-opening] > .art > [data-gsap-cinema="opening"]';

function measureBeforeScene() {
  const before = document.querySelector('#companion_response > .moments > .moment[data-order="0"]');
  const after = document.querySelector('#companion_response > .moments > .moment[data-order="1"]');
  if (!before || !after) return null;
  const mast = document.querySelector('.site-nav--persistent');
  const dock = document.querySelector('.action-bar.docked');
  const top = Math.max(0, mast && getComputedStyle(mast).position === 'sticky' ? mast.getBoundingClientRect().bottom : 0);
  const bottom = Math.min(innerHeight - 48, (dock?.getBoundingClientRect().top ?? innerHeight) - 2);
  const os = document.documentElement.dataset.os;
  const pictures = [before,after].map(card => {
    const figure = card.querySelector<HTMLElement>(':scope > figure[data-scene]');
    const el = figure?.querySelector(':scope > .art:not(.failed)');
    const img = el?.querySelector<HTMLImageElement>(':scope > img.wallpaper:not(.outgoing)');
    const src = (os === 'android' || os === 'windows') && img ? img.dataset[os] : undefined;
    return {
      el, decoded:!!(src && figure && figure.dataset.ready === os && figure.dataset.picture === os &&
        !figure.dataset.pending && img?.complete && img.naturalWidth > 0 && img.naturalHeight > 0 &&
        img.currentSrc === new URL(src, document.baseURI).href),
      natural:img ? [img.naturalWidth,img.naturalHeight] : null,
    };
  });
  const fallback = before.querySelector(':scope > figure > .image-fallback:not([hidden])');
  const aperture = document.querySelector('#companion_response > figure[data-response-film] > [data-response-film-window]');
  const label = document.querySelector('#companion_response > figure[data-response-film] > figcaption#response-film-label');
  const standalone = !!(aperture && label && aperture.getBoundingClientRect().width > 0 &&
    label.getBoundingClientRect().height > 0 && getComputedStyle(aperture).visibility === 'visible');
  const fallbackGeometry = (el: Element) => {
    const r = el.getBoundingClientRect();
    const width = Math.max(0,Math.min(r.right,innerWidth)-Math.max(r.left,0));
    const exposure = Math.max(0,Math.min(r.bottom,bottom)-Math.max(r.top,top));
    const required = Math.min(90,r.height);
    return { width,exposure,required,box:[r.left,r.top,r.right,r.bottom],
      eligible:r.height > 0 && width >= 1 && exposure >= required && getComputedStyle(el).visibility === 'visible',
      forward:Math.max(0,r.top+required-bottom) };
  };
  const slots = standalone ? (() => {
    const a = aperture!.getBoundingClientRect(), l = label!.getBoundingClientRect();
    const bounds = [Math.max(0,a.left),Math.max(a.top,top),Math.min(innerWidth,a.right),Math.min(a.bottom,bottom-12)];
    const width = bounds[2]-bounds[0], exposure = bounds[3]-bounds[1];
    const required = 96;
    const labelInside = l.top >= top && l.bottom <= bottom-12 && l.left >= 0 && l.right <= innerWidth;
    return { bounds, width, exposure, required, labelInside,
      box:[a.left,a.top,a.right,a.bottom], label:[l.left,l.top,l.right,l.bottom],
      forward:Math.max(0,a.bottom-(bottom-12),l.bottom-(bottom-12)),
      eligible:labelInside && a.left >= 0 && a.right <= innerWidth && a.bottom <= bottom-12 &&
        width >= 170 && exposure >= required };
  })() : null;
  const shots = [slots];
  const still = fallback ? fallbackGeometry(fallback) : null;
  return { standalone, os, band:[top,bottom], pictures: pictures.map(({ decoded,natural }) => ({ decoded,natural })),
    shots, still, scroll:scrollY };
}

async function approachBeforeScene(page: Page, suffixWheel = wheelBy, requirePictures = true) {
  const separate = review && await page.locator(responseFilm).isVisible();
  await approachResponse(page,-80,separate ? responseFilm : firstCard);
  const measure = () => page.evaluate(measureBeforeScene);
  const allowed = (sample: SceneAdmission) => !!sample && (review
    ? sample.shots.every(shot => shot?.eligible) : !!sample.still?.eligible);
  let sample = await measure();
  for (let step = 0; step < 32 && !allowed(sample); step++) {
    const surfaces = review ? sample?.shots : [sample?.still];
    const delta = Math.max(0, ...(surfaces ?? []).flatMap(shot => shot ? [shot.forward] : []));
    if (surfaces?.some(shot => !shot)) {
      // Readiness is a real media/geometry condition; never wait for a
      // stage as a substitute for exposing its actual selected pictures.
      await expect.poll(async () => {
        const now = await measure();
        return review ? !!now && now.shots.every(Boolean) : !!now?.still;
      }, { message: 'Expected real response surfaces exist at native entry: ' + JSON.stringify(sample) }).toBe(true);
    } else {
      await suffixWheel(page, Math.min(24, Math.max(1, Math.ceil(delta))));
    }
    sample = await measure();
  }
  if (!allowed(sample)) throw new Error('Trusted wheel did not expose the responsive art band: ' + JSON.stringify(sample));
  if (review && requirePictures && !sample!.pictures.every(pic => pic.decoded)) {
    await expect.poll(async () => {
      const now = await measure();
      return allowed(now) && now!.pictures.every(pic => pic.decoded);
    }, { message:'Both real chosen lite images decode in their qualifying art geometry: ' + JSON.stringify(sample) }).toBe(true);
    sample = await measure();
  }
  if (!sample || !allowed(sample)) throw new Error('Qualifying real art moved before observation: ' + JSON.stringify(sample));
  return sample;
}

type ResponseBox = { kind: string; box: number[] | null };
type ResponseFrame = { scale: number; opacity: number; name: string; boxes: ResponseBox[] };
type SceneAdmission = ReturnType<typeof measureBeforeScene>;

async function installResponseProbe(page: Page) {
  await page.addInitScript({ content: 'Reflect.set(window, "__measureBeforeScene", (' + measureBeforeScene.toString() + '));' +
    'Reflect.set(window, "__responseFilmLayout", (' + responseFilmLayout.toString() + '));' });
  await page.addInitScript(({ title, stage }) => {
    const trace = { titles: 0, scenes: 0, frames: [] as ResponseFrame[], admissions: [] as SceneAdmission[] };
    Reflect.set(window, '__responsePaint', trace);
    const headings = new WeakSet<Element>();
    const scenes = new WeakSet<Element>();
    let sampling = false;
    const read = () => {
      const heading = document.querySelector(title);
      if (!heading) { sampling = false; return; }
      const css = getComputedStyle(heading);
      const section = heading.parentElement!;
      trace.frames.push({ scale: css.scale === 'none' ? 1 : parseFloat(css.scale), opacity: Number(css.opacity),
        name: heading.textContent!.trim(),
        boxes: [...section.querySelectorAll(':scope > .moments > .moment, :scope > .moments > .moment > .scene, :scope > .moments .playback button')]
          .map(el => {
            const rect = el.getBoundingClientRect();
            const order = el.closest('.moment')?.getAttribute('data-order');
            const kind = order + ':' + (el.matches('.moment') ? 'card' : el.matches('.scene') ? 'scene' :
              el.hasAttribute('data-reset') ? 'Reset' : 'Play');
            // A native hidden control has no document position. Adding the
            // current scroll to its zero client rect invents movement.
            return { kind, box: el.getClientRects().length > 0 && rect.width > 0 && rect.height > 0
              ? [rect.left + scrollX, rect.top + scrollY, rect.width, rect.height] : null };
          }) });
      requestAnimationFrame(read);
    };
    const inspect = () => {
      const heading = document.querySelector(title);
      if (heading && !headings.has(heading)) {
        headings.add(heading);
        trace.titles++;
      }
      if (!heading) {
        const actual = document.querySelector('#companion_response > h2');
        if (actual) headings.delete(actual);
      } else if (!sampling) {
        sampling = true;
        requestAnimationFrame(read);
      }
      const art = document.querySelector(stage);
      if (art && !scenes.has(art)) {
        scenes.add(art);
        trace.scenes++;
        trace.admissions.push((Reflect.get(window, '__measureBeforeScene') as typeof measureBeforeScene)());
      }
    };
    new MutationObserver(inspect).observe(document, {
      childList: true, subtree: true, attributes: true, attributeFilter: ['data-anime-type', 'data-gsap-cinema'],
    });
  }, { title: responseType, stage: responseStage });
}

type ResponsePaint = {
  titles: number; scenes: number; frames: ResponseFrame[]; admissions: SceneAdmission[];
};
const responsePaint = (page: Page) => page.evaluate(() => Reflect.get(window, '__responsePaint') as ResponsePaint);
const responseStarts = async (page: Page) => (await responsePaint(page)).titles;

function previewTransfers(page: Page) {
  const full = new Set<string>();
  page.on('request', request => {
    const url = new URL(request.url());
    if (request.resourceType() === 'fetch' && url.pathname.startsWith('/_astro/')) full.add(url.pathname);
  });
  return () => expect([...full], 'No speculative preview transfer from scrolling').toEqual([]);
}

async function twoFrames(page: Page) {
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
}

async function wheelBy(page: Page, distance: number, allowResponseCut = false) {
  if (!distance) return;
  const target = await page.evaluate(({ delta, optIn }) => {
    const root = document.scrollingElement!;
    const start = root.scrollTop;
    const priorCut = optIn && !!(Reflect.get(window, '__liveA13Reduction') as ResponseReductionWitness | undefined)?.retirement;
    return { start, intended:Math.max(0, Math.min(root.scrollHeight - root.clientHeight, start + delta)), optIn, priorCut };
  }, { delta:distance, optIn:allowResponseCut });
  await page.mouse.wheel(0, distance);
  await expect.poll(() => page.evaluate(async ({ start,intended,optIn,priorCut }) => {
    const positions: number[] = [];
    for (let frame = 0; frame < 3; frame++) {
      if (frame) await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      if (document.documentElement.dataset.phaseWheel === 'active') return Infinity;
      positions.push(document.scrollingElement!.scrollTop);
    }
    if (optIn && !priorCut && intended > start) {
      const cut = Reflect.get(window, '__liveA13Reduction') as ResponseReductionWitness | undefined;
      const early = (beat?: string | null) => beat === 'hand' || beat === 'contact';
      // Lenis releases its unfinished target when the OS preference flips.
      // Only this final physical step may stop early, and only when the
      // exact painted stage was retired by the proven live early reduction.
      if (cut?.change?.trusted && cut.retirement?.reduced && early(cut.sample?.beat) && early(cut.retirement.beat) &&
          !cut.laterBeat && matchMedia('(prefers-reduced-motion: reduce)').matches &&
          positions.every(value => value > start && value <= intended + 1) &&
          Math.max(...positions) - Math.min(...positions) <= 1) return 0;
    }
    return Math.max(...positions.map(position => Math.abs(position - intended)));
  }, target), { message: 'Trusted wheel reaches its measured offset (or the verified live cut stops its final step)' })
    .toBeLessThanOrEqual(1);
}

async function approachResponse(page: Page, inset: number, target = responseTitle) {
  const box = page.viewportSize()!;
  await page.mouse.move(box.width / 2, box.height / 2);
  const heading = page.locator(target);
  for (let n = 0; n < 36; n++) {
    const y = await heading.evaluate(el => Math.ceil(el.getBoundingClientRect().top));
    if (y <= box.height + inset) return;
    await wheelBy(page, Math.max(1, Math.min(48, y - box.height - inset + 4)));
  }
  throw new Error('Trusted wheel never reached ' + target);
}

async function assertResponseRest(page: Page) {
  const title = page.locator(responseTitle);
  await expect(title).toHaveCSS('translate', 'none');
  await expect(title).toHaveCSS('scale', 'none');
  await expect(title).toHaveCSS('opacity', '1');
  await expect(page.locator(responseType)).toHaveCount(0);
  await expect(page.locator(responseTitle + ' [data-anime-run]')).toHaveCount(0);
  expect(await title.evaluate(el => ['::before', '::after'].map(pseudo => getComputedStyle(el, pseudo).content)))
    .toEqual(['none', 'none']);
}

function responseFilmLayout() {
  const film = document.querySelector<HTMLElement>('#companion_response > figure[data-response-film]')!;
  const aperture = film.querySelector<HTMLElement>(':scope > [data-response-film-window]')!;
  const note = aperture.querySelector<HTMLElement>(':scope > [data-response-film-note]')!;
  const box = (el:Element) => { const r = el.getBoundingClientRect(); return [r.x+scrollX,r.y+scrollY,r.width,r.height]; };
  const cards = [...document.querySelectorAll<HTMLElement>(
    '#companion_response > .moments > .moment[data-order="0"], #companion_response > .moments > .moment[data-order="1"]')]
    .map(card => {
      const img = card.querySelector<HTMLImageElement>('figure > .art > img.wallpaper:not(.outgoing)')!;
      const caption = card.querySelector<HTMLElement>(':scope > .caption')!;
      return { rect:box(card), bitmap:box(img), caption:box(caption), src:img.currentSrc, alt:img.alt,
        heading:caption.querySelector<HTMLElement>('h3')!.innerText,
        transfers:img.currentSrc ? performance.getEntriesByName(img.currentSrc,'resource').length : 0 };
    });
  const bar = document.querySelector<HTMLElement>('.action-slot .action-bar');
  const view = visualViewport;
  const keyboard = view && view.scale === 1
    ? Math.max(0,Math.round(innerHeight-view.height-view.offsetTop)) : 0;
  const dock = {
    declared:parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--dock')),
    padding:parseFloat(getComputedStyle(document.body).paddingBottom),
    docked:bar?.classList.contains('docked') ?? false,
    fixed:!!bar && getComputedStyle(bar).position === 'fixed',
    height:bar?.getBoundingClientRect().height ?? 0,
    bottom:bar ? getComputedStyle(bar).bottom : 'auto',
    keyboard,
  };
  return { film:box(film), aperture:box(aperture), note:box(note), min:getComputedStyle(aperture).minBlockSize,
    bodyHeight:document.body.getBoundingClientRect().height, scrollHeight:document.scrollingElement!.scrollHeight,
    main:box(document.querySelector('main#main')!), footerTop:box(document.querySelector('#site_footer')!)[1], dock,
    reserved:film.hasAttribute('data-response-film-reserved'), ready:aperture.hasAttribute('data-response-film-ready'),
    scroll:scrollY, cards };
}

type FilmLayout = ReturnType<typeof responseFilmLayout>;

function assertFilmGeometry(before:FilmLayout, after:FilmLayout) {
  const stable = (a:number[],b:number[],label:string) => a.forEach((value,i) =>
    expect(Math.abs(value-b[i]),label+' '+['x','y','width','height'][i]).toBeLessThanOrEqual(1));
  stable(before.film,after.film,'Figure');
  stable(before.aperture,after.aperture,'Aperture');
  stable(before.note,after.note,'Note');
  const nativeInset = (state:FilmLayout, checkpoint:string) => {
    const { docked,fixed,height,bottom,keyboard,declared,padding } = state.dock;
    expect(fixed,checkpoint+' dock marker and real fixed action-bar position agree').toBe(docked);
    if (fixed) {
      expect(height,checkpoint+' physically measured dock height').toBeGreaterThan(0);
      expect(parseFloat(bottom),checkpoint+' fixed action-bar clears the real visual viewport inset').toBe(keyboard);
    }
    const physical = fixed ? Math.ceil(height)+keyboard : 0;
    expect(declared,checkpoint+' --dock equals the real measured inset').toBe(physical);
    expect(padding,checkpoint+' body padding is exactly the real dock allocation').toBe(physical);
    return physical;
  };
  const nativeDelta = nativeInset(after,'After')-nativeInset(before,'Before');
  stable(before.main,after.main,'Main content');
  expect(Math.abs(after.footerTop-before.footerTop),'Footer stays at its original document coordinate').toBeLessThanOrEqual(1);
  // The same native allocation demands identical raw heights. Across a genuine
  // dock transition, attribute only its proven physical body-padding delta.
  expect(Math.abs(after.bodyHeight-before.bodyHeight-nativeDelta),
    'Page extent changes by at most 1px beyond proven dock padding ('+nativeDelta+'px)').toBeLessThanOrEqual(1);
  expect(Math.abs(after.scrollHeight-before.scrollHeight-nativeDelta),
    'Scroll extent changes by at most 1px beyond proven dock padding ('+nativeDelta+'px)').toBeLessThanOrEqual(1);
  expect(after.cards).toHaveLength(2);
  for (const [i,card] of after.cards.entries()) {
    expect(card.alt).toBe(before.cards[i].alt);
    expect(card.heading).toBe(before.cards[i].heading);
    stable(before.cards[i].rect,card.rect,'Native card '+i);
    stable(before.cards[i].caption,card.caption,'Original caption '+i);
    if (before.cards[i].src && card.src) stable(before.cards[i].bitmap,card.bitmap,'Original bitmap '+i);
  }
}

async function approachColdResponseNote(page:Page) {
  await approachResponse(page,-80,responseFilm);
  for (let step=0; step<16; step++) {
    const geometry = await page.locator(responseFilm).evaluate(el => {
      const r = el.getBoundingClientRect();
      const mast = document.querySelector('.site-nav--persistent');
      const dock = document.querySelector('.action-bar.docked');
      const top = mast ? Math.max(0,mast.getBoundingClientRect().bottom) : 0;
      return { top:r.top,bottom:r.bottom, start:top,
        end:Math.min(innerHeight-48,(dock?.getBoundingClientRect().top ?? innerHeight)-2)-12 };
    });
    if (geometry.top >= geometry.start && geometry.bottom <= geometry.end) return;
    if (geometry.top < geometry.start) throw new Error('Quiet natural response note passed its true band: '+JSON.stringify(geometry));
    await wheelBy(page,Math.min(24,Math.max(1,Math.ceil(geometry.bottom-geometry.end+1))));
  }
  throw new Error('Trusted wheel did not show the whole natural response note');
}

async function readReducedResponseStill(page:Page) {
  return page.locator(responseFilmStill).evaluate(async node => {
    const canvas = node as HTMLCanvasElement;
    const points = [[.19,.22],[.41,.64],[.75,.46],[.80,.73]];
    const pixels = new OffscreenCanvas(4,1).getContext('2d',{willReadFrequently:true})!;
    const samples:string[] = [];
    for (let frame=0; frame<4; frame++) {
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      for (const [[x,y],i] of points.map((point,index)=>[point,index] as const)) {
        pixels.drawImage(canvas,Math.floor(canvas.width*x),Math.floor(canvas.height*y),1,1,i,0,1,1);
      }
      const data = pixels.getImageData(0,0,4,1).data;
      const rgb = points.map((_,i)=>[...data.slice(i*4,i*4+3)].join(','));
      if (new Set(rgb).size < 2) throw new Error('Response still did not hold real picture pixels');
      samples.push(rgb.join(';'));
    }
    return { samples, same:canvas === Reflect.get(window,'__liveA13Canvas'), inert:canvas.inert,
      hidden:canvas.getAttribute('aria-hidden'), animations:canvas.getAnimations().length,
      position:getComputedStyle(canvas).transform, opacity:getComputedStyle(canvas).opacity };
  });
}

type ResponseReductionWitness = {
  sample: { beat:string; inert:boolean; hidden:string|null; photoOpacity:number; admission:SceneAdmission;
    layout:FilmLayout|null; earlyPixels:string;
    shots:{name:string|undefined;width:number;height:number;box:number[]}[] } | null;
  change: { trusted:boolean; beat:string|null; attached:boolean } | null;
  retirement: { reduced:boolean; beat:string|null } | null;
  laterBeat: string | null;
  failure: string | null;
};

async function armLiveResponseReduction(page: Page) {
  await page.exposeBinding('__cutA13AtFirstPaint', async ({frame}) => {
    if (frame !== page.mainFrame()) throw new Error('Only the actual primary response page can request this test reduction');
    await page.emulateMedia({ reducedMotion:'reduce' });
  });
  await page.evaluate(selector => {
    const host = document.querySelector('#companion_response')!;
    const measure = Reflect.get(window, '__measureBeforeScene') as typeof measureBeforeScene;
    const readLayout = Reflect.get(window,'__responseFilmLayout') as typeof responseFilmLayout;
    const mql = matchMedia('(prefers-reduced-motion: reduce)');
    const trace: ResponseReductionWitness = { sample:null, change:null, retirement:null, laterBeat:null, failure:null };
    Reflect.set(window, '__liveA13Reduction', trace);
    let same: Element | null = null;
    let frame = 0;
    const sampler = new OffscreenCanvas(4,1).getContext('2d',{willReadFrequently:true});
    const early = (beat: string | null): beat is 'hand'|'contact' => beat === 'hand' || beat === 'contact';
    const readBeat = (node: Element | null) => node?.getAttribute('data-cinema-beat') ?? null;
    const finishObservation = () => {
      if (!trace.change || !trace.retirement) return;
      changes.disconnect();
      mql.removeEventListener('change',readReduced);
    };
    const readReduced = (event: MediaQueryListEvent) => {
      if (!event.matches || trace.change) return;
      trace.change = { trusted:event.isTrusted, beat:readBeat(same), attached:!!same?.isConnected };
      finishObservation();
    };
    mql.addEventListener('change',readReduced);
    const schedule = () => {
      if (frame || trace.retirement || trace.failure) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const stage = host.querySelector(selector);
        if (!stage) return;
        const beat = readBeat(stage);
        if (!early(beat)) { trace.laterBeat ??= beat; return; }
        if (trace.sample) return;
        const state = measure();
        const shots = [...stage.querySelectorAll<HTMLCanvasElement>(':scope > canvas[data-cinema-response-shot]')];
        const photo = shots[0];
        if (!state?.shots.every(shot => shot?.eligible) || !state.pictures.every(image => image.decoded && image.natural?.[0] === 840 && image.natural[1] === 600) ||
            !photo?.width || !photo.height || !sampler ||
            !photo.checkVisibility({opacityProperty:true,visibilityProperty:true,contentVisibilityAuto:true}) ||
            !state.standalone || shots.map(shot => shot.dataset.cinemaResponseShot).join(',') !== 'before') {
          schedule(); return;
        }
        const opacity = Number(getComputedStyle(photo).opacity);
        if (opacity <= .035) { schedule(); return; }
        for (const [[x,y],i] of [[.19,.22],[.41,.64],[.75,.46],[.80,.73]].map((point,i) => [point,i] as const)) {
          sampler.drawImage(photo,Math.floor(photo.width*x),Math.floor(photo.height*y),1,1,i,0,1,1);
        }
        const pixels = sampler.getImageData(0,0,4,1).data;
        const colors = [0,1,2,3].map(i => [...pixels.slice(i*4,i*4+3)].join(','));
        if (new Set(colors).size < 2) {
          schedule(); return;
        }
        same = stage;
        if (state.standalone) Reflect.set(window,'__liveA13Canvas',photo);
        trace.sample = { beat, inert:(stage as HTMLElement).inert, hidden:stage.getAttribute('aria-hidden'),
          photoOpacity:opacity, admission:state, layout:state.standalone ? readLayout() : null, earlyPixels:colors.join(';'),
          shots:shots.map(shot => { const box = shot.getBoundingClientRect(); return { name:shot.dataset.cinemaResponseShot,
            width:shot.width,height:shot.height,box:[box.left,box.top,box.right,box.bottom] }; }) };
        void (Reflect.get(window,'__cutA13AtFirstPaint') as () => Promise<void>)().catch(error => {
          trace.failure = String(error);
        });
      });
    };
    const changes = new MutationObserver(records => {
      if (same && !same.isConnected && !trace.retirement) {
        trace.retirement = { reduced:mql.matches, beat:readBeat(same) };
      }
      if (same && records.some(record => record.type === 'attributes' && record.target === same)) {
        const beat = readBeat(same);
        if (!early(beat)) trace.laterBeat ??= beat;
      }
      finishObservation();
      schedule();
    });
    changes.observe(host, {subtree:true,childList:true,attributes:true,attributeFilter:['data-cinema-beat','style']});
    schedule();
  }, ':scope > figure[data-response-film] > [data-response-film-window] > [data-gsap-cinema="response"][data-cinema-response-form="standalone"]');
}
const liveResponseReduction = (page:Page) => page.evaluate(() =>
  Reflect.get(window,'__liveA13Reduction') as ResponseReductionWitness);

test('A13: real response title settles and its separately owned pair scene cancels without moving the cards', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await installResponseProbe(page);
  const noMedia = previewTransfers(page);
  await ready(page, '/en/?platform=android');
  const title = page.locator(responseTitle);
  const text = await title.evaluateHandle(el => el.firstChild);
  await expect(title).toHaveAccessibleName(en['phase.response']);
  await assertResponseRest(page);
  await approachResponse(page, -20);
  expect(await responseStarts(page), 'No response title before the genuine viewport crossing').toBe(0);
  await approachResponse(page, -80);
  await expect.poll(() => responseStarts(page)).toBe(1);
  await expect(page.locator(responseType)).toHaveCount(0);
  const frames = (await responsePaint(page)).frames;
  expect(frames.length, 'Real Anime samples, not WAAPI or a hard-coded simulated timeline').toBeGreaterThan(5);
  expect(Math.min(...frames.map(f => f.scale))).toBeLessThan(.94);
  expect(Math.max(...frames.map(f => f.scale))).toBeGreaterThan(.97);
  expect(frames.some((frame, i) => i > 0 && frames[i - 1].scale - frame.scale >= .003),
    'Actual response type overshoots and recoils, unlike a single linear swell').toBe(true);
  expect(frames.at(-1)!.scale).toBeCloseTo(1, 1);
  expect(frames[0].boxes.length).toBeGreaterThanOrEqual(6);
  for (const frame of frames) {
    expect(frame.opacity).toBe(1);
    expect(frame.name).toBe(en['phase.response']);
    expect(frame.boxes.map(surface => surface.kind)).toEqual(frames[0].boxes.map(surface => surface.kind));
    frame.boxes.forEach(({ kind, box }, idx) => {
      const baseline = frames[0].boxes[idx].box;
      expect(box === null, kind + ' retains its real rendered/hidden state').toBe(baseline === null);
      if (box && baseline) box.forEach((v, dim) =>
        expect(Math.abs(v - baseline[dim]), kind + ' ' + ['x', 'y', 'width', 'height'][dim]).toBeLessThanOrEqual(1));
    });
  }
  await assertResponseRest(page);
  expect(await title.evaluate((el, node) => el.firstChild === node, text)).toBe(true);
  await text.dispose();

  if (review) await armLiveResponseReduction(page);
  const measured = await approachBeforeScene(page, review ? (p, dy) => wheelBy(p,dy,true) : wheelBy);
  const stage = page.locator(responseStage);
  let heldOnReduce:FilmLayout|null = null;
  if (review) {
    await expect.poll(async () => {
      const trace = await liveResponseReduction(page);
      return trace.failure ?? trace.laterBeat ?? !!(trace.sample && trace.change && trace.retirement);
    }, { message:'A real first-painted hand/contact canvas requests reduced motion and the same stage retires' }).toBe(true);
    const interrupted = await liveResponseReduction(page);
    const scene = interrupted.sample!;
    expect(scene.inert).toBe(true);
    expect(scene.hidden).toBe('true');
    expect(scene.photoOpacity).toBeGreaterThan(.035);
    expect(scene.admission?.shots.every(shot => shot?.eligible)).toBe(true);
    expect(interrupted.change?.trusted, 'Actual browser media preference change, not a manually dispatched event').toBe(true);
    expect(interrupted.retirement?.reduced, 'The sampled stage is removed while the real preference already applies').toBe(true);
    expect(['hand','contact']).toContain(scene.beat);
    // Different MQL objects may receive the same media flip in either
    // order. If the stage was removed first, its retained exact node/beat
    // and raw media value above establish the ordering without guessing.
    if (interrupted.change?.attached) expect(['hand','contact']).toContain(interrupted.change.beat);
    expect(['hand','contact'], 'The actual same node stops before reaction or rest').toContain(interrupted.retirement?.beat);
    expect(interrupted.laterBeat).toBeNull();
    expect(scene.shots.map(shot => shot.name)).toEqual(['before']);
    await expect(page.locator('#companion_response > .moments :is([data-gsap-cinema="response"],canvas[data-cinema-response-shot],canvas[data-response-film-still])')).toHaveCount(0);
    expect(scene.shots.every(shot => shot.width > 0 && shot.height > 0)).toBe(true);
    const first = await responsePaint(page);
    expect(first.scenes).toBe(1);
    expect(first.admissions).toHaveLength(1);
    const admitted = first.admissions[0];
    expect(admitted).not.toBeNull();
    expect(admitted!.standalone && measured.standalone).toBe(true);
    expect(admitted!.pictures.every(pic => pic.decoded),
      'Both real selected derivatives are decoded: ' + JSON.stringify(admitted)).toBe(true);
    expect(admitted!.shots.every(shot => shot?.eligible),
      'Scene starts only when real art crosses its responsive unoccluded band: ' + JSON.stringify(admitted)).toBe(true);
  } else {
    await expect(page.locator(firstCard + ' .image-fallback')).toBeVisible();
    await expect(stage).toHaveCount(0);
    expect((await responsePaint(page)).scenes, 'Crossing the same band in SAFE creates no faux artwork').toBe(0);
    await expect(page.locator(responseFilm)).toHaveCount(0);
    await expect(page.locator('#companion_response .moments[data-cinema-response-label]')).toHaveCount(0);
    await page.emulateMedia({ reducedMotion: 'reduce' });
  }
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce');
  await expect(stage).toHaveCount(0);
  if (measured.standalone) {
    await expect(page.locator(responseFilmStill)).toBeVisible();
    await expect(page.locator(responseWindow)).toHaveAttribute('data-response-film-ready','');
    await expect(page.locator(responseFilm)).toHaveAttribute('data-response-film-reserved','');
    await expect(page.locator(responseNote)).toHaveText(en['phase.responseIllustrationStatic']);
    await expect(page.locator(responseNote)).toHaveCSS('opacity','0');
    const live = (await liveResponseReduction(page)).sample!;
    const staticPaint = await readReducedResponseStill(page);
    expect(staticPaint.same && staticPaint.inert).toBe(true);
    expect(staticPaint.hidden).toBe('true');
    expect(staticPaint.animations).toBe(0);
    expect(staticPaint.position).toBe('none');
    expect(staticPaint.opacity).toBe('1');
    expect(new Set(staticPaint.samples).size,'The genuine after crop is static across real frames').toBe(1);
    expect(staticPaint.samples[0],'Early hand pixels are replaced by the already-decoded after crop')
      .not.toBe(live.earlyPixels);
    heldOnReduce = await page.evaluate(responseFilmLayout);
    expect(live.layout).not.toBeNull();
    assertFilmGeometry(live.layout!,heldOnReduce);
    expect(heldOnReduce.cards.map(card => ({src:card.src,transfers:card.transfers})))
      .toEqual(live.layout!.cards.map(card => ({src:card.src,transfers:card.transfers})));
  }
  await assertResponseRest(page);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'normal');
  if (heldOnReduce) {
    const restored = await page.evaluate(responseFilmLayout);
    expect(restored.reserved && restored.ready).toBe(true);
    assertFilmGeometry(heldOnReduce,restored);
    await expect(stage).toHaveCount(0);
  }
  await wheelBy(page, -128);
  await approachBeforeScene(page);
  await twoFrames(page);
  expect(await responseStarts(page), 'Exit and return must not replay the consumed title').toBe(1);
  expect((await responsePaint(page)).scenes).toBe(review ? 1 : 0);
  noMedia();
});

test('A13: cold reduction consumes the entrance and never replays it after restoring motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await installResponseProbe(page);
  const noMedia = previewTransfers(page);
  const requested = new Set<string>();
  page.on('request',request => { if (request.resourceType() === 'image') requested.add(request.url()); });
  await ready(page, '/vi/?platform=windows');
  const compact = review && await page.locator(responseFilm).isVisible();
  let natural:FilmLayout|null = null;
  if (compact) {
    await approachColdResponseNote(page);
    natural = await page.evaluate(responseFilmLayout);
    expect(natural.reserved || natural.ready,'Cold reduction never reserves a film aperture').toBe(false);
    expect(['0px','auto']).toContain(natural.min);
    expect(Math.abs(natural.aperture[3]-natural.note[3]),'Only the real explanatory line sets the height').toBeLessThanOrEqual(1);
    await expect(page.locator(responseNote)).toHaveText(vi['phase.responseIllustrationStatic']);
    await expect(page.locator(responseNote)).toHaveCSS('opacity','1');
    await expect(page.locator(responseWindow)).not.toHaveAttribute('data-response-film-ready');
    await expect(page.locator(responseFilmStill)).toHaveCount(0);
    const unseen = await page.locator('#companion_response .moments figure.contact_after').evaluate(figure => {
      const image = figure.querySelector<HTMLImageElement>('img.wallpaper')!;
      return { top:figure.getBoundingClientRect().top,vh:innerHeight,
        source:new URL(image.dataset.windows!,document.baseURI).href };
    });
    if (page.viewportSize()!.width <= 760 || unseen.top >= unseen.vh) {
      expect(unseen.top,'This is an actual aperture entry before the native after-card viewport').toBeGreaterThanOrEqual(unseen.vh);
      expect(requested.has(unseen.source),'Cold reduction does not prime the still-offscreen native answer').toBe(false);
    }
  } else {
    await approachResponse(page,-80,firstCard);
  }
  expect(await responsePaint(page)).toEqual({ titles: 0, scenes: 0, frames: [], admissions: [] });
  await assertResponseRest(page);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'normal');
  if (natural) {
    const restored = await page.evaluate(responseFilmLayout);
    expect(restored.reserved || restored.ready,'Cold-to-normal does not insert a new film reserve').toBe(false);
    expect(restored.scroll).toBe(natural.scroll);
    assertFilmGeometry(natural,restored);
  }
  await wheelBy(page,-128);
  if (compact) {
    await approachColdResponseNote(page);
    await expect(page.locator(responseFilm)).not.toHaveAttribute('data-response-film-reserved');
    await expect(page.locator(responseFilmStill)).toHaveCount(0);
    await expect(page.locator(responseNote)).toHaveCSS('opacity','1');
  } else await approachResponse(page,-80,firstCard);
  await twoFrames(page);
  expect(await responsePaint(page)).toEqual({ titles: 0, scenes: 0, frames: [], admissions: [] });
  await assertResponseRest(page);
  noMedia();
});

test('A13: 200% text reflows the independent Response without moving either native card', async ({ page }) => {
  await page.addInitScript(() => {
    const apply = () => { document.documentElement.style.fontSize = '200%'; };
    if (document.documentElement) apply();
    else new MutationObserver((_, observer) => {
      if (document.documentElement) { apply(); observer.disconnect(); }
    }).observe(document,{childList:true});
  });
  await page.addInitScript({ content:'Reflect.set(window,"__liveOwnerAudit",('+auditVisualOwners.toString()+'));' });
  await installResponseProbe(page);
  await ready(page,'/vi/?platform=android');
  expect(await page.locator('html').evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThan(20);
  if (!review) {
    await expect(page.locator(responseFilm)).toHaveCount(0);
    await expect(page.locator(responseStage)).toHaveCount(0);
    return;
  }
  const aperture = page.locator(responseWindow);
  await expect(page.locator(responseFilm)).toHaveAccessibleName(vi['phase.responseIllustration']);
  expect(await page.evaluate(() => document.scrollingElement!.scrollWidth-innerWidth),'Actual 200% canvas cannot horizontally widen the page')
    .toBeLessThanOrEqual(1);
  const original = await page.evaluate(responseFilmLayout);
  await approachResponse(page,-80,responseFilm);
  const admission = await page.evaluate(measureBeforeScene);
  expect(admission?.standalone).toBe(true);
  const windowAndCaption = admission!.shots[0]!;
  const extent = Math.max(windowAndCaption.box[3],windowAndCaption.label[3]) -
    Math.min(windowAndCaption.box[1],windowAndCaption.label[1]);
  const protectedHeight = admission!.band[1]-admission!.band[0]-12;
  const physicalWidth = windowAndCaption.box[2]-windowAndCaption.box[0];
  if (extent <= protectedHeight && physicalWidth >= 170 &&
      windowAndCaption.box[3]-windowAndCaption.box[1] >= 96 &&
      windowAndCaption.box[0] >= 0 && windowAndCaption.box[2] <= page.viewportSize()!.width) {
    const reports: VisualAudit[] = [];
    await recordResponseFilm(page,reports,'zoom');
    for (const report of reports) assertVisualOwners(report);
  } else {
    await expect(aperture).not.toHaveAttribute('data-response-film-ready');
    await expect(page.locator(responseNote)).toHaveText(vi['phase.responseIllustrationStatic']);
    await expect(page.locator(responseStage)).toHaveCount(0);
    await expect(page.locator(responseFilmStill)).toHaveCount(0);
    const shape = await page.locator(responseFilm).evaluate(figure => {
      const label = figure.querySelector('figcaption')!.getBoundingClientRect();
      const window = figure.querySelector('[data-response-film-window]')!.getBoundingClientRect();
      return label.bottom <= window.top+1 || label.right <= window.left+1;
    });
    expect(shape,'Static 200% label never overlays even an ineligible aperture').toBe(true);
  }
  assertFilmGeometry(original,await page.evaluate(responseFilmLayout));
  await expect(page.locator('#companion_response > .moments :is([data-gsap-cinema="response"],canvas[data-cinema-response-shot],canvas[data-response-film-still])')).toHaveCount(0);
});

test('A13: direct anchor and fast native jump do not replay the response entrance', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await installResponseProbe(page);
  const noMedia = previewTransfers(page);
  await ready(page, '/en/?platform=windows#companion_response');
  await expect(page.locator(responseTitle)).toBeInViewport();
  await assertResponseRest(page);
  expect(await responseStarts(page)).toBe(0);
  await ready(page, '/en/?platform=android');
  await page.keyboard.press('End');
  await expect(page.locator('#site_footer')).toBeInViewport();
  // A visible footer can precede Chromium finishing the native End scroll.
  await expect.poll(() => page.evaluate(async () => {
    const root = document.scrollingElement!;
    const positions: number[] = [];
    const gaps: number[] = [];
    for (let frame = 0; frame < 3; frame++) {
      if (frame) await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      positions.push(root.scrollTop);
      gaps.push(Math.abs(root.scrollHeight - root.clientHeight - root.scrollTop));
    }
    return Math.max(...gaps, Math.max(...positions) - Math.min(...positions));
  }), { message: 'Native End reaches the live bottom and remains there for two frames' })
    .toBeLessThanOrEqual(1);
  expect(await responseStarts(page), 'Fast native End must skip the response entrance').toBe(0);
  await page.keyboard.press('Home');
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
  if (review && await page.locator(responseFilm).isVisible()) await approachBeforeScene(page,wheelBy,false);
  else await approachResponse(page,-80,firstCard);
  await twoFrames(page);
  expect(await responsePaint(page)).toEqual({ titles: 0, scenes: 0, frames: [], admissions: [] });
  await assertResponseRest(page);
  noMedia();
});

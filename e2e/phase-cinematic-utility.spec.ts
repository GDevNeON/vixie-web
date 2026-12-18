import { expect, test, type Page } from '@playwright/test';
import { en, vi } from '../src/i18n/phase';

const review = process.env.VIXIE_REVIEW === '1' && process.env.VIXIE_PUBLIC !== '1' &&
  process.env.VERCEL !== '1' && !Object.hasOwn(process.env, 'VERCEL_URL');
const copy = { en, vi };
type Language = keyof typeof copy;
type Heading = { selector: string; id: string; key: keyof typeof en; level: 1 | 2 };

const help: Heading[] = [
  { selector: 'main#main > .utility.help > h1', id: 'utility', key: 'phase.help', level: 1 },
  { selector: '#guides > h2', id: 'utility-guides', key: 'phase.guides', level: 2 },
  { selector: '#troubleshooting > h2', id: 'utility-troubleshooting', key: 'phase.trouble', level: 2 },
];
const reading: Heading[] = [
  { selector: 'main#main > .reading > h1', id: 'utility', key: 'phase.articleTitle', level: 1 },
  ...(['phase.articleDevice', 'phase.articleSpace', 'phase.articlePaths', 'phase.articleResult', 'phase.articleHelp'] as const)
    .map((key, i) => ({ selector: '#part-' + i + ' > h2#step-' + i, id: 'reading-step-' + i, key, level: 2 as const })),
];
const fileRoute = (lang: Language, privateArticle = false) =>
  '/' + lang + '/docs/' + (privateArticle ? 'reading/' : '') + '?platform=windows';

type Hit = { label:string; at:number[]; actual:string|null; ok:boolean };
type Ink = { sx:number; sy:number; x:number; y:number; opacity:number; transform:string };
type Run = Ink & { index:number; width:number; height:number; text:string; semanticClone:boolean };
type WidePaint = { ink:number[][]; band:number[]; collisions:string[] };
type Frame = Ink & { t:number; scroll:number; width:number; height:number;
  text:string; boxes:number[][]; hit:Hit[]; runs:Run[]; oneText:boolean; wide:WidePaint|null };
type Cue = { id:string; concurrent:number; start:number; end:number|null; tag:string; tab:number;
  activeFocus:boolean; cadence:string|null; profile:string|null; frames:Frame[] };

async function mountProbe(page: Page, interrupt?: () => Promise<void>) {
  if (interrupt) await page.exposeBinding('__utilityMidpoint', interrupt);
  await page.addInitScript(interrupting => {
    const targets = 'h1[data-anime-type],h2[data-anime-type]';
    const cues: Cue[] = [];
    const active = new Map<Element, {cue:Cue; neighbors:Element[]}>();
    Reflect.set(window, '__cinematicUtility', cues);
    let raf = 0;
    let sentMidpoint = false;
    const hitSurfaces = (nodes: Element[], rectangles = nodes.map(item => item.getBoundingClientRect())): Hit[] => {
      const dock = document.querySelector('.action-bar.docked')?.getBoundingClientRect().top ?? innerHeight;
      const mast = document.querySelector('.site-nav--persistent');
      const top = mast && getComputedStyle(mast).position === 'sticky' ? mast.getBoundingClientRect().bottom : 0;
      const label = (el:Element) => el.tagName + ' ' + (el.getAttribute('href') ?? '') + ' ' +
        (el.textContent ?? '').replace(/\s+/g, ' ').trim();
      return rectangles.flatMap((r, i) => {
        const target = nodes[i], px = (r.left + r.right) / 2, py = (r.top + r.bottom) / 2;
        if (!target.matches('a[href],summary,button') || !r.width || !r.height ||
            px <= 0 || px >= innerWidth || py <= top || py >= dock ||
            getComputedStyle(target).visibility !== 'visible') return [];
        // A closed disclosure may retain a descendant layout rect even
        // though the browser paints and exposes only its native summary.
        for (let closed = target.closest('details:not([open])'); closed;
             closed = closed.parentElement?.closest('details:not([open])') ?? null) {
          if (!closed.querySelector(':scope > summary')?.contains(target)) return [];
        }
        if (!target.checkVisibility({opacityProperty:true,visibilityProperty:true,contentVisibilityAuto:true})) return [];
        const actual = document.elementFromPoint(px, py);
        return [{ label:label(target), at:[Math.round(px),Math.round(py)],
          actual:actual ? label(actual) : null, ok:target.contains(actual) }];
      });
    };
    Reflect.set(window, '__utilityHitsAtRest', () => hitSurfaces([...document.querySelectorAll('main a[href],main summary,main button')]));
    const ink = (node: Element): Ink => {
      const css = getComputedStyle(node);
      const dims = (s: string) => s === 'none' ? [] : s.split(/\s+/).map(n => parseFloat(n));
      const [sx = 1, sy = sx] = dims(css.scale);
      const [x = 0, y = 0] = dims(css.translate);
      return { sx, sy, x, y, opacity:Number(css.opacity), transform:css.transform };
    };
    const widePaint = (node:Element, range:Range, neighbors:Element[]): WidePaint => {
      const rects = [...range.getClientRects()].filter(r => r.width > 0 && r.height > 0);
      const mast = document.querySelector('.site-nav--persistent');
      const dock = document.querySelector('.action-bar.docked');
      const band = [0, mast ? Math.max(0,mast.getBoundingClientRect().bottom) : 0,
        document.documentElement.clientWidth,
        Math.min(innerHeight-48,(dock?.getBoundingClientRect().top ?? innerHeight)-2)];
      const intersects = (a:DOMRect,b:DOMRect) =>
        Math.min(a.right,b.right)-Math.max(a.left,b.left) > .5 &&
        Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top) > .5;
      const collisions = neighbors.filter(el => {
        if (!el.checkVisibility({opacityProperty:true,visibilityProperty:true,contentVisibilityAuto:true})) return false;
        const closed = el.closest('details:not([open])');
        if (closed && !closed.querySelector(':scope > summary')?.contains(el)) return false;
        const other = document.createRange();
        other.selectNodeContents(el);
        const areas = el.matches('a[href],summary,button') ? [el.getBoundingClientRect()] : [...other.getClientRects()];
        return areas.some(otherRect => rects.some(ink => intersects(ink,otherRect)));
      }).map(el => el.tagName + ':' + el.textContent?.trim().slice(0,70));
      return { ink:rects.map(r => [r.left,r.top,r.right,r.bottom]), band, collisions };
    };
    const capture = (node: Element, state: {cue:Cue; neighbors:Element[]}, final = false) => {
      const whole = ink(node);
      const range = document.createRange();
      range.selectNodeContents(node);
      const art = range.getBoundingClientRect();
      const rectangles = state.neighbors.map(item => item.getBoundingClientRect());
      const hit = hitSurfaces(state.neighbors, rectangles);
      if (state.cue.frames.length < 90 || final) state.cue.frames.push({
        t: performance.now(), scroll:scrollY, ...whole, width:art.width, height:art.height,
        wide:state.cue.profile ? widePaint(node,range,state.neighbors) : null,
        oneText:node.children.length === 0 && [...node.childNodes].filter(child => child.textContent?.trim()).length === 1 && node.firstChild?.nodeType === Node.TEXT_NODE,
        text:node.textContent!.trim(), boxes:rectangles.map(r => r.width || r.height
          ? [r.x + scrollX, r.y + scrollY, r.width, r.height] : [0, 0, 0, 0]), hit,
        runs:[...node.querySelectorAll(':scope > [data-anime-run]')].map(run => {
          const b = run.getBoundingClientRect();
          return { ...ink(run), index:Number(run.getAttribute('data-anime-run')), width:b.width, height:b.height,
            text:run.textContent ?? '', semanticClone:run.matches('[aria-hidden],[aria-label],[role],[tabindex]') };
        }),
      });
      if (interrupting && !sentMidpoint && !final && state.cue.id === 'utility' && whole.sx > .947 && whole.sx < .993) {
        sentMidpoint = true;
        // Callback issues trusted keyboard/input changes from Playwright.
        // It never drives, pauses, finishes, or samples a private engine.
        void (Reflect.get(window, '__utilityMidpoint') as () => Promise<void>)();
      }
    };
    const frame = () => {
      raf = 0;
      for (const [node, state] of active) capture(node, state);
      if (active.size) raf = requestAnimationFrame(frame);
    };
    new MutationObserver(records => {
      const nodes = new Set(records.map(record => record.target as Element));
      for (const [node, state] of active) {
        if (node.isConnected && node.matches(targets)) continue;
        state.cue.end = performance.now();
        capture(node, state, true);
        active.delete(node);
      }
      for (const node of nodes) {
        if (!(node instanceof HTMLElement) || !node.isConnected || !node.matches(targets) || active.has(node)) continue;
        const id = node.getAttribute('data-anime-type')!;
        if (id !== 'utility' && !id.startsWith('utility-') && !id.startsWith('reading-step-')) continue;
        const cue: Cue = { id, concurrent: document.querySelectorAll(targets).length,
          start: performance.now(), end:null, tag:node.tagName, tab:node.tabIndex,
          activeFocus:document.activeElement === node, cadence:node.getAttribute('data-anime-cadence'),
          profile:node.getAttribute('data-anime-profile'), frames:[] };
        const state = {cue, neighbors:[...node.closest('main')!.querySelectorAll('h1,h2,p,a[href],summary,button')]
          .filter(el => el !== node && !node.contains(el))};
        cues.push(cue);
        active.set(node, state);
        capture(node, state);
      }
      if (active.size && !raf) raf = requestAnimationFrame(frame);
    }).observe(document, {subtree:true, attributes:true, attributeFilter:['data-anime-type']});
  }, !!interrupt);
}

const starts = (page: Page) => page.evaluate(() =>
  (Reflect.get(window, '__cinematicUtility') as Cue[])
    .map(({ id, concurrent, end, profile }) => ({ id, concurrent, end, profile })));
const startIds = async (page: Page) => (await starts(page)).map(event => event.id);
const active = (page: Page) => page.locator('h1[data-anime-type],h2[data-anime-type]').count();
const twoFrames = (page: Page) => page.evaluate(() => new Promise<void>(resolve =>
  requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));

async function open(page: Page, url: string, motion: 'no-preference' | 'reduce' = 'no-preference',
  interrupt?: () => Promise<void>) {
  await page.emulateMedia({ reducedMotion: motion, forcedColors: 'none' });
  await mountProbe(page, interrupt);
  expect((await page.goto(url))?.status()).toBe(200);
  await expect(page.locator('html')).toHaveAttribute('data-shell-ready', '');
  await page.evaluate(async () => { await document.fonts.ready; });
}

async function geometry(page: Page, list: Heading[], fullBand = false) {
  return page.evaluate(({ list, fullBand }) => {
    const dock = document.querySelector('.action-bar.docked')?.getBoundingClientRect().top ?? innerHeight;
    const mast = document.querySelector('.site-nav--persistent');
    const upper = mast && getComputedStyle(mast).position === 'sticky' ? mast.getBoundingClientRect().bottom : 0;
    const lower = Math.min(innerHeight - 48, dock - 2);
    return list.map(item => {
      const element = document.querySelector(item.selector)!;
      const box = element.getBoundingClientRect();
      return { id:item.id, top:box.top, bottom:box.bottom, height:box.height, upper:Math.max(0,upper), lower,
        scroll:scrollY, eligible:box.top >= Math.max(0,upper) &&
          (fullBand ? box.bottom <= lower : Math.min(box.bottom,lower) - box.top >= Math.min(box.height / 2,12)) &&
          box.right > 0 && box.left < innerWidth && box.height > 0 && box.width > 0 };
    });
  }, { list, fullBand });
}

async function atRest(page: Page, lang: Language, list: Heading[]) {
  for (const heading of list) {
    await expect(page.getByRole('heading', { level: heading.level, name: copy[lang][heading.key], exact: true })).toHaveCount(1);
    const node = page.locator(heading.selector);
    await expect(node).not.toHaveAttribute('data-anime-type');
    await expect(node).not.toHaveAttribute('data-anime-cadence');
    await expect(node).not.toHaveAttribute('data-anime-profile');
    await expect(node.locator('[data-anime-run]')).toHaveCount(0);
    await expect(node).toHaveCSS('opacity', '1');
    await expect(node).toHaveCSS('transform', 'none');
    await expect(node).toHaveCSS('scale', 'none');
    await expect(node).toHaveCSS('translate', 'none');
  }
}

type Profile = { axis:'x'|'y'; floor:number; ms:number; drift:number; direction:-1|1; recoil?:number };
const wholeProfiles: Record<string, Profile> = {
  utility: { axis:'x', floor:.84, ms:526, drift:20, direction:-1, recoil:.024 },
  article: { axis:'x', floor:.87, ms:420, drift:22, direction:-1 },
  'utility-guides': { axis:'x', floor:.78, ms:400, drift:22, direction:-1 },
  'utility-troubleshooting': { axis:'y', floor:.79, ms:410, drift:16, direction:1, recoil:.037 },
  'reading-step-0': { axis:'x', floor:.84, ms:350, drift:20, direction:-1 },
  'reading-step-1': { axis:'x', floor:.89, ms:362, drift:16, direction:1 },
  'reading-step-2': { axis:'x', floor:.86, ms:386, drift:24, direction:-1 },
  'reading-step-3': { axis:'x', floor:.84, ms:394, drift:15, direction:1, recoil:.05 },
  'reading-step-4': { axis:'y', floor:.82, ms:340, drift:12, direction:-1 },
};


function assertInk(ink: Ink, profile: Profile, id: string) {
  const { axis, direction, drift } = profile;
  expect(ink.opacity, id + ' readable opacity').toBe(1);
  expect(ink.transform, id + ' uses only the local independent transform axes').toBe('none');
  expect(axis === 'x' ? ink.sy : ink.sx, id + ' weaker-axis scale').toBeCloseTo(1, 4);
  expect(axis === 'x' ? ink.y : ink.x, id + ' weaker-axis travel').toBeCloseTo(0, 3);
  expect(ink[axis] * direction, id + ' bounded intended direction').toBeGreaterThanOrEqual(-.01);
  expect(Math.abs(ink[axis]), id + ' bounded intended travel').toBeLessThanOrEqual(drift + .1);
}

function assertPaint<T extends Ink>(frames: T[], profile: Profile, id: string) {
  const scale = (f: Ink) => profile.axis === 'x' ? f.sx : f.sy;
  const painted = frames.filter(frame => scale(frame) < .998);
  expect(painted.length, id + ' real non-neutral paint frames').toBeGreaterThan(2);
  const first = painted.reduce((a,b) => scale(a) < scale(b) ? a : b);
  expect(scale(first), id + ' initial compression').toBeGreaterThanOrEqual(profile.floor - .003);
  expect(scale(first), id + ' stronger scale rather than the old uniform cue').toBeLessThanOrEqual(profile.floor + .042);
  expect(frames.slice(frames.indexOf(first) + 1).some(frame => scale(frame) > scale(first) + .015),
    id + ' readable settle after the compressed pose').toBe(true);
  if (profile.recoil) {
    const recoil = profile.recoil;
    expect(frames.some((peak, i) => scale(peak) >= .964 &&
      frames.slice(i + 1).some(dip => scale(peak) - scale(dip) >= recoil)),
    id + ' measured rebound, not a simple monotonic tween').toBe(true);
  }
  return first;
}

function assertDesignedCue(cue:Cue, id:string) {
  const wide = cue.profile === 'wide', frames = cue.frames.slice(0,-1), last = cue.frames.at(-1)!;
  type Check = { ms:number; bounds:[number,number,number,number]; peak:(f:Frame)=>boolean; hold:(f:Frame)=>boolean };
  const checks:Record<string,Check> = wide ? {
    utility:{ ms:460,bounds:[-74,0,0,0],peak:f=>f.x<=-37.5,hold:f=>f.x<=-25 },
    article:{ ms:430,bounds:[-55,0,0,0],peak:f=>f.x<=-37.5,hold:f=>f.x<=-24 },
    'utility-guides':{ ms:412,bounds:[-78,0,0,0],peak:f=>f.x<=-59.5,hold:f=>f.x<=-47 },
    'utility-troubleshooting':{ ms:410,bounds:[0,20,-46,3],peak:f=>f.y<=-29.5 && f.x>=11,hold:f=>f.y<=-23 },
    'reading-step-0':{ ms:400,bounds:[-48,0,0,0],peak:f=>f.x<=-29.5,hold:f=>f.x<=-19 },
    'reading-step-1':{ ms:378,bounds:[0,46,0,0],peak:f=>f.x>=29.5,hold:f=>f.x>=18 },
    'reading-step-2':{ ms:390,bounds:[-36,0,0,12],peak:f=>f.x<=-25.5 && f.y>=8,hold:f=>f.x<=-16 && f.y>=5 },
    'reading-step-3':{ ms:400,bounds:[-28,5,-5,8],peak:f=>f.sx>=1.349 && f.sy>=1.349,hold:f=>f.sx>=1.255 && f.sy>=1.255 },
    'reading-step-4':{ ms:340,bounds:[0,18,-14,0],peak:f=>f.x>=11 && f.y<=-8.5,hold:f=>f.x>=6 && f.y<=-5 },
  } : {
    article:{ ms:420,bounds:[-22,0,0,0],peak:f=>f.x<=-8.5,hold:f=>f.x<=-4.8 },
    'utility-guides':{ ms:400,bounds:[0,20,0,0],peak:f=>f.x>=8.5,hold:f=>f.x>=6.2 },
    'utility-troubleshooting':{ ms:410,bounds:[0,8,-16,12],peak:f=>f.y<=-8.3 || f.y>=6.1,hold:f=>f.y<=-5 || f.y>=3.8 },
    'reading-step-0':{ ms:350,bounds:[-16,0,-12,0],peak:f=>f.x<=-8.5 || f.y<=-6.1,hold:f=>f.x<=-5.2 || f.y<=-3.8 },
    'reading-step-1':{ ms:362,bounds:[0,18,0,12],peak:f=>f.x>=8.5 || f.y>=6.1,hold:f=>f.x>=5.2 || f.y>=3.8 },
    'reading-step-2':{ ms:386,bounds:[0,14,0,12],peak:f=>f.x>=8.5 && f.y>=5.5 || f.y>=6.1,hold:f=>f.x>=5.2 && f.y>=3.4 || f.y>=3.8 },
    'reading-step-3':{ ms:394,bounds:[0,0,-3,8],peak:f=>f.sy>=1.129 && Math.abs(f.sx-1)<.002,hold:f=>f.sy>=1.09 },
    'reading-step-4':{ ms:340,bounds:[0,0,-12,0],peak:f=>f.y<=-6.1,hold:f=>f.y<=-3.8 },
  };
  const check = checks[id];
  expect(check,id + ' only admits the supported real editorial role').toBeDefined();
  expect(frames.length,id + ' captures multiple rendered frames').toBeGreaterThan(5);
  const [minX,maxX,minY,maxY] = check.bounds;
  for (const frame of frames) {
    expect(frame.x,id + ' physical horizontal bounds').toBeGreaterThanOrEqual(minX-.1);
    expect(frame.x,id + ' physical horizontal bounds').toBeLessThanOrEqual(maxX+.1);
    expect(frame.y,id + ' physical vertical bounds').toBeGreaterThanOrEqual(minY-.1);
    expect(frame.y,id + ' physical vertical bounds').toBeLessThanOrEqual(maxY+.1);
    if (id !== 'reading-step-3' || !wide) {
      if (id === 'utility' || id === 'article' || id === 'utility-guides') expect(frame.sy).toBeCloseTo(1,4);
      else expect(frame.sx).toBeCloseTo(1,4);
    }
    const paint = frame.wide!;
    expect(paint.ink.length,id + ' real painted text rects').toBeGreaterThan(0);
    expect(paint.collisions,id + ' covers no existing ink, native control, or link').toEqual([]);
    const [left,top,right,bottom] = paint.band;
    for (const rect of paint.ink) {
      expect(rect[0],id + ' physical left visibility').toBeGreaterThanOrEqual(left-1);
      expect(rect[1],id + ' physical mast clearance').toBeGreaterThanOrEqual(top-1);
      expect(rect[2],id + ' physical right visibility').toBeLessThanOrEqual(right+1);
      expect(rect[3],id + ' physical dock/viewport clearance').toBeLessThanOrEqual(bottom+1);
    }
  }
  const strongest = frames.filter(check.peak);
  expect(strongest.length,id + ' distinctive authored pose appears in real paint').toBeGreaterThan(0);
  let first:number|undefined, count = 0, sustained = 0;
  for (const frame of frames) {
    if (frame.t-cue.start > 195 || !check.hold(frame)) { first = undefined; count = 0; continue; }
    first ??= frame.t;
    if (++count >= 3) sustained = Math.max(sustained,frame.t-first);
  }
  expect(sustained,id + ' remains legible in an early physical pose across several consecutive frames').toBeGreaterThanOrEqual(45);
  const restored = last.wide!.ink[0];
  expect(strongest.some(frame => {
    const r = frame.wide!.ink[0];
    const offset = frame.scroll-last.scroll;
    return Math.max(Math.abs(r[0]-restored[0]),Math.abs(r[1]+offset-restored[1]),
      Math.abs(frame.width-last.width),Math.abs(frame.height-last.height)) > (wide ? 11 : 4.5);
  }),id + ' moves actual ink, not just a transform attribute').toBe(true);
  if (id === 'reading-step-3' && wide) {
    const peak = strongest.reduce((a,b) => a.sx>b.sx ? a : b);
    expect(peak.width).toBeGreaterThan(last.width*1.30);
    expect(peak.height).toBeGreaterThan(last.height*1.30);
  }
  return check.ms;
}

async function finishHeading(page: Page, heading: Heading, lang: Language, order: string[], baseline?: string[]) {
  const id = heading.id;
  await expect.poll(async () => (await startIds(page)).slice(0, order.length + 1),
    { message: 'Real headings must start once and in viewport order' }).toEqual([...order, id]);
  await expect.poll(async () => (await starts(page)).find(e => e.id === id)?.end != null).toBe(true);
  const name = copy[lang][heading.key];
  await expect(page.getByRole('heading', { level: heading.level, name, exact: true })).toHaveCount(1);
  const cue = await page.evaluate(id =>
    (Reflect.get(window, '__cinematicUtility') as Cue[]).find(e => e.id === id)!, id);
  expect(cue.tag).toBe('H' + heading.level);
  expect(cue.tab).toBe(-1);
  expect(cue.activeFocus).toBe(false);
  expect(cue.concurrent).toBe(1);
  const idKey = heading.key === 'phase.articleTitle' ? 'article' : id;
  const profile = wholeProfiles[idKey];
  const frames = cue.frames;
  const last = frames.at(-1)!;
  const normal = { ...profile, drift:0, floor:1 };
  assertInk(last, normal, id + ' final');
  expect(last.sx).toBeCloseTo(1, 4);
  expect(last.sy).toBeCloseTo(1, 4);
  expect(last.runs).toEqual([]);
  expect(last.width).toBeGreaterThan(0);
  expect(last.height).toBeGreaterThan(0);

  expect(cue.cadence,id + ' exact whole original heading').toBe('whole');
  for (const frame of frames) {
    expect(frame.runs,id + ' never generates any text runs').toEqual([]);
    expect(frame.oneText,id + ' paints one actual text node, not styled fragments').toBe(true);
  }
  let expected = profile.ms;
  if (cue.profile === 'wide' || cue.profile === 'compact') {
    expected = assertDesignedCue(cue,idKey);
  } else {

    const first = assertPaint(frames, profile, id);
    for (const frame of frames) {
      expect(frame.runs).toEqual([]);
      assertInk(frame, profile, id);
    }
    const dimension = profile.axis === 'x' ? 'width' : 'height';
    expect(first[dimension]).toBeGreaterThan(0);
    expect(last[dimension], id + ' measured ink grows on the authored axis').toBeGreaterThan(first[dimension]);
  }
  expect(cue.end! - cue.start, id + ' real cadence duration').toBeGreaterThanOrEqual(expected - 70);
  expect(cue.end! - cue.start, id + ' finite cadence duration').toBeLessThanOrEqual(expected + 120);
  const first = frames[0];
  expect(first.boxes.some(box => box[2] > 0 && box[3] > 0)).toBe(true);
  for (const frame of frames) {
    expect(frame.opacity).toBe(1);
    expect(frame.text).toBe(name);
    expect(frame.transform).toBe('none');
    expect(frame.hit.filter(hit => !hit.ok), 'Rendered controls keep their hit surfaces').toEqual([]);
    if (baseline && frame.scroll === 0) expect(frame.hit.map(hit => hit.label)).toEqual(baseline);
    frame.boxes.forEach((box, j) => box.forEach((v, k) =>
      expect(Math.abs(v - first.boxes[j][k]), 'Adjacent paragraph, link or control must not travel').toBeLessThanOrEqual(1)));
  }
  order.push(id);
}

async function wheel(page: Page, delta: number) {
  const target = await page.evaluate(dy => {
    const root = document.scrollingElement!;
    return Math.min(root.scrollHeight - root.clientHeight, Math.max(0, root.scrollTop + dy));
  }, delta);
  await page.mouse.wheel(0, delta);
  await expect.poll(() => page.evaluate(async target => {
    let error = 0;
    for (let i = 0; i < 3; i++) {
      if (i) await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      if (document.documentElement.dataset.phaseWheel === 'active') return Infinity;
      error = Math.max(error, Math.abs(document.scrollingElement!.scrollTop - target));
    }
    return error;
  }, target), { message: 'Real wheel reaches its measured position and settles' }).toBeLessThanOrEqual(1);
}

async function advanceTo(page: Page, heading: Heading, fullBand = false) {
  const view = page.viewportSize()!;
  // Use the same passive browser entry path as a visitor, not scrollIntoView,
  // a synthetic IntersectionObserver, or an injected target anchor.
  await page.mouse.move(view.width / 2, view.height / 2);
  let measured: Awaited<ReturnType<typeof geometry>>[number] | undefined;
  for (let step = 0; step < 64; step++) {
    // The real recorded start may enlarge the live box. Once the named cue
    // has actually started, do not wheel extra space for a transformed rect.
    if (fullBand && step > 0 && (await startIds(page)).includes(heading.id)) return;
    [measured] = await geometry(page,[heading],fullBand);
    const { top,bottom,lower,eligible } = measured;
    if (eligible && (fullBand ? bottom <= lower - 2 : top <= lower - 15)) return;
    const remaining = fullBand ? bottom - lower + 2 : top - lower + 16;
    await wheel(page,Math.min(48,Math.max(3,Math.ceil(remaining))));
  }
  throw new Error('Trusted wheel never crossed ' + heading.selector +
    ' in the ' + (fullBand ? 'full' : 'partial') + ' band: ' + JSON.stringify(measured));
}

async function checkSequence(page: Page, list: Heading[], lang: Language, requireLater: boolean, baseline?: string[],
  requiredWide:readonly string[] = [], fullBand = false) {
  const first = (await geometry(page,list,fullBand)).filter(item => item.eligible).sort((a,b) => a.top - b.top);
  expect(first[0]?.id).toBe('utility');
  expect(first.length, 'Fixture must exercise H1 and one or more co-visible semantic H2s').toBeGreaterThan(1);
  const order: string[] = [];
  for (const item of first) await finishHeading(page, list.find(h => h.id === item.id)!, lang, order, baseline);
  const later = list.filter(h => !first.some(item => item.id === h.id));
  if (requireLater) expect(later.length, 'Private reading must exercise later real viewport entries').toBeGreaterThan(0);
  for (const heading of later) {
    expect(await startIds(page)).not.toContain(heading.id);
    const before = await page.evaluate(() => scrollY);
    await advanceTo(page,heading,fullBand);
    expect(await page.evaluate(() => scrollY), 'Later heading exposed by physical wheel').toBeGreaterThan(before);
    await finishHeading(page, heading, lang, order);
  }
  await twoFrames(page);
  await expect.poll(() => active(page)).toBe(0);
  expect(await startIds(page)).toEqual(list.map(h => h.id));
  const observed = await starts(page);
  expect(observed.every(e => e.concurrent === 1)).toBe(true);
  for (const id of requiredWide) {
    expect(observed.find(cue => cue.id === id)?.profile, lang + ' ' + id + ' admits a real wide optical trajectory').toBe('wide');
  }
  await atRest(page, lang, list);
}

async function checkHelpAt(page:Page, lang:Language, size:{width:number;height:number}, wide:boolean) {
  let baseline: string[];
  const reduced = await page.context().newPage();
  try {
    await reduced.setViewportSize(size);
    await open(reduced,fileRoute(lang),'reduce');
    await expect(reduced.locator('html')).toHaveAttribute('data-motion','reduce');
    expect(await starts(reduced)).toEqual([]);
    await atRest(reduced,lang,help);
    const hits = await reduced.evaluate(() => (Reflect.get(window,'__utilityHitsAtRest') as () => Hit[])());
    expect(hits.some(hit => hit.label.startsWith('A '))).toBe(true);
    expect(hits.filter(hit => !hit.ok), 'Reduced Help baseline exposes true native controls').toEqual([]);
    baseline = hits.map(hit => hit.label);
  } finally { await reduced.close(); }
  await page.setViewportSize(size);
  await open(page,fileRoute(lang));
  await checkSequence(page,help,lang,false,baseline,wide ? help.map(heading => heading.id) : []);
}

test('cinematic Help: true narrow and wide titles play intact once in viewport order', async ({ page }, info) => {
  if (info.project.name !== 'chromium-desktop') {
    const lang = info.project.name === 'chromium-phone' ? 'vi' : 'en';
    await checkHelpAt(page,lang,{width:lang === 'vi' ? 320 : 390,height:lang === 'vi' ? 667 : 780},false);
    return;
  }
  test.setTimeout(65_000);
  const wide = { width:1440,height:900 };
  await checkHelpAt(page,'en',wide,true);
  const viWide = await page.context().newPage();
  try { await checkHelpAt(viWide,'vi',wide,true); } finally { await viWide.close(); }
  const zoom = await page.context().newPage();
  try {
    await zoom.setViewportSize(wide);
    await zoom.addInitScript(() => {
      const set = () => { document.documentElement.style.fontSize = '200%'; };
      if (document.documentElement) set();
      else new MutationObserver((_,observer) => {
        if (document.documentElement) { set(); observer.disconnect(); }
      }).observe(document,{childList:true});
    });
    await open(zoom,fileRoute('en'));
    expect(await zoom.locator('html').evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThan(20);
    await finishHeading(zoom,help[0],'en',[]);
    expect((await starts(zoom)).find(cue => cue.id === 'utility')?.profile).toBeNull();
  } finally { await zoom.close(); }
});

if (review) {
  test('cinematic private Reading: initial and later real section titles share one serial queue', async ({ page }, info) => {
    test.setTimeout(60_000);
    const lang = info.project.name === 'chromium-phone' ? 'vi' : 'en';
    const wide = info.project.name === 'chromium-desktop';
    await page.setViewportSize(wide ? {width:1440,height:900} : {width:390,height:767});
    await open(page,fileRoute(lang,true));
    await checkSequence(page,reading,lang,true,undefined,wide ? ['reading-step-0','reading-step-1'] : [],true);
  });
} else {
  test('safe build: the private Reading URL is a real localized 404, not a hidden article', async ({ page }) => {
    await mountProbe(page);
    const response = await page.goto(fileRoute('vi', true));
    expect(response?.status()).toBe(404);
    expect(response?.request().redirectedFrom()).toBeNull();
    await expect(page.locator('main .reading, #reading-back, #part-0 > h2')).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1, name: vi['phase.notFound'], exact: true })).toBeVisible();
    await expect(page.locator('main a[href^="/vi/docs/"]')).toBeVisible();
    expect((await startIds(page)).some(id => id.startsWith('reading-'))).toBe(false);
  });
}

for (const input of ['Escape', 'live reduced motion'] as const) {
  test('cinematic Help: ' + input + ' drops the active and queued titles without replay', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 780 });
    let interrupted = false;
    await open(page, fileRoute('en'), 'no-preference', async () => {
      if (input === 'Escape') await page.keyboard.press('Escape');
      else await page.emulateMedia({ reducedMotion: 'reduce' });
      interrupted = true;
    });
    const initial = (await geometry(page, help)).filter(item => item.eligible).sort((a,b) => a.top - b.top);
    expect(initial.length).toBeGreaterThan(1);
    await expect.poll(() => interrupted).toBe(true);
    if (input !== 'Escape') await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce');
    await expect.poll(async () => (await starts(page))[0]?.end != null).toBe(true);
    await expect.poll(() => active(page)).toBe(0);
    await twoFrames(page);
    expect(await startIds(page)).toEqual(['utility']);
    await atRest(page, 'en', help);

    if (input !== 'Escape') {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await expect(page.locator('html')).toHaveAttribute('data-motion', 'normal');
    }
    // Leave and re-enter the original group's viewport with two real inputs.
    const y = initial.at(-1)!.top;
    const distance = Math.ceil(y) + 100;
    await page.mouse.move(190, 370);
    await wheel(page, distance);
    await wheel(page, -distance);
    await twoFrames(page);
    const initialIds = initial.map(item => item.id);
    expect((await startIds(page)).filter(id => initialIds.includes(id))).toEqual(['utility']);
    if (input !== 'Escape') expect(await startIds(page)).toEqual(['utility']);
  });
}

test('cinematic Help: reduced on arrival keeps all semantic titles still after preference restoration', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 667 });
  await open(page, fileRoute('vi'), 'reduce');
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce');
  await atRest(page, 'vi', help);
  await page.mouse.move(160, 330);
  await wheel(page, 112);
  expect(await starts(page)).toEqual([]);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'normal');
  await wheel(page, -112);
  await twoFrames(page);
  expect(await starts(page)).toEqual([]);
  await atRest(page, 'vi', help);
});

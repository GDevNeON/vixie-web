import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { en, vi } from '../src/i18n/phase';

test.setTimeout(120_000);

const copy = { en, vi };
type Lang = keyof typeof copy;
type Os = 'android' | 'windows';
type Profile = readonly [number, number, 100 | 200];
const sizes: Record<string, Profile[]> = {
  'chromium-phone': [[320, 568, 200], [390, 844, 100]],
  'chromium-tablet': [[844, 390, 100]],
  'chromium-desktop': [[1440, 900, 100]],
};
const profiles = (info: TestInfo) => sizes[info.project.name] ?? Object.values(sizes).flat();
const review = process.env.VIXIE_REVIEW === '1' && process.env.VIXIE_PUBLIC !== '1' &&
  process.env.VERCEL !== '1' && !Object.hasOwn(process.env, 'VERCEL_URL');
const hero = '#wallpaper_intro.hero-wallpaper';
const title = hero + ' > .hero-copy > h1[data-entrance="title"]';
const response = '#companion_response';
const h2 = response + ' > h2';
const firstCard = response + ' > .moments > article[data-order="0"]';

type Bounds = [number, number, number, number];
type Material = { key: string; box: Bounds; paint: number; cx: number; cy: number; clip: string; transform: string; color: string };
type Frame = {
  at: number; host: Bounds; visible: boolean; layer: boolean; inert: boolean; noPointer: boolean;
  elapsed?: number; engineVersion: string | null;
  materials: Material[];
  bands: Array<{ key: string; box: Bounds; pane: Bounds | null }>;
  text: string; role: string; cadence: string; opacity: number; h1Count: number;
  glyphs: Bounds[]; fitX: boolean; firstLine: boolean;
  type: Array<{ key: string; x: number; y: number; sx: number; sy: number; box: Bounds; text: string; visible: boolean }>;
  controls: Bounds[]; layout: number[]; hit: boolean; xOverflow: number;
  prepared: boolean; decoded: boolean;
  opening?: { beat: string; inArt: boolean; approved: string; contact: Bounds | null; contactAlpha: number;
    answer: { src: string; ready: boolean; box: Bounds; fit: string; natural: number[]; radius: number; center: number[] } | null;
    shot: { name: string; count: number; box: Bounds; signature: string; visible: boolean;
      viewport: Bounds; protectedInk: Bounds[] } | null };
  responsePaint?: { beat: string; shots: Array<{ name: string; box: Bounds; signature: string; visible: boolean; alpha: number;
    draw: { src: string; natural: number[]; crop: Bounds; destination: Bounds; focal: [number, number]; insideClip: boolean } | null }>;
    viewport: Bounds; compact?: {
      form: string; label: { count: number; owner: string; text: string; box: Bounds; ink: Bounds[]; opacity: number } | null;
      cards: Array<{
        poster: { src: string; alt: string; box: Bounds; natural: [number, number];
          object: string; clip: string; opacity: number; exposed: boolean };
        title: { text: string; aria: string | null; ink: Bounds[]; exposed: boolean };
        note: { text: string; ink: Bounds[]; exposed: boolean };
      }>;
      tabTargets: number; dockTop: number;
    } };

  windowsMatte?: { name: string; src: string; crop: Bounds | null; hash: string; opacity: number;
    box: Bounds; art: Bounds; caption: Bounds; blockers: Bounds[]; viewport: Bounds; noHit: boolean; inert: boolean };
  filmLayout?: { boxes: Bounds[]; before: Bounds[]; ready: boolean; note: boolean; keptSame: boolean;
    retained: { src: string; hash: string; draws: number } | null };
  art: Array<{ src: string; object: string; natural: number[]; box: Bounds }>;
};

async function observe(page: Page, profile: Profile, lane: 'opening' | 'response') {
  await page.setViewportSize({ width: profile[0], height: profile[1] });
  await page.addInitScript(({ lane, text }) => {
    type Point = [number, number];
    type StageLife = { inserted: number; removed?: number };
    const frames: Frame[] = [];
    const seen = { starts: 0, typeStarts: 0 };
    let previousLayer: HTMLElement | null = null, activeType = false;
    const rootSize = () => {
      const root = document.documentElement;
      if (!root) return false;
      if (text !== 100) root.style.fontSize = text + '%';
      return true;
    };
    if (!rootSize()) {
      const init = new MutationObserver(() => { if (rootSize()) init.disconnect(); });
      init.observe(document, { childList: true });
    }
    const stages: StageLife[] = [];
    const life = new WeakMap<HTMLElement, StageLife>();
    const noteStart = (stage: HTMLElement) => {
      if (life.has(stage)) return;
      const record = { inserted: performance.now() };
      stages.push(record);
      life.set(stage, record);
    };
    new MutationObserver(records => {
      for (const change of records) {
        for (const node of change.addedNodes) if (node instanceof HTMLElement && node.dataset.gsapCinema === lane) noteStart(node);
        for (const node of change.removedNodes) if (node instanceof HTMLElement) {
          const record = life.get(node);
          if (record && record.removed === undefined) record.removed = performance.now();
        }
      }
    }).observe(document, { subtree: true, childList: true });
    Reflect.set(window, '__cinemaLibraryFrames', { frames, seen, stages });
    const opening = lane === 'opening';
    const hostCss = opening ? '#wallpaper_intro.hero-wallpaper' : '#companion_response > .moments';
    const titleCss = opening ? '#wallpaper_intro .hero-copy > h1' : '#companion_response > h2';
    const cssMatrix = (css: CSSStyleDeclaration) => new DOMMatrixReadOnly(css.transform === 'none' ? undefined : css.transform);
    const numeric = (str: string, fallback: number) => Number.isFinite(parseFloat(str)) ? parseFloat(str) : fallback;
    const box = (node: Element): Bounds => {
      const r = node.getBoundingClientRect();
      return [r.x + scrollX, r.y + scrollY, r.width, r.height];
    };
    const readPaint = (node: HTMLElement, base: HTMLElement): Material => {
      const css = getComputedStyle(node);
      const width = node.offsetWidth, height = node.offsetHeight;
      const points: Point[] = css.clipPath.startsWith('polygon(') ? css.clipPath.slice(8, -1).split(',').map(pair =>
        pair.trim().split(/\s+/).map((value, k) => parseFloat(value) *
          (value.endsWith('%') ? (k === 0 ? width : height) / 100 : 1)) as Point) :
        [[0, 0], [width, 0], [width, height], [0, height]];
      const [ox, oy] = css.transformOrigin.split(' ').map(value => parseFloat(value));
      const matrix = cssMatrix(css);
      const source = node.getBoundingClientRect(), clipping = base.getBoundingClientRect();
      const transform = ([x, y]: Point): Point => {
        const p = matrix.transformPoint({ x: x - ox, y: y - oy });
        return [p.x + ox, p.y + oy];
      };
      const corners = ([[0, 0], [width, 0], [width, height], [0, height]] as Point[]).map(transform);
      const lx = Math.min(...corners.map(p => p[0])), ly = Math.min(...corners.map(p => p[1]));
      let poly = points.map(transform).map(([x, y]): Point =>
        [x - lx + source.x - clipping.x, y - ly + source.y - clipping.y]);
      // Clip the actual transformed polygon to its live stage (or paired frame).
      for (const [axis, limit, sign] of [[0, 0, 1], [1, 0, 1], [0, clipping.width, -1], [1, clipping.height, -1]] as const) {
        const clipped: Point[] = [];
        for (let i = 0; i < poly.length; i++) {
          const p = poly[i], q = poly[(i + 1) % poly.length];
          const before = (p[axis] - limit) * sign >= 0, after = (q[axis] - limit) * sign >= 0;
          if (before) clipped.push(p);
          if (before !== after) {
            const t = (limit - p[axis]) / (q[axis] - p[axis]);
            clipped.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
          }
        }
        poly = clipped;
      }
      let area2 = 0, mx = 0, my = 0;
      for (let i = 0; i < poly.length; i++) {
        const p = poly[i], q = poly[(i + 1) % poly.length], cross = p[0] * q[1] - q[0] * p[1];
        area2 += cross;
        mx += (p[0] + q[0]) * cross;
        my += (p[1] + q[1]) * cross;
      }
      return { key: node.dataset.cinemaPlane ?? node.closest<HTMLElement>('[data-cinema-frame]')?.dataset.cinemaFrame + ':' + node.dataset.cinemaEdge,
        box: box(node), paint: Math.abs(area2) / 2, cx: area2 ? mx / (3 * area2) : 0, cy: area2 ? my / (3 * area2) : 0,
        clip: css.clipPath, transform: css.transform, color: css.backgroundColor };
    };
    const display = (node: Element) => node.getClientRects().length > 0 && getComputedStyle(node).visibility === 'visible';
    const rectKey = (node: HTMLElement) => node.dataset.animeRun ?? 'whole';
    const normalize = (text: string) => text.replace(/\u00ad/g, '').replace(/\s+/g, ' ').trim();
    const glyphBoxes = (node: Element) => {
      const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
      const out: DOMRect[] = [];
      for (let child = walker.nextNode(); child; child = walker.nextNode()) {
        if (!child.textContent?.trim() || !display(child.parentElement!)) continue;
        const range = document.createRange();
        range.selectNodeContents(child);
        out.push(...Array.from(range.getClientRects()).filter(r => r.width > 0 && r.height > 0));
      }
      return out;
    };
    type PhotoDraw = { src: string; natural: number[]; crop: Bounds; destination: Bounds; draws: number };
    const photoDraws = new WeakMap<HTMLCanvasElement, PhotoDraw>();
    if (!opening || innerWidth === 390) {
      const originalDrawImage = CanvasRenderingContext2D.prototype.drawImage;
      CanvasRenderingContext2D.prototype.drawImage = function (this: CanvasRenderingContext2D, ...args: unknown[]) {
        // Delegate unchanged. The photographed actors call the actual browser canvas with nine arguments.
        Reflect.apply(originalDrawImage, this, args);
        const image = args[0];
        if (args.length !== 9 || !(image instanceof HTMLImageElement) ||
            !this.canvas.matches('[data-cinema-response-shot],[data-cinema-shot],[data-response-film-still]')) return;
        photoDraws.set(this.canvas, { src: image.currentSrc, natural: [image.naturalWidth, image.naturalHeight],
          crop: args.slice(1, 5) as Bounds, destination: args.slice(5, 9) as Bounds,
          draws: (photoDraws.get(this.canvas)?.draws ?? 0) + 1 });
      } as typeof originalDrawImage;
    }
    const drawProjection = (canvas: HTMLCanvasElement, beat: string, os: string | undefined) => {
      const draw = photoDraws.get(canvas);
      if (!draw) return null;
      const eyes = beat === 'reaction' || beat === 'rest';
      const [fx, fy] = os === 'windows' ? (eyes ? [.78, .36] : [.33, .61]) : (eyes ? [.73, .35] : [.22, .61]);
      const [sx, sy, sw, sh] = draw.crop, [dx, dy, dw, dh] = draw.destination;
      const rect = canvas.getBoundingClientRect();
      const x = (dx + dw * (draw.natural[0] * fx - sx) / sw) * rect.width / canvas.width;
      const y = (dy + dh * (draw.natural[1] * fy - sy) / sh) * rect.height / canvas.height;
      const clip = getComputedStyle(canvas).clipPath;
      const polygon = clip.startsWith('polygon(') ? clip.slice(8, -1).split(',').map(pair =>
        pair.trim().split(/\s+/).map((value, i) => parseFloat(value) * (value.endsWith('%') ? (i ? rect.height : rect.width) / 100 : 1))) : [];
      let insideClip = clip === 'none';
      for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
        const [ax, ay] = polygon[i], [bx, by] = polygon[j];
        if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) insideClip = !insideClip;
      }
      const focal: [number, number] = [rect.left + scrollX + x, rect.top + scrollY + y];
      return { ...draw, focal, insideClip };
    };
    const canvasPaint = new WeakMap<HTMLCanvasElement, { key: string; signature: string }>();
    const fingerprint = (canvas: HTMLCanvasElement, key: string) => {
      const cached = canvasPaint.get(canvas);
      if (cached?.key === key) return cached.signature;
      const draw = canvas.getContext('2d');
      if (!draw || !canvas.width || !canvas.height) return '';
      const rgb: number[][] = [];
      for (const x of [.17, .39, .52, .74, .86]) for (const y of [.20, .44, .67, .81]) {
        rgb.push([...draw.getImageData(Math.floor(canvas.width * x), Math.floor(canvas.height * y), 1, 1).data]);
      }
      const signature = rgb.some(p => p[3] === 255) && new Set(rgb.map(p => p.join(','))).size >= 3 ? JSON.stringify(rgb) : '';
      // Do not permanently cache an unpainted first frame.
      if (signature) canvasPaint.set(canvas, { key, signature });
      return signature;
    };
    let seenFilmCanvas: HTMLCanvasElement | null = null;
    let requestedReduction = false;
    let ticks = 0;
    const tick = () => {
      if (++ticks > 980) return;
      requestAnimationFrame(tick);
      const host = document.querySelector<HTMLElement>(hostCss);
      const title = document.querySelector<HTMLElement>(titleCss);
      if (!host || !title) return;
      const standalone = !opening
        ? host.parentElement?.querySelector<HTMLElement>(':scope > figure[data-response-film]') : null;
      const aperture = standalone?.querySelector<HTMLElement>(':scope > [data-response-film-window]');
      const layer = host.querySelector<HTMLElement>(opening
        ? 'figure[data-home-opening] > .art > [data-gsap-cinema="opening"]'
        : ':scope > [data-gsap-cinema="response"]') ??
        aperture?.querySelector<HTMLElement>(':scope > [data-gsap-cinema="response"]') ?? null;
      if (aperture && layer?.parentElement === aperture) {
        seenFilmCanvas ??= layer.querySelector<HTMLCanvasElement>(':scope > canvas[data-cinema-response-shot="before"]');
      }
      const typing = !!title.dataset.animeType;
      if (layer && layer !== previousLayer) seen.starts++;
      if (typing && !activeType) seen.typeStarts++;
      previousLayer = layer;
      activeType = typing;
      // Record every live frame and only a sparse resting stream, with no clock writes.
      if (!layer && !typing && frames.length && ticks % 5) return;
      if (layer) noteStart(layer);
      const timing = layer ? life.get(layer) : undefined;
      const versions = Reflect.get(window, 'gsapVersions') as string[] | undefined;
      const engineVersion = versions?.find(value => /^3\./.test(value)) ?? null;
      const movers = layer ? Array.from(layer.querySelectorAll<HTMLElement>('[data-cinema-plane],[data-cinema-edge]')) : [];
      const headingCopy = opening ? [...title.querySelectorAll<HTMLElement>(':scope > [data-for]')].find(display) : title;
      if (!headingCopy) return;
      const glyphs = glyphBoxes(headingCopy);
      const bodyControls = Array.from((opening ? host : host.parentElement!).querySelectorAll(
        opening ? '.intro label,.action-bar a,.action-bar button' : '.moment button,.moment a',
      )).filter(display);
      const pairFrames = layer?.querySelectorAll<HTMLElement>(':scope > [data-cinema-frame]');
      const bands = !opening && pairFrames ? [...pairFrames].map(frame => {
        const order = frame.dataset.cinemaFrame === 'before' ? '0' : '1';
        const figure = host.querySelector<HTMLElement>(':scope > article[data-order="' + order + '"] > figure')!;
        const art = figure.querySelector<HTMLElement>(':scope > .art:not(.failed)');
        const fallback = figure.querySelector<HTMLElement>(':scope > .image-fallback:not([hidden])');
        const surface = art && getComputedStyle(art).visibility === 'visible' ? art : fallback;
        return { key: frame.dataset.cinemaFrame!, box: box(frame), pane: surface ? box(surface) : null };
      }) : [];
      const bs = layer ? getComputedStyle(layer) : null;
      const mast = document.querySelector<HTMLElement>('.site-nav--persistent');
      const clearTop = mast && getComputedStyle(mast).position === 'sticky' ? mast.getBoundingClientRect().bottom : 0;
      const hits = bodyControls.filter(node => {
        const r = node.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
        return x > 0 && x < innerWidth && y > 0 && y < innerHeight;
      }).every(node => {
        const r = node.getBoundingClientRect(), hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return hit && node.contains(hit);
      });
      const runs = [...headingCopy.querySelectorAll<HTMLElement>('[data-anime-run]')];
      const type = (runs.length ? runs : [title]).map(node => {
        const css = getComputedStyle(node);
        const [x, y] = css.translate.split(/\s+/).map(value => numeric(value, 0));
        const [sx, sy] = css.scale.split(/\s+/).map(value => numeric(value, 1));
        const rect = box(node);
        const [left, top, width, height] = rect;
        const visible = css.visibility === 'visible' && width > 0 && height > 0 &&
          left < scrollX + innerWidth && left + width > scrollX && top < scrollY + innerHeight &&
          top + height > scrollY + Math.max(0, clearTop);
        return { key: rectKey(node), x, y: y ?? 0, sx, sy: sy ?? sx, box: rect, text: normalize(node.textContent ?? ''), visible };
      });
      const sceneArt = opening ? host : host.parentElement!;
      const activeOs = document.documentElement.dataset.os;
      const openingScene = host.querySelector<HTMLElement>('figure[data-home-opening]');
      const bitmap = openingScene?.querySelector<HTMLImageElement>('.art img.wallpaper:not(.outgoing)');
      const source = activeOs ? bitmap?.dataset[activeOs] : undefined;
      const decoded = !!source && openingScene?.dataset.ready === activeOs && !!bitmap?.complete && bitmap.naturalWidth > 0 &&
        bitmap.currentSrc === new URL(source, document.baseURI).href;
      const beat = layer?.dataset.cinemaBeat ?? '';
      const answer = opening ? layer?.querySelector<HTMLImageElement>('img[data-cinema-answer-layer]') : null;
      const contact = opening ? layer?.querySelector<HTMLElement>('[data-cinema-contact]') : null;
      const cutaway = opening ? layer?.querySelector<HTMLCanvasElement>('canvas[data-cinema-shot]') : null;
      const cutawayVisible = !!cutaway && display(cutaway) && Number(getComputedStyle(cutaway).opacity) > .45;
      const protectedInk = cutawayVisible && innerWidth >= 1200 ? [
        ...glyphs.map((r): Bounds => [r.x + scrollX, r.y + scrollY, r.width, r.height]),
        ...[...host.querySelectorAll('.opening-context, .hero-copy > .lead, #availability, figcaption')].flatMap(glyphBoxes)
          .map((r): Bounds => [r.x + scrollX, r.y + scrollY, r.width, r.height]),
        ...[...host.querySelectorAll('.launcher, .cmyk > i'), ...document.querySelectorAll('.site-nav, .action-bar.docked')]
          .filter(display).map(box).filter(r => r[2] > 0 && r[3] > 0),
      ] : [];
      const fit = (image: HTMLImageElement) => {
        const css = getComputedStyle(image);
        return css.objectFit + ' ' + css.objectPosition;
      };
      const mask = answer ? getComputedStyle(answer).clipPath : '';
      const circle = mask.match(/^circle\(([-\d.]+)px at ([-\d.]+)px ([-\d.]+)px\)$/);
      const approvedAnswer = activeOs ? bitmap?.getAttribute('data-cinema-answer-' + activeOs) : null;
      const narrative: Frame['opening'] = opening && layer ? {
        beat, inArt: layer.parentElement === bitmap?.parentElement,
        approved: approvedAnswer ? new URL(approvedAnswer, document.baseURI).href : '',
        contact: contact ? box(contact) : null,
        contactAlpha: contact ? Number(getComputedStyle(contact).opacity) : 0,
        answer: answer ? { src: answer.currentSrc, ready: answer.complete && answer.naturalWidth > 0,
          box: box(answer), fit: fit(answer), natural: [answer.naturalWidth, answer.naturalHeight],
          radius: circle ? Number(circle[1]) : mask === 'none' ? -1 : -2,
          center: circle ? [Number(circle[2]), Number(circle[3])] : [],
        } : null,
        shot: cutaway ? { name: cutaway.dataset.cinemaShot!,
          count: layer!.querySelectorAll(':scope > canvas[data-cinema-shot]').length, box: box(cutaway),
          signature: fingerprint(cutaway, beat + ':' + cutaway.dataset.cinemaShot), visible: cutawayVisible,
          viewport: [scrollX, scrollY, document.documentElement.clientWidth, innerHeight], protectedInk } : null,
      } : undefined;
      const dock = document.querySelector('.action-bar.docked')?.getBoundingClientRect();
      const matte = opening ? host.querySelector<HTMLCanvasElement>(
        ':scope > canvas[data-cinema-shot][data-cinema-matte="windows"][data-motion-owner="A11"]') : null;
      const matteStyle = matte ? getComputedStyle(matte) : null;
      const matteArt = openingScene?.querySelector(':scope > .art');
      const matteCaption = openingScene?.querySelector(':scope > figcaption');
      let windowsMatte: Frame['windowsMatte'];
      if (matte && matteStyle && matteArt && matteCaption) {
        const drawn = photoDraws.get(matte);
        const rect = matte.getBoundingClientRect();
        const ink = [title, ...host.querySelectorAll('.opening-context, .hero-copy > .lead, #availability')].flatMap(glyphBoxes);
        windowsMatte = { name: matte.dataset.cinemaShot!, src: drawn?.src ?? '', crop: drawn?.crop ?? null,
          hash: fingerprint(matte, String(drawn?.draws)), opacity: Number(matteStyle.opacity),
          box: box(matte), art: box(matteArt), caption: box(matteCaption),
          blockers: [...ink.map((r): Bounds => [r.x + scrollX, r.y + scrollY, r.width, r.height]),
            ...bodyControls.map(box), ...[...host.querySelectorAll('.launcher,[data-menu]')].filter(display).map(box)],
          viewport: [scrollX, scrollY, innerWidth, Math.min(innerHeight, dock?.top ?? innerHeight)],
          inert: matte.inert && matte.getAttribute('aria-hidden') === 'true',
          noHit: matteStyle.pointerEvents === 'none' && matteStyle.outlineStyle === 'none' &&
            document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2) !== matte,
        };
      }
      const textInk = (el: Element): Bounds[] =>
        glyphBoxes(el).map(r => [r.left + scrollX, r.top + scrollY, r.width, r.height]);
      let filmLayout: Frame['filmLayout'];
      if (standalone && aperture) {
        const label = standalone.querySelector<HTMLElement>(':scope > figcaption#response-film-label')!;
        const nativeCopy = [...host.querySelectorAll<HTMLElement>(':scope > article:is([data-order="0"],[data-order="1"]) > .caption > :is(h3,p)')];
        const note = aperture.querySelector<HTMLElement>(':scope > [data-response-film-note]');
        const still = aperture.querySelector<HTMLCanvasElement>(':scope > canvas[data-response-film-still="awake"]');
        filmLayout = {
          boxes: [standalone, label, aperture, ...host.querySelectorAll(':scope > article > figure > .art, :scope > article > .caption')].map(box),
          before: nativeCopy.flatMap(textInk),
          ready: aperture.hasAttribute('data-response-film-ready'),
          note: !!note && display(note) && Number(getComputedStyle(note).opacity) >= .99 && !!normalize(note.innerText),
          keptSame: !!still && still === seenFilmCanvas,
          retained: still && photoDraws.has(still) ? { src: photoDraws.get(still)!.src,
            hash: fingerprint(still, String(photoDraws.get(still)!.draws)), draws: photoDraws.get(still)!.draws } : null,
        };
      }
      let compact: NonNullable<Frame['responsePaint']>['compact'];
      if (standalone && aperture && layer && layer.parentElement === aperture) {
        const labels = standalone.querySelectorAll<HTMLElement>(':scope > figcaption#response-film-label');
        const label = labels[0];
        const inTree = (node: Element) => !node.closest('[inert],[aria-hidden="true"],[hidden]') && display(node);
        const cards = [...host.querySelectorAll<HTMLElement>(':scope > article:is([data-order="0"],[data-order="1"])')].flatMap(card => {
          const h3 = card.querySelector<HTMLElement>(':scope > .caption > h3');
          const note = card.querySelector<HTMLElement>(':scope > .caption > p');
          const photo = card.querySelector<HTMLImageElement>(':scope > figure > .art:not(.failed) > img.wallpaper:not(.outgoing)');
          if (!h3 || !note || !photo) return [];
          const style = getComputedStyle(photo);
          return [{
            poster: { src: photo.currentSrc, alt: photo.alt, box: box(photo), natural: [photo.naturalWidth, photo.naturalHeight] as [number, number],
              object: style.objectFit + ' ' + style.objectPosition, clip: style.clipPath, opacity: Number(style.opacity),
              exposed: photo.complete && photo.naturalWidth > 0 && inTree(photo) },
            title: { text: normalize(h3.innerText), aria: h3.getAttribute('aria-label'), ink: textInk(h3), exposed: inTree(h3) },
            note: { text: normalize(note.innerText), ink: textInk(note), exposed: inTree(note) },
          }];
        });
        compact = {
          cards,
          form: layer.dataset.cinemaResponseForm ?? '',
          label: label ? { count: labels.length, owner: label.dataset.motionOwner ?? '', text: normalize(label.innerText),
            box: box(label), ink: textInk(label), opacity: Number(getComputedStyle(label).opacity) } : null,
          tabTargets: layer.querySelectorAll('a[href],button,input,textarea,select,[tabindex],[contenteditable],[aria-live],[role]').length,
          dockTop: scrollY + (dock?.top ?? innerHeight),
        };
      }
      const responsePaint: Frame['responsePaint'] = !opening && layer ? { beat, compact,
        viewport: [scrollX, Math.max(0, clearTop) + scrollY, innerWidth,
          Math.min(innerHeight - 48, (dock?.top ?? innerHeight) - 2) - Math.max(0, clearTop)],
        shots: [...layer.querySelectorAll<HTMLCanvasElement>('canvas[data-cinema-response-shot]')].map(canvas => {
          const name = canvas.dataset.cinemaResponseShot!;
          const alpha = Number(getComputedStyle(canvas).opacity);
          return { name, box: box(canvas), signature: fingerprint(canvas, beat + ':' + name), alpha,
            visible: display(canvas) && alpha > .35, draw: drawProjection(canvas, beat, activeOs) };
        }),
      } : undefined;
      const reduceDuringFilm = Reflect.get(window, '__q15ReduceDuringFilm') as undefined |
        ((state: { beat: string; elapsed: number; source: string; draws: number; docY: number; boxes: Bounds[] }) => Promise<void>);
      const firstShot = responsePaint?.shots[0];
      const elapsed = timing ? (performance.now() - timing.inserted) / 1000 : undefined;
      if (!requestedReduction && reduceDuringFilm && compact?.form === 'standalone' && filmLayout?.ready &&
          firstShot?.visible && firstShot.signature && firstShot.draw && elapsed !== undefined && elapsed < .46 &&
          beat === 'contact' && document.documentElement.dataset.phaseWheel !== 'active') {
        requestedReduction = true;
        void reduceDuringFilm({ beat, elapsed, source: firstShot.draw.src,
          draws: seenFilmCanvas ? photoDraws.get(seenFilmCanvas)!.draws : 0, docY: scrollY, boxes: filmLayout.boxes });
      }
      frames.push({
        at: performance.now(), host: box(host), visible: bs?.visibility === 'visible', layer: !!layer,
        inert: !!layer?.inert && layer.getAttribute('aria-hidden') === 'true', noPointer: bs?.pointerEvents === 'none',
        elapsed: timing ? (performance.now() - timing.inserted) / 1000 : undefined, engineVersion,
        materials: layer ? movers.map(node => readPaint(node, node.closest<HTMLElement>('[data-cinema-frame]') ?? layer)) : [],
        bands, text: normalize(headingCopy.textContent ?? ''), role: title.dataset.animeType ?? '', cadence: title.dataset.animeCadence ?? '',
        opacity: Number(getComputedStyle(title).opacity), h1Count: document.querySelectorAll('h1').length,
        glyphs: glyphs.map(r => [r.x + scrollX, r.y + scrollY, r.width, r.height]),
        fitX: glyphs.length > 0 && glyphs.every(r => r.left >= -1 && r.right <= document.documentElement.clientWidth + 1),
        firstLine: glyphs.some(r => r.top >= clearTop - 1 && r.bottom <= innerHeight + 1),
        type, controls: bodyControls.map(box), layout: [title.offsetLeft, title.offsetTop, title.offsetWidth, title.offsetHeight],
        prepared: !!source, decoded, opening: narrative, windowsMatte, responsePaint, filmLayout, hit: hits,
        xOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        art: [...sceneArt.querySelectorAll<HTMLImageElement>('img.wallpaper:not(.outgoing)')].filter(display).map(img => ({
          src: img.currentSrc, object: [getComputedStyle(img).objectFit, getComputedStyle(img).objectPosition].join(' '),
          natural: [img.naturalWidth, img.naturalHeight], box: box(img),
        })),
      });
    };
    requestAnimationFrame(tick);
  }, { lane, text: profile[2] });
}

const get = (page: Page) => page.evaluate(() => Reflect.get(window, '__cinemaLibraryFrames') as {
  frames: Frame[]; seen: { starts: number; typeStarts: number };
  stages: Array<{ inserted: number; removed?: number }>;
});
const closest = (frames: Frame[], time: number, tolerance = .10) => {
  const match = frames.filter(f => f.elapsed !== undefined && Math.abs(f.elapsed - time) <= tolerance)
    .sort((a, b) => Math.abs(a.elapsed! - time) - Math.abs(b.elapsed! - time))[0];
  expect(match, 'real playback supplied a frame near ' + time + 's').toBeTruthy();
  return match!;
};
function invariant(a: Bounds[], b: Bounds[], note: string) {
  expect(a).toHaveLength(b.length);
  a.forEach((box, i) => box.forEach((v, j) => expect(Math.abs(v - b[i][j]), note).toBeLessThanOrEqual(1)));
}
function verifyType(frames: Frame[], expected: string, role: string) {
  const playing = frames.filter(f => f.role === role);
  expect(playing.length, 'actual Anime cadence rendered on the semantic heading').toBeGreaterThan(3);
  for (const beat of playing) {
    expect(beat.text).toBe(expected);
    expect(beat.opacity).toBe(1);
    expect(beat.h1Count).toBe(1);
    expect(beat.fitX).toBe(true);
  }
  const whole = playing.filter(f => f.cadence === 'whole');
  const runs = playing.filter(f => f.cadence === 'runs');
  expect(whole.length + runs.length).toBe(playing.length);
  if (runs.length) {
    expect(whole).toHaveLength(0);
    expect(runs.every(f => f.type.length >= 2 && f.type.length <= 5 &&
      f.type.every((r, i) => r.key === String(i) && !!r.text))).toBe(true);
    expect(runs.some(f => f.type.some(r => Math.abs(r.x) >= 8))).toBe(true);
    expect(runs.some(f => f.type.some(r => r.sx < .98))).toBe(true);
    const neutral = (r: Frame['type'][number]) => Math.abs(r.x) <= .5 && Math.abs(r.sx - 1) <= .006;
    const sketch = runs[0].type.map(({ key, text }) => {
      const samples = runs.flatMap(f => {
        const run = f.type.find(r => r.key === key && r.text === text && r.visible);
        return run ? [{ at: f.at, layout: f.layout, run }] : [];
      });
      const rest = samples.findLast(({ run }) => neutral(run));
      const excursion = rest ? samples.filter(p => p.at < rest.at && !neutral(p.run) &&
        p.layout.every((v, i) => v === rest.layout[i]))
        .map(p => ({ p, px: Math.abs(p.run.box[0] - rest.run.box[0]) }))
        .sort((a, b) => b.px - a.px)[0] : undefined;
      const sample = (s: typeof rest) => s && { at: s.at, left: s.run.box[0], tx: s.run.x, sx: s.run.sx };
      return { key, first: sample(samples[0]), painted: sample(excursion?.p), rest: sample(rest), px: excursion?.px ?? 0 };
    });
    expect(Math.max(...sketch.map(r => r.px)),
      'same visible Anime run: native paint-to-settled excursion (first / moving / rest) ' + JSON.stringify(sketch)).toBeGreaterThanOrEqual(5);
    expect(runs.some(f => new Set(f.type.map(r => r.x.toFixed(1))).size > 1)).toBe(true);
  } else {
    expect(whole.some(f => f.type[0].sx <= .91)).toBe(true);
    expect(whole.some(f => f.type[0].sx >= .965)).toBe(true);
    expect(Math.max(...whole.map(f => f.type[0].box[2])) - Math.min(...whole.map(f => f.type[0].box[2]))).toBeGreaterThan(8);
    // The whole cadence accelerates, recoils, and resolves rather than fading or applying one monotone slide.
    expect(whole.some((f, i) => i >= 2 && whole.slice(0, i).some(previous => previous.type[0].sx - f.type[0].sx >= .015) &&
      whole.slice(i + 1).some(later => later.type[0].sx - f.type[0].sx >= .02))).toBe(true);
  }
}
function requests(page: Page) {
  const seen: string[] = [];
  page.on('request', request => seen.push(new URL(request.url()).pathname));
  return {
    packages: () => {
      expect(seen.some(path => /phase-gsap-cinema[^/]*\.js$/i.test(path))).toBe(true);
      expect(seen.some(path => /phase-anime-type[^/]*\.js$/i.test(path))).toBe(true);
    },
    awake: () => seen.filter(path => /(?:android|windows)_wallpaper_contact[^/]*\.webp$/i.test(path)),
    responsePhotos: () => seen.filter(path => /(?:android|windows)_contact_(?:before|after)[^/]*\.webp$/i.test(path)),
    noSpeculation: () => expect(seen.filter(path => /\.(?:moc3|model3\.json|vrm|glb|wasm|mp4|webm)$/i.test(path))).toEqual([]),
  };
}
async function navigate(page: Page, lang: Lang, os: Os, hash = '') {
  const response = await page.goto('/' + lang + '/?platform=' + os + hash);
  expect(response?.status()).toBe(200);
}
async function played(page: Page, role: 'opening' | 'response') {
  const layer = page.locator('[data-gsap-cinema="' + role + '"]');
  const heading = page.locator(role === 'opening' ? title : h2);
  await expect.poll(async () => (await get(page)).seen).toEqual({ starts: review ? 1 : 0, typeStarts: 1 });
  await expect(layer).toHaveCount(0);
  await expect(heading).not.toHaveAttribute('data-anime-type');
  await expect(heading.locator('[data-anime-run]')).toHaveCount(0);
  const observed = await get(page);
  expect(observed.stages).toHaveLength(review ? 1 : 0);
  if (!review) return observed.frames;
  const { inserted, removed } = observed.stages[0];
  expect(removed).toBeDefined();
  const nominal = 900;
  // A passive observer brackets the paint on browser frames, not the ESM timeline's private clock.
  expect(removed! - inserted).toBeGreaterThanOrEqual(nominal - 85);
  expect(removed! - inserted).toBeLessThanOrEqual(nominal + 125);
  return observed.frames;
}

test('GSAP renders three distinct opening beats while Anime moves actual readable EN/VI type', async ({ browser }, info) => {
  for (const profile of profiles(info)) {
    const variants: Array<[Lang, Os]> = [['en', 'android'], ['vi', 'windows']];
    if (profile[0] === 390) variants.push(['vi', 'android'], ['en', 'windows']);
    for (const [lang, os] of variants) {
      const expected = copy[lang][os === 'android' ? 'phase.androidTitle' : 'phase.windowsTitle'];
      await test.step(lang + ' ' + os + ' ' + profile.join(' x '), async () => {
        const context = await browser.newContext({ baseURL: info.project.use.baseURL, reducedMotion: 'no-preference' });
        try {
          const page = await context.newPage();
          const audit = requests(page);
          await observe(page, profile, 'opening');
          await navigate(page, lang, os);
          await expect(page.locator(title)).toHaveAccessibleName(expected);
          const frames = await played(page, 'opening');
          audit.packages();
          audit.noSpeculation();
          verifyType(frames, expected, 'opening');
          const first = frames[0];
          expect(first.text).toBe(expected);
          expect(first.firstLine && first.fitX && first.opacity === 1).toBe(true);
          const scene = page.locator(hero + ' figure[data-home-opening]');
          const base = scene.locator(':scope > .art > img.wallpaper');
          const live = frames.filter(f => f.visible && f.elapsed !== undefined);
          if (review) {
            expect(live.length).toBeGreaterThan(5);
            expect(live.every(f => f.engineVersion === '3.15.0' && f.opening?.inArt &&
              f.inert && f.noPointer && f.hit && f.xOverflow === 0 && f.prepared && f.decoded)).toBe(true);
            const stages = live.map(f => f.opening!.beat);
            expect([...new Set(stages)]).toEqual(['hand', 'answer', 'rest']);
            const early = live.find(f => f.opening?.beat === 'hand')!;
            const local = live.find(f => f.opening?.beat === 'answer' && (f.opening!.answer?.radius ?? 0) > 0)!;
            const full = live.find(f => f.opening?.beat === 'rest' && f.opening.answer?.radius === -1)!;
            expect(local, 'local real-eye reveal is actually painted').toBeTruthy();
            expect(full, 'the fully revealed real awake image is actually painted').toBeTruthy();
            expect(early.opening?.answer?.radius).toBe(0);
            expect(early.elapsed!).toBeLessThan(.31);
            expect(local.elapsed!).toBeGreaterThan(.23);
            expect(full.elapsed!).toBeGreaterThan(.51);
            const { approved, answer } = full.opening!;
            expect(approved).toMatch(new RegExp('/' + os + '_wallpaper_contact[^/]*\\.webp$'));
            expect(answer!.src).toBe(approved);
            expect(early.art).toHaveLength(1);
            expect(early.art[0].src).toMatch(new RegExp('/' + os + '_wallpaper_dozing[^/]*\\.webp$'));
            expect(early.art[0].src).not.toBe(approved);
            const visibleContact = live.find(f => f.opening?.beat === 'hand' && f.opening.contactAlpha >= .3)?.opening?.contact;
            expect(visibleContact, 'painted hand contact precedes the reply').toBeTruthy();
            const shown = early.art[0].box;
            expect(visibleContact![0] + visibleContact![2] / 2).toBeGreaterThan(shown[0]);
            expect(visibleContact![0] + visibleContact![2] / 2).toBeLessThan(shown[0] + shown[2]);
            expect(visibleContact![1] + visibleContact![3] / 2).toBeGreaterThan(shown[1]);
            expect(visibleContact![1] + visibleContact![3] / 2).toBeLessThan(shown[1] + shown[3]);
            expect(local.opening!.answer!.center[0]).toBeGreaterThan(0);
            expect(local.opening!.answer!.center[0]).toBeLessThan(shown[2]);
            expect(local.opening!.answer!.center[1]).toBeGreaterThan(0);
            expect(local.opening!.answer!.center[1]).toBeLessThan(shown[3]);
            expect(live.some(f => (f.opening?.answer?.radius ?? 0) > local.opening!.answer!.radius + 5)).toBe(true);
            for (const frame of [early, local, full]) {
              const photo = frame.opening!.answer!;
              expect(photo.ready).toBe(true);
              expect(photo.src).toBe(approved);
              expect(photo.fit).toBe(early.art[0].object);
              expect(photo.natural[0] * early.art[0].natural[1]).toBe(photo.natural[1] * early.art[0].natural[0]);
              invariant([photo.box], [shown], 'awake pixels match the original cover crop');
            }
            for (const f of [local, full]) {
              expect(f.layout).toEqual(early.layout);
              invariant(f.controls, early.controls, 'real CTA/OS controls do not travel');
              expect(f.art).toEqual(early.art);
            }
            const cutaway = live.filter(f => f.opening?.shot?.visible);
            const requiredPortrait = profile[0] === 390 && lang === 'vi' && os === 'android';
            const mountedWide = profile[0] >= 1200 && live.some(f => f.opening?.shot);
            if (requiredPortrait || mountedWide) {
              const hand = cutaway.find(f => f.opening!.shot!.name === 'hand' && f.opening!.shot!.signature);
              const eyes = cutaway.find(f => f.opening!.shot!.name === 'answer' && f.opening!.shot!.signature);
              expect(hand, 'real painted hand insert').toBeTruthy();
              expect(eyes, 'real painted responding eyes insert').toBeTruthy();
              expect(eyes!.at).toBeGreaterThan(hand!.at);
              expect(eyes!.opening!.shot!.signature).not.toBe(hand!.opening!.shot!.signature);
              for (const f of cutaway) {
                const shot = f.opening!.shot!;
                expect(shot.count).toBe(1);
                invariant([shot.box], [hand!.opening!.shot!.box], 'one stationary, real contact-to-eye insert');
                const [x, y, w, h] = shot.box;
                const [viewX, viewY, viewWidth, viewHeight] = shot.viewport;
                expect(y).toBeGreaterThanOrEqual(viewY);
                expect(y + h).toBeLessThanOrEqual(viewY + viewHeight + 1);
                expect(h).toBeGreaterThanOrEqual(90);
                if (mountedWide) {
                  const [artX, artY, artW, artH] = shown;
                  expect(w).toBeGreaterThanOrEqual(269.5);
                  expect(w).toBeLessThanOrEqual(340.5);
                  expect(h).toBeGreaterThanOrEqual(149.5);
                  expect(h).toBeLessThanOrEqual(185.5);
                  expect(x).toBeGreaterThanOrEqual(Math.max(artX, viewX) + 21);
                  const right = Math.min(artX + artW, viewX + viewWidth, ...f.controls.map(control => control[0]));
                  expect(x + w, 'the actual insert stays left of all launcher controls').toBeLessThanOrEqual(right - 23);
                  expect(y).toBeGreaterThanOrEqual(Math.max(artY, viewY) + 15);
                  expect(y + h).toBeLessThanOrEqual(Math.min(artY + artH, viewY + viewHeight) - 15);
                  expect(shot.protectedInk.length).toBeGreaterThan(0);
                  for (const [left, top, width, height] of shot.protectedInk) {
                    const intersectionW = Math.min(x + w, left + width) - Math.max(x, left);
                    const intersectionH = Math.min(y + h, top + height) - Math.max(y, top);
                    expect(Math.min(intersectionW, intersectionH), 'wide insert clears real ink, launcher, and nav').toBeLessThanOrEqual(1);
                  }
                }
              }
            }
            if (profile[0] === 390 && os === 'windows') {
              const matteFrames = live.filter(f => f.windowsMatte && f.windowsMatte.opacity >= .65 && f.windowsMatte.hash);
              const paints = [
                matteFrames.find(f => f.windowsMatte!.name === 'hand' && f.windowsMatte!.src === early.art[0].src),
                matteFrames.find(f => f.windowsMatte!.name === 'hand' && f.windowsMatte!.src === approved),
                matteFrames.find(f => f.windowsMatte!.name === 'answer' && f.windowsMatte!.src === approved),
              ];
              expect(paints.every(Boolean), 'the outside-art matte really paints hand, contact, and eyes from the approved pair').toBe(true);
              const [palm, contact, eyes] = paints.map(f => f!);
              expect(palm.at).toBeLessThan(contact.at);
              expect(contact.at).toBeLessThan(eyes.at);
              expect(new Set(paints.map(f => f!.windowsMatte!.hash)).size).toBe(3);
              expect(contact.windowsMatte!.crop).toBeTruthy();
              expect(eyes.windowsMatte!.crop).not.toEqual(contact.windowsMatte!.crop);
              for (const f of matteFrames) {
                const matte = f.windowsMatte!;
                const [x, y, w, h] = matte.box;
                const [artX, artY, artW, artH] = matte.art;
                const [vx, vy, vw, vh] = matte.viewport;
                expect(matte.inert && matte.noHit).toBe(true);
                expect(w).toBeGreaterThan(180);
                expect(h).toBeGreaterThanOrEqual(90);
                expect(Math.abs(x + w / 2 - artX - artW / 2)).toBeLessThanOrEqual(1);
                expect(x).toBeGreaterThanOrEqual(vx);
                expect(x + w).toBeLessThanOrEqual(vx + vw + 1);
                expect(y).toBeGreaterThanOrEqual(artY + artH + 7.5);
                expect(y + h).toBeLessThanOrEqual(Math.min(matte.caption[1] - 8, vy + vh) + .5);
                for (const [bx, by, bw, bh] of matte.blockers) {
                  expect(Math.min(Math.min(bx + bw, x + w) - Math.max(bx, x),
                    Math.min(by + bh, y + h) - Math.max(by, y)), 'matte never covers real controls, title, status, or artwork UI').toBeLessThanOrEqual(.5);
                }
                invariant([matte.box, matte.art, matte.caption], [palm.windowsMatte!.box, palm.windowsMatte!.art, palm.windowsMatte!.caption],
                  'the actual lower matte, before art, and caption remain fixed across the three shots');
                invariant(f.controls, early.controls, 'the actual matte never moves the OS launcher or CTA');
              }
              await expect(page.locator(hero + ' > canvas[data-cinema-matte="windows"]')).toHaveCount(0);
            }
            const awake = scene.locator(':scope > .art > img[data-cinema-retained="awake"]');
            await expect(scene).toHaveAttribute('data-ready', os);
            await expect(scene).toHaveAttribute('data-opening-pose', 'awake');
            await expect(awake).toHaveCount(1);
            await expect(awake).toHaveAttribute('aria-hidden', 'true');
            await expect(awake).toHaveAttribute('alt', '');
            expect(await awake.evaluate(el => (el as HTMLImageElement).currentSrc)).toBe(approved);
            await expect(base).toHaveCount(1);
            expect(await base.evaluate(el => (el as HTMLImageElement).currentSrc)).toBe(early.art[0].src);
            await expect(base).toHaveAttribute('alt', copy[lang][os === 'android' ? 'phase.openingAwakeAndroid' : 'phase.openingAwakeWindows']);
            expect(audit.awake()).toEqual([new URL(approved).pathname]);
          } else {
            expect(live).toEqual([]);
            expect(frames.some(f => f.prepared || f.decoded || f.opening || f.layer || f.windowsMatte)).toBe(false);
            expect(audit.awake()).toEqual([]);
            expect(await base.getAttribute('data-cinema-answer-android') ?? '').toBe('');
            expect(await base.getAttribute('data-cinema-answer-windows') ?? '').toBe('');
            await expect(base).not.toHaveAttribute('src');
            await expect(scene.locator('[data-cinema-retained]')).toHaveCount(0);
            await expect(scene.locator('[data-image-status="unavailable"]')).toHaveText(copy[lang]['phase.openingWithheld'], { useInnerText: true });
          }
          await expect(scene.locator('figcaption')).toHaveText(copy[lang]['phase.openingCaption'].replace('{os}', os === 'android' ? 'Android' : 'Windows'), { useInnerText: true });
          await expect(page.locator(title)).toHaveAccessibleName(expected);
          await expect(page.locator(title)).toHaveCSS('scale', 'none');
          await expect(page.locator(title)).toHaveCSS('translate', 'none');
        } finally { await context.close(); }
      });
    }
  }
});

type ReentryTravel = Array<{ before: number; end: number; delta: number }>;
type ReentryReceipt = {
  home: { event: KeyboardEvent; y: number };
  wheels: Array<{ event: WheelEvent; y: number; frames: Array<{ y: number; smooth: boolean }> }>;
};

async function watchNativeReentry(page: Page) {
  await page.addInitScript(() => {
    let visit: ReentryReceipt | undefined;
    let wheelTurn = 0;
    window.addEventListener('keydown', event => {
      if (event.key !== 'Home' || !event.isTrusted) return;
      visit = { home: { event, y: scrollY }, wheels: [] };
      Reflect.set(window, '__nativeResponseReentry', visit);
    }, { capture: true, passive: true });
    window.addEventListener('wheel', event => {
      const turn = ++wheelTurn;
      const arrival = visit;
      if (!arrival || arrival.wheels.length >= 2) return;
      const sample = { event, y: scrollY, frames: [] as Array<{ y: number; smooth: boolean }> };
      arrival.wheels.push(sample);
      const read = () => {
        if (visit !== arrival || wheelTurn !== turn) return;
        sample.frames.push({ y: scrollY, smooth: document.documentElement.dataset.phaseWheel === 'active' });
        if (sample.frames.length < 48) requestAnimationFrame(read);
      };
      requestAnimationFrame(read);
    }, { capture: true, passive: true });
  });
}

async function reachResponse(page: Page, order = 0, reentry?: ReentryTravel) {
  const size = page.viewportSize()!;
  await page.mouse.move(Math.round(size.width / 2), Math.round(size.height * .62));
  const target = page.locator(order === 0 ? firstCard : response + ' > .moments > article[data-order="1"]');
  const narrow = size.width <= 760;
  const needsPhotos = review && order === 0;
  const measure = () => target.evaluate((card, { narrow, needsPhotos, order }) => {
    const root = document.scrollingElement!;
    const dock = document.querySelector('.action-bar.docked')?.getBoundingClientRect();
    const mast = document.querySelector('.site-nav--persistent');
    const bandTop = mast && getComputedStyle(mast).position === 'sticky' ? Math.max(0, mast.getBoundingClientRect().bottom) : 0;
    const band = Math.min(innerHeight - 48, (dock?.top ?? innerHeight) - 2);
    const film = order === 0 ? card.parentElement?.parentElement
      ?.querySelector<HTMLElement>(':scope > figure[data-response-film]') : null;
    const aperture = film?.querySelector<HTMLElement>(':scope > [data-response-film-window]');
    const label = film?.querySelector<HTMLElement>(':scope > figcaption#response-film-label');
    if (aperture && label) {
      const a = aperture.getBoundingClientRect(), l = label.getBoundingClientRect();
      const bottom = Math.min(band, dock?.top ?? innerHeight, innerHeight) - 12;
      const distance = Math.max(a.bottom, l.bottom) - bottom;
      const reserved = film!.hasAttribute('data-response-film-reserved');
      const filmReady = (!reserved || (a.width >= 170 && a.height >= 96)) &&
        Math.min(a.top, l.top) >= bandTop && distance <= 0;
      return { y: root.scrollTop, max: root.scrollHeight - root.clientHeight, top: l.top, required: 0, exposed: 0,
        band, surface: true, hasPhotos: true, photoReady: filmReady, distance: distance + 4,
        cardTop: card.getBoundingClientRect().top };
    }
    const candidate = narrow ? Array.from(card.querySelectorAll(
      ':scope > figure > :is(.art:not(.failed),.image-fallback:not([hidden]))',
    )).find(node => {
      const rect = node.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0 && getComputedStyle(node).visibility === 'visible';
    }) : card;
    const rect = (candidate ?? card).getBoundingClientRect();
    const required = narrow && candidate ? Math.min(rect.height, Math.min(112, Math.max(12, Math.round(rect.height * .4))) + 8) : 22;
    const exposed = Math.max(0, Math.min(rect.bottom, band) - Math.max(rect.top, bandTop));
    const cardBox = card.getBoundingClientRect();
    const targets = !needsPhotos || narrow ? [card] : [card, card.parentElement!.querySelector(':scope > article[data-order="1"]')!];
    const geometry = needsPhotos ? targets.map(target => {
      const photo = target.querySelector<HTMLImageElement>(':scope > figure > .art:not(.failed) > img.wallpaper:not(.outgoing)');
      const r = photo?.getBoundingClientRect();
      if (!r || !photo?.complete || !photo.naturalWidth || getComputedStyle(photo).visibility !== 'visible' || !r.width || !r.height) return null;
      const width = Math.min(innerWidth, r.right) - Math.max(0, r.left);
      const bottom = band;
      const center = (r.top + r.bottom) / 2;
      const minimum = 90;
      const shown = Math.min(r.bottom, bottom) - Math.max(r.top, bandTop);
      return { ready: width >= 170 && shown >= minimum && center >= bandTop && center < bottom,
        distance: Math.max(r.top - bottom + minimum, center - bottom) };
    }) : [];
    const hasPhotos = needsPhotos && geometry.every(g => g !== null);
    const photoReady = hasPhotos && geometry.every(g => g!.ready);
    const distance = hasPhotos ? Math.max(...geometry.map(g => g!.distance)) + 4 : cardBox.top - band + 28;
    return { top: rect.top, y: root.scrollTop, max: root.scrollHeight - root.clientHeight, band,
      required, exposed, surface: !!candidate, hasPhotos, photoReady, distance, cardTop: cardBox.top };
  }, { narrow, needsPhotos, order });
  for (let step = 0; step < 40; step++) {
    let state = await measure();
    if (needsPhotos && !state.hasPhotos && state.cardTop <= state.band - 22) {
      await expect.poll(async () => (await measure()).hasPhotos, { message: 'real same-OS response photos decode at the native approach' }).toBe(true);
      state = await measure();
    } else if (!needsPhotos && narrow && !state.surface && state.exposed >= 22) {
      await expect.poll(async () => (await measure()).surface, { message: 'entered card exposes its real art plane or text fallback' }).toBe(true);
      state = await measure();
    }
    const arrived = needsPhotos ? state.photoReady :
      state.surface && (narrow ? state.exposed >= state.required : state.top <= state.band - 22);
    const exact = reentry !== undefined && reentry.length < 2;
    if (arrived && !exact) {
      expect(needsPhotos ? state.cardTop : state.top).toBeGreaterThan(0);
      return;
    }
    // Arrival at the standalone plate cannot hide either of the two native precedence receipts.
    const delta = exact ? 64 : Math.max(1, Math.min(64, Math.ceil(needsPhotos ? state.distance :
      state.top - state.band + state.required + (narrow ? 3 : 6))));
    const end = Math.min(state.y + delta, state.max);
    await page.mouse.wheel(0, delta);
    await expect.poll(() => page.evaluate(async ({ end, exact }) => {
      for (let i = 0; i < 3; i++) {
        await new Promise<void>(done => requestAnimationFrame(() => done()));
        if (document.documentElement.dataset.phaseWheel === 'active' || Math.abs(scrollY - end) > (exact ? 0 : 1)) return false;
      }
      return true;
    }, { end, exact })).toBe(true);
    if (exact) reentry!.push({ before: state.y, end, delta });
  }
  throw new Error('Real wheel never reached response card ' + order);
}

test('The native response crossing paints real GSAP photo crops and a separate Anime H2 cadence', async ({ page }, info) => {
  const lang = info.project.name === 'chromium-desktop' ? 'en' : 'vi';
  const profile = profiles(info).at(-1)!;
  const audit = requests(page);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await observe(page, profile, 'response');
  await watchNativeReentry(page);
  await navigate(page, lang, 'android');
  const heading = page.locator(h2);
  await expect(heading).toHaveAccessibleName(copy[lang]['phase.response']);
  expect((await get(page)).seen).toEqual({ starts: 0, typeStarts: 0 });
  const stacked = await page.locator(firstCard).evaluate(first => {
    const after = first.parentElement!.querySelector(':scope > article[data-order="1"]')!;
    return after.getBoundingClientRect().top > first.getBoundingClientRect().top + 2;
  });
  expect(stacked, 'native card layout remains responsive independently of the film').toBe(profile[0] <= 760);
  expect(audit.responsePhotos(), 'the first view cannot prime the offscreen pair').toEqual([]);
  const standalone = page.locator(response + ' > figure[data-response-film]');
  const aperture = standalone.locator(':scope > [data-response-film-window]');
  if (review) {
    await expect(standalone).toHaveAccessibleName(copy[lang]['phase.responseIllustration']);
    await expect(standalone.locator('xpath=following-sibling::*[1][contains(concat(" ", normalize-space(@class), " "), " moments ")]')).toHaveCount(1);
    await expect(aperture.locator(':scope > [data-response-film-note]')).toHaveText(copy[lang]['phase.responseIllustrationStatic']);
    await expect(aperture.locator('canvas,[data-gsap-cinema]')).toHaveCount(0);
  }
  await reachResponse(page);
  const initialFrames = await played(page, 'response');
  audit.packages();
  audit.noSpeculation();
  const live = initialFrames.filter(f => f.visible && f.elapsed !== undefined);
  const expected = { starts: review ? 1 : 0, typeStarts: 1 };
  const scene = page.locator(response + ' > .moments');
  const cues = page.locator('#companion_response [data-gsap-cinema="response"]');
  const closedFirst = scene.locator('article[data-order="0"]');
  if (review) {
    const names = ['before'];
    const exactPair = await scene.locator('article:is([data-order="0"],[data-order="1"]) > figure > .art > img.wallpaper:not(.outgoing)')
      .evaluateAll(nodes => nodes.map(node => {
        const photo = node as HTMLImageElement;
        return { src: new URL(photo.currentSrc).pathname, expected: new URL(photo.dataset.android!, document.baseURI).pathname,
          full: photo.dataset.fullAndroid ? new URL(photo.dataset.fullAndroid, document.baseURI).pathname : null,
          size: [photo.naturalWidth, photo.naturalHeight], ready: photo.complete && photo.naturalWidth > 0 };
      }));
    expect(exactPair).toHaveLength(2);
    for (const photo of exactPair) {
      expect(photo.ready).toBe(true);
      expect(photo.size).toEqual([840, 600]);
      expect(photo.src).toBe(photo.expected);
      if (photo.full && photo.full !== photo.expected) expect(audit.responsePhotos()).not.toContain(photo.full);
    }
    expect(audit.responsePhotos().sort()).toEqual(exactPair.map(photo => photo.expected).sort());
    expect(live.length).toBeGreaterThan(5);
    expect(live.every(f => f.engineVersion === '3.15.0' && f.noPointer && f.inert &&
      f.responsePaint?.shots.map(s => s.name).join(',') === names.join(','))).toBe(true);
    expect([...new Set(live.map(f => f.responsePaint!.beat))]).toEqual(['hand', 'contact', 'reaction', 'rest']);
    const milestones = ['hand', 'contact', 'reaction'].map(beat =>
      live.find(f => f.responsePaint!.beat === beat && (beat !== 'reaction' || (f.elapsed ?? 0) >= .55) &&
        f.responsePaint!.shots.some(s => s.name === 'before' && s.visible && s.signature && s.draw?.insideClip))!);
    expect(milestones.every(Boolean), 'the active photographic actor truly paints every cue').toBe(true);
    const [hand, contact, reaction] = milestones;
    {
      const nativeTitle = [copy[lang]['phase.before'], copy[lang]['phase.after']];
      const nativeNote = [copy[lang]['phase.sleep'], copy[lang]['phase.androidEyes']];
      const nativeAlt = [copy[lang]['phase.beforeAlt'], copy[lang]['phase.androidEyes']];
      const labelCopy = copy[lang]['phase.responseIllustration'];
      const firstLive = live[0].filmLayout!;
      const beforePlaying = initialFrames.findLast(f => f.at < live[0].at && !f.layer && f.filmLayout?.note)?.filmLayout;
      expect(beforePlaying, 'a native labelled note reserves its standalone chapter before playback').toBeTruthy();
      invariant(firstLive.boxes, beforePlaying!.boxes, 'starting the film does not reflow its reserved slot or original cards');
      invariant(firstLive.before, beforePlaying!.before, 'starting the film does not move original heading glyphs');
      expect(firstLive.before.length).toBeGreaterThan(0);
      const reference = live[0].responsePaint!.compact!;
      for (const f of live) {
        const film = f.responsePaint!;
        const compact = film.compact!;
        const layout = f.filmLayout!;
        expect(compact.form).toBe('standalone');
        expect(compact.tabTargets, 'the film adds no control, tab stop, or competing announcement').toBe(0);
        expect(compact.cards).toHaveLength(2);
        for (const [i, original] of compact.cards.entries()) {
          const ref = reference.cards[i];
          expect(original.title).toMatchObject({ text: nativeTitle[i], aria: null, exposed: true });
          expect(original.note).toMatchObject({ text: nativeNote[i], exposed: true });
          expect(original.title.ink.length).toBeGreaterThan(0);
          expect(original.note.ink.length).toBeGreaterThan(0);
          invariant([...original.title.ink, ...original.note.ink], [...ref.title.ink, ...ref.note.ink],
            'both native captions keep their actual line positions');
          expect(original.poster).toMatchObject({ alt: nativeAlt[i], clip: 'none', exposed: true, natural: [840, 600] });
          expect(new URL(original.poster.src).pathname).toBe(exactPair[i].expected);
          expect(original.poster.object).toBe(ref.poster.object);
          expect(original.poster.opacity).toBeGreaterThanOrEqual(.99);
          invariant([original.poster.box], [ref.poster.box], 'both original portraits remain physically unchanged');
        }
        expect(compact.label).toMatchObject({ count: 1, owner: 'A13', text: labelCopy, opacity: 1 });
        expect(compact.label!.ink.length).toBeGreaterThan(0);
        invariant(layout.boxes, firstLive.boxes, 'the standalone window, label, and original article layout stay fixed');
        const [lx, ly, lw, lh] = compact.label!.box;
        const [x, y, w, h] = film.shots[0].box;
        const [viewLeft, bandTop, viewWidth, bandHeight] = film.viewport;
        invariant([film.shots[0].box], [layout.boxes[2]], 'true painted canvas fills its own reserved aperture');
        expect(ly + lh).toBeLessThanOrEqual(y + 1);
        expect(w).toBeGreaterThanOrEqual(169.5);
        expect(h).toBeGreaterThanOrEqual(95.5);
        expect(Math.min(x, lx)).toBeGreaterThanOrEqual(viewLeft - 1);
        expect(Math.max(x + w, lx + lw)).toBeLessThanOrEqual(viewLeft + viewWidth + 1);
        expect(ly).toBeGreaterThanOrEqual(bandTop - 1);
        expect(y + h).toBeLessThanOrEqual(Math.min(bandTop + bandHeight, compact.dockTop) - 11);
        for (const [ox, oy, ow, oh] of layout.boxes.slice(3)) {
          for (const [px, py, pw, ph] of [[lx, ly, lw, lh], [x, y, w, h]]) {
            const overlapX = Math.min(px + pw, ox + ow) - Math.max(px, ox);
            const overlapY = Math.min(py + ph, oy + oh) - Math.max(py, oy);
            expect(Math.min(overlapX, overlapY), 'no part of the film or its label overlays either original photo or caption')
              .toBeLessThanOrEqual(1);
          }
        }
        for (const [tx, ty, tw, th] of compact.label!.ink) {
          expect(tx).toBeGreaterThanOrEqual(lx - 1);
          expect(ty).toBeGreaterThanOrEqual(ly - 1);
          expect(tx + tw).toBeLessThanOrEqual(lx + lw + 1);
          expect(ty + th).toBeLessThanOrEqual(ly + lh + 1);
        }
        if (f === reaction) expect(layout).toMatchObject({ ready: true, note: false });
      }
      await expect(scene.locator('[data-gsap-cinema="response"],canvas[data-response-film-still]')).toHaveCount(0);
      for (const [i, card] of [closedFirst, scene.locator('article[data-order="1"]')].entries()) {
        await expect(card.locator('.caption > h3')).toHaveAccessibleName(nativeTitle[i]);
        await expect(card.locator('.caption > p')).toHaveText(nativeNote[i], { useInnerText: true });
        await expect(card.locator('img.wallpaper:not(.outgoing)')).toHaveAccessibleName(nativeAlt[i]);
      }
      const held = aperture.locator(':scope > canvas[data-response-film-still="awake"]');
      await expect(held).toBeVisible();
      await expect(held).toHaveAttribute('data-motion-owner', 'A13');
      await expect(held).toHaveCSS('opacity', '1');
      await expect.poll(async () => (await get(page)).frames.at(-1)?.filmLayout?.keptSame).toBe(true);
      const afterPlaying = (await get(page)).frames.at(-1)!.filmLayout!;
      expect(afterPlaying).toMatchObject({ ready: true, note: false, keptSame: true });
      expect(afterPlaying.retained?.hash, 'the retained canvas keeps the actual open-eyes pixels').toBe(reaction.responsePaint!.shots[0].signature);
      expect(new URL(afterPlaying.retained!.src).pathname).toBe(exactPair[1].expected);
      invariant(afterPlaying.boxes, firstLive.boxes, 'retirement preserves the same static shot layout without an active layer');
      invariant(afterPlaying.before, firstLive.before, 'retirement does not move original heading glyphs');
    }
    expect(hand.elapsed!).toBeLessThan(contact.elapsed!);
    expect(contact.elapsed!).toBeLessThan(reaction.elapsed!);
    expect(contact.elapsed!).toBeGreaterThan(.18);
    expect(reaction.elapsed!).toBeGreaterThan(.38);
    for (const frame of milestones) {
      const film = frame.responsePaint!;
      expect(film.shots.map(s => s.name)).toEqual(names);
      film.shots.forEach(shot => {
        const [x, y, w, h] = shot.box;
        const draw = shot.draw!;
        expect(draw.natural).toEqual([840, 600]);
        expect(new URL(draw.src).pathname).toBe(exactPair[film.beat === 'hand' ? 0 : 1].expected);
        const [sx, sy, sw, sh] = draw.crop;
        expect(sx).toBeGreaterThanOrEqual(0);
        expect(sy).toBeGreaterThanOrEqual(0);
        expect(sw).toBeGreaterThan(0);
        expect(sh).toBeGreaterThan(0);
        expect(sx + sw).toBeLessThanOrEqual(draw.natural[0] + .01);
        expect(sy + sh).toBeLessThanOrEqual(draw.natural[1] + .01);
        {
          const [viewLeft, bandTop, viewWidth, bandHeight] = film.viewport;
          const boxLeft = Math.max(x, viewLeft), boxRight = Math.min(x + w, viewLeft + viewWidth);
          const boxTop = Math.max(y, bandTop), boxBottom = Math.min(y + h, bandTop + bandHeight - 12);
          expect(boxRight - boxLeft).toBeGreaterThanOrEqual(169.5);
          expect(boxBottom - boxTop, 'the separate inset stays physically visible above the live dock').toBeGreaterThanOrEqual(95.5);
          expect(draw.focal[0], 'actual source landmark stays inside the visible plate').toBeGreaterThanOrEqual(boxLeft + 7);
          expect(draw.focal[0]).toBeLessThanOrEqual(boxRight - 7);
          expect(draw.focal[1]).toBeGreaterThanOrEqual(boxTop + 7);
          expect(draw.focal[1], 'native drawn hand/eyes clear the live dock and viewport band by 12px').toBeLessThanOrEqual(boxBottom + 1);
        }
      });
      invariant(frame.controls, hand.controls, 'original response actions do not travel');
    }
    const fingerprintAt = (f: Frame) => f.responsePaint!.shots[0].signature;
    expect(new Set([fingerprintAt(hand), fingerprintAt(contact), fingerprintAt(reaction)]).size).toBe(3);
    await expect(cues).toHaveCount(0);
    for (const [i, original] of exactPair.entries()) {
      const still = scene.locator('article[data-order="' + i + '"] img.wallpaper:not(.outgoing)');
      expect(await still.evaluate(node => new URL((node as HTMLImageElement).currentSrc).pathname)).toBe(original.expected);
      await expect(still).toBeVisible();
    }
    await expect(scene.locator('article[data-order="0"] figcaption')).toBeVisible();
    await expect(scene.locator('article[data-order="0"] .playback button').filter({ visible: true })).not.toHaveCount(0);
    const speculative = await page.evaluate(({ at, src }) => performance.getEntriesByType('resource')
      .filter(item => item.startTime > at && src.includes(item.name)).map(item => item.name),
    { at: live[0].at, src: live[0].responsePaint!.compact!.cards.map(card => card.poster.src) });
    expect(speculative, 'no actor recopy triggers an image transfer').toEqual([]);
  } else {
    expect(live).toEqual([]);
    expect(initialFrames.some(f => f.layer || f.responsePaint)).toBe(false);
    expect(audit.awake()).toEqual([]);
    expect(audit.responsePhotos()).toEqual([]);
    await expect(standalone).toHaveCount(0);
    await expect(scene.locator('article[data-order="0"] .image-fallback')).toBeVisible();
  }
  verifyType(initialFrames, copy[lang]['phase.response'], 'response');
  await expect(heading).toHaveAccessibleName(copy[lang]['phase.response']);
  await expect(heading).toHaveCSS('scale', 'none');
  expect((await get(page)).seen).toEqual(expected);
  expect((await get(page)).stages).toHaveLength(expected.starts);

  async function returnThroughBoth(kind: 'Home' | 'Back') {
    await page.keyboard.press('Home');
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
    const travel: ReentryTravel = [];
    await reachResponse(page, 0, travel);
    expect(travel, kind + ': same two trusted wheels settle exactly at 64 and 128').toEqual([
      { before: 0, delta: 64, end: 64 }, { before: 64, delta: 64, end: 128 },
    ]);
    const receipt = await page.evaluate(() => {
      const visit = Reflect.get(window, '__nativeResponseReentry') as ReentryReceipt;
      return {
        home: { y: visit.home.y, key: visit.home.event.key, trusted: visit.home.event.isTrusted,
          prevented: visit.home.event.defaultPrevented },
        wheels: visit.wheels.map(({ event, y, frames }) => ({
          from: y, delta: event.deltaY, trusted: event.isTrusted, cancelable: event.cancelable,
          prevented: event.defaultPrevented, smooth: frames.some(frame => frame.smooth && frame.y >= y && frame.y <= y + 64),
          bounded: frames.some(frame => frame.smooth && frame.y > y && frame.y < y + 64),
        })),
      };
    });
    expect(receipt.home).toMatchObject({ key: 'Home', trusted: true, prevented: false });
    if (kind === 'Home') expect(receipt.home.y).toBeGreaterThan(0);
    expect(receipt.wheels, kind + ': native first gesture, actual bounded smoothing on the second').toEqual([
      { from: 0, delta: 64, trusted: true, cancelable: true, prevented: false, smooth: false, bounded: false },
      { from: 64, delta: 64, trusted: true, cancelable: true, prevented: true, smooth: true, bounded: true },
    ]);
  }
  await returnThroughBoth('Home');
  const afterHome = await get(page);
  expect(afterHome.seen).toEqual(expected);
  expect(afterHome.stages).toHaveLength(expected.starts);

  const beforeHistory = page.url();
  const clockOrigin = await page.evaluate(() => performance.timeOrigin);
  await page.locator(hero + ' .action-bar > a[data-download]').click();
  await page.waitForURL(url => url.pathname === '/' + lang + '/download/' && url.searchParams.get('platform') === 'android');
  await page.goBack({ waitUntil: 'domcontentloaded' });
  await expect(page).toHaveURL(beforeHistory);
  const preserved = await page.evaluate(() => performance.timeOrigin) === clockOrigin;
  await returnThroughBoth('Back');
  const afterBack = await get(page);
  expect(afterBack.seen).toEqual(preserved ? expected : { starts: 0, typeStarts: 0 });
  expect(afterBack.stages).toHaveLength(preserved ? expected.starts : 0);
  if (review) {
    const reserved = () => standalone.evaluate(node => node.hasAttribute('data-response-film-reserved'));
    const receipt = () => aperture.evaluate(node => {
      const original = node.parentElement!.nextElementSibling!;
      const elements = [node.parentElement!, node.parentElement!.querySelector('figcaption#response-film-label')!, node,
        ...original.querySelectorAll(':scope > article > figure > .art, :scope > article > .caption')];
      return { y: scrollY, boxes: elements.map((element): Bounds => {
        const r = element.getBoundingClientRect();
        return [r.left + scrollX, r.top + scrollY, r.width, r.height];
      }) };
    });
    const staticAudit = requests(page);
    const requireNoUnseenPhoto = async () => {
      const impressions = await scene.locator('article:is([data-order="0"],[data-order="1"]) > figure > .art').evaluateAll(nodes =>
        nodes.map(node => {
          const r = node.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight;
        }));
      for (const [i, kind] of ['before', 'after'].entries()) {
        if (!impressions[i]) expect(staticAudit.responsePhotos().filter(path => path.includes('_contact_' + kind))).toEqual([]);
      }
    };
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await navigate(page, lang, 'android');
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce');
    await requireNoUnseenPhoto();
    await reachResponse(page);
    const staticNote = aperture.locator(':scope > [data-response-film-note]');
    expect(await reserved()).toBe(false);
    const quietGeometry = await receipt();
    const quietHeight = quietGeometry.boxes[2][3];
    expect(quietHeight).toBeGreaterThan(0);
    expect(quietHeight).toBeLessThanOrEqual(72);
    expect(await staticNote.evaluate(el => {
      const range = document.createRange();
      range.selectNodeContents(el);
      const parent = el.parentElement!.getBoundingClientRect();
      const lines = [...range.getClientRects()].filter(r => r.width > 0 && r.height > 0);
      return lines.length > 0 && lines.every(r => r.left >= parent.left - 1 && r.right <= parent.right + 1 &&
        r.top >= parent.top - 1 && r.bottom <= parent.bottom + 1 && r.top >= 0 && r.bottom <= innerHeight);
    }), 'cold reduce has natural, actual readable note ink').toBe(true);
    await expect(standalone.locator('figcaption#response-film-label')).toHaveText(copy[lang]['phase.responseIllustration']);
    await expect(staticNote).toHaveText(copy[lang]['phase.responseIllustrationStatic']);
    await expect(staticNote).toBeInViewport();
    await expect(staticNote).toHaveCSS('opacity', '1');
    await expect(aperture.locator('canvas,[data-gsap-cinema]')).toHaveCount(0);
    expect(await aperture.evaluate(node => node.hasAttribute('data-response-film-ready'))).toBe(false);
    expect((await get(page)).seen).toEqual({ starts: 0, typeStarts: 0 });
    await requireNoUnseenPhoto();
    await expect(closedFirst.locator('.caption > h3')).toHaveAccessibleName(copy[lang]['phase.before']);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'normal');
    expect(await reserved()).toBe(false);
    const reenabled = await receipt();
    invariant(reenabled.boxes, quietGeometry.boxes, 'cold reduced-to-normal cannot reserve space on the same document');
    expect(reenabled.y).toBe(quietGeometry.y);
    await expect(staticNote).toHaveCSS('opacity', '1');
    expect((await get(page)).seen).toEqual({ starts: 0, typeStarts: 0 });
    await expect(aperture.locator('[data-gsap-cinema],canvas')).toHaveCount(0);
    await requireNoUnseenPhoto();

    const realAudit = requests(page);
    let observed: { beat: string; elapsed: number; source: string; draws: number; docY: number; boxes: Bounds[] } | undefined;
    let pairBefore: string[] = [];
    await page.exposeBinding('__q15ReduceDuringFilm', async (_source, state: NonNullable<typeof observed>) => {
      observed = state;
      pairBefore = realAudit.responsePhotos();
      await page.emulateMedia({ reducedMotion: 'reduce' });
    });
    await navigate(page, lang, 'android');
    await expect(standalone).toHaveAttribute('data-response-film-reserved');
    await reachResponse(page);
    await expect.poll(() => observed, { message: 'normal playback genuinely paints hand/contact before live reduction' }).toBeTruthy();
    expect(observed!.elapsed).toBeLessThan(.46);
    expect(observed!.beat).toBe('contact');
    expect(observed!.draws).toBeGreaterThan(0);
    expect(new URL(observed!.source).pathname).toMatch(/\/android_contact_(before|after)[^/]*\.webp$/);
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce');
    await expect(cues).toHaveCount(0);
    const rested = aperture.locator(':scope > canvas[data-response-film-still="awake"]');
    await expect(rested).toBeVisible();
    await expect(rested).toHaveCSS('opacity', '1');
    await expect.poll(async () => (await get(page)).frames.at(-1)?.filmLayout?.keptSame).toBe(true);
    const reducedPaint = (await get(page)).frames.at(-1)!.filmLayout!;
    expect(reducedPaint).toMatchObject({ ready: true, keptSame: true, note: false });
    expect(reducedPaint.retained?.hash).toBeTruthy();
    expect(reducedPaint.retained!.draws, 'exactly one new draw retires the contact frame into genuine open eyes').toBe(observed!.draws + 1);
    const finalPhoto = new URL(reducedPaint.retained!.src).pathname;
    expect(finalPhoto).toMatch(/\/android_contact_after[^/]*\.webp$/);
    expect(pairBefore).toContain(finalPhoto);
    expect(realAudit.responsePhotos()).toEqual(pairBefore);
    const current = await receipt();
    invariant(current.boxes, observed!.boxes, 'live reduction preserves the reserved aperture and original cards');
    expect(current.y).toBe(observed!.docY);
    await expect(standalone.locator('figcaption#response-film-label')).toHaveText(copy[lang]['phase.responseIllustration']);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'normal');
    await expect(cues).toHaveCount(0);
    const trace = await get(page);
    expect(trace.seen.starts).toBe(1);
    expect(trace.stages).toHaveLength(1);
    expect(trace.stages[0].removed! - trace.stages[0].inserted, 'media preference interrupts the stage before natural completion').toBeLessThan(760);
    expect(realAudit.responsePhotos()).toEqual(pairBefore);
    invariant((await receipt()).boxes, current.boxes, 'returning to normal does not disturb the reserved geometry');
  }
});

test('Live keyboard and reduction cancel both engines; restoring motion does not replay the same route', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await observe(page, [390, 844, 100], 'opening');
  for (const [action, os] of [['keyboard', 'android'], ['preference', 'windows'], ['matte-keyboard', 'windows']] as const) await test.step(action, async () => {
    await navigate(page, 'vi', os);
    await expect(page.locator(title + '[data-anime-type="opening"]')).toBeVisible();
    if (review && os === 'windows') await expect(page.locator(hero + ' > canvas[data-cinema-matte="windows"]')).toBeVisible();
    if (action !== 'preference') await page.keyboard.press('Escape');
    else await page.emulateMedia({ reducedMotion: 'reduce' });
    const opening = page.locator(hero + ' [data-gsap-cinema=opening]');
    await expect(opening).toHaveCount(0);
    await expect(page.locator(title)).not.toHaveAttribute('data-anime-type');
    await expect(page.locator(title + ' [data-anime-run]')).toHaveCount(0);
    const trace = await get(page);
    expect(trace.frames.some(f => f.layer && f.engineVersion === '3.15.0' && (f.elapsed ?? 0) > 0 && f.role === 'opening')).toBe(review);
    expect(trace.seen).toEqual({ starts: review ? 1 : 0, typeStarts: 1 });
    const scene = page.locator(hero + ' figure[data-home-opening]');
    await expect(scene.locator('[data-cinema-retained]')).toHaveCount(0);
    await expect(page.locator(hero + ' > canvas[data-cinema-matte="windows"]')).toHaveCount(0);
    await expect(scene).not.toHaveAttribute('data-opening-pose', 'awake');
    await expect(scene.locator('img.wallpaper')).toHaveAttribute('alt', copy.vi['phase.dozing']);
    await expect(page.locator(title)).toHaveCSS('scale', 'none');
    await expect(page.locator(title)).toHaveAccessibleName(copy.vi[os === 'android' ? 'phase.androidTitle' : 'phase.windowsTitle']);
    if (action !== 'preference') await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'normal');
    // A genuine native End remains available after the engine cleanup.
    await page.keyboard.press('End');
    await expect.poll(() => page.evaluate(() => {
      const s = document.scrollingElement!;
      return Math.abs(s.scrollHeight - s.clientHeight - s.scrollTop);
    })).toBeLessThanOrEqual(1);
    await page.keyboard.press('Home');
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
    await expect(opening).toHaveCount(0);
    await expect(scene.locator('[data-cinema-retained]')).toHaveCount(0);
    expect((await get(page)).seen).toEqual({ starts: review ? 1 : 0, typeStarts: 1 });
  });
});

test('Cold reduce and direct native hash never install opening motion or prevent scroll', async ({ page }) => {
  await observe(page, [390, 844, 100], 'opening');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const urls: string[] = [];
  page.on('request', request => urls.push(request.url()));
  await navigate(page, 'en', 'android');
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce');
  await expect(page.locator(title)).toHaveAccessibleName(en['phase.androidTitle']);
  await expect(page.locator(hero + ' [data-cinema-retained]')).toHaveCount(0);
  expect(urls.some(s => /_wallpaper_contact[^/]*\.webp$/i.test(new URL(s).pathname))).toBe(false);
  await page.keyboard.press('PageDown');
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(200);
  expect((await get(page)).seen).toEqual({ starts: 0, typeStarts: 0 });
  expect(urls.some(s => /phase-(?:gsap-cinema|anime-type)[^/]*\.js$/i.test(new URL(s).pathname))).toBe(false);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await navigate(page, 'vi', 'windows', '#device_comparison');
  await expect(page.locator('#device_comparison > h2')).toBeInViewport();
  await expect(page.locator('[data-gsap-cinema],[data-anime-type],[data-cinema-retained]')).toHaveCount(0);
  expect((await get(page)).seen).toEqual({ starts: 0, typeStarts: 0 });
  for (const media of [{ reducedMotion: 'reduce' }, { reducedMotion: 'no-preference', forcedColors: 'active' }] as const) {
    const audit = requests(page);
    await page.emulateMedia(media);
    await navigate(page, 'vi', 'windows');
    const base = page.locator(hero + ' figure[data-home-opening]');
    if (review) await expect(base).toHaveAttribute('data-ready', 'windows');
    await expect(page.locator(hero + ' > canvas[data-cinema-matte="windows"]')).toHaveCount(0);
    await expect(base.locator('img[data-cinema-retained]')).toHaveCount(0);
    expect((await get(page)).frames.some(f => f.windowsMatte)).toBe(false);
    expect((await get(page)).seen).toEqual({ starts: 0, typeStarts: 0 });
    expect(audit.awake()).toEqual([]);
  }
});

test.describe('Library-free JavaScript-off Home', () => {
  test.use({ javaScriptEnabled: false });
  test('EN and VI static heading paint and Guides work with no library or art startup', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const lang of ['en', 'vi'] as const) {
      await navigate(page, lang, 'windows');
      const heading = page.locator(title);
      await expect(heading).toHaveAccessibleName(copy[lang]['phase.androidTitle']);
      await expect(heading).toBeInViewport();
      await expect(heading).toHaveCSS('opacity', '1');
      await expect(page.locator('[data-gsap-cinema],[data-anime-type],[data-anime-run],[data-cinema-retained],canvas[data-cinema-matte="windows"]')).toHaveCount(0);
      await expect(page.locator(hero + ' figure[data-home-opening] img.wallpaper')).not.toHaveAttribute('src');
      await page.locator(hero + ' .image-fallback').getByRole('link', { name: copy[lang]['phase.seeGuide'], exact: true }).press('Enter');
      await page.waitForURL(url => url.pathname === '/' + lang + '/docs/' && url.hash === '#guides');
      await expect(page.locator('main #guides')).toHaveCount(1);
    }
  });
});

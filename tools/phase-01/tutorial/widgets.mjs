import { advance, buildRef, collection, copy, cueKey, shots, sources, validate, wallpaper } from './shots.mjs';

const paths = {
  heart: 'M12 21 3.6 12.6C-2 6.6 5.6-1.2 12 5.6 18.4-1.2 26 6.6 20.4 12.6Z',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0ZM15 15l6 6',
  filter: 'M3 7h5m4 0h9M3 17h10m4 0h4M8 4v6h4V4ZM13 14v6h4v-6Z',
  bell: 'M5 16V10a7 7 0 1 1 14 0v6l2 2H3ZM10 21h4',
  grid: 'M3 3h7v7H3ZM14 3h7v7h-7ZM3 14h7v7H3ZM14 14h7v7h-7Z',
  list: 'M3 6h2m3 0h13M3 12h2m3 0h13M3 18h2m3 0h13',
  arrow: 'M3 12h18m-7-7 7 7-7 7',
  back: 'M21 12H3m7-7-7 7 7 7',
  monitor: 'M2 4h20v13H2ZM12 17v4M8 21h8',
  moon: 'M20 15A9 9 0 0 1 9 3a9 9 0 1 0 11 12Z',
  sun: 'M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0ZM12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2',
  menu: 'M3 6h18M3 12h14M3 18h18',
  person: 'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21v-2c0-6 16-6 16 0v2Z',
  mic: 'M9 5a3 3 0 1 1 6 0v6a3 3 0 1 1-6 0ZM5 11a7 7 0 1 0 14 0M12 18v4',
  photo: 'M3 4h18v16H3ZM3 16l5-5 4 4 3-3 6 6M16 8h1',
  home: 'M3 11l9-8 9 8v10h-7v-7h-4v7H3Z',
  lock: 'M5 10h14v11H5ZM8 10V7a4 4 0 1 1 8 0v3',
  lab: 'M8 3h8M10 3v7L3 21h18L14 10V3M7 15h10',
  tick: 'M4 12l5 5L20 6',
  down: 'M6 9l6 6 6-6',
};
const icon = name => `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${paths[name]}"/></svg>`;

// Recreate the seeded VxLibraryProcessGrid drawing in logical units. No bitmap or app request.
function processGrid(seed, cols, rows, foreground) {
  let value = 2166136261;
  for (const c of seed) value = Math.imul(value ^ c.charCodeAt(0), 16777619);
  const next = () => {
    value = Math.imul(value ^ (value >>> 15), 1 | value);
    value ^= value + Math.imul(value ^ (value >>> 7), 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
  const inks = [['#00aeef', .32], ['#ed008c', .26], ['#fff000', .25], [foreground, .16]];
  let cells = '';
  for (let i = 0; i < cols * rows; i++) {
    const [fill, alpha] = next() > .91 ? inks[Math.floor(next() * 4)] : ['none', 0];
    cells += `<rect x="${i % cols}" y="${Math.floor(i / cols)}" width="1" height="1"
      vector-effect="non-scaling-stroke" fill="${fill}" fill-opacity="${alpha * .22}"/>`;
  }
  return `<svg class="texture" aria-hidden="true" viewBox="0 0 ${cols} ${rows}" preserveAspectRatio="none"
    stroke="${foreground}" stroke-width=".5" stroke-opacity=".11">${cells}</svg>`;
}

function header(title) {
  return `<div class="chrome mono">
    ${title === 'DETAIL' ? '<button type="button" class="narrow" aria-label="Back" data-target="back-arrow">' + icon('back') + '</button>' : '<span class="mark narrow"></span>'}
    <span class="desktop">${icon('menu')}</span><strong>${title}</strong>
    <span class="balance">0 VX</span><span>${icon('bell')}</span><span class="desktop theme">${icon('moon')}${icon('sun')}</span>
  </div>`;
}

function card(item) {
  const current = item.id === 'quiet-grid';
  const kind = item.type.toUpperCase();
  const action = current ? 'current' : 'select-' + item.type;
  return `<article class="object ${item.id}" data-item="${item.id}">
    <button type="button" class="open" data-target="${action}" aria-label="${item.title}, ${item.type}">
      <span class="art" aria-hidden="true">
        ${processGrid(item.type === 'character' ? item.id : 'lib-' + item.id, 8, 7, item.ink)}
        <span class="tag mono">${current ? 'ACTIVE NOW' : 'CLOUD OBJECT'}</span>
        <b>${item.initial}</b>
      </span>
      <span class="info">
        <span class="object-title"><span class="mono">${kind} / SYSTEM</span><strong>${item.title}</strong></span>
        <span class="meta mono">BY SYSTEM <span class="size">${item.size}</span></span>
        <span class="meta mono"><span class="chip">STILL</span>${icon('arrow')}</span>
      </span>
    </button>
    <button type="button" class="favorite" data-target="favorite" aria-label="Favorite: ${item.title}">${icon('heart')}</button>
  </article>`;
}

export function library() {
  // Empty favorites omit LibraryFavoritesSection but leave both ListView spacers intact.
  return header('LIBRARY') + `<div class="route">
    <div class="library-head">
      <div>
        <div class="headline">make the phone<br><span>feel like yours.</span></div>
        <p>A living collection of wallpapers and companions. Find what is ready, preview the whole composition, then apply without leaving the shell.</p>
      </div>
      <div class="stamp mono">3 OBJECTS<br>0 FAVORITES<br>QUARTZ ACTIVE</div>
    </div>
    <div class="filter">
      <div class="search">${icon('search')}<span>Search title, creator or feature.</span></div>
      <div class="filter-toggle">${icon('filter')}</div>
      <div class="filter-option mono">ALL TYPES ${icon('down')}</div>
      <div class="filter-option mono">ALL SOURCES ${icon('down')}</div>
      <div class="filter-option mono">FAVORITES ONLY <span class="switch"></span></div>
    </div>
    <div class="summary mono"><span>ALL OWNED OBJECTS / SYNCED</span><span>PULL TO REFRESH / MOBILE</span></div>
    <div class="toolbar mono"><strong>COLLECTION</strong><span>3 RESULTS</span>
      <span class="refresh">Refresh</span>
      <span class="active">${icon('grid')}</span><span>${icon('list')}</span>
    </div>
    <div class="grid">${collection.map(card).join('')}</div>
  </div>`;
}

export function actions() {
  return `<div class="actions"><span>Test Lab</span>
    <button type="button" data-target="open-apply">Apply wallpaper</button></div>`;
}

export function detail() {
  return header('DETAIL') + `<div class="subbar mono">
      <button type="button" data-target="back">${icon('back')} Library</button>
      <span><strong>${wallpaper.title}</strong>WALLPAPER DETAIL / LIVE CONFIGURATION</span><span>Reset</span>
    </div>
    <div class="detail">
      <div>
        <div class="preview signal-night" data-item="${wallpaper.id}">
          <div class="scene">
            ${processGrid('detail-lib-' + wallpaper.id, 10, 13, wallpaper.ink)}
            <b aria-hidden="true">${wallpaper.initial}</b>
            <div class="identity mono">WALLPAPER / SYSTEM<strong>${wallpaper.title}.</strong><span>BY SYSTEM · STILL</span></div>
          </div>
          <div class="ready"><div><strong>Ready to apply</strong><span class="mono">FILL · OPACITY 82% · BLUR 0PX</span></div><span class="mono">180 VX</span></div>
        </div>
        <div class="wide-actions"></div>
      </div>
      <div class="workspace">
        <div class="tabs mono">${['BACKGROUND','CHARACTER','EFFECTS','AUDIO','VOICE'].map(t => '<span>' + t + '</span>').join('')}</div>
        <div class="intro">
          <div><span class="mono">01 / BACKGROUND SURFACE</span><strong>tune atmosphere,<br>not decoration.</strong></div>
          <p>The preview stays visible while controls change. Primary adjustments are paired on wide screens and become full-width touch rows on mobile.</p>
        </div>
        <div class="ranges">
          <div class="setting">
            <div class="mono">OPACITY <span>82%</span></div>
            <p>Controls the wallpaper layer without dimming UI or companion text.</p>
            <div class="track opacity" aria-hidden="true"></div>
          </div>
          <div class="setting">
            <div class="mono">BLUR <span>0 PX</span></div>
            <p>Softens only the background plane; character edges remain precise.</p>
            <div class="track" aria-hidden="true"></div>
          </div>
        </div>
        <div class="setting">
          <div class="mono">LAYER MODE <span>FILL</span></div>
          <div class="modes mono"><span>FILL</span><span>FIT</span><span>DEPTH</span></div>
        </div>
      </div>
    </div>
    <div class="mobile-actions"></div>`;
}

export function companion() {
  // AppRoutes.companionName uses the CHAT shell title. No item is passed to openCompanion().
  return header('CHAT') + `<div class="empty">${icon('person')}
    <strong>No active companion</strong><p>Choose a companion before opening this profile.</p>
    <span>Refresh</span></div>`;
}

function tile(image, title, body, selected = false) {
  return `<div class="tile ${image}${selected ? ' chosen' : ''}">
    <span>${icon(image)}</span>
    <div><strong class="mono">${title}</strong><p>${body}</p></div>
    ${selected ? icon('tick') : ''}
  </div>`;
}

export function applyPanel(platform = 'android') {
  // This is a still of the configuration screen. No engine, microphone or OS actions.
  return `<div class="ghost">
      <button type="button" data-target="cancel-arrow" aria-label="Back">${icon('back')}</button>
      <strong>APPLY WALLPAPER</strong>${icon('mic')}
    </div>
    <div class="apply">
      <span class="mono">WALLPAPER</span>
      <div class="sample signal-night" aria-hidden="true">${processGrid('lib-' + wallpaper.id, 8, 7, wallpaper.ink)}S</div>
      <div class="tile" data-item="${wallpaper.id}"><span>V</span><div>
        <strong class="mono">${wallpaper.title.toUpperCase()}</strong><p>BY SYSTEM</p></div><small class="mono">STILL</small></div>
      <span class="mono">BACKGROUND LAYER</span>${tile('photo','NO BACKGROUND','Tap to choose an image')}
      ${platform === 'android' ? '<span class="mono">APPLY MODE</span>' +
        tile('home','HOME SCREEN','Apply to home screen only',true) +
        tile('lock','HOME + LOCK','Apply to both home and lock screens') : ''}
      <span class="mono">VOICE &amp; EXPRESSION</span>
      ${tile('lab','OPEN TEST LAB','Tune Voice, Emotion, and Live2D preview before apply.')}
      ${platform === 'windows' ? '<span class="mono">DESKTOP WALLPAPER</span><div class="windows-engine">' +
        '<div class="engine-summary"><span>' + icon('monitor') + '</span><div><strong class="mono">DESKTOP WALLPAPER</strong>' +
        '<p>Place your companion on the Windows desktop</p></div></div>' +
        '<strong class="engine-enable" aria-disabled="true">' + icon('monitor') + 'ENABLE WALLPAPER</strong></div>' : ''}
    </div>
    <div class="stop actions">
      <button type="button" data-target="cancel">CANCEL</button>
      <span aria-disabled="true">APPLY NOW</span>
    </div>`;
}

export function targetPoint(element) {
  const bounds = (element.querySelector('.art') ?? element).getBoundingClientRect();
  // Left of the specimen initial, below its status. Outside both favorite hit boxes.
  const x = element.classList.contains('open') ? .26 :
    element.dataset.target === 'open-apply' ? .16 : .5;
  return { x: bounds.left + bounds.width * x, y: bounds.top + bounds.height * .55 };
}

export function mountStudy() {
  const get = id => document.getElementById(id);
  const app = get('app');
  const compact = matchMedia('(max-width: 720px)');
  const wide = matchMedia('(min-width: 900px)');
  const params = new URLSearchParams(location.search);
  const platform = params.get('from') === 'windows' ? 'windows' : 'android';
  let locale = params.get('lang') === 'vi' ? 'vi' : 'en';
  let screen = 'library';
  let note = '';
  let origin = wallpaper;
  const views = { library, detail, apply: applyPanel, companion };
  // Only the interactive tracer gets editorial labels, never captured app chrome.
  const references = [
    ['library-refresh', '.toolbar > .refresh'],
    ['detail-reset', '.subbar > span:last-child'],
    ['detail-test-lab', ':is(.wide-actions,.mobile-actions) > .actions > span'],
    ['companion-refresh', '.empty > span'],
    ['apply-test-lab', '.apply > .tile.lab'],
  ];

  function annotate() {
    const msg = copy[locale];
    document.documentElement.lang = locale;
    document.title = locale === 'vi' ? 'VixieAI · Hướng dẫn sử dụng Library' : 'VixieAI · Library walkthrough';
    get('notice').textContent = msg.notice;
    get('language').textContent = locale === 'en' ? 'Tiếng Việt' : 'English';
    get('language').lang = locale === 'en' ? 'vi' : 'en';
    get('restart').textContent = msg.restart;
    const back = get('study-return');
    back.textContent = msg.returnToStoryboard;
    back.href = '/?player&platform=' + platform + '&lang=' + locale;
    const key = cueKey(app.dataset.branch, screen);
    get('cue').textContent = msg[key];
    get('caption').textContent = msg[note || key + 'Text'];
    get('source').textContent = sources[screen].split('#')[1] + ' · ' + buildRef.slice(0, 7);
    get('limit').textContent = msg.limit;
    app.setAttribute('aria-label', msg.app);
    for (const [kind, selector] of references) {
      for (const marker of app.querySelectorAll(selector)) {
        const host = kind === 'apply-test-lab' ? marker.querySelector(':scope > div') : marker;
        if (!host) continue;
        marker.dataset.studyReference = kind;
        let label = host.querySelector(':scope > [data-study-reference-label]');
        if (!label) {
          label = document.createElement('small');
          label.setAttribute('data-study-reference-label', '');
          host.append(label);
        }
        label.lang = locale;
        label.textContent = msg.referenceOnly;
      }
    }
  }

  function placeActions() {
    if (screen !== 'detail') return;
    // Mirror the two distinct Flutter guards. Do not invent a tablet fallback.
    app.querySelector('.mobile-actions').innerHTML = compact.matches ? actions() : '';
    app.querySelector('.wide-actions').innerHTML = wide.matches ? actions() : '';
    note = !compact.matches && !wide.matches ? 'gap' : '';
    annotate();
  }

  function show(next, moveFocus = true) {
    screen = next;
    note = '';
    app.dataset.screen = screen;
    app.dataset.branch = location.hash === '#character' ? 'character' : 'wallpaper';
    app.innerHTML = '<div lang="en">' + views[screen]() + '</div>';
    if (screen === 'library' && app.dataset.branch === 'character') {
      for (const button of app.querySelectorAll('button:not([data-target="select-character"])')) {
        button.disabled = true;
      }
    }
    placeActions();
    annotate();
    if (moveFocus) {
      app.tabIndex = -1;
      app.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
  }

  app.addEventListener('click', event => {
    const control = event.target.closest('button[data-target]');
    if (!control) return;
    const target = control.dataset.target;
    if (screen === 'library' && app.dataset.branch === 'character' && target !== 'select-character') {
      // A separate static study. Never splice this comparison into the wallpaper path.
      return;
    }
    if (target === 'favorite' || target === 'current') {
      note = target;
      annotate();
      return;
    }
    if (target === 'back' || target === 'back-arrow') return show('library');
    if (target === 'cancel' || target === 'cancel-arrow') return show('detail');
    if (screen === 'library') {
      origin = collection.find(item => item.id === control.closest('[data-item]').dataset.item);
    }
    show(advance(screen, target, origin));
  });
  get('language').addEventListener('click', () => {
    locale = locale === 'en' ? 'vi' : 'en';
    history.replaceState(null,'','/?lang=' + locale + '&from=' + platform + location.hash);
    annotate();
  });
  get('restart').addEventListener('click', () => show('library'));
  window.addEventListener('hashchange', () => show('library'));
  for (const query of [compact, wide]) query.addEventListener('change', placeActions);
  for (const lang of ['en', 'vi']) {
    for (const branch of ['wallpaper', 'character']) validate(shots(branch, lang), branch);
  }
  show('library', false);
}

if (typeof document !== 'undefined' && document.getElementById('study') &&
    !new URLSearchParams(location.search).has('player')) mountStudy();

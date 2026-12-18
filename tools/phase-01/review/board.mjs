// Local only. A frame owns its real CSS viewport; the board never scales one.
import { en, vi, revision, available } from '/fixture.mjs';
import { groups, groupIds, mountGroup, validateManifest } from '/groups.mjs';

const $ = (query, root = document) => root.querySelector(query);
const all = (query, root = document) => [...root.querySelectorAll(query)];
const variants = ['A-wide', 'A-close', 'B-wide', 'B-close', 'sketch', 'history'];
const query = new URLSearchParams(location.search);
const variant = query.get('cell');
const group = query.get('group');
const kind = query.get('kind');
const width = Number(query.get('width'));
const name = os => os === 'android' ? 'Android' : 'Windows';
const studyVariants = variants.slice(0, 4);
const stills = {contact_before:'beforeAlt',contact_after:'Eyes',quiet_workspace:'quietAlt'};
const initialOS = width => width === 390 ? 'android' : 'windows';
const html = document.documentElement;
const media = matchMedia('(prefers-reduced-motion: reduce)');
const study = { locale: 'vi', theme: 'light', os: 'auto', motion: 'still' };

function board() {
  const form = $('#controls');
  const control = key => form.elements.namedItem(key);
  if (innerWidth >= 1440) control('width').value = '1440';
  validateManifest(groups);
  const selection = document.createElement('label');
  const selector = document.createElement('select');
  for (const key of ['B-wide','B-close']) {
    control('study').querySelector('option[value='+key+']').textContent =
      'B · Continuous field / ' + (key==='B-wide'?'wide':'close') + ' safe crop';
  }
  selector.name = 'group';
  for (const {id,name} of groups) selector.add(new Option(id + ' · ' + name,id));
  selector.add(new Option('All ten groups','all'));
  for (const option of selector.options) option.defaultSelected = option.value === 'G02';
  selection.append('Comparison',selector);
  form.prepend(selection);
  const views = [];
  for (const {id:group,name} of groups) for (const treatment of group === 'G02' ? variants : ['history','sketch','proposal']) {
    for (const side of [390, 1440]) {
      const frame = document.createElement('iframe');
      const cell = document.createElement('article');
      const title = document.createElement('h2');
      const panel = document.createElement('div');
      const id = group + '-' + treatment + '-' + side;
      title.id = id;
      panel.className = 'pan';
      panel.setAttribute('role', 'region');
      panel.setAttribute('aria-labelledby', id);
      panel.tabIndex = 0;
      frame.width = side;
      frame.height = side === 390 ? 844 : 900;
      const url = (group === 'G02' ? '/?cell=' + treatment : '/?group=' + group + '&kind=' + treatment) + '&width=' + side;
      cell.dataset.key = id;
      panel.append(frame);
      cell.append(title, panel);
      $('#studies').append(cell);
      views.push({ frame, side, treatment, title, cell, group, name, url });
    }
  }

  function update() {
    const settings = Object.fromEntries(new FormData(form));
    html.dataset.theme = settings.theme;
    html.dataset.motion = settings.motion;
    const homeOnly = settings.group === 'G02';
    $('.scope').textContent = homeOnly
      ? 'G02 · Compare the hand, eyes, lighthouse and launcher. References stay as captured.'
      : 'Compare references and live proposals. Choose an example state inside each proposal.';
    if (settings.group==='all' || (homeOnly && ['all','B-wide','B-close'].includes(settings.study)))
      $('.scope').append(' B uses full-width Windows wallpaper at 1440 px. Android keeps a narrower portrait crop to protect eyes, hand and launcher.');
    for (const key of ['study','guides','missing','stress']) {
      control(key).disabled = !['G02','all'].includes(settings.group);
      control(key).closest('label').hidden = control(key).disabled;
    }
    for (const { cell, frame, title, treatment, side, group, name: titleName, url } of views) {
      const history = treatment === 'history';
      const sketch = treatment === 'sketch';
      const source = history ? 'aec4c95' : sketch ? '8894129' : revision;
      const locale = history && group === 'G02' ? 'en' : settings.locale;
      const theme = history || sketch ? 'light' : settings.theme;
      const os = sketch || settings.os === 'auto' ? initialOS(side) : settings.os;
      const state = history ? (group === 'G02' ? 'Reconstruction · portrait missing' : 'Gap · nearest historical entry') : sketch ? 'Original capture' :
        settings.missing || !available[os] ? 'Missing art' : 'Proposal';
      const label = [treatment, side + ' px', source, locale.toUpperCase(), theme,
        history ? (group === 'G02' ? 'original English only' : 'static reference') : name(os), state];
      if (group !== 'G02') {
        label.unshift(group, titleName);
        if (!history && !sketch) label.push('initial view');
      }
      if (group === 'G02' && !history && !sketch && settings.stress) label.push('B10 · VI');
      title.textContent = frame.title = label.join(' · ');
      Object.assign(cell.dataset, { revision: source, group, width: side, locale,
        theme, treatment, state, os: history ? 'none' : os });
      cell.hidden = !['all', group].includes(settings.group) ||
        (group === 'G02' && settings.group !== 'all' && !['all', treatment].includes(settings.study)) ||
        !['both', String(side)].includes(settings.width);
      if (!cell.hidden || group === 'G02') {
        if (!frame.hasAttribute('src')) frame.src = url;
        frame.contentWindow.postMessage(settings, location.origin);
      }
    }
    $('#readout').textContent = views.filter(v => !v.cell.hidden).length +
      ' visible · Actual CSS pixels. Scroll within a study to inspect its full width.';
  }
  window.addEventListener('message', e => {
    if (e.origin !== location.origin || !views.some(v => v.frame.contentWindow === e.source)) return;
    if (e.data === 'ready') e.source.postMessage(Object.fromEntries(new FormData(form)), location.origin);
    if (['android', 'windows'].includes(e.data)) control('os').value = e.data;
    else if (['en', 'vi'].includes(e.data)) control('locale').value = e.data;
    else return;
    update();
  });
  form.onchange = update;
  form.onreset = () => queueMicrotask(() => {
    update();
    views.forEach(v => { if (v.frame.hasAttribute('src')) v.frame.contentWindow.scrollTo(0, 0); });
  });
  update();
}

// Intrinsic landmark boxes (percentages of each original), not viewport guesses.
// These dozing stills have no pose travel. The outline includes the safety margin.
const landmarks = {
  android: { face: [58, 32, 22, 15], eyes: [61, 37, 17, 6],
    hand: [12, 55, 30, 12], contact: [12, 56, 4, 2], lighthouse: [35, 45, 6, 6] },
  windows: { face: [69, 23, 20, 30], eyes: [72, 31, 14, 11],
    hand: [35, 58, 21, 17], contact: [35, 59, 3, 4], lighthouse: [52, 42, 5, 10] }
};

function annotate() {
  const layer = $('.bounds');
  if (!layer) return;
  layer.replaceChildren();
  const art = $('.art');
  if (!study.guides || art.classList.contains('failed')) return;
  const img = $('.wallpaper');
  if (!img.naturalWidth || !art.clientWidth) return;
  const box = art.getBoundingClientRect();
  const picture = img.getBoundingClientRect();
  const cover = Math.max(picture.width / img.naturalWidth, picture.height / img.naturalHeight);
  const w = img.naturalWidth * cover, h = img.naturalHeight * cover;
  const [ox,oy] = getComputedStyle(img).objectPosition.split(' ').map(v => parseFloat(v) / 100);
  const left = picture.left - box.left + (picture.width - w) * ox;
  const top = picture.top - box.top + (picture.height - h) * oy;
  function mark(key, x, y, width, height) {
    const el = document.createElement('span');
    el.dataset.zone = key;
    if (key !== 'contact' && key !== 'eyes') el.textContent = key;
    Object.assign(el.style, { left: x + 'px', top: y + 'px', width: width + 'px', height: height + 'px' });
    layer.append(el);
  }
  for (const [key, [x, y, a, b]] of Object.entries(landmarks[html.dataset.os])) {
    mark(key, left + x * w / 100, top + y * h / 100, a * w / 100, b * h / 100);
  }
  const row = $('.launcher').getBoundingClientRect();
  mark('launcher', row.left - box.left, row.top - box.top, row.width, row.height);
}

function refresh() {
  if (variant === 'history') return;
  const locale = study.locale;
  const os = study.os === 'auto' ? initialOS(width) : study.os;
  html.lang = locale;
  if (variant === 'sketch') {
    const url = '/' + locale + '-home-' + width + '-opening.png';
    if ($('img').getAttribute('src') !== url) $('img').src = url;
    $('img').alt = '8894129 · ' + locale + ' · ' + width + ' px · ' + name(initialOS(width));
    return;
  }
  const t = key => (locale === 'vi' ? vi : en)['phase.' + key].replace('{os}', name(os));
  Object.assign(html.dataset, { theme: study.theme, os, variant,
    motion: media.matches ? 'still' : study.motion });
  html.toggleAttribute('data-guides', Boolean(study.guides));
  const h1 = $('h1');
  h1.lang = study.stress ? 'vi' : locale;
  h1.textContent = study.stress ? 'Đưa nhân vật về màn hình của bạn'.normalize('NFD') : t(os + 'Title');
  for (const el of all('[data-copy]')) el.textContent = t(el.dataset.copy);
  for (const el of all('[data-name]')) el.setAttribute('aria-label', t(el.dataset.name));
  $('.switch-language').textContent = locale === 'vi' ? 'English' : 'Tiếng Việt';
  $('.switch-language').lang = locale === 'vi' ? 'en' : 'vi';
  $('input[value=' + os + ']').checked = true;
  $('#gesture').textContent = t(os === 'android' ? 'after' : 'click');
  $('#reaction').textContent = t(os + 'Eyes');
  $('#menu-label').textContent = locale === 'vi' ? 'Trình đơn' : 'Menu';
  $('.closing-download').href = '/status?cell=' + variant + '&width=' + width +
    '&locale=' + locale + '&os=' + os + '&theme=' + study.theme;
  for (const still of all('[data-still]')) {
    const id = os + '-' + still.dataset.still;
    const alt = stills[still.dataset.still];
    const src = '/still-' + id + '.webp';
    still.alt = t(alt === 'Eyes' ? os + alt : alt);
    const absent = !available[id];
    still.hidden = absent;
    if (absent) still.removeAttribute('src');
    else if (still.getAttribute('src') !== src) still.src = src;
    still.parentElement.classList.toggle('still-absent', absent);
  }
  const img = $('.wallpaper');
  img.alt = t('dozing');
  const missing = study.missing || !available[os];
  const url = '/' + os + '.webp';
  if (missing) {
    img.removeAttribute('src');
    unavailable(true);
  } else if (img.getAttribute('src') !== url) {
    unavailable(false);
    img.src = url;
  }
  requestAnimationFrame(annotate);
}

function unavailable(value) {
  $('.art').classList.toggle('failed', value);
  $('.absent').hidden = !value;
}

function cell() {
  html.className = 'cell';
  html.lang = 'en';
  const refs = ['history', 'sketch'].includes(variant);
  document.body.replaceChildren(variant === 'sketch' ? document.createElement('img') :
    $(variant === 'history' ? '#history' : '#home').content.cloneNode(true));
  if (!refs) {
    function fillLauncher(launcher) {
      launcher.className = 'launcher';
      launcher.setAttribute('aria-hidden','true');
      for (const app of ['mail','image','globe','calendar','camera']) {
        const icon = document.createElement('img');
        icon.src = '/' + app + '.svg';
        icon.alt = '';
        launcher.append(icon);
      }
    }
    fillLauncher($('.launcher'));
    for (const image of all('[data-still]')) {
      const surface=document.createElement('div');
      surface.className='still-surface';
      const launch=document.createElement('div');
      fillLauncher(launch);
      image.before(surface);
      surface.append(image,launch);
      if (image.dataset.still !== 'quiet_workspace') {
        const pointer=document.createElement('img');
        pointer.className='pointer';
        pointer.src='/pointer.svg';
        pointer.alt='';
        pointer.setAttribute('aria-hidden','true');
        surface.append(pointer);
      }
    }
    $('.wallpaper').onerror = () => unavailable(true);
    $('.wallpaper').onload = annotate;
    $('.switch-language').onclick = () => select(study.locale === 'en' ? 'vi' : 'en');
    $('fieldset').onchange = event => select(event.target.value);
    const details = $('details');
    details.onkeydown = e => {
      if (e.key === 'Escape' && details.open) {
        details.open = false;
        $('summary', details).focus();
        e.preventDefault();
      }
    };
    details.addEventListener('focusout', e => {
      if (e.relatedTarget) {
        if (!details.contains(e.relatedTarget)) details.open = false;
      } else queueMicrotask(() => {
        if (!details.contains(document.activeElement)) details.open = false;
      });
    });
    $('details nav').onclick = e => {
      const link = e.target.closest('a');
      if (!link) return;
      details.open = false;
    };
    const watch=new ResizeObserver(annotate);
    watch.observe($('.art'));
    watch.observe($('.message'));
    media.addEventListener('change', refresh);
  }
  function select(value) {
    if (parent !== window) parent.postMessage(value, location.origin);
    else {
      study[['en','vi'].includes(value) ? 'locale' : 'os'] = value;
      refresh();
    }
  }
  if (parent !== window) {
    window.addEventListener('message', e => {
      if (e.origin !== location.origin || e.source !== parent) return;
      for (const key of ['locale','theme','motion','os','guides','missing','stress']) study[key] = e.data[key];
      refresh();
    });
    parent.postMessage('ready', location.origin);
  } else refresh();
  const section = location.hash && document.getElementById(location.hash.slice(1));
  if (section) requestAnimationFrame(() => section.focus());
}
function statusPage() {
  const locale = query.get('locale'), os = query.get('os'), theme = query.get('theme');
  if (!studyVariants.includes(variant) || ![390,1440].includes(width) ||
      !['vi','en'].includes(locale) || !['android','windows'].includes(os) || !['light','dark'].includes(theme)) return;
  const t = key => (locale === 'vi' ? vi : en)['phase.' + key].replace('{os}', name(os));
  html.className = 'cell';
  html.lang = locale;
  html.dataset.theme = theme;
  document.title = t('downloadTitle') + ' | VixieAI';
  document.body.replaceChildren($('#download').content.cloneNode(true));
  $('#local-status').textContent = locale === 'vi' ? 'Bản xem thử nội bộ' : 'Private status preview';
  $('#status-os').textContent = name(os);
  for (const el of all('[data-copy]')) el.textContent = t(el.dataset.copy);
  const back = '/?cell=' + variant + '&width=' + width;
  $('#back-to-study').href = back + '#cost_and_download';
  $('#recovery-guide').href = back + '#wallpaper_setup';
}
if (groupIds.includes(group) && group !== 'G02' && ['proposal','history','sketch'].includes(kind) && [390,1440].includes(width)) {
  const locale = ['G05','G07'].includes(group) && kind === 'proposal' ? query.get('locale') : null;
  const initial = ['en','vi'].includes(locale) ? {...study,locale} : study;
  const selected = mountGroup(group,kind,width,initial,{en,vi,available});
  if (parent !== window) {
    window.addEventListener('message', e => {
      if (e.origin === location.origin && e.source === parent) {
        const {locale,theme,motion,os}=e.data;
        if (['en','vi'].includes(locale) && ['light','dark'].includes(theme) &&
            ['auto','android','windows'].includes(os)) selected.receive({locale,theme,motion,os});
      }
    });
    parent.postMessage('ready',location.origin);
  }
} else if (location.pathname === '/status') statusPage();
else if (variants.includes(variant) && [390, 1440].includes(width)) cell();
else board();

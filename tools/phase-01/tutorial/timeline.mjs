import { actions, applyPanel, detail, library, targetPoint } from './widgets.mjs';
import { buildRef, endFrame, fps, pilotCopy, pilotShots, validatePilot } from './shots.mjs';

const byId = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const css = (element, props) => Object.assign(element.style, props);
const px = value => value + 'px';
const translate = (x,y) => 'translate(' + px(x) + ',' + px(y) + ')';
const frameCode = frame => String(frame).padStart(3, '0');

function loadLocalGsap() {
  return new Promise((resolve,reject) => {
    const script = document.createElement('script');
    script.src = './gsap.js';
    script.onload = () => window.gsap ? resolve(window.gsap) : reject(Error('Local GSAP did not initialize'));
    script.onerror = () => reject(Error('Local GSAP is unavailable'));
    document.head.append(script);
  });
}

async function mountPilot() {
  const platform = params.get('platform') ?? 'android';
  const locale = params.get('lang') ?? 'en';
  const aspect = params.get('aspect') ?? (platform === 'android' ? 'portrait' : 'landscape');
  const render = params.get('render') === '1';
  const sheet = Object.freeze(validatePilot(pilotShots(platform,locale)).map(Object.freeze));
  const text = pilotCopy[locale];
  const portrait = aspect === 'portrait';
  const [width,height] = portrait ? [1080,1920] : [1920,1080];
  const [appW,appH] = platform === 'android' ? [390,860] : [1200,810];
  const [viewX,viewY,viewW,viewH] = portrait ? [54,176,972,1288] : [96,156,1200,810];
  const copyBox = portrait
    ? {left:'54px', right:'54px', top:'1518px'}
    : {left:'1360px', right:'96px', top:'322px'};
  const pilot = byId('pilot');
  const capture = byId('capture');
  const viewport = byId('pilot-viewport');
  const plane = byId('pilot-plane');
  const preview = byId('pilot-preview');
  const inspection = byId('pilot-inspect');
  const platformName = platform === 'android' ? 'Android' : 'Windows';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  document.documentElement.lang = locale;
  document.title = 'VixieAI · ' + text.name;
  byId('study').hidden = true;
  pilot.hidden = false;
  byId('pilot-title').textContent = text.name;
  viewport.setAttribute('aria-label',text.previewRegion);
  const returnToControls = byId('pilot-return');
  returnToControls.textContent = text.returnToControls;
  returnToControls.hidden = render;
  returnToControls.addEventListener('click',() => {
    byId('pilot-seek').focus({preventScroll:true});
    byId('pilot-controls').scrollIntoView({block:'start',behavior:'instant'});
  });
  byId('pilot-variants').setAttribute('aria-label', text.variant);
  byId('pilot-edition').textContent = 'VIXIEAI / ' + platformName;
  byId('pilot-chip').textContent = text.simulation;
  byId('pilot-inspect-panel').hidden = render;
  inspection.textContent = text.inspect;
  byId('pilot-inspect-chip').textContent = text.simulation;
  byId('pilot-inspect-hint').textContent = text.inspectHint;
  byId('pilot-credit').textContent = text.credit + '  ·  ' + buildRef.slice(0,7);
  byId('pilot-board-title').textContent = text.transcript;
  byId('pilot-crop-note').textContent = text.cropNote;
  byId('pilot-frame').textContent = render ? text.frame : text.position;
  const link = (id, href, label, current = false, language) => {
    const anchor = document.createElement('a');
    anchor.href = href;
    anchor.textContent = label;
    if (language) {
      anchor.lang = language;
      anchor.hreflang = language;
    }
    if (current) anchor.setAttribute('aria-current','page');
    byId(id).append(anchor);
  };
  for (const p of ['android','windows']) {
    for (const l of ['vi','en']) {
      link('pilot-variants','/?player&platform=' + p + '&lang=' + l,
        (p === 'android' ? 'Android' : 'Windows') + ' · ' + (l === 'vi' ? 'Tiếng Việt' : 'English'),
        p === platform && l === locale,l);
    }
  }
  const tracer = '/?lang=' + locale + '&from=' + platform;
  link('pilot-links',tracer,text.tracer);
  link('pilot-links',tracer + '#character',text.companion);

  function storyboard(selectScene) {
    const board = byId('pilot-cards');
    board.replaceChildren();
    for (const shot of sheet) {
      const [instruction, caption] = text[shot.cueKey];
      const li = document.createElement('li');
      const heading = document.createElement(selectScene ? 'button' : 'strong');
      heading.textContent = instruction;
      if (selectScene && heading instanceof HTMLButtonElement) {
        heading.type = 'button';
        heading.value = shot.startFrame;
        heading.addEventListener('click',() => selectScene(shot.startFrame));
      }
      const description = document.createElement('p');
      description.textContent = caption;
      const evidence = document.createElement('small');
      evidence.textContent = text.source + ': ' + shot.sourceWidget + ' · f' + frameCode(shot.startFrame) + '–' + frameCode(shot.endFrame-1);
      li.append(heading,description,evidence);
      board.append(li);
    }
  }
  if (render) {
    for (const id of ['pilot-tools','pilot-board']) byId(id).hidden = true;
  } else {
    storyboard();
    for (const id of ['pilot-controls','pilot-preview']) byId(id).hidden = true;
  }
  try {
    const gsap = await loadLocalGsap();
    if (!render) {
      // The stage must participate in layout while its local fonts and targets are measured.
      preview.hidden = false;
    }
    const player = await initPlayback({
      gsap, platform, aspect, render, sheet, text, width, height, appW, appH,
      viewX, viewY, viewW, viewH, copyBox, pilot, capture, viewport, plane,
      preview, inspection, reduce, storyboard,
    });
    if (!render) {
      // Keep the full live transcript outside the preview and its stable control rows.
      preview.after(byId('pilot-status'));
      byId('pilot-controls').hidden = false;
    }
    return player;
  } catch (error) {
    preview.hidden = true;
    if (render) throw error;
    byId('pilot-controls').hidden = true;
    byId('pilot-hint').textContent = text.simulation + ' · ' + text.motionUnavailable;
    byId('pilot-status').textContent = '';
    storyboard();
    link('pilot-links',location.pathname + location.search,text.retry);
    return null;
  }
}

async function initPlayback({
  gsap, platform, aspect, render, sheet, text, width, height, appW, appH,
  viewX, viewY, viewW, viewH, copyBox, pilot, capture, viewport, plane,
  preview, inspection, reduce, storyboard,
}) {
  let inspecting = false;
  css(capture, {width:px(width), height:px(height), colorScheme:'light'});
  css(plane, {left:px(viewX), top:px(viewY), width:px(viewW), height:px(viewH)});
  css(capture.querySelector('.proof-copy'), copyBox);
  capture.dataset.platform = platform;
  capture.dataset.aspect = aspect;
  if (render) {
    capture.dataset.render = '';
  }
  const contain = Math.min(viewW / appW, viewH / appH);
  const deviceLeft = (viewW - appW * contain) / 2;
  const deviceTop = (viewH - appH * contain) / 2;
  const device = document.createElement('div');
  device.className = 'pilot-device film';
  device.lang = 'en';
  css(device,{
    width:px(appW),height:px(appH),left:px(deviceLeft),top:px(deviceTop),
    transform:'scale(' + contain + ')',
  });
  plane.append(device);

  function fit() {
    const available = pilot.clientWidth > 32 ? pilot.clientWidth - 32 : width;
    const scale = render ? 1 : inspecting ? 1 / contain : Math.min(1,available / width);
    const shownW = inspecting ? Math.min(available,width * scale) : width * scale;
    const shownH = inspecting ? Math.min(appH,Math.floor(innerHeight * .56)) : height * scale;
    css(viewport, {width:px(shownW), height:px(shownH)});
    capture.style.transform = 'scale(' + scale + ')';
  }
  fit();

  // Build each state once, measure in app logical pixels after local fonts settle.
  const scenes = new Map();
  const views = {library, preview:detail, action:detail, apply:() => applyPanel(platform)};
  for (const shot of sheet) {
    const scene = document.createElement('div');
    scene.className = 'pilot-scene';
    scene.dataset.shot = shot.id;
    const camera = document.createElement('div');
    camera.className = 'camera';
    if (shot.id === 'target') {
      scene.innerHTML = '<div class="hero-fallback"><span aria-hidden="true">S</span><strong>Sea Glass.</strong></div>';
    } else {
      camera.innerHTML = views[shot.id]();
      scene.append(camera);
      // Avoid a subpixel conic-gradient raster seam when Chromium unhides clips.
      const mark = camera.querySelector('.chrome .mark');
      if (mark) {
        mark.style.background = 'none';
        mark.innerHTML = '<svg viewBox="0 0 18 18" aria-hidden="true" shape-rendering="crispEdges">' +
          '<path fill="#00aeef" stroke="none" d="M0 0h9v9H0z"/><path fill="#ed008c" stroke="none" d="M9 0h9v9H9z"/>' +
          '<path fill="#fff000" stroke="none" d="M0 9h9v9H0z"/><path fill="#101010" stroke="none" d="M9 9h9v9H9z"/></svg>';
      }
      if (shot.id === 'preview' || shot.id === 'action') {
        const wrapper = camera.querySelector(appW <= 720 ? '.mobile-actions' : '.wide-actions');
        // Only the canonical Android compact or Windows wide source slot. Never create a middle-width fallback.
        if (appW <= 720 || appW >= 900) wrapper.innerHTML = actions();
        if (appW <= 720) {
          wrapper.classList.add('film-pinned');
          scene.append(wrapper);
        }
      }
      if (shot.id === 'apply') {
        const stop = camera.querySelector('.stop');
        stop.classList.add('film-pinned');
        scene.append(stop);
      }
    }
    let pointer;
    if (shot.targetId) {
      const target = scene.querySelector('[data-target="' + shot.targetId + '"]');
      pointer = document.createElement('span');
      pointer.className = 'film-pointer';
      pointer.innerHTML = platform === 'android' ? '<span class="tip ring"></span>' :
        '<span class="tip"><svg viewBox="0 0 21 25"><path d="M1 1L2 20L7.5 15.5L12 23.2L15.7 21L11.5 13.6L18.5 13.3Z"/></svg></span>';
      // Keep cursor and target within same scaling and scroll/camera ancestry.
      (target.closest('.camera') ?? target.closest('.film-pinned')).append(pointer);
    }
    device.append(scene);
    scenes.set(shot.id, {scene, camera, pointer});
  }
  await document.fonts.load('600 51px "IBM Plex Sans"', 'Mở màn hình Áp dụng');
  await document.fonts.load('600 26px "IBM Plex Mono"', 'VÍ DỤ MÔ PHỎNG');
  await document.fonts.ready;
  await Promise.all([...capture.querySelectorAll('img')].map(img => img.decode()));

  const pose = {};
  const timeline = gsap.timeline({paused:true});
  for (const shot of sheet) {
    const {scene,camera,pointer} = scenes.get(shot.id);
    const wrapper = camera.parentElement ? camera : scene;
    const base = wrapper.getBoundingClientRect();
    const sceneBase = scene.getBoundingClientRect();
    const visualScale = sceneBase.width / appW;
    const target = shot.targetId ? scene.querySelector('[data-target="' + shot.targetId + '"]') : null;
    let offset = 0;
    if (shot.id === 'library' && target) {
      const card = target.getBoundingClientRect();
      // Seat full card above the bottom edge before touch/click.
      offset = Math.min(0, Math.round(appH - (card.bottom - base.top) / visualScale - 22));
    }
    if (shot.id === 'action' && appW <= 720) offset = -4;
    if (shot.id === 'apply' && platform === 'windows') {
      const engine = camera.querySelector('.windows-engine').getBoundingClientRect();
      const footer = scene.querySelector('.stop').getBoundingClientRect().height / visualScale;
      offset = Math.min(0, Math.floor(appH - (engine.bottom - base.top) / visualScale - footer - 10));
    }
    const state = pose[shot.id] = {offset};
    if (!pointer) continue;
    const parent = pointer.parentElement.getBoundingClientRect();
    const tip = targetPoint(target);
    const x = (tip.x - parent.left) / visualScale;
    const y = (tip.y - parent.top) / visualScale;
    const initial = platform === 'android' ? {x,y,alpha:0,press:1.32} :
      {x:Math.max(20,x-90),y:Math.max(20,y-45),alpha:0,press:1};
    Object.assign(state, initial);
    const time = frame => frame / fps;
    const at = shot.actionFrame;
    const entry = at - (platform === 'android' ? 22 : 38);
    if (shot.id === 'action' && appW <= 720) {
      timeline.fromTo(state,{offset:0},{offset,duration:time(16), immediateRender:false,ease:'power2.inOut'},time(shot.startFrame+12));
    }
    timeline.fromTo(state,initial,{alpha:1,duration:time(4),immediateRender:false,ease:'none'},time(entry));
    if (platform === 'windows') {
      timeline.fromTo(state,{x:initial.x,y:initial.y},{x,y,duration:time(18),immediateRender:false,ease:'power2.out'},time(entry+12));
    }
    timeline.fromTo(state,{press:initial.press},{press:.83,duration:time(3),immediateRender:false,ease:'power2.in'},time(at-3));
    timeline.fromTo(state,{press:.83},{press:1,alpha:0,duration:time(4),immediateRender:false,ease:'power2.out'},time(at));
  }

  // Sample the paused GSAP timeline once in order. Seek reads immutable poses rather
  // than depending on GSAP property initialization or backwards tween history.
  const posesByFrame = [];
  for (let f = 0; f < endFrame; f++) {
    timeline.seek(f / fps, true);
    const cue = sheet.find(shot => f >= shot.startFrame && f < shot.endFrame);
    posesByFrame.push(Object.freeze({cue, pose:Object.freeze({...pose[cue.id]})}));
  }
  timeline.kill();

  const range = byId('pilot-seek');
  const output = byId('pilot-count');
  const preciseTime = render ? null : new Intl.NumberFormat(document.documentElement.lang,{
    minimumFractionDigits:2, maximumFractionDigits:2,
  });
  const timeCode = frame => {
    const seconds = Math.floor(frame/fps);
    return [Math.floor(seconds/60),seconds%60].map(part => String(part).padStart(2,'0')).join(':');
  };
  const durationCode = timeCode(endFrame);
  const playButton = byId('pilot-play');
  const replay = byId('pilot-replay');
  const nextButton = byId('pilot-next');
  let frame = 0, paused = true, raf = 0, current;
  let reduced = reduce.matches;
  function panToCue() {
    if (!inspecting || !current) return;
    const {scene} = scenes.get(current.id);
    const focal = current.targetId ? scene.querySelector('[data-target="' + current.targetId + '"]') :
      current.id === 'apply' && platform === 'android'
        ? scene.querySelector('.stop [aria-disabled="true"]')
        : scene.querySelector('.engine-enable, .identity, .chosen, .hero-fallback strong');
    if (!focal) return;
    const rect = focal.getBoundingClientRect();
    const port = viewport.getBoundingClientRect();
    viewport.scrollTo({
      left:viewport.scrollLeft + rect.left - port.left + (rect.width - viewport.clientWidth) / 2,
      top:viewport.scrollTop + rect.top - port.top + (rect.height - viewport.clientHeight) / 2,
      behavior:'instant',
    });
  }
  function seek(requested) {
    if (!render) reconcileMotion();
    if (!Number.isInteger(requested) || requested < 0 || requested >= endFrame) throw RangeError('Frame outside 0–464');
    const {cue,pose:state} = posesByFrame[requested];
    frame = requested;
    capture.dataset.frame = requested;
    capture.dataset.scene = cue.id;
    const {camera,pointer} = scenes.get(cue.id);
    camera.style.transform = translate(0,state.offset);
    if (pointer) {
      css(pointer,{transform:translate(state.x,state.y),opacity:state.alpha});
      pointer.firstElementChild.style.transform = 'scale(' + state.press + ')';
    }
    if (current !== cue) {
      current = cue;
      for (const [id,{scene}] of scenes) scene.hidden = id !== cue.id;
      const [instruction, caption] = text[cue.cueKey];
      byId('pilot-kicker').textContent = frameCode(sheet.indexOf(cue) + 1).slice(1) + ' / 05';
      byId('pilot-cue').textContent = instruction;
      byId('pilot-caption').textContent = cue.id === 'apply' ? text.boundary : caption;
      byId('pilot-status').textContent = instruction + ' ' + caption;
      byId('pilot-live-cue').textContent = instruction;
      panToCue();
      for (const button of byId('pilot-cards').querySelectorAll('button')) {
        if (Number(button.value) === cue.startFrame) button.setAttribute('aria-current','step');
        else button.removeAttribute('aria-current');
      }
    }
    range.value = frame;
    if (render) {
      range.setAttribute('aria-valuetext',text.frame + ' ' + frame + ' / 464');
      output.textContent = frameCode(frame) + ' / 464';
    } else {
      const position = timeCode(frame) + ' / ' + durationCode;
      if (output.textContent !== position) output.textContent = position;
      range.setAttribute('aria-valuetext',
        preciseTime.format(frame/fps) + ' ' + text.positionSeconds + ' ' + text.positionOf + ' ' +
        preciseTime.format(endFrame/fps) + ' ' + text.positionSeconds + '; ' +
        text.frame.toLowerCase() + ' ' + frame + ', ' + text.positionLastFrame + ' ' + (endFrame-1));
      syncControls();
    }
    return frame;
  }

  function syncControls() {
    const focus = document.activeElement;
    const terminal = frame === endFrame - 1;
    const atStart = frame === 0;
    playButton.disabled = reduced || terminal;
    replay.disabled = atStart;
    replay.toggleAttribute('data-reserved',atStart);
    nextButton.disabled = current?.nextState === null;
    if (focus === nextButton && nextButton.disabled) {
      range.focus({preventScroll:true});
    } else if (focus === replay && atStart) {
      (playButton.disabled ? range : playButton).focus({preventScroll:true});
    } else if (focus === playButton && playButton.disabled) {
      (terminal && !reduced ? replay : range).focus({preventScroll:true});
    }
  }

  function halt() {
    cancelAnimationFrame(raf);
    paused = true;
    playButton.textContent = text.play;
  }
  function inspect(mode) {
    if (render) return;
    halt();
    inspecting = mode;
    preview.toggleAttribute('data-inspect',mode);
    inspection.setAttribute('aria-pressed',String(mode));
    inspection.textContent = mode ? text.exitInspect : text.inspect;
    byId('pilot-inspect-hint').hidden = !mode;
    viewport.tabIndex = mode ? 0 : -1;
    viewport.setAttribute('aria-label',text.previewRegion + (mode ? '. ' + text.inspectHint : ''));
    fit();
    if (mode) {
      panToCue();
      preview.scrollIntoView({block:'start',behavior:'instant'});
      viewport.focus({preventScroll:true});
    } else {
      viewport.scrollTo(0,0);
      inspection.focus({preventScroll:true});
      inspection.scrollIntoView({block:'nearest',behavior:'instant'});
    }
  }
  inspection.addEventListener('click',() => inspect(!inspecting));
  preview.addEventListener('keydown',event => {
    if (inspecting && event.key === 'Escape') {
      event.preventDefault();
      inspect(false);
    }
  });
  function play() {
    if (!render) reconcileMotion();
    if (reduced || render || document.hidden || frame === endFrame-1) return;
    let start;
    const from = frame;
    paused = false;
    playButton.textContent = text.pause;
    function tick(now) {
      // Check before advancing a frame even if the preference event is delayed.
      reconcileMotion();
      if (document.hidden) halt();
      if (paused) return;
      start ??= now;
      const next = Math.min(endFrame-1, from + Math.floor((now-start) * fps / 1000));
      seek(next);
      if (next === endFrame-1) halt();
      else raf = requestAnimationFrame(tick);
    }
    raf = requestAnimationFrame(tick);
  }
  function jump(to) { halt(); seek(to); }
  function label(id, value, fn) {
    const el = byId(id);
    el.textContent = value;
    el.addEventListener('click',fn);
  }
  label('pilot-play',text.play,() => paused ? play() : halt());
  label('pilot-replay',text.replay,() => { jump(0); play(); });
  label('pilot-next',text.next,() => {
    const next = sheet.find(shot => shot.id === current.nextState);
    if (next) jump(next.startFrame);
  });
  range.addEventListener('input',() => jump(Number(range.value)));
  if (!render) storyboard(startFrame => {
    jump(startFrame);
    viewport.focus({preventScroll:true});
    (inspecting ? preview : viewport).scrollIntoView({block:'start',behavior:'instant'});
  });
  function reconcileMotion(force = false) {
    const next = reduce.matches;
    if (!force && reduced === next) return;
    reduced = next;
    replay.textContent = reduced ? text.restart : text.replay;
    byId('pilot-hint').textContent = reduced ? text.static : text.inert;
    if (reduced) halt();
    if (!render) syncControls();
  }
  reconcileMotion(true);
  seek(0);
  if (!render) {
    // Observe the preference while idle without polling or painting another control.
    const preferenceProbe = document.createElement('span');
    preferenceProbe.id = 'pilot-motion-probe';
    preferenceProbe.setAttribute('aria-hidden','true');
    pilot.append(preferenceProbe);
    const observer = new ResizeObserver(entries => {
      if (entries.some(entry => entry.target === preferenceProbe)) reconcileMotion();
      if (entries.some(entry => entry.target === pilot)) fit();
    });
    observer.observe(pilot);
    observer.observe(preferenceProbe);
    reduce.addEventListener('change',() => reconcileMotion());
    document.addEventListener('visibilitychange',() => {
      if (document.hidden) halt();
      else reconcileMotion();
    });
  }
  return {seek, sheet, get frame() { return frame; }};
}
if (params.has('player')) {
  const api = {};
  window.tutorial = api;
  api.ready = mountPilot().then(player => {
    if (!player) return false;
    api.seek = player.seek;
    api.sheet = player.sheet;
    Object.defineProperty(api,'frame',{get:() => player.frame});
    return true;
  });
  // A render caller still observes rejection through ready. Never draw a substitute frame.
  api.ready.catch(() => {});
}

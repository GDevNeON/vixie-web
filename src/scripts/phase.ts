import {releases} from './releases'
import {ease,installReferenceReveals,motion as reduced} from './reveals'
import {playback} from './playback'
import {devices, type Platform} from '../components/phase/content'

const root=document.documentElement
async function init(){
// Keep the original missing URL and its HTTP status when the static host serves 404.html.
if(document.body.hasAttribute('data-root-error') && /^\/vi(\/|$)/.test(location.pathname)){
  try{
    const response=await fetch('/vi/404/')
    const doc=new DOMParser().parseFromString(await response.text(),'text/html')
    if(doc.documentElement.lang==='vi' && doc.querySelector('[data-android-error]')){
      root.lang='vi'
      document.title=doc.title
      document.body.replaceChildren(...doc.body.childNodes)
      for(const meta of doc.head.querySelectorAll('meta[content]')){
        const current=document.head.querySelector<HTMLMetaElement>(meta.hasAttribute('property')?'meta[property="'+meta.getAttribute('property')+'"]':'meta[name="'+meta.getAttribute('name')+'"]')
        if(current && !current.media)current.content=meta.getAttribute('content')!
      }
    }
  }catch{/* Keep the server's recovery links when offline. */}
}
const phone=matchMedia('(max-width:760px)')
const theme=matchMedia('(prefers-color-scheme:dark)')
const sheet=document.querySelector<HTMLDialogElement>('#sheet')!
const slot=document.querySelector<HTMLElement>('.action-slot')!
const bar=slot.querySelector<HTMLElement>('.action-bar')!
const all=<T extends HTMLElement=HTMLElement>(selector:string)=>Array.from(document.querySelectorAll<T>(selector))
const remember=(key:string,value:string)=>{try{localStorage.setItem('vixie.'+key,value)}catch{/* Explicit URLs remain functional. */}}
const current=()=>root.dataset.os as Platform
const anchors=all<HTMLAnchorElement>('a[href^="/"]')
const openers=all<HTMLButtonElement>('[data-menu]')
const arrival=new URL(location.href)
const resume=arrival.searchParams.has('resume')
let reveals:ReturnType<typeof installReferenceReveals> | undefined
const resetPlayback=playback(img=>{reveals?.settle(img);endSwap(img)})
let opener = openers[0]
let sheetMotion: Animation | undefined
let manualFallback = false
let returnToTrigger = true
let inlineReturn = 0
const visible = (el: HTMLElement) => !!el.getClientRects().length && getComputedStyle(el).visibility === 'visible'
const visibleOpener = () => opener && visible(opener) ? opener : openers.find(visible)
function showMenu(trigger: HTMLButtonElement, animate = true) {
  if (sheet.open || sheet.hasAttribute('open')) return
  opener = trigger
  returnToTrigger = true
  sheetMotion?.cancel()
  try {
    sheet.showModal()
  } catch {
    // When the browser cannot provide a focus-managed modal, keep the
    // ordinary links in the document's natural tab and scrolling order.
    inlineReturn = scrollY
    manualFallback = true
    sheet.setAttribute('data-inline','')
    sheet.setAttribute('open','')
    sheet.setAttribute('aria-modal','false')
  }
  for (const button of openers) button.setAttribute('aria-expanded', String(button === trigger))
  const first = sheet.querySelector<HTMLButtonElement>('[data-close]')!
  if (manualFallback) sheet.scrollIntoView({block:'start'})
  first.focus({ preventScroll: true })
  if (animate && !manualFallback && !document.hidden && !reduced.matches && sheet.animate) {
    sheetMotion = sheet.animate([{ transform: 'translateY(12px)' }, { transform:'none' }], { duration:180, easing:ease })
    sheetMotion.id = 'vixie:sheet'
  }
}
function dismiss(restore = true) {
  if (!sheet.hasAttribute('open')) return
  returnToTrigger = restore
  sheetMotion?.cancel()
  if (!manualFallback) {
    sheet.close()
  } else {
    sheet.removeAttribute('open')
    sheet.removeAttribute('data-inline')
    sheet.removeAttribute('aria-modal')
    manualFallback = false
    if (restore) scrollTo(0, inlineReturn)
    afterClose()
  }
}
function restoreShellFocus(target: HTMLElement) {
  target.focus({ preventScroll:true })
  const r = target.getBoundingClientRect()
  if (r.y < 6 || r.bottom > innerHeight - 6) target.scrollIntoView({ block:'nearest' })
}
function afterClose() {
  if (sheet.hasAttribute('open')) return
  for (const button of openers) button.setAttribute('aria-expanded','false')
  if (returnToTrigger) {
    dock()
    const target = visibleOpener()
    if (target) restoreShellFocus(target)
  }
}
openers.forEach(b => b.onclick = event => showMenu(b, event.detail !== 0))
sheet.oncancel = event => { event.preventDefault(); dismiss() }
sheet.onclose = afterClose
sheet.onkeydown = event => {
  if (manualFallback) {
    if (event.key === 'Escape') { event.preventDefault(); dismiss() }
    return
  }
  if (event.key !== 'Tab' || event.metaKey || event.altKey || event.ctrlKey) return
  // Include exactly one stop per native radio group. Do not send a focused
  // dialog control into the browser chrome at the first or last Tab.
  const stops = [...sheet.querySelectorAll<HTMLElement>('a[href],button:enabled,input:checked:enabled')].filter(visible)
  const first = stops[0], last = stops.at(-1)
  const from = document.activeElement
  if (from === (event.shiftKey ? first : last)) {
    event.preventDefault()
    ;(event.shiftKey ? last : first)?.focus()
  }
}
sheet.onclick = event => {
  if (!(event.target instanceof Element)) return
  if (event.target.closest('[data-close]')) { dismiss(); return }
  if (event.target === sheet && !manualFallback) {
    const r = sheet.getBoundingClientRect()
    if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) dismiss()
    return
  }
  const link = event.target.closest<HTMLAnchorElement>('a[href]')
  if (!link || link.hasAttribute('data-language') || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
  const url = new URL(link.href)
  const target = url.origin === location.origin && url.pathname === location.pathname && url.hash
    ? document.getElementById(url.hash.slice(1)) : null
  dismiss(false)
  if (target) {
    event.preventDefault()
    history.pushState(history.state,'',url)
    target.scrollIntoView({ block:'start' })
    if (!target.hasAttribute('tabindex')) {
      target.tabIndex = -1
      target.addEventListener('blur', () => target.removeAttribute('tabindex'), { once:true })
    }
    target.focus({preventScroll:true})
  }
}
root.setAttribute('data-shell-ready','')
function appearance(){
  const dark = root.dataset.theme === 'dark' || (root.dataset.theme === 'system' && theme.matches)
  if (dark === root.classList.contains('dark')) return
  // Set ink and paper in the same style change, not two low-contrast tweens.
  root.setAttribute('data-instant-paint','')
  root.classList.toggle('dark', dark)
  void getComputedStyle(document.body).color
  root.removeAttribute('data-instant-paint')
}
theme.onchange=appearance
for(const input of all<HTMLInputElement>('[name=theme]')){
  input.checked=input.value===root.dataset.theme
  input.onchange=()=>{
    root.dataset.theme=input.value
    remember('theme',input.value)
    appearance()
  }
}
function setLinks(os:Platform){
  for(const a of anchors){
    const url=new URL(a.href)
    if(a.hasAttribute('data-language')){
      url.search=location.search
      url.pathname=location.pathname.replace(/^\/(en|vi)(?=\/|$)/,'/'+a.lang)
      if(url.pathname==='/'+a.lang)url.pathname+='/'
      if(!url.pathname.startsWith('/'+a.lang+'/'))url.pathname='/'+a.lang+'/404/'
      url.hash=location.hash
    }
    url.searchParams.set('platform',os)
    a.setAttribute('href',url.pathname+url.search+url.hash)
    if(a.hasAttribute('data-download'))a.setAttribute('aria-label',a.textContent!.trim()+' · '+devices[os])
  }
}
const slides=all<HTMLImageElement>('img[data-android]')
const groups=all<HTMLInputElement>('.platforms input')
type Cut = { old: HTMLImageElement; seam: HTMLElement; effects: Animation[] }
const swaps = new Map<HTMLImageElement, Cut>()
let generation = 0
let visualTurn = 0
function endSwap(img: HTMLImageElement) {
  const swap = swaps.get(img)
  if (!swap) return
  swaps.delete(img)
  for (const effect of swap.effects) {
    effect.oncancel = effect.onfinish = null
    effect.cancel()
  }
  swap.old.remove()
  swap.seam.remove()
}

// Capture only the previously decoded plane. The live image and its native
// device cues always change as one unit, never a monitor stretching into a phone.
function capturePlane(img: HTMLImageElement) {
  const rect = img.getBoundingClientRect()
  if (!img.naturalWidth || !rect.width || !rect.height ||
      rect.bottom <= 0 || rect.top >= innerHeight || rect.left >= innerWidth || rect.right <= 0) return
  const old = new Image()
  old.alt = ''
  old.className = 'outgoing'
  old.dataset.motionOwner = 'A11'
  old.setAttribute('aria-hidden', 'true')
  old.style.width = rect.width + 'px'
  old.style.height = rect.height + 'px'
  old.style.objectPosition = getComputedStyle(img).objectPosition
  old.src = img.currentSrc
  return old
}

// The exported focal point describes the uncropped original. Project it
// through cover + object-position before placing the seam on the new art.
function matchCut(img: HTMLImageElement, old: HTMLImageElement, os: Platform, width: number, height: number) {
  const art = img.parentElement!
  const box = img.getBoundingClientRect()
  if (!box.width || !box.height || !width || !height) return
  const [fx, fy] = (img.getAttribute('data-focus-' + os) ?? '').split(',').map(Number)
  const [px, py] = getComputedStyle(img).objectPosition.split(' ').map(value => parseFloat(value) / 100)
  if (![fx, fy, px, py].every(Number.isFinite)) return
  const scale = Math.max(box.width / width, box.height / height)
  const x = (box.width - width * scale) * px + fx * width * scale / 100
  const y = (box.height - height * scale) * py + fy * height * scale / 100
  if (x < 8 || x > box.width - 8 || y < 8 || y > box.height - 8) return

  // A small clipped sliver retires at the original dimensions. Never let
  // a full stale portrait or launcher linger behind the new simulation label.
  const left = (box.width - parseFloat(old.style.width)) / 2
  const top = (box.height - parseFloat(old.style.height)) / 2
  old.style.left = left + 'px'
  old.style.top = top + 'px'
  const strip = [
    y - top - 8, parseFloat(old.style.width) - (x - left + 4),
    parseFloat(old.style.height) - (y - top + 8), x - left - 4,
  ]
  old.style.clipPath = 'inset(' + strip.map(edge => edge + 'px').join(' ') + ')'
  const seam = document.createElement('span')
  seam.className = 'match-seam'
  seam.dataset.motionOwner = 'A11'
  seam.setAttribute('aria-hidden', 'true')
  seam.style.left = x + 'px'
  seam.style.top = y + 'px'
  art.append(old, seam)
  const cut: Cut = { old, seam, effects: [] }
  swaps.set(img, cut)
  const retire = () => {
    if (swaps.get(img) === cut) endSwap(img)
  }
  try {
    const timing = { duration: 180, easing: ease }
    const fade = old.animate([{ opacity: .45 }, { opacity: 0 }], timing)
    fade.id = 'vixie:match-cut'
    cut.effects.push(fade)
    const travel = x > box.width / 2 ? 8 : -8
    const sweep = seam.animate([{ transform: 'none', opacity: 1 },
      { transform: 'translateX(' + travel + 'px)', opacity: 0 }], timing)
    sweep.id = 'vixie:match-seam'
    cut.effects.push(sweep)
    sweep.onfinish = sweep.oncancel = fade.oncancel = retire
  } catch {
    // The committed still is sufficient on partial animation implementations.
    retire()
  }
}
// A selected OS and the still on screen are distinct until decoding succeeds.
// Keep the old crop, launcher, caption and alt together in the meantime.
const decoding=new Map<HTMLImageElement,HTMLImageElement>()
let pictureObserver:IntersectionObserver | undefined
function cancelPictures(){
  generation++
  pictureObserver?.disconnect()
  pictureObserver=undefined
  for(const [displayed,candidate] of decoding){
    if(candidate!==displayed)candidate.removeAttribute('src')
  }
  decoding.clear()
}
function markSettled(scene:HTMLElement,os:Platform){
  scene.dataset.picture=os
  delete scene.dataset.pending
  scene.removeAttribute('aria-busy')
}
// A portrait can finish decoding after Tab reached the link beneath a
// landscape. Keep that visible focus in view, without pulling a reader
// back to an offscreen target when a late image settles.
function preserveFocusBelow(scene: HTMLElement) {
  const target = document.activeElement
  if (!(target instanceof HTMLElement) || !target.matches(':focus-visible') ||
      !(scene.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_FOLLOWING) ||
      !bar.classList.contains('docked') || sheet.open || bar.contains(target)) return
  const rect = target.getBoundingClientRect()
  if (rect.top >= bar.getBoundingClientRect().top || rect.bottom <= 0) return
  requestAnimationFrame(() => {
    if (document.activeElement === target) clearBottom(target, true)
  })
}
function showFallback(img:HTMLImageElement,os:Platform){
  endSwap(img)
  const art=img.parentElement!
  const scene=art.parentElement!
  preserveFocusBelow(scene)
  const fallback=scene.querySelector<HTMLElement>('.image-fallback')!
  img.alt=img.getAttribute('data-alt-'+os)??''
  img.removeAttribute('src')
  delete scene.dataset.ready
  art.classList.add('failed')
  fallback.querySelector<HTMLElement>('[data-description]')!.textContent=img.alt
  fallback.hidden=false
  markSettled(scene,os)
}
async function swapPicture(img:HTMLImageElement,os:Platform,version:number){
  const src=img.dataset[os]
  if(!src || version!==generation)return
  const art=img.parentElement!
  const scene=art.parentElement!
  const alt=img.getAttribute('data-alt-'+os)??''
  const turn = visualTurn
  const candidate=img.getAttribute('src')===src ? img : new Image()
  decoding.set(img,candidate)
  try {
    if(candidate!==img)candidate.src=src
    await candidate.decode()
    if(!candidate.naturalWidth)throw Error('Empty wallpaper')
  }catch{
    if(version===generation)showFallback(img,os)
    return
  }finally{
    if(decoding.get(img)===candidate)decoding.delete(img)
  }
  if(version!==generation)return
  reveals?.settle(img)
  const old = candidate !== img && turn === visualTurn && !document.hidden &&
    !reduced.matches && typeof img.animate === 'function' && scene.dataset.ready
    ? capturePlane(img) : undefined
  preserveFocusBelow(scene)
  img.alt = alt
  if (candidate !== img) img.src = src
  art.classList.remove('failed')
  scene.querySelector<HTMLElement>('.image-fallback')!.hidden = true
  scene.dataset.ready = os
  markSettled(scene,os)
  if (old) matchCut(img, old, os, candidate.naturalWidth, candidate.naturalHeight)
}
function requestPictures(os:Platform){
  cancelPictures()
  const version=generation
  // Observe the figure, not the image: a failed or unassigned image can be
  // invisible and must still recover when the visitor chooses the other OS.
  if('IntersectionObserver' in window){
    pictureObserver=new IntersectionObserver((entries,observer)=>{
      if(version!==generation)return
      for(const entry of entries){
        if(!entry.isIntersecting)continue
        observer.unobserve(entry.target)
        const img=entry.target.querySelector<HTMLImageElement>('img.wallpaper[data-android]')
        if(img)void swapPicture(img,os,version)
      }
    })
  }
  for(const img of slides){
    endSwap(img)
    const scene=img.closest<HTMLElement>('[data-scene]')!
    const src=img.dataset[os]
    // The inline hero handler covers the gap before this module arrives.
    img.onload=img.onerror=null
    const unavailable=scene.dataset.unavailable===os
    delete scene.dataset.unavailable
    if(!src || unavailable){
      showFallback(img,os)
      continue
    }
    if(img.getAttribute('src')===src && img.complete && img.naturalWidth){
      scene.dataset.ready=os
      markSettled(scene,os)
      continue
    }
    scene.dataset.pending=os
    scene.setAttribute('aria-busy','true')
    if(!scene.dataset.ready){
      if(img.getAttribute('src')!==src)img.removeAttribute('src')
      scene.dataset.picture=os
      img.alt=img.getAttribute('data-alt-'+os)??''
      img.parentElement!.classList.remove('failed')
      scene.querySelector<HTMLElement>('.image-fallback')!.hidden=true
    }
    if(pictureObserver && !scene.classList.contains('opening'))pictureObserver.observe(scene)
    else void swapPicture(img,os,version)
  }
}
function selectPlayback(os:Platform){
  resetPlayback()
  const panel=document.querySelector<HTMLElement>('.playback')
  if(!panel)return
  const before=document.querySelector<HTMLImageElement>('.contact_before img.wallpaper')
  const after=document.querySelector<HTMLImageElement>('.contact_after img.wallpaper')
  const available=!!(before?.dataset[os] && after?.dataset[os] && after.getAttribute('data-full-'+os))
  panel.hidden=!available
  panel.querySelector<HTMLButtonElement>('[data-play]')!.disabled=!available
}
function select(os:Platform,manual=false){
  root.dataset.os=os
  groups.forEach(input=>input.checked=input.value===os)
  if(manual){
    const url=new URL(location.href)
    url.searchParams.set('platform',os)
    history.replaceState(history.state,'',url)
    remember('platform',os)
  }
  selectPlayback(os)
  requestPictures(os)
  setLinks(os)
  document.dispatchEvent(new CustomEvent('platformchange',{detail:os}))
}
const earlyChoice = root.dataset.earlyChoice === current()
root.dispatchEvent(new Event('vixie:ready'))
delete root.dataset.earlyChoice
groups.forEach(input=>input.onchange=()=>select(input.value as Platform,true))
select(current())
void releases()
let dockMotion:Animation|undefined
function cancelFeedback(){
  visualTurn++
  for(const img of swaps.keys())endSwap(img)
  sheetMotion?.cancel()
  dockMotion?.cancel()
}
reduced.addEventListener('change', cancelFeedback)
for(const type of ['pointerdown','keydown','focusin']) document.addEventListener(type,cancelFeedback,{capture:true})
document.addEventListener('visibilitychange',()=>{ if(document.hidden) cancelFeedback() })
addEventListener('hashchange',cancelFeedback)
addEventListener('resize',cancelFeedback)
const error=document.querySelector<HTMLElement>('[data-android-error]')
if(error&&/\/docs\/.*android/i.test(location.pathname+location.search)){
  error.textContent=error.dataset.androidError!
  document.title=error.textContent+' | VixieAI'
}
let scheduledDock = 0
let measureSlot = false
let lastAction: HTMLElement | null = null
let lastBarWidth = 0
let compactShell = phone.matches
document.addEventListener('pointerdown', event => {
  if (!(event.target instanceof Element) || !event.target.closest('.action-bar,.mast .utilities')) lastAction = null
}, { capture:true })
function scheduleDock(forceMeasure = false) {
  measureSlot ||= forceMeasure
  if (scheduledDock) return
  scheduledDock = requestAnimationFrame(() => {
    scheduledDock = 0
    dock()
  })
}
function dock() {
  const breakpointChanged = compactShell !== phone.matches
  compactShell = phone.matches
  const wasDocked = bar.classList.contains('docked')
  const wasFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null
  const active = wasFocused === document.body ? lastAction : wasFocused
  const reflow = measureSlot || lastBarWidth !== slot.clientWidth
  measureSlot = false
  lastBarWidth = slot.clientWidth
  if (wasDocked && reflow) {
    // Remeasure the one real row in normal flow. A detached clone would
    // duplicate IDs and could read a different font or language.
    bar.classList.remove('docked')
    slot.style.removeProperty('min-height')
  }
  const rect = slot.getBoundingClientRect()
  const fixed = phone.matches && rect.bottom <= 0
  const atEnd = fixed && scrollY + innerHeight >= document.documentElement.scrollHeight - 1
  if (fixed && (!wasDocked || reflow)) slot.style.minHeight = Math.ceil(rect.height) + 'px'
  if (!fixed) slot.style.removeProperty('min-height')
  bar.classList.toggle('docked', fixed)
  const view = window.visualViewport
  const keyboard = view && view.scale === 1
    ? Math.max(0, Math.round(innerHeight - view.height - view.offsetTop)) : 0
  sheet.style.setProperty('--keyboard', keyboard + 'px')
  sheet.style.setProperty('--sheet-limit', Math.floor((view?.height ?? innerHeight) * .78) + 'px')
  bar.style.bottom = fixed ? keyboard + 'px' : ''
  const inset = fixed ? Math.ceil(bar.getBoundingClientRect().height) + keyboard : 0
  const insetChanged = root.style.getPropertyValue('--dock') !== inset + 'px'
  if (insetChanged) {
    root.style.setProperty('--dock', inset + 'px')
    // A single End key or fast swipe should reach the actual bottom even if
    // this is the first frame in which the row becomes fixed.
    if (atEnd && !sheet.open) scrollTo(0, document.documentElement.scrollHeight)
  }

  if (!sheet.open && active && breakpointChanged && active.closest('.action-bar,.mast .utilities')) {
    // A docked control may become inline far above the viewport, or move
    // into the mast. Re-center only on a breakpoint crossing, not on scroll.
    if (visible(active)) restoreShellFocus(active)
    else {
      const selector = active.hasAttribute('data-menu') ? '[data-menu]' :
        active.hasAttribute('data-language') ? '[data-language]' : null
      const next = selector && all<HTMLElement>('.mast ' + selector + ',.action-bar ' + selector).find(visible)
      if (next) restoreShellFocus(next)
    }
  }
  if (active && fixed && insetChanged && !atEnd) clearBottom(active)
  if (wasDocked === fixed) return
  reveals?.settle(bar)
  dockMotion?.cancel()
  if (fixed && reveals && !document.hidden && !reduced.matches && bar.animate &&
      !bar.contains(document.activeElement) && !sheet.open) {
    dockMotion = bar.animate([{ transform:'translateY(6px)' }, { transform:'none' }],
      { duration:180, easing:ease })
    dockMotion.id = 'vixie:dock'
  }
}
function clearBottom(target: HTMLElement, shifted = false) {
  if (!bar.classList.contains('docked') || sheet.open || bar.contains(target) ||
      target.id === 'main' || target === document.body || !visible(target)) return
  const rect = (target.closest('label') ?? target).getBoundingClientRect()
  const edge = bar.getBoundingClientRect().top - 8
  if (rect.height > edge - 8) return
  if (rect.bottom > edge) scrollBy(0, Math.ceil(rect.bottom - edge))
  else if (shifted && rect.top < 8) scrollBy(0, Math.floor(rect.top - 8))
}
reduced.addEventListener('jump', cancelFeedback)
addEventListener('scroll', () => scheduleDock(), { passive:true })
addEventListener('resize', () => scheduleDock(true))
window.visualViewport?.addEventListener('resize', () => scheduleDock(true))
window.visualViewport?.addEventListener('scroll', () => scheduleDock())
if (typeof ResizeObserver === 'function') {
  const observer = new ResizeObserver(() => scheduleDock())
  observer.observe(bar)
  observer.observe(slot)
}
document.fonts?.ready.then(() => scheduleDock(true))
document.addEventListener('focusin', event => {
  const target = event.target
  if (!(target instanceof HTMLElement)) return
  lastAction = target.closest('.action-bar,.mast .utilities') ? target : null
  clearBottom(target)
})
dock()
const reading=[...document.querySelectorAll<HTMLElement>('main section[id],main li[id],main p[id],footer[id]')]
const languages=all<HTMLAnchorElement>('[data-language]')
const disclosures=all<HTMLDetailsElement>('details')
for(const a of languages){
  a.onclick=e=>{
    if(e.ctrlKey||e.shiftKey||e.metaKey||e.altKey)return
    remember('locale',a.lang)
    const url=new URL(a.href)
    const block=reading.filter(el=>el.id!=='wallpaper_intro' && el.getBoundingClientRect().top<=Math.min(innerHeight*.2,48)).at(-1)
      ?? (location.hash ? document.getElementById(location.hash.slice(1)) : null)
    url.hash=block?.id??''
    url.searchParams.set('resume',String(languages.indexOf(a)))
    url.searchParams.set('read',String(Math.round(block? -block.getBoundingClientRect().top : scrollY)))
    const expanded=disclosures.flatMap((el,i)=>el.open?[i]:[])
    if(expanded.length)url.searchParams.set('expanded',expanded.join(','))
    if(sheet.open){
      url.searchParams.set('menu',String(openers.indexOf(opener)))
      url.searchParams.set('offset',String(sheet.scrollTop))
    }
    a.href=url.href
  }
}
if(resume){
  const params=arrival.searchParams
  const language=languages[Number(params.get('resume'))]
  const trigger=params.has('menu') ? openers[Number(params.get('menu'))] : null
  const offset=Number(params.get('offset'))
  const read=Number(params.get('read'))
  params.get('expanded')?.split(',').forEach(i=>{if(disclosures[+i])disclosures[+i].open=true})
  for(const key of ['resume','menu','offset','read','expanded'])params.delete(key)
  history.replaceState(history.state,'',arrival)
  setLinks(current())
  addEventListener('pageshow',()=>{
    const block=document.getElementById(arrival.hash.slice(1))
    scrollTo(0,(block ? scrollY+block.getBoundingClientRect().top : 0)+read)
    dock()
    if(trigger){showMenu(trigger,false);sheet.scrollTop=offset}
    language?.focus({preventScroll:true})
    reveals=installReferenceReveals(true)
  },{once:true})
}else reveals=installReferenceReveals(earlyChoice)
addEventListener('pagehide',()=>{
  history.replaceState({...history.state,readY:scrollY},'')
  cancelPictures()
  cancelFeedback()
  reveals?.stop()
})
addEventListener('pageshow',e=>{
  if(e.persisted){
    reveals?.stop()
    reveals=undefined
    cancelFeedback()
    dock()
    select(current())
    reveals=installReferenceReveals(true)
  }
})
}
void init()

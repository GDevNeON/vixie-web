import {releases} from './releases'
import {ease,installReferenceReveals,motion as reduced} from './reveals'
import {installCinematicMotion} from './phase-bold-motion'
import {installPhaseWheel} from './phase-wheel'
import {approvedCinemaSource,playback} from 'virtual:vixie-preview'
import {devices, type Platform} from '../components/phase/content'

const root=document.documentElement
// Static preview and hosts without localized error routing serve 404.html.
// The bilingual shell is immediately usable. Only enhance an exact known,
// same-origin recovery document, never the missing path or an input URL.
const errorRoot = document.body.hasAttribute('data-root-error')
const localePrefix = /^\/(en|vi)(?:\/|$)/.exec(location.pathname)?.[1]
const missingAndroid = /^\/(?:en|vi)\/docs\/android(?:\/|$)/.test(location.pathname)

async function localizeFallback() {
  if (!errorRoot || !localePrefix || (localePrefix === 'en' && !missingAndroid)) return
  const kind = missingAndroid ? 'android' : 'unknown'
  const expected = new URL('/' + localePrefix + '/404/' + (missingAndroid ? 'android/' : ''), location.origin)
  let interacted = document.activeElement !== document.body
  const guard = new AbortController()
  const mark = () => { interacted = true }
  for (const event of ['pointerdown', 'keydown', 'focusin']) {
    document.addEventListener(event, mark, { capture:true, signal:guard.signal })
  }
  const timeout = window.setTimeout(() => guard.abort(), 1500)
  try {
    const response = await fetch(expected, { mode:'same-origin', redirect:'error', signal:guard.signal })
    if (interacted || response.redirected || response.url !== expected.href || !response.ok ||
        !/^text\/html(?:\s*;|$)/i.test(response.headers.get('content-type') ?? '')) return
    const markup = await response.text()
    if (interacted || markup.length > 100_000) return
    const doc = new DOMParser().parseFromString(markup, 'text/html')
    const main = doc.querySelector('main#main')
    const surface = main?.querySelector<HTMLElement>('[data-error-document]')
    const title = surface?.querySelector('h1')
    const text = title?.textContent?.trim()
    const exits = Array.from(surface?.querySelectorAll('a[href]') ?? [])
    const prefix = '/' + localePrefix + '/'
    if (doc.documentElement.lang !== localePrefix || doc.body.dataset.page !== '404' ||
        doc.body.hasAttribute('data-root-error') || surface?.dataset.errorDocument !== localePrefix ||
        surface?.dataset.errorKind !== kind || !text || doc.title !== text + ' | VixieAI' ||
        !surface.querySelector('[data-error-reason]') || doc.querySelectorAll('h1').length !== 1 ||
        !doc.querySelector('header.site-nav') || !doc.querySelector('footer#site_footer') ||
        !doc.querySelector('#sheet') || !doc.querySelector('.action-slot > .action-bar') ||
        exits.length !== 3 ||
        exits[0].getAttribute('href') !== prefix + 'docs/' ||
        exits[1].getAttribute('href') !== prefix ||
        exits[2].getAttribute('href') !== prefix + 'download/?platform=android') return
    // The static shell has no embedded browsing context. Its inert bootstrap
    // scripts must never be inserted or independently run a second time.
    doc.body.querySelectorAll('script,noscript').forEach(el => el.remove())
    if (doc.body.querySelector('iframe,object,embed,base,meta,link,form,video,audio')) return
    for (const el of doc.body.querySelectorAll('*')) {
      for (const attr of el.attributes) {
        if (/^on/i.test(attr.name) || attr.name === 'srcdoc' || attr.name === 'srcset') return
        if (/^(?:src|srcset|href|xlink:href)$/i.test(attr.name) &&
            !/^(?:\/(?!\/)[^\\]+|#[\w-]+)$/.test(attr.value)) return
      }
    }
    if (interacted) return
    root.lang = localePrefix
    document.title = doc.title
    for (const query of ['meta[name=description]', 'meta[property="og:title"]',
      'meta[property="og:description"]', 'meta[property="og:locale"]',
      'meta[property="og:locale:alternate"]', 'meta[name="twitter:title"]',
      'meta[name="twitter:description"]']) {
      const value = doc.head.querySelector(query)?.getAttribute('content')
      if (value) document.head.querySelector(query)?.setAttribute('content', value)
    }
    document.body.replaceChildren(...doc.body.childNodes)
    document.body.removeAttribute('data-root-error')
  } catch {
    // Preserve the original bilingual shell on a network or document error.
  } finally {
    window.clearTimeout(timeout)
    guard.abort()
  }
}

async function init(){
if (errorRoot && localePrefix && (localePrefix === 'vi' || missingAndroid)) await localizeFallback()
const recovery = document.body.dataset.page === '404'
const phone=matchMedia('(max-width:760px)')
const mast=document.querySelector<HTMLElement>('.site-nav--persistent')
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
const transient = ['resume','parent','menu','offset','expanded','read','readY']
const fields = new URLSearchParams(arrival.search)
function field(key: string) {
  const values = fields.getAll(key)
  return values.length === 1 ? values[0] : null
}
let reveals:ReturnType<typeof installReferenceReveals> | undefined
let wheel:ReturnType<typeof installPhaseWheel> | undefined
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
  wheel?.cancel()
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
  const rect = target.getBoundingClientRect()
  const viewport = window.visualViewport
  const viewTop = viewport?.offsetTop ?? 0
  const viewBottom = viewTop + (viewport?.height ?? innerHeight)
  const top = Math.max(viewTop, mast?.contains(target) ? viewTop : mastBottom()) + 8
  const bottom = Math.min(viewBottom, bar.classList.contains('docked') && !bar.contains(target)
    ? bar.getBoundingClientRect().top : viewBottom) - 8
  // A formerly docked target must not land behind the sticky mast. Only
  // this explicit handoff may move the page; normal scroll stays native.
  if (rect.height > bottom - top) return
  const dy = rect.top < top ? Math.floor(rect.top - top) :
    rect.bottom > bottom ? Math.ceil(rect.bottom - bottom) : 0
  if (dy) scrollBy({ top:dy, behavior:'instant' })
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
  const stops = [...sheet.querySelectorAll<HTMLElement>('a[href],button:enabled,input[type=radio]:checked:enabled,input[type=checkbox]:enabled')].filter(visible)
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
let paintTurn = 0
function appearance(){
  const dark = root.dataset.theme === 'dark' || (root.dataset.theme === 'system' && theme.matches)
  if (dark === root.classList.contains('dark')) return
  // Set ink and paper in the same style change, not two low-contrast tweens.
  const turn = ++paintTurn
  root.setAttribute('data-instant-paint','')
  root.classList.toggle('dark', dark)
  void document.body.offsetWidth
  requestAnimationFrame(() => {
    if (turn === paintTurn) root.removeAttribute('data-instant-paint')
  })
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
// This control stores only the visitor's extra restriction. System
// reduction always wins and must never appear to be a user override.
const reduceMotion = document.querySelector<HTMLInputElement>('#reduce-motion')
if (reduceMotion) {
  const syncChoice = () => { reduceMotion.checked = reduced.choice === 'reduce' }
  syncChoice()
  reduced.addEventListener('change', syncChoice)
  window.addEventListener('pageshow', syncChoice)
  reduceMotion.onchange = () => {
    reduced.setChoice(reduceMotion.checked ? 'reduce' : 'system')
    syncChoice()
  }
}
function setLinks(os:Platform){
  for(const a of anchors){
    const url=new URL(a.href)
    if(a.hasAttribute('data-language')){
      url.search = ''
      const topic = root.dataset.topic
      if (topic && topic !== 'general') url.searchParams.set('topic', topic)
      if (recovery) {
        const android = missingAndroid || document.querySelector('[data-error-kind="android"]') !== null
        url.pathname = '/' + a.lang + '/404/' + (android ? 'android/' : '')
        url.hash = ''
      } else {
        url.pathname=location.pathname.replace(/^\/(en|vi)(?=\/|$)/,'/'+a.lang)
        if(url.pathname==='/'+a.lang)url.pathname+='/'
        if(!url.pathname.startsWith('/'+a.lang+'/'))url.pathname='/'+a.lang+'/404/'
        url.hash=location.hash
      }
    }
    url.searchParams.set('platform',os)
    a.setAttribute('href',url.pathname+url.search+url.hash)
    if(a.hasAttribute('data-download') && !a.hasAttribute('data-closing-download'))a.setAttribute('aria-label',a.textContent!.trim()+' · '+devices[os])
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
  const initialScrollY = scrollY
  requestAnimationFrame(() => {
    // Keep focus visible after a layout shift, not after a separate scroll.
    if (document.activeElement === target && Math.abs(scrollY - initialScrollY) <= 1) clearBottom(target, true)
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
function primeResponseAnswer(os: Platform, compact: boolean) {
  if (root.dataset.os !== os || reduced.matches || document.hidden ||
      matchMedia('(forced-colors: active)').matches) return
  const group = document.querySelector('#companion_response > .moments')
  const beforeScene = group?.querySelector<HTMLElement>('figure.contact_before')
  const before = beforeScene?.querySelector<HTMLImageElement>('img.wallpaper:not(.outgoing)')
  const scene = group?.querySelector<HTMLElement>('figure.contact_after')
  const image = scene?.querySelector<HTMLImageElement>('img.wallpaper:not(.outgoing)')
  const beforeSource = before?.dataset[os], source = image?.dataset[os]
  if (!beforeScene || !before || !beforeSource || !scene || !image || !source) return
  if (!approvedCinemaSource(new URL(source,location.href),location.origin,os,'response') ||
      (compact && !approvedCinemaSource(new URL(beforeSource,location.href),location.origin,os,'response-before'))) return
  const advance = (figure:HTMLElement, poster:HTMLImageElement) => {
    if (figure.dataset.pending !== os || decoding.has(poster)) return
    pictureObserver?.unobserve(figure)
    void swapPicture(poster,os,generation)
  }
  if (compact) advance(beforeScene,before)
  advance(scene,image)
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
  resetPlayback()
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
let scheduledDock = 0
let measureSlot = false
let lastAction: HTMLElement | null = null
let lastBarWidth = 0
let compactShell = phone.matches
// Native End resolves its target before the first docking frame adds the
// bottom inset. Keep that original target for this one keyboard gesture.
const hasNativeScrollEnd = 'onscrollend' in document
let endArrival: { event: KeyboardEvent; startY: number; oldBottom: number; until: number; newBottom?: number; nativeSettled?: boolean } | undefined
function clearEndArrival() { endArrival = undefined }
function ordinaryViewport() {
  const view = window.visualViewport
  return !view || (view.scale === 1 && Math.abs(view.height - innerHeight) <= 1 && Math.abs(view.offsetTop) <= 1)
}
document.addEventListener('keydown', event => {
  clearEndArrival()
  if (event.key !== 'End' || !event.isTrusted || event.defaultPrevented || event.repeat ||
      event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || !phone.matches ||
      document.hidden || sheet.open || bar.classList.contains('docked') || !ordinaryViewport()) return
  const target = event.target
  if (!(target instanceof HTMLElement) || target.isContentEditable ||
      target.closest('input,textarea,select,dialog,[role="slider"],[role="listbox"],[role="menu"]')) return
  const startY = scrollY
  const oldBottom = root.scrollHeight - innerHeight
  if (oldBottom > startY + 1) endArrival = { event, startY, oldBottom, until: performance.now() + 1250 }
})
function finishEndArrival() {
  const arrival = endArrival
  if (!arrival) return false
  if (arrival.event.defaultPrevented || performance.now() > arrival.until || document.hidden ||
      sheet.open || !phone.matches || !ordinaryViewport()) {
    clearEndArrival()
    return false
  }
  if (arrival.newBottom === undefined || !bar.classList.contains('docked')) return false
  const bottom = root.scrollHeight - innerHeight
  if (Math.abs(bottom - arrival.newBottom) > 1) {
    clearEndArrival()
    return false
  }
  // Do not replace Chromium's in-flight End scroll with an instant one.
  // A following native key must be free to start its own scroll.
  if ((hasNativeScrollEnd && !arrival.nativeSettled) || Math.abs(scrollY - arrival.oldBottom) > 1) return false
  clearEndArrival()
  scrollTo({ top: bottom, behavior: 'instant' })
  return true
}
document.addEventListener('pointerdown', event => {
  clearEndArrival()
  if (!(event.target instanceof Element) || !event.target.closest('.action-bar,.mast .utilities')) lastAction = null
}, { capture:true })
document.addEventListener('wheel', clearEndArrival, { capture:true, passive:true })
document.addEventListener('touchstart', clearEndArrival, { capture:true, passive:true })
document.addEventListener('scrollend', event => {
  const arrival = endArrival
  if (!arrival || !event.isTrusted || event.target !== document) return
  if (Math.abs(scrollY - arrival.oldBottom) > 1) {
    // Ending the preceding wheel can settle at the unchanged starting point
    // before native End has moved. Do not confuse it with End's own endpoint.
    if (arrival.newBottom !== undefined || bar.classList.contains('docked') ||
        Math.abs(scrollY - arrival.startY) > 1) clearEndArrival()
    return
  }
  // This can precede the first dock measurement. Keep it on this gesture.
  arrival.nativeSettled = true
  finishEndArrival()
}, { passive:true })
document.addEventListener('visibilitychange', clearEndArrival)
addEventListener('hashchange', clearEndArrival)
addEventListener('pagehide', clearEndArrival)
function scheduleDock(forceMeasure = false) {
  measureSlot ||= forceMeasure
  if (scheduledDock) return
  scheduledDock = requestAnimationFrame(() => {
    scheduledDock = 0
    dock()
  })
}
function mastBottom() {
  return mast && !phone.matches ? Math.max(0, Math.ceil(mast.getBoundingClientRect().bottom)) : 0
}
function measureMast() {
  const measured = mastBottom() + 'px'
  if (root.style.getPropertyValue('--persistent-mast-height') !== measured) {
    root.style.setProperty('--persistent-mast-height', measured)
  }
}
function dock() {
  measureMast()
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
  const bottomBeforeInset = root.scrollHeight - innerHeight
  const atEnd = fixed && scrollY >= bottomBeforeInset - 1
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
    if (endArrival && !wasDocked && fixed) {
      const nextBottom = root.scrollHeight - innerHeight
      const gain = nextBottom - endArrival.oldBottom
      if (!keyboard && Math.abs(bottomBeforeInset - endArrival.oldBottom) <= 1 &&
          gain > 0 && Math.abs(gain - inset) <= 2) endArrival.newBottom = nextBottom
      else clearEndArrival()
    } else if (atEnd && !sheet.open && !endArrival) {
      // Preserve an ordinary already reached end when its inset changes.
      scrollTo(0, root.scrollHeight)
    }
  }
  const completedEnd = finishEndArrival()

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
  if (active && fixed && insetChanged && !atEnd && !completedEnd) clearBottom(active)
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
function clearTop(target: HTMLElement) {
  if (!mast || phone.matches || sheet.open || mast.contains(target) || target.id === 'main' ||
      target === document.body || !visible(target) || target.hasAttribute('data-focus-without-scroll')) return
  const rect = (target.closest('label') ?? target).getBoundingClientRect()
  const edge = mastBottom() + 8
  // Do not take reading position from deliberately offscreen focus. Only
  // clear a live target that the sticky band partially or fully covers.
  if (rect.top < edge && rect.bottom > 0 && rect.height <= innerHeight - edge - 8) {
    scrollBy({ top: Math.floor(rect.top - edge), behavior:'instant' })
  }
}
function clearBottom(target: HTMLElement, shifted = false) {
  if (!bar.classList.contains('docked') || sheet.open || bar.contains(target) ||
      target.id === 'main' || target === document.body || !visible(target) ||
      target.hasAttribute('data-focus-without-scroll')) return
  const rect = (target.closest('label') ?? target).getBoundingClientRect()
  const edge = bar.getBoundingClientRect().top - 8
  if (rect.height > edge - 8) return
  if (rect.bottom > edge) scrollBy(0, Math.ceil(rect.bottom - edge))
  else if (shifted && rect.top < 8) scrollBy(0, Math.floor(rect.top - 8))
}
reduced.addEventListener('jump', cancelFeedback)
addEventListener('scroll', () => scheduleDock(), { passive:true })
addEventListener('resize', () => { clearEndArrival(); scheduleDock(true) })
window.visualViewport?.addEventListener('resize', () => {
  if (!ordinaryViewport()) clearEndArrival()
  scheduleDock(true)
})
window.visualViewport?.addEventListener('scroll', () => scheduleDock())
if (typeof ResizeObserver === 'function') {
  const observer = new ResizeObserver(() => scheduleDock())
  observer.observe(bar)
  observer.observe(slot)
  if (mast) observer.observe(mast)
}
document.fonts?.ready.then(() => scheduleDock(true))
document.addEventListener('focusin', event => {
  clearEndArrival()
  const target = event.target
  if (!(target instanceof HTMLElement)) return
  lastAction = target.closest('.action-bar,.mast .utilities') ? target : null
  clearTop(target)
  clearBottom(target)
})
dock()
// Resume from document landmarks, not a pixel depth or a selector supplied
// by a URL. A translated paragraph rarely has the same number of lines.
const main = document.querySelector<HTMLElement>('main#main')!
const languages = all<HTMLAnchorElement>('a[data-language][id]')
const disclosures = all<HTMLDetailsElement>('main details')
const sections = all<HTMLElement>('main section[id],main li[id],main #releases')
const lines = all<HTMLElement>('.reading :is(h2,p)[id]')
const destinations = new Map([main, ...sections, ...lines].map(el => [el.id, el]))
const origin = languages.find(link => link.id === field('resume'))
const rememberedMenu = origin?.id === 'sheet-language'
  ? openers.find(trigger => trigger.id === field('menu')) : undefined
let lastLine: HTMLElement | undefined
let readingFrame = 0
function trackReading() {
  readingFrame = 0
  if (sheet.open) return
  const edge = mastBottom()
  const candidates = lines.flatMap(el => {
    const { top, bottom } = el.getBoundingClientRect()
    return bottom > edge + 8 && top <= edge + 48 ? [{ el, top }] : []
  })
  // Follow the first rendered line below the persistent mast or compact
  // viewport top, not the hidden end of the preceding translated paragraph.
  const aligned = candidates.find(row => Math.abs(row.top - (edge + 24)) <= 1)
  const line = (aligned ?? candidates[0])?.el
  if (!line || lastLine === line) return
  lastLine?.removeAttribute('data-reading-current')
  line.setAttribute('data-reading-current','')
  lastLine = line
}
if (lines.length) {
  trackReading()
  addEventListener('scroll', () => {
    if (!readingFrame) readingFrame = requestAnimationFrame(trackReading)
  }, { passive:true })
}
function readingTarget(link: HTMLAnchorElement) {
  const explicit = destinations.get(location.hash.slice(1))
  const atFoot = link.id === 'footer-language' && scrollY + innerHeight >= root.scrollHeight - 2
  if (lines.length) {
    trackReading()
    if (atFoot) return lines.at(-1)
    if (lastLine) return lastLine
  }
  // A header can be above the original paragraph. Returning to it to
  // choose a language must not erase the active section or disclosure.
  if (disclosures.some(el => el.open)) return destinations.get('troubleshooting') ?? explicit
  if (scrollY < 2) return explicit
  const firstBand = mastBottom() + 48
  const here = sections.filter(el => el.getBoundingClientRect().top <= firstBand && visible(el)).at(-1)
  if (here && (here.id !== 'wallpaper_intro' || explicit === here)) return here
  return explicit
}
for (const link of languages) {
  link.addEventListener('click', event => {
    if (event.button !== 0 || event.ctrlKey || event.shiftKey || event.metaKey || event.altKey ||
        event.defaultPrevented) return
    const url = new URL(link.href)
    if (url.origin !== location.origin) return
    if (recovery) {
      remember('locale', link.lang)
      return
    }
    event.preventDefault()
    const block = readingTarget(link)
    url.hash = block?.id ?? ''
    url.searchParams.set('resume', link.id)
    const parent = block?.closest<HTMLElement>('.reading section[id]')
    if (parent && parent !== block) url.searchParams.set('parent', parent.id)
    const expanded = disclosures.flatMap((el, i) => el.open ? [i] : [])
    if (expanded.length) url.searchParams.set('expanded', expanded.join(','))
    if (link.id === 'sheet-language' && sheet.open) {
      url.searchParams.set('menu', opener.id)
      url.searchParams.set('offset', String(Math.max(0, Math.round(sheet.scrollTop))))
    }
    remember('locale', link.lang)
    location.assign(url)
  })
}
const incoming = arrival.hash.slice(1)
const readingIndex = /^(?:paragraph-(\d+)-\d+|step-(\d+))$/.exec(incoming)
const expectedParent = readingIndex ? 'part-' + (readingIndex[1] ?? readingIndex[2]) : null
const fallback = expectedParent && field('parent') === expectedParent
  ? destinations.get(expectedParent) : undefined
const destination = origin && incoming ? destinations.get(incoming) ?? fallback ?? main : undefined
if (!recovery && transient.some(key => arrival.searchParams.has(key))) {
  for (const key of transient) arrival.searchParams.delete(key)
  if (destination) arrival.hash = destination.id
  if (arrival.searchParams.has('topic') && root.dataset.topic === 'general') arrival.searchParams.delete('topic')
  history.replaceState(history.state, '', arrival)
  setLinks(current())
}
installCinematicMotion(earlyChoice || !!origin, document, primeResponseAnswer)
wheel = installPhaseWheel({ motion:reduced, sheet })
if (!recovery && origin && (origin.id !== 'sheet-language' || rememberedMenu)) {
  const indexes = field('expanded')?.split(',') ?? []
  if (indexes.length <= disclosures.length && indexes.every((value,i) =>
      /^(0|[1-9]\d?)$/.test(value) && disclosures[+value] && (!i || +indexes[i-1] < +value))) {
    for (const value of indexes) disclosures[+value].open = true
  }
  function restoreReading() {
    measureMast()
    if (destination) {
      scrollTo(0, Math.max(0, scrollY + destination.getBoundingClientRect().top - mastBottom() - 24))
      trackReading()
    }
    dock()
    const trigger = rememberedMenu && (visible(rememberedMenu) ? rememberedMenu : openers.find(visible))
    if (trigger) {
      showMenu(trigger, false)
      const offset = field('offset') ?? ''
      if (/^(0|[1-9]\d{0,4})$/.test(offset) && +offset <= 16384) sheet.scrollTop = +offset
    }
    const control = visible(origin!) ? origin : languages.find(visible)
    if (control) {
      const rect = control.getBoundingClientRect()
      const top = mast?.contains(control) ? 0 : mastBottom()
      if (trigger || (rect.top >= top && rect.bottom <= innerHeight)) {
        control.focus({ preventScroll:true })
        // Native fragment traversal and focus restoration can finish on
        // different turns. Reclaim only a blank focus handoff, never a
        // new user action or a focus target the visitor already reached.
        const handoff = new AbortController()
        const options = { capture:true, once:true, signal:handoff.signal }
        const cancel = () => handoff.abort()
        document.addEventListener('pointerdown', cancel, options)
        document.addEventListener('keydown', cancel, options)
        window.addEventListener('pagehide', cancel, options)
        const hadSheet = !!trigger
        requestAnimationFrame(() => requestAnimationFrame(() => {
          const active = document.activeElement
          if (!handoff.signal.aborted && sheet.open === hadSheet && visible(control) &&
              (active === document.body || active === root || active === destination)) {
            control.focus({ preventScroll:true })
          }
          cancel()
        }))
        if (trigger) {
          const top = sheet.querySelector<HTMLElement>('.sheet-top')!.getBoundingClientRect().bottom
          const bottom = sheet.getBoundingClientRect().bottom
          if (rect.bottom > bottom - 6) sheet.scrollTop += Math.ceil(rect.bottom - bottom + 6)
          else if (rect.top < top + 6) sheet.scrollTop -= Math.ceil(top + 6 - rect.top)
        }
      } else if (destination) {
        // An offscreen footer must not steal the newly translated first line.
        if (!destination.hasAttribute('tabindex')) {
          destination.tabIndex = -1
          destination.addEventListener('blur', () => destination.removeAttribute('tabindex'), { once:true })
        }
        destination.focus({ preventScroll:true })
      }
    }
    reveals = installReferenceReveals(true)
  }
  if (document.readyState === 'complete') restoreReading()
  else addEventListener('pageshow', restoreReading, { once:true })
} else reveals = installReferenceReveals(earlyChoice)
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

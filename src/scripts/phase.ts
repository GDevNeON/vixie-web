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
let opener=openers[0]
let sheetMotion:Animation|undefined
function showMenu(trigger:HTMLButtonElement,animate=true){
  opener=trigger
  sheet.showModal()
  sheetMotion?.cancel()
  if (animate && !document.hidden && !reduced.matches && sheet.animate) {
    sheetMotion=sheet.animate([{transform:'translateY(12px)'},{transform:'none'}],{duration:180,easing:ease})
    sheetMotion.id='vixie:sheet'
  }
}
openers.forEach(b=>b.onclick=()=>showMenu(b))
sheet.onclick=e=>{
  if(e.target===sheet || (e.target as Element).closest('[data-close],a:not([data-language])')) sheet.close()
}
sheet.onclose=()=>{
  sheetMotion?.cancel()
  if(!opener?.getClientRects().length)opener=openers.find(b=>b.getClientRects().length)??opener
  opener?.focus({preventScroll:true})
}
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
function showFallback(img:HTMLImageElement,os:Platform){
  endSwap(img)
  const art=img.parentElement!
  const scene=art.parentElement!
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
function dock(){
  const d=phone.matches && slot.getBoundingClientRect().bottom<=0
  const changed=d!==bar.classList.contains('docked')
  if(d&&!bar.classList.contains('docked'))slot.style.minHeight=bar.offsetHeight+'px'
  if(!d)slot.style.removeProperty('min-height')
  bar.classList.toggle('docked',d)
  root.style.setProperty('--dock',d?bar.offsetHeight+'px':'0px')
  if(!changed)return
  reveals?.settle(bar)
  dockMotion?.cancel()
  if(!d && bar.contains(document.activeElement) && !document.activeElement?.getClientRects().length)
    bar.querySelector<HTMLElement>('[data-download]')?.focus({preventScroll:true})
  if(reveals && !document.hidden && !reduced.matches && bar.animate && !bar.contains(document.activeElement)){
    dockMotion=bar.animate([{transform:'translateY(6px)'},{transform:'none'}],{duration:180,easing:ease})
    dockMotion.id='vixie:dock'
  }
}
let pending=false
reduced.addEventListener('jump', cancelFeedback)
addEventListener('scroll',()=>{
  if(pending)return
  pending=true
  requestAnimationFrame(()=>{pending=false;dock()})
},{passive:true})
addEventListener('resize',dock)
new ResizeObserver(dock).observe(bar)
window.visualViewport?.addEventListener('resize',()=>{
  const view=window.visualViewport!
  bar.style.bottom=Math.max(0,innerHeight-view.height-view.offsetTop)+'px'
})
document.addEventListener('focusin',event=>{
  const target=event.target as HTMLElement
  if(!sheet.open && bar.classList.contains('docked')&&!bar.contains(target)&&
    target!==document.querySelector('main')&&target.getBoundingClientRect().bottom>bar.getBoundingClientRect().top-8)
    target.scrollIntoView({block:'center'})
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

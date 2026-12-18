import { gsap } from 'gsap'
import { retainCinemaClock } from './phase-gsap-cinema'
import { motion } from './reveals'
import '../styles/phase-gsap-response.css'

type Band = { top:number; bottom:number }
type Point = readonly [number,number]
type Box = Pick<DOMRect,'left'|'top'|'right'|'bottom'|'width'|'height'>
type Beat = 'hand' | 'contact' | 'reaction' | 'rest'
type Options = {
  before:HTMLImageElement; after:HTMLImageElement; band:Band; aperture:HTMLElement
  keep?:(retire:()=>void,frozenByReduction?:boolean)=>void
  stagedType?:()=>void; done?:()=>void; cancelled?:()=>void
}

const points = {
  android:{ hand:[.22,.61], eyes:[.73,.35] },
  windows:{ hand:[.33,.61], eyes:[.78,.36] },
} as const
const full = 'polygon(0% 0%,100% 0%,100% 100%,0% 100%)'
const left = 'polygon(0% 0%,42% 0%,32% 100%,0% 100%)'
const right = 'polygon(67% 0%,100% 0%,100% 100%,55% 100%)'
const boxFrom = (left:number,top:number,right:number,bottom:number):Box =>
  ({left,top,right,bottom,width:right-left,height:bottom-top})

function cropFor({width,height}:Pick<Box,'width'|'height'>, image:HTMLImageElement,
  [x,y]:Point, zoom:number, [ax,ay]:Point) {
  const scale = Math.max(width/image.naturalWidth,height/image.naturalHeight) * zoom
  const w = width/scale, h = height/scale
  const sx = Math.max(0,Math.min(image.naturalWidth-w,image.naturalWidth*x-w*ax))
  const sy = Math.max(0,Math.min(image.naturalHeight-h,image.naturalHeight*y-h*ay))
  return {sx,sy,w,h,x:(image.naturalWidth*x-sx)/w,y:(image.naturalHeight*y-sy)/h}
}

function fitCrop(canvas: HTMLCanvasElement, context: CanvasRenderingContext2D, image: HTMLImageElement,
  point:Point, zoom:number, aim:Point) {
  const {width,height} = canvas
  const {sx,sy,w,h} = cropFor(canvas,image,point,zoom,aim)
  context.drawImage(image,sx,sy,w,h,0,0,width,height)
}

/** An optical edit of the two existing stills, not an app interaction. */
export function playGsapResponse(host: HTMLElement,
  {before,after,band,aperture,keep,stagedType,done,cancelled}: Options): (()=>void) | undefined {
  const doc = host.ownerDocument
  const view = doc.defaultView
  const root = doc.documentElement
  const os = root.dataset.os
  if (!view || !host.matches('#companion_response > .moments') ||
      !view.CSS?.supports('clip-path',full) || (os !== 'android' && os !== 'windows')) return
  const forced = view.matchMedia('(forced-colors: active)')
  const quietSurface = () => forced.matches || doc.visibilityState !== 'visible' ||
    !!doc.querySelector('dialog[open],[aria-modal="true"]:not([hidden])')
  const quiet = () => motion.matches || quietSurface()
  const beforeSource = before.currentSrc
  const afterSource = after.currentSrc
  if (!beforeSource || !afterSource || beforeSource === afterSource) return
  const figure = aperture?.parentElement
  const caption = figure?.querySelector<HTMLElement>(':scope > figcaption#response-film-label')
  const note = aperture?.querySelector<HTMLElement>(':scope > [data-response-film-note]')
  if (!aperture?.matches('#companion_response > figure[data-response-film] > [data-response-film-window]') ||
      !figure ||
      figure.nextElementSibling !== host || !caption?.textContent?.trim() || !note?.textContent?.trim() ||
      aperture.hasAttribute('data-response-film-ready')) return
  const beforeCard = host.querySelector<HTMLElement>(':scope > article[data-order="0"]')
  const afterCard = host.querySelector<HTMLElement>(':scope > article[data-order="1"]')
  const beforeArt = beforeCard?.querySelector<HTMLElement>(':scope > figure.contact_before > .art')
  const afterArt = afterCard?.querySelector<HTMLElement>(':scope > figure.contact_after > .art')
  if (!beforeArt || !afterArt || before.parentElement !== beforeArt || after.parentElement !== afterArt) return
  const {hand,eyes} = points[os]
  const handZoom = 1.52
  const handAim:Point = [.41,.36]
  const contactAim:Point = [.47,.38]
  const eyesAim:Point = [.55,.39]
  let filmCanvas:HTMLCanvasElement | undefined
  let filmSize:Pick<Box,'width'|'height'> | undefined
  let paintReducedStill:(()=>void) | undefined
  let admitted = false
  let painted = false

  function ready(image:HTMLImageElement, art:HTMLElement, source:string) {
    const figure = art.parentElement
    const declared = image.dataset[os!]
    if (!declared || !figure) return false
    let absolute:string
    try { absolute = new URL(declared,doc.baseURI).href } catch { return false }
    return image.isConnected && image.parentElement === art &&
      image.matches('.wallpaper:not(.outgoing)') && !art.classList.contains('failed') &&
      figure.dataset.ready === os && figure.dataset.picture === os && !figure.dataset.pending &&
      image.complete && image.naturalWidth > 0 && image.naturalHeight > 0 && image.currentSrc === source &&
      absolute === source && view!.getComputedStyle(image).visibility === 'visible'
  }

  function apertureBox() {
    const rect = aperture.getBoundingClientRect()
    const left = rect.left+aperture.clientLeft
    const top = rect.top+aperture.clientTop
    return boxFrom(left,top,left+aperture.clientWidth,top+aperture.clientHeight)
  }

  function apertureVisible(forReduction = false) {
    if (!aperture.isConnected || aperture.parentElement !== figure || figure?.nextElementSibling !== host ||
        !caption?.isConnected || !note?.isConnected || caption.parentElement !== figure ||
        note.parentElement !== aperture || view!.getComputedStyle(aperture).visibility !== 'visible' ||
        view!.getComputedStyle(caption).visibility !== 'visible') return false
    const windowBox = apertureBox()
    // Reduced-motion CSS can already hide the stage before the change handler.
    // Check the reserved aperture and the original canvas size, not a zero rect.
    const box = !forReduction && admitted && filmCanvas ? filmCanvas.getBoundingClientRect() : windowBox
    const label = caption.getBoundingClientRect()
    const dock = doc.querySelector<HTMLElement>('.action-bar.docked')
    const top = Math.max(0,band.top)
    const bottom = Math.min(view!.innerHeight,band.bottom,dock?.getBoundingClientRect().top ?? view!.innerHeight)-12
    if (forReduction && (!filmSize || Math.abs(box.width-filmSize.width) > 1 ||
        Math.abs(box.height-filmSize.height) > 1)) return false
    if (box.width < 170 || box.height < 96 || !label.width || !label.height ||
        label.top < top || label.bottom > box.top+1 || box.bottom > bottom ||
        label.left < 0 || label.right > view!.innerWidth || box.left < 0 || box.right > view!.innerWidth ||
        Math.abs(box.left-windowBox.left) > 1 || Math.abs(box.right-windowBox.right) > 1 ||
        Math.abs(box.top-windowBox.top) > 1 || Math.abs(box.bottom-windowBox.bottom) > 1) return false
    for (const [image,point,zoom,aim] of [
      [before,hand,handZoom,handAim], [after,hand,1.46,contactAim], [after,eyes,1.56,eyesAim],
    ] as const) {
      const mark = cropFor(box,image,point,zoom,aim)
      const x = box.left+box.width*mark.x, y = box.top+box.height*mark.y
      if (x < box.left+8 || x > box.right-8 || y < box.top+8 || y > box.bottom-8) return false
    }
    return true
  }

  const preview = beforeCard?.querySelector<HTMLElement>('.playback')
  const validSurface = (forReduction = false) => host.isConnected && root.dataset.os === os && !quietSurface() &&
    (!preview?.dataset.state || preview.dataset.state === 'idle') &&
    !beforeCard?.hasAttribute('data-preview-detail') && !host.querySelector('.reaction:not([hidden])') &&
    ready(before,beforeArt,beforeSource) && ready(after,afterArt,afterSource) &&
    apertureVisible(forReduction)
  const valid = () => !motion.matches && validSurface()

  const life = new AbortController()
  const {signal} = life
  const stage = doc.createElement('div')
  stage.className = 'phase-gsap-response'
  stage.dataset.gsapCinema = 'response'
  stage.dataset.cinemaBeat = 'hand'
  stage.dataset.motionOwner = 'A13'
  stage.dataset.cinemaResponseForm = 'standalone'
  stage.setAttribute('aria-hidden','true')
  stage.inert = true
  let timeline:ReturnType<typeof gsap.timeline> | undefined
  let releaseClock:(()=>void) | undefined
  let observer:MutationObserver | undefined

  function clearAperture() {
    if (!painted) return
    painted = false
    aperture.removeAttribute('data-response-film-ready')
  }

  function retainStill(frozenByReduction = false) {
    if (!keep || !filmCanvas ||
        (!frozenByReduction && stage.dataset.cinemaBeat !== 'rest')) return
    const still = filmCanvas
    still.removeAttribute('data-cinema-response-shot')
    still.dataset.responseFilmStill = 'awake'
    still.setAttribute('aria-hidden','true')
    still.inert = true
    still.style.removeProperty('clip-path')
    still.style.opacity = '1'
    // Same last painted pixels, same aperture coordinates. Do not fade
    // to the note before detaching an accepted, now static final frame.
    aperture.append(still)
    return () => { still.remove(); clearAperture() }
  }

  function dispose(completed = false, freeze?:()=>void) {
    if (signal.aborted) return
    life.abort()
    observer?.disconnect()
    timeline?.kill()
    releaseClock?.()
    let retire:(()=>void) | undefined
    try {
      if (admitted && freeze) {
        freeze()
        retire = retainStill(true)
      } else if (admitted && completed) retire = retainStill()
    } catch { /* Restore the existing note if the static paint fails. */ }
    stage.remove()
    if (retire && keep) {
      try {
        if (freeze) keep(retire,true)
        else keep(retire)
      } catch { retire() }
    } else clearAperture()
    if (admitted) {
      if (completed) done?.()
      else cancelled?.()
    }
  }
  const stop = () => dispose()
  function cancel() {
    if (!signal.aborted && admitted && motion.matches && keep && paintReducedStill && validSurface(true)) {
      dispose(false,paintReducedStill)
    } else stop()
  }
  const verify = () => { if (!valid()) cancel() }

  function shot(box:Box, image:HTMLImageElement) {
    const canvas = doc.createElement('canvas')
    const density = Math.min(view!.devicePixelRatio || 1,image.naturalWidth/box.width,image.naturalHeight/box.height)
    canvas.width = Math.max(1,Math.round(box.width*density))
    canvas.height = Math.max(1,Math.round(box.height*density))
    canvas.dataset.cinemaResponseShot = 'before'
    canvas.dataset.motionOwner = 'A13'
    canvas.style.left = canvas.style.top = '0px'
    canvas.style.width = box.width + 'px'
    canvas.style.height = box.height + 'px'
    const ctx = canvas.getContext('2d',{alpha:false})
    if (!ctx) throw new Error('Optical canvas unavailable')
    return {canvas,ctx}
  }

  function cue(beat:Beat, paint?:()=>void) {
    if (signal.aborted) return
    try {
      if (!valid()) { cancel(); return }
      paint?.()
      stage.dataset.cinemaBeat = beat
    } catch { stop() }
  }

  try {
    if (!valid()) return
    const frame = apertureBox()
    const {canvas,ctx} = shot(frame,before)
    filmCanvas = canvas
    filmSize = frame
    paintReducedStill = () => fitCrop(canvas,ctx,after,eyes,1.56,eyesAim)
    fitCrop(canvas,ctx,before,hand,handZoom,handAim)
    stage.append(canvas)
    releaseClock = retainCinemaClock()
    const sharp = 'power3.out'
    timeline = gsap.timeline({id:'vixie:gsap-response-cinema',paused:true,onComplete:()=>{
      if (signal.aborted) return
      try {
        if (valid()) dispose(true)
        else cancel()
      } catch { stop() }
    }})
    timeline
      .set(canvas,{clipPath:left,opacity:0},0)
      .to(canvas,{clipPath:full,opacity:1,duration:.19,ease:sharp},0)
      .to(canvas,{opacity:.62,duration:.055,ease:'none'},.185)
      .call(()=>cue('contact',()=>{
        fitCrop(canvas,ctx,after,hand,1.46,contactAim)
      }),undefined,.24)
      .to(canvas,{opacity:1,duration:.115,ease:sharp},.24)
      .to(canvas,{opacity:.64,duration:.055,ease:'none'},.405)
      .call(()=>cue('reaction',()=>{
        fitCrop(canvas,ctx,after,eyes,1.56,eyesAim)
      }),undefined,.46)
      .set(canvas,{clipPath:right,opacity:.64},.46)
      .to(canvas,{clipPath:full,opacity:1,duration:.185,ease:sharp},.46)
      .call(()=>cue('rest'),undefined,.76)
    if (keep) timeline.set(canvas,{opacity:1},.90)
    else timeline.to(canvas,{opacity:0,duration:.14,ease:'power2.inOut'},.76)
    if (stagedType) timeline.call(()=>{ if (!signal.aborted && !quiet()) stagedType() },undefined,.06)

    for (const type of ['focusin','pointerdown','keydown','input','platformchange','visibilitychange']) {
      doc.addEventListener(type,stop,{capture:true,signal})
    }
    for (const type of ['resize','pagehide','hashchange','popstate']) view.addEventListener(type,stop,{signal})
    view.addEventListener('scroll',verify,{passive:true,signal})
    motion.addEventListener('change',cancel,{signal})
    forced.addEventListener?.('change',stop,{signal})
    if (typeof MutationObserver === 'function') {
      observer = new MutationObserver(verify)
      observer.observe(host,{subtree:true,attributes:true,attributeFilter:[
        'class','src','srcset','data-ready','data-pending','data-picture','data-state','data-preview-detail','hidden',
      ]})
    }
    aperture.prepend(stage)
    aperture.setAttribute('data-response-film-ready','')
    painted = true
    timeline.play()
    if (signal.aborted) return
    admitted = true
    return cancel
  } catch {
    stop()
    return undefined
  }
}

import { gsap } from 'gsap'
import { motion } from './reveals'

type Timeline = ReturnType<typeof gsap.timeline>
type OpeningPose = {
  image: HTMLImageElement
  base: HTMLImageElement
  hand: readonly [number, number]
  eyes: readonly [number, number]
  settle: (image: HTMLImageElement) => void
}
type Options = { openingPose?: OpeningPose; stagedType?: () => void; done?: () => void }

const leases = new Set<symbol>()
const subscribers = new Set<() => void>()

function yieldClock() {
  // Let the finishing timeline detach and its owner hand off first.
  queueMicrotask(() => {
    if (!leases.size && !subscribers.size &&
        !gsap.globalTimeline.getChildren(false, true, true).length) gsap.ticker.sleep()
  })
}

// This module is only imported for an eligible phase. Import itself must
// not leave the vendor ticker awake if the visitor already moved on.
yieldClock()

export function retainCinemaClock(): () => void {
  const lease = Symbol('cinema')
  leases.add(lease)
  return () => {
    if (leases.delete(lease)) yieldClock()
  }
}

export function subscribeCinemaTick(update: () => void): () => void {
  const tick = () => update()
  subscribers.add(tick)
  gsap.ticker.add(tick)
  return () => {
    if (!subscribers.delete(tick)) return
    gsap.ticker.remove(tick)
    yieldClock()
  }
}

function layer(host: HTMLElement) {
  const stage = host.ownerDocument.createElement('div')
  stage.className = 'phase-gsap-cinema'
  stage.dataset.gsapCinema = 'opening'
  stage.dataset.motionOwner = 'A11'
  stage.setAttribute('aria-hidden', 'true')
  stage.inert = true
  return stage
}

function shape(doc: Document, className: string, attribute: string, value: string, owner: string) {
  const node = doc.createElement('div')
  node.className = className
  node.setAttribute(attribute, value)
  node.dataset.motionOwner = owner
  return node
}

function openingFrame(host: HTMLElement, pose: OpeningPose, view: Window) {
  const { base, image } = pose
  const art = base.parentElement
  const figure = art?.parentElement
  const os = host.ownerDocument.documentElement.dataset.os
  if ((os !== 'android' && os !== 'windows') || !art?.matches('.art:not(.failed)') ||
      !figure?.matches('figure[data-home-opening]') || !host.contains(figure) ||
      figure.dataset.picture !== os || figure.dataset.ready !== os ||
      base !== art.firstElementChild || !base.matches('img.wallpaper:not(.outgoing)') ||
      image === base || image.isConnected || image.ownerDocument !== base.ownerDocument ||
      !base.complete || !image.complete || !base.naturalWidth || !base.naturalHeight ||
      !image.naturalWidth || !image.naturalHeight || !image.currentSrc ||
      base.currentSrc === image.currentSrc ||
      Math.abs(base.naturalWidth / base.naturalHeight - image.naturalWidth / image.naturalHeight) > .005) return

  const scene = art.getBoundingClientRect()
  const bitmap = base.getBoundingClientRect()
  const style = view.getComputedStyle(base)
  const position = style.objectPosition.match(/^(-?[\d.]+)% (-?[\d.]+)%$/)
  if (!bitmap.width || !bitmap.height || !scene.width || !scene.height ||
      style.visibility !== 'visible' || style.objectFit !== 'cover' || !position) return

  // object-position percentages apply to the difference between the box and
  // the covered image, not the entire viewport or the uncropped source.
  const cover = Math.max(bitmap.width / base.naturalWidth, bitmap.height / base.naturalHeight)
  const width = base.naturalWidth * cover
  const height = base.naturalHeight * cover
  const left = bitmap.left - scene.left + (bitmap.width - width) * Number(position[1]) / 100
  const top = bitmap.top - scene.top + (bitmap.height - height) * Number(position[2]) / 100
  const project = ([x, y]: readonly [number, number]) =>
    ({ x: left + width * x / 100, y: top + height * y / 100 })
  const hand = project(pose.hand), eyes = project(pose.eyes)
  const visible = ({ x, y }: typeof hand) => x > 0 && x < scene.width && y > 0 && y < scene.height
  if (!visible(hand) || !visible(eyes)) return
  return { art, scene, hand, eyes, position: style.objectPosition }
}

type OpeningFrame = NonNullable<ReturnType<typeof openingFrame>>

type ShotBox = { left: number; top: number; width: number; height: number }

function paintedText(el: Element, view: Window) {
  const doc = el.ownerDocument
  const walker = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  const range = doc.createRange()
  const boxes: DOMRect[] = []
  for (let text = walker.nextNode(); text; text = walker.nextNode()) {
    const owner = text.parentElement
    if (!text.textContent?.trim() || !owner || view.getComputedStyle(owner).visibility !== 'visible') continue
    range.selectNodeContents(text)
    for (const box of range.getClientRects()) if (box.width && box.height) boxes.push(box)
  }
  return boxes
}

function wideCutaway(host: HTMLElement, frame: OpeningFrame, view: Window): ShotBox | undefined {
  if (!view.matchMedia('(min-width:1200px)').matches) return
  const scene = frame.scene
  const doc = host.ownerDocument
  const present = (el: Element) => view.getComputedStyle(el).visibility === 'visible'
  const boxes = (nodes: Iterable<Element>) => [...nodes].filter(present)
    .map(el => el.getBoundingClientRect()).filter(box => box.width && box.height)
  const controls = boxes(host.querySelectorAll('.intro label, .action-bar :is(a[href], button)'))
  if (!controls.length) return
  const left = Math.max(scene.left, 0) + 22
  const right = Math.min(scene.right, doc.documentElement.clientWidth, ...controls.map(box => box.left)) - 24
  const top = Math.max(scene.top, 0) + 16
  const bottom = Math.min(scene.bottom, view.innerHeight) - 16
  if (right - left < 270 || bottom - top < 150) return

  const protectedBoxes: { left: number; right: number; top: number; bottom: number }[] = []
  const protect = (rect: DOMRect, x: number, y: number) => protectedBoxes.push({
    left: rect.left - x, right: rect.right + x, top: rect.top - y, bottom: rect.bottom + y,
  })
  for (const box of controls) protect(box, 16, 12)
  for (const node of host.querySelectorAll('.opening-context, .hero-copy > h1, .hero-copy > .lead, #availability, figcaption')) {
    // Anime starts after this measurement. Protect the complete 42px H1
    // horizontal excursion in addition to the actual ink, not its empty box.
    for (const box of paintedText(node, view)) protect(box, node.matches('h1') ? 52 : 14, 12)
  }
  for (const box of boxes(host.querySelectorAll('.launcher, .cmyk > i'))) protect(box, 16, 12)
  for (const box of boxes(doc.querySelectorAll('.site-nav, .action-bar.docked'))) protect(box, 0, 12)

  const handX = scene.left + frame.hand.x
  const handY = scene.top + frame.hand.y
  const widths = new Set([340, 318, 294, 270].map(w => Math.min(w, right - left)))
  let chosen: ShotBox | undefined
  let best = Infinity
  for (const width of widths) {
    const height = Math.max(150, Math.min(185, Math.round(width * .55)))
    if (height > bottom - top) continue
    const nearX = Math.max(left, Math.min(right - width, handX - width * .82))
    const nearY = Math.max(top, Math.min(bottom - height, handY - height * .5))
    const xs = [nearX, right - width, left,
      ...protectedBoxes.flatMap(box => [box.left - width, box.right])]
    for (const x of xs) {
      if (x < left || x + width > right) continue
      const blockers = protectedBoxes.filter(box => x < box.right && x + width > box.left)
      const ys = [nearY, top, bottom - height, ...blockers.flatMap(box => [box.top - height, box.bottom])]
      for (const y of ys) {
        if (y < top || y + height > bottom || Math.abs(y + height / 2 - handY) > 114 ||
            blockers.some(box => y < box.bottom && y + height > box.top)) continue
        const score = Math.abs(y + height / 2 - handY) + .34 * Math.abs(x - nearX) + .28 * (340 - width)
        if (score >= best) continue
        best = score
        chosen = { left: x - scene.left, top: y - scene.top, width, height }
      }
    }
  }
  return chosen
}

function portraitCutaway(host: HTMLElement, frame: OpeningFrame, view: Window): ShotBox | undefined {
  if (!view.matchMedia('(max-width:760px)').matches) return
  const availability = host.querySelector('#availability')?.getBoundingClientRect()
  if (!availability?.width || !availability.height) return
  const otherEdges = Array.from(frame.art.parentElement!.querySelectorAll('.launcher, figcaption'))
    .map(el => el.getBoundingClientRect())
    .filter(box => box.width > 0 && box.height > 0 && box.bottom > availability.bottom)
  const upper = Math.max(frame.scene.top, availability.bottom + 12)
  const lower = Math.min(frame.scene.bottom, view.innerHeight, ...otherEdges.map(box => box.top - 12))
  const available = lower - upper
  if (available < 90) return

  const height = Math.min(140, available)
  const width = Math.min(256, frame.scene.width - 32, height * 1.85)
  if (width < 124) return
  return { width, height, left: (frame.scene.width - width) / 2,
    top: upper - frame.scene.top + (available - height) / 2 }
}

function windowsMatteCutaway(host: HTMLElement, frame: OpeningFrame, view: Window): ShotBox | undefined {
  const doc = host.ownerDocument
  if (doc.documentElement.dataset.os !== 'windows' || !view.matchMedia('(max-width:760px)').matches) return
  const viewport = view.visualViewport
  if (viewport && (Math.abs(viewport.scale - 1) > .01 ||
      Math.abs(viewport.offsetLeft) > .5 || Math.abs(viewport.offsetTop) > .5)) return

  const visibleBox = (element: Element | null | undefined) => {
    if (!element || view.getComputedStyle(element).visibility !== 'visible') return
    const rect = element.getBoundingClientRect()
    return rect.width && rect.height ? rect : undefined
  }
  const hero = host.getBoundingClientRect()
  const availability = visibleBox(host.querySelector('#availability'))
  const caption = visibleBox(frame.art.parentElement?.querySelector(':scope > figcaption'))
  if (!availability || !caption) return
  const chrome = (selector: string) => [...doc.querySelectorAll(selector)].flatMap(el => {
    const rect = visibleBox(el)
    return rect ? [rect] : []
  })
  const mast = chrome('.site-nav')
  const dock = chrome('.action-bar.docked')
  const top = Math.max(hero.top + 8, frame.scene.bottom + 8, availability.bottom + 8,
    ...mast.map(box => box.bottom + 8))
  const bottom = Math.min(hero.bottom, caption.top, view.innerHeight, viewport?.height ?? Infinity,
    ...dock.map(box => box.top)) - 8
  const left = Math.max(hero.left, 0) + 16
  const right = Math.min(hero.right, doc.documentElement.clientWidth, viewport?.width ?? Infinity) - 16
  const height = Math.min(110, bottom - top)
  const width = Math.min(224, right - left, height * 2)
  if (height < 90 || width < 180) return

  const x = (left + right - width) / 2
  const y = (top + bottom - height) / 2
  const intersects = (rect: DOMRect, inlinePad: number, blockPad: number) =>
    x < rect.right + inlinePad && x + width > rect.left - inlinePad &&
    y < rect.bottom + blockPad && y + height > rect.top - blockPad
  // The brighter crop may only appear on blank matte, never above real ink
  // or on the existing photograph. Allow for the opening title's own travel.
  for (const element of host.querySelectorAll('.opening-context, h1, .lead, #availability, figcaption')) {
    if (paintedText(element, view).some(box => intersects(box, element.matches('h1') ? 52 : 8, 8))) return
  }
  for (const element of host.querySelectorAll('a[href], button, .intro label, .launcher, .cmyk > i')) {
    const box = visibleBox(element)
    if (box && intersects(box, 8, 8)) return
  }
  if ([...mast, ...dock].some(box => intersects(box, 0, 8))) return

  return { left: x - hero.left - host.clientLeft, top: y - hero.top - host.clientTop, width, height }
}

function renderCutaway(host: HTMLElement, box: ShotBox, view: Window) {
  const { width, height } = box
  const canvas = host.ownerDocument.createElement('canvas')
  canvas.dataset.cinemaShot = 'hand'
  canvas.dataset.motionOwner = 'A11'
  const ratio = Math.min(view.devicePixelRatio || 1, 2, 512 / width)
  canvas.width = Math.round(width * ratio)
  canvas.height = Math.round(height * ratio)
  canvas.style.width = width + 'px'
  canvas.style.height = height + 'px'
  canvas.style.left = box.left + 'px'
  canvas.style.top = box.top + 'px'
  const context = canvas.getContext('2d', { alpha: false })
  if (!context) return
  context.imageSmoothingQuality = 'high'

  function shot(source: HTMLImageElement, target: readonly [number, number], beat: 'hand' | 'answer') {
    const aspect = canvas.width / canvas.height
    const w = Math.min(source.naturalWidth * (beat === 'hand' ? .53 : .40), source.naturalHeight * aspect)
    const h = w / aspect
    const x = Math.max(0, Math.min(source.naturalWidth - w, source.naturalWidth * target[0] / 100 - w / 2))
    const y = Math.max(0, Math.min(source.naturalHeight - h, source.naturalHeight * target[1] / 100 - h / 2))
    context!.drawImage(source, x, y, w, h, 0, 0, canvas.width, canvas.height)
    canvas.dataset.cinemaShot = beat
  }

  return { canvas, shot }
}

function opening(host: HTMLElement, stage: HTMLElement, tl: Timeline, pose: OpeningPose, frame: OpeningFrame, view: Window) {
  const image = pose.image
  image.dataset.cinemaAnswerLayer = ''
  image.dataset.motionOwner = 'A11'
  image.alt = ''
  image.style.objectPosition = frame.position
  const light = shape(stage.ownerDocument, 'cinema-contact', 'data-cinema-contact', '', 'A11')
  light.style.left = frame.hand.x + 'px'
  light.style.top = frame.hand.y + 'px'
  stage.dataset.cinemaBeat = 'hand'
  stage.append(image, light)

  const cutaway = portraitCutaway(host, frame, view) ?? wideCutaway(host, frame, view)
  const matte = cutaway ? undefined : windowsMatteCutaway(host, frame, view)
  const box = cutaway ?? matte
  const inset = box && renderCutaway(host, box, view)
  if (inset) {
    inset.shot(pose.base, pose.hand, 'hand')
    if (matte) {
      inset.canvas.dataset.cinemaMatte = 'windows'
      inset.canvas.setAttribute('aria-hidden', 'true')
      inset.canvas.inert = true
    } else stage.append(inset.canvas)
    tl
      .to(inset.canvas, { opacity: 1, duration: .10, ease: 'power2.out' }, .02)
      .call(() => inset.shot(image, pose.hand, 'hand'), undefined, .20)
      .call(() => inset.shot(image, pose.eyes, 'answer'), undefined, .34)
      .to(inset.canvas, { opacity: 0, duration: .14, ease: 'power1.inOut' }, .61)
  }

  const circle = (r: number) => 'circle(' + r + 'px at ' + frame.eyes.x + 'px ' + frame.eyes.y + 'px)'
  const local = Math.max(36, Math.min(116, frame.scene.width * .13))
  const full = Math.hypot(Math.max(frame.eyes.x, frame.scene.width - frame.eyes.x),
    Math.max(frame.eyes.y, frame.scene.height - frame.eyes.y)) + 2
  tl
    .addLabel('hand', 0)
    .addLabel('answer', .28)
    .addLabel('rest', .60)
    .set(stage, { visibility: 'visible' }, 'hand')
    .set(image, { clipPath: circle(0) }, 'hand')
    .set(light, { scale: .64 }, 'hand')
    .to(light, { opacity: 1, scale: 1, duration: .20, ease: 'power2.out' }, .08)
    .to(light, { opacity: 0, scale: 1.18, duration: .22, ease: 'power1.inOut' }, 'answer')
    .call(() => { stage.dataset.cinemaBeat = 'answer' }, undefined, 'answer')
    .to(image, { clipPath: circle(local), duration: .15, ease: 'power2.out' }, 'answer')
    .to(image, { clipPath: circle(full), duration: .17, ease: 'power1.inOut' }, .43)
    .set(image, { clipPath: 'none' }, 'rest')
    .call(() => { stage.dataset.cinemaBeat = 'rest' }, undefined, 'rest')
    .set(stage, { visibility: 'hidden' }, .90)
  return matte ? inset?.canvas : undefined
}

/** Own only injected drawing layers. The main phase orchestrator owns entry and input. */
export function playGsapCinema(host: HTMLElement, role: 'opening', options: Options = {}): (() => void) | undefined {
  if (!host.matches('#wallpaper_intro.hero-wallpaper')) return
  const doc = host.ownerDocument
  const view = doc.defaultView
  if (!view || !view.CSS?.supports('clip-path', 'polygon(0 0,100% 0,0 100%)')) return
  const forced = view.matchMedia('(forced-colors: active)')
  const quiet = () => doc.hidden || motion.matches || forced.matches
  if (!host.isConnected || quiet()) return

  const box = host.getBoundingClientRect()
  if (!box.width || !box.height || box.bottom <= 0 || box.top >= view.innerHeight) return
  const pose = options.openingPose
  const openingCast = pose && openingFrame(host, pose, view)
  if (!openingCast || !pose) return

  const lease = Symbol(role)
  const life = new AbortController()
  const { signal } = life
  leases.add(lease)
  let tl: Timeline | undefined
  let stage: HTMLElement | undefined
  let matte: HTMLCanvasElement | undefined

  function dispose(completed = false) {
    if (signal.aborted) return
    life.abort()
    tl?.kill()
    try {
      if (completed && openingCast && pose && stage?.contains(pose.image) && !quiet()) pose.settle(pose.image)
    } finally {
      matte?.remove()
      stage?.remove()
      leases.delete(lease)
      yieldClock()
      if (completed) options.done?.()
    }
  }

  const finish = () => dispose()
  const stopIfQuiet = () => { if (quiet()) finish() }
  doc.addEventListener('visibilitychange', stopIfQuiet, { signal })
  view.addEventListener('pagehide', finish, { once: true, signal })
  motion.addEventListener('change', stopIfQuiet, { signal })
  forced.addEventListener?.('change', stopIfQuiet, { signal })

  try {
    stage = layer(host)
    tl = gsap.timeline({ id: 'vixie:gsap-' + role + '-cinema', paused: true, onComplete: () => dispose(true) })
    matte = opening(host, stage, tl, pose, openingCast, view)
    if (options.stagedType) tl.call(() => {
      if (!signal.aborted && !quiet()) options.stagedType?.()
    }, undefined, .13)
    pose.base.after(stage)
    if (matte) {
      host.append(matte)
      view.visualViewport?.addEventListener('resize', finish, { signal })
      view.visualViewport?.addEventListener('scroll', finish, { signal })
    }
    tl.play()
    return finish
  } catch {
    finish()
    return undefined
  }
}

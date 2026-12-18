import { approvedCinemaSource } from 'virtual:vixie-preview'
import { motion } from './reveals'

const installed = new WeakSet<Document>()
const chapterTitles = [
  ['#companion_response > h2', 'response'],
  ['#device_comparison > h2', 'comparison'],
  ['#wallpaper_setup #setup-heading', 'setup'],
  ['#cost_and_download > #cost-heading', 'closing'],
] as const
const utilityTitles = [
  ['main#main > .utility > h1, main#main > .utility.downloads > div > h1', 'utility'],
  ['#guides > h2', 'utility-guides'],
  ['#troubleshooting > h2', 'utility-troubleshooting'],
  ['#explore-release-title', 'utility-explore-release'],
  ['body[data-page="explore"] main#main > .utility.help > section:last-of-type > h2', 'utility-explore-product'],
  ['.utility.downloads #releases', 'utility-download-release'],
] as const

type Cue = { node: HTMLElement; role: string }
type Platform = 'android' | 'windows'
type Cancel = () => void
const editorOrControl = 'a[href],button,input,select,textarea,summary,dialog,[role="combobox"],[role="grid"],[role="listbox"],[role="menu"],[role="slider"],[role="spinbutton"],[role="tablist"],[role="textbox"],[role="tree"]'

function isDocumentEnd(event: KeyboardEvent, doc: Document, view: Window) {
  if (event.key !== 'End' || !event.isTrusted || event.defaultPrevented || event.repeat ||
      event.isComposing || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey ||
      doc.designMode === 'on' || doc.querySelector('dialog[open],[aria-modal="true"]:not([hidden])')) return false
  const scroller = doc.scrollingElement
  if (!scroller || scroller.scrollHeight - scroller.clientHeight <= scroller.scrollTop + 1) return false
  for (const node of event.composedPath()) {
    if (!(node instanceof HTMLElement)) continue
    if (node.isContentEditable || node.matches(editorOrControl)) return false
    if (node === doc.body || node === doc.documentElement) continue
    if (node.scrollHeight > node.clientHeight + 1 && /^(auto|scroll)$/.test(view.getComputedStyle(node).overflowY)) return false
  }
  return true
}

/** One admission policy for two finite motion engines. Scrolling is never written. */
export function installCinematicMotion(resuming = false, doc = document, primeResponse?: (os:Platform, standalone:boolean)=>void) {
  const view = doc.defaultView
  if (!view || installed.has(doc)) return
  installed.add(doc)
  const nav = view.performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
  const forced = view.matchMedia('(forced-colors: active)')
  const surfaceQuiet = () => doc.visibilityState !== 'visible' || forced.matches
  const syncSurface = () => doc.documentElement.toggleAttribute('data-owner-motion-quiet', surfaceQuiet())
  syncSurface()
  doc.addEventListener('visibilitychange', syncSurface)
  view.addEventListener('pageshow', syncSurface)
  forced.addEventListener?.('change', syncSurface)
  const quiet = () => surfaceQuiet() || motion.matches
  if (resuming || quiet() || view.location.hash || (nav && nav.type !== 'navigate')) return

  const hero = doc.querySelector<HTMLElement>('#wallpaper_intro.hero-wallpaper')
  const heroTitle = hero?.querySelector<HTMLElement>(':scope > .hero-copy > h1[data-entrance="title"]')
  const response = doc.querySelector<HTMLElement>('#companion_response > .moments')
  const beforeCard = response?.querySelector<HTMLElement>(':scope > article[data-order="0"]')
  const afterCard = response?.querySelector<HTMLElement>(':scope > article[data-order="1"]')
  const responseFilm = doc.querySelector<HTMLElement>('#companion_response > figure[data-response-film]')
  const filmLabel = responseFilm?.querySelector<HTMLElement>(':scope > #response-film-label')
  const filmWindow = responseFilm?.querySelector<HTMLElement>(':scope > [data-response-film-window]')
  // Latch space only on the eligible fresh normal page. Turning motion
  // on from a cold reduced page must not insert height while reading.
  responseFilm?.setAttribute('data-response-film-reserved','')
  const visibleFilm = () => filmWindow?.getClientRects().length &&
    view!.getComputedStyle(filmWindow).visibility === 'visible' ? filmWindow : undefined
  const scroller = doc.scrollingElement
  const active = new Set<Cancel>()
  const cues = new Map<Element, Cue>()
  const pendingTitles = new Map<Element, Cue>()
  let pendingResponse = false
  const serialTitles = !hero && doc.body.dataset.page !== '404'
  const controller = new AbortController()
  const { signal } = controller
  let observer: IntersectionObserver | undefined
  let frameReadiness: MutationObserver | undefined
  let opening = false
  let openingAllowed = true
  let openingWait: Cancel | undefined
  let restorePoster: Cancel | undefined
  let restoreResponseFilm: Cancel | undefined
  let preserveResponseOnReduction = false
  let jumping = false
  let jumpTimer: number | undefined
  let pendingEnd: KeyboardEvent | undefined
  let endFrame: number | undefined
  let anime: typeof import('./phase-anime-type') | undefined
  let gsapScene: typeof import('./phase-gsap-cinema') | undefined
  let responseScene: typeof import('./phase-gsap-response') | undefined
  const launchAt = view.performance.now()

  function settle() {
    openingWait?.()
    openingWait = undefined
    pendingTitles.clear()
    pendingResponse = false
    for (const cancel of active) cancel()
    active.clear()
    opening = false
  }

  function stop() { halt(false) }

  function halt(keepStill: boolean) {
    if (signal.aborted) return
    preserveResponseOnReduction = keepStill && motion.matches && !surfaceQuiet() && !view!.location.hash
    controller.abort()
    observer?.disconnect()
    frameReadiness?.disconnect()
    cues.clear()
    settle()
    restorePoster?.()
    if (!preserveResponseOnReduction) restoreResponseFilm?.()
    pendingEnd = undefined
    if (endFrame !== undefined) view!.cancelAnimationFrame(endFrame)
    if (jumpTimer !== undefined) view!.clearTimeout(jumpTimer)
  }

  const unavailable = () => signal.aborted || quiet() || jumping || !!view.location.hash ||
    !!doc.querySelector('dialog[open],[aria-modal="true"]:not([hidden])')

  function play(start: (done:()=>void, cancelled:()=>void)=>Cancel | undefined, afterFinish?:()=>void) {
    if (unavailable()) return false
    let fn: Cancel | undefined
    let retired = false
    const detach = () => {
      retired = true
      if (fn) active.delete(fn)
      if (!active.size) opening = false
    }
    fn = start(() => { detach(); afterFinish?.() },detach)
    if (!fn || retired) return false
    active.add(fn)
    return true
  }

  function playTitle(cue: Cue, afterFinish?:()=>void) {
    if (!anime || !gsapScene || !cue.node.isConnected ||
        cue.node.closest('section')?.contains(doc.activeElement)) return false
    return play(done => anime!.playAnimeType(cue.node, cue.role, {
      done, subscribe: gsapScene!.subscribeCinemaTick
    }), afterFinish)
  }

  const platform = (): Platform | undefined => {
    const os = doc.documentElement.dataset.os
    return os === 'android' || os === 'windows' ? os : undefined
  }

  function selectedPicture(card: HTMLElement | null | undefined, os: Platform) {
    const figure = card?.querySelector<HTMLElement>(':scope > figure[data-scene]')
    const image = figure?.querySelector<HTMLImageElement>(':scope > .art:not(.failed) > img.wallpaper:not(.outgoing)')
    const source = image?.dataset[os]
    if (!source || !image?.complete || !image.naturalWidth || !figure || figure.dataset.pending ||
        figure.dataset.ready !== os || figure.dataset.picture !== os ||
        image.currentSrc !== new URL(source,doc.baseURI).href) return
    return image
  }

  function drainResponse(title?: Cue) {
    if (!pendingResponse || !responseScene || !response || !beforeCard || !afterCard ||
        active.size || unavailable()) return false
    const band = viewportBand(), aperture = visibleFilm()
    if (!aperture || aperture.getBoundingClientRect().bottom <= band.top) {
      pendingResponse = false
      return false
    }
    const os = platform()
    if (!os) return false
    const before = selectedPicture(beforeCard,os), after = selectedPicture(afterCard,os)
    if (!before || !after) return false
    const r = aperture.getBoundingClientRect(), label = filmLabel?.getBoundingClientRect()
    if (!label || r.width < 170 || r.height < 96 ||
        label.top < band.top || r.bottom > band.bottom-12 ||
        r.left < 0 || r.right > view!.innerWidth) return false
    const started = play((done,cancelled) => responseScene!.playGsapResponse(response,{
      before, after, band, aperture,
      stagedType: title ? () => { playTitle(title) } : undefined,
      keep: (retire, frozenByReduction) => {
        const reducedStill = frozenByReduction && preserveResponseOnReduction &&
          motion.matches && !surfaceQuiet() && !view!.location.hash
        if ((!reducedStill && unavailable()) || platform() !== os) { retire(); return }
        restoreResponseFilm?.()
        // The static crop can outlive the motion director on live reduction.
        // Own its loss of scene/viewport separately, without another clock.
        const lifetime = new AbortController()
        const clear = () => {
          if (lifetime.signal.aborted) return
          lifetime.abort()
          retire()
          if (restoreResponseFilm === clear) restoreResponseFilm = undefined
        }
        restoreResponseFilm = clear
        const cleanup = {signal:lifetime.signal}
        for (const type of ['resize','pagehide','hashchange','popstate']) view!.addEventListener(type,clear,cleanup)
        doc.addEventListener('platformchange',clear,cleanup)
        doc.addEventListener('visibilitychange',() => { if (doc.hidden) clear() },cleanup)
        forced.addEventListener?.('change',() => { if (forced.matches) clear() },cleanup)
      },
      done, cancelled,
    }))
    if (started) pendingResponse = false
    return started
  }

  function viewportBand() {
    const dock = doc.querySelector<HTMLElement>('.action-bar.docked')
    const mast = doc.querySelector<HTMLElement>('.site-nav--persistent')
    const sticky = mast && view!.getComputedStyle(mast).position === 'sticky' ? mast.getBoundingClientRect().bottom : 0
    return { top: Math.max(0, sticky), bottom: Math.min(view!.innerHeight - 48, (dock?.getBoundingClientRect().top ?? view!.innerHeight) - 2) }
  }

  function drainTitles() {
    if (active.size || unavailable()) return
    const band = viewportBand()
    const visible: { cue: Cue; top: number }[] = []
    for (const cue of pendingTitles.values()) {
      const rect = cue.node.getBoundingClientRect()
      if (!rect.height || !rect.width || rect.top < band.top ||
          rect.right <= 0 || rect.left >= view!.innerWidth ||
          cue.node.closest('section')?.contains(doc.activeElement) ||
          view!.getComputedStyle(cue.node).visibility !== 'visible') {
        pendingTitles.delete(cue.node)
      } else {
        const editorial = anime?.wideAnimeType(cue.node,cue.role)
        const wholeChapter = cue.node.matches('.reading > section > h2')
        const enough = editorial || wholeChapter ? rect.bottom <= band.bottom :
          Math.min(rect.bottom,band.bottom) - rect.top >= Math.min(rect.height / 2,12)
        if (enough) visible.push({ cue, top:rect.top })
      }
    }
    visible.sort((a,b) => a.top - b.top)
    for (const { cue } of visible) {
      pendingTitles.delete(cue.node)
      if (playTitle(cue, drainTitles)) break
    }
  }

  function consume(node: Element) {
    const cue = cues.get(node)
    cues.delete(node)
    observer?.unobserve(node)
    return cue
  }

  function consumePassed() {
    for (const node of cues.keys()) {
      if (node.getBoundingClientRect().top <= view!.innerHeight - 48) consume(node)
    }
  }

  function confirmEnd() {
    const event = pendingEnd
    if (!event || event.eventPhase !== Event.NONE) return false
    pendingEnd = undefined
    if (event.defaultPrevented) return false
    stop()
    return true
  }

  view.addEventListener('keydown', event => {
    if (!isDocumentEnd(event, doc, view)) return
    pendingEnd = event
    view.queueMicrotask(() => {
      if (signal.aborted || pendingEnd !== event) return
      if (event.eventPhase === Event.NONE) confirmEnd()
      else if (endFrame === undefined) endFrame = view.requestAnimationFrame(() => {
        endFrame = undefined
        confirmEnd()
      })
    })
  }, { signal })

  function finishJump() {
    consumePassed()
    jumping = false
    if (jumpTimer !== undefined) view!.clearTimeout(jumpTimer)
    jumpTimer = undefined
  }

  function waitForScrollEnd() {
    if (jumpTimer !== undefined) view!.clearTimeout(jumpTimer)
    jumpTimer = view!.setTimeout(finishJump, 220)
  }

  motion.addEventListener('jump', () => {
    jumping = true
    openingAllowed = false
    settle()
    consumePassed()
    waitForScrollEnd()
  }, { signal })
  view.addEventListener('scroll', () => {
    if (view.scrollY) openingAllowed = false
    if (opening) settle()
    if (jumping) waitForScrollEnd()
    else if (serialTitles && pendingTitles.size) drainTitles()
    else if (pendingResponse) drainResponse()
  }, { passive: true, signal })
  doc.addEventListener('scrollend', () => { if (jumping) finishJump() }, { signal })
  for (const type of ['pointerdown','keydown','focusin','input']) {
    doc.addEventListener(type, () => { openingAllowed = false; settle() }, { capture:true, signal })
  }
  doc.addEventListener('platformchange', () => {
    openingAllowed = false
    settle()
    restorePoster?.()
    restoreResponseFilm?.()
  }, { capture:true, signal })
  doc.addEventListener('change', event => {
    const target = event.target
    if (!event.isTrusted || !(target instanceof HTMLInputElement) || !target.checked ||
        !target.matches('.platforms input[type="radio"]') || !anime || !gsapScene) return
    const glyph = target.closest('label')?.querySelector<HTMLElement>('.check > .glyph')
    if (glyph) play(done => anime!.playAnimeType(glyph,'micro',{
      done, subscribe:gsapScene!.subscribeCinemaTick
    }))
  },{signal})
  for (const type of ['hashchange','popstate','pagehide']) view.addEventListener(type,stop,{signal})
  view.addEventListener('resize', () => {
    openingAllowed = false
    settle()
    restorePoster?.()
    restoreResponseFilm?.()
    consumePassed()
  }, { signal })
  doc.addEventListener('visibilitychange', stop, { signal })
  motion.addEventListener('change', () => halt(motion.matches), { signal })
  forced.addEventListener?.('change', stop, { signal })

  for (const [selector, role] of [...chapterTitles, ...utilityTitles]) {
    const node = doc.querySelector<HTMLElement>(selector)
    if (node) cues.set(node, { node, role })
  }
  for (const node of doc.querySelectorAll<HTMLElement>('main#main > .reading > section[id] > h2[id]')) {
    cues.set(node, { node, role: 'reading-' + node.id })
  }
  if (filmWindow) cues.set(filmWindow, { node:filmWindow, role:'response-film' })
  if (!heroTitle && !cues.size) return

  void Promise.all([import('./phase-gsap-cinema'),import('./phase-anime-type')]).then(([scene, type]) => {
    if (signal.aborted || quiet() || view.location.hash) return
    gsapScene = scene
    anime = type
    if (response && filmWindow && beforeCard?.querySelector('figure.contact_before img[data-android],figure.contact_before img[data-windows]') &&
        afterCard?.querySelector('figure.contact_after img[data-android],figure.contact_after img[data-windows]')) {
      void import('./phase-gsap-response').then(module => {
        if (signal.aborted) return
        responseScene = module
        drainResponse()
      }).catch(() => { pendingResponse = false })
    }
    if (hero && heroTitle) {
      const host = hero, title = { node:heroTitle, role:'opening' }
      const latest = 950
      const mayOpen = () => !unavailable() && openingAllowed && (scroller?.scrollTop ?? 0) === 0 &&
        (!doc.activeElement || doc.activeElement === doc.body) && view.performance.now() - launchAt < latest
      const onlyType = () => {
        if (!mayOpen()) return
        opening = playTitle(title)
      }
      const figure = host.querySelector<HTMLElement>('figure[data-home-opening]')
      const base = figure?.querySelector<HTMLImageElement>(':scope > .art > img.wallpaper:not(.outgoing)')
      const os = platform()
      const source = os && base?.dataset[os]
      const awakeSrc = os && base?.getAttribute('data-cinema-answer-' + os)
      const awakeAlt = os && base?.getAttribute('data-cinema-alt-' + os)
      const originalAlt = os && base?.getAttribute('data-alt-' + os)
      if (mayOpen() && os && figure && base && source && awakeSrc && awakeAlt && originalAlt) {
        const target = new URL(awakeSrc,doc.baseURI)
        const original = new URL(source,doc.baseURI)
        const eligible = target.origin === original.origin && target.href !== original.href &&
          approvedCinemaSource(target,view.location.origin,os,'opening')
        if (!eligible) onlyType()
        else {
          const ready = () => platform() === os && figure.dataset.ready === os &&
            figure.dataset.picture === os && !figure.dataset.pending && base.complete &&
            base.naturalWidth > 0 && base.naturalHeight > 0 && base.currentSrc === original.href &&
            base.parentElement?.matches('.art:not(.failed)') === true
          const coordinates = os === 'android'
            ? { hand:[26,59], eyes:[67,42.5] } as const
            : { hand:[36,60.8], eyes:[78.3,37] } as const
          function keep(answer: HTMLImageElement) {
            if (unavailable() || !ready() || answer.currentSrc !== target.href ||
                !answer.complete || !answer.naturalWidth) return
            const position = view!.getComputedStyle(base!).objectPosition
            answer.removeAttribute('style')
            answer.removeAttribute('data-cinema-answer-layer')
            answer.dataset.cinemaRetained = 'awake'
            answer.alt = ''
            answer.setAttribute('aria-hidden','true')
            answer.inert = true
            answer.style.objectPosition = position
            base!.after(answer)
            base!.alt = awakeAlt!
            figure!.dataset.openingPose = 'awake'
            restorePoster = () => {
              answer.remove()
              if (base!.alt === awakeAlt) base!.alt = originalAlt!
              delete figure!.dataset.openingPose
              restorePoster = undefined
            }
          }
          let parked: HTMLImageElement | undefined
          let observer: MutationObserver | undefined
          let timer: number | undefined
          const clean = (keepDecoded = false) => {
            observer?.disconnect()
            base.removeEventListener('load',load)
            if (timer !== undefined) view.clearTimeout(timer)
            if (!keepDecoded) parked?.removeAttribute('src')
            parked = undefined
            openingWait = undefined
          }
          openingWait = () => clean()
          timer = view.setTimeout(() => {
            if (!openingWait) return
            clean()
            onlyType()
          }, Math.max(0, Math.min(540, latest - 25 - (view.performance.now() - launchAt))))
          const load = () => {
            if (!openingWait || !mayOpen() || !ready() || parked) return
            observer?.disconnect()
            const answer = doc.createElement('img')
            if (typeof answer.decode !== 'function') { clean(); onlyType(); return }
            parked = answer
            answer.decoding = 'async'
            answer.src = target.href
            void answer.decode().then(() => {
              if (parked !== answer || !openingWait) return
              if (!mayOpen() || !ready() || answer.currentSrc !== target.href ||
                  !answer.naturalWidth || !answer.naturalHeight ||
                  Math.abs(answer.naturalWidth / answer.naturalHeight - base.naturalWidth / base.naturalHeight) > .005) {
                clean()
                onlyType()
                return
              }
              clean(true)
              opening = play(done => scene.playGsapCinema(host,'opening',{
                openingPose:{ ...coordinates, base, image:answer, settle:keep },
                stagedType: () => { playTitle(title) },
                done,
              }))
              if (!opening) {
                answer.removeAttribute('src')
                onlyType()
              }
            }).catch(() => {
              if (parked !== answer || !openingWait) return
              clean()
              onlyType()
            })
          }
          observer = new MutationObserver(load)
          observer.observe(figure,{ attributes:true,attributeFilter:['data-ready','data-pending','data-picture'] })
          // The enhanced loader can mark ready from a detached decode
          // before this real bitmap emits its own native load event.
          base.addEventListener('load',load)
          load()
        }
      } else onlyType()
    }

    if (!cues.size || typeof IntersectionObserver !== 'function') return
    if (response && filmWindow && typeof MutationObserver === 'function') {
      frameReadiness = new MutationObserver(() => { if (pendingResponse) drainResponse() })
      frameReadiness.observe(response,{subtree:true,attributes:true,attributeFilter:['data-ready','data-pending','data-picture']})
      response.addEventListener('load', event => {
        const image = event.target
        if (pendingResponse && image instanceof HTMLImageElement &&
            image.matches('article[data-order="0"] img.wallpaper,article[data-order="1"] img.wallpaper')) drainResponse()
      }, {capture:true,signal})
    }
    observer = new IntersectionObserver(entries => {
      if (signal.aborted || confirmEnd()) return
      let next: Cue | undefined
      let filmArrived = false
      for (const entry of entries) {
        if (!entry.isIntersecting || !entry.intersectionRect.height) continue
        const cue = consume(entry.target)
        if (!cue || unavailable() || entry.boundingClientRect.top < 0 ||
            cue.node.closest('section')?.contains(doc.activeElement)) continue
        if (cue.role === 'response-film') {
          const box = visibleFilm()?.getBoundingClientRect(), label = filmLabel?.getBoundingClientRect()
          const band = viewportBand()
          filmArrived = !!(box && label && box.width >= 170 && box.height >= 96 &&
            box.height + label.height + 12 <= band.bottom - band.top)
        } else if (serialTitles) pendingTitles.set(cue.node,cue)
        else if (!next || cue.node.getBoundingClientRect().top < next.node.getBoundingClientRect().top) next = cue
      }
      if (serialTitles) drainTitles()
      else {
        if (next) settle()
        const os = platform()
        if (filmArrived && os && beforeCard?.querySelector<HTMLImageElement>('img.wallpaper')?.dataset[os] &&
            afterCard?.querySelector<HTMLImageElement>('img.wallpaper')?.dataset[os]) {
          pendingResponse = true
          // Only the separate film's real entry can advance these two
          // previews; the original photos never host the motion.
          primeResponse?.(os,true)
        }
        const stagedResponse = next?.role === 'response' && drainResponse(next)
        if (!stagedResponse) {
          if (next) playTitle(next,drainResponse)
          else drainResponse()
        }
      }
      if (!cues.size) observer?.disconnect()
    // A notification at zero area is not a visible admission.
    }, { rootMargin:'0px 0px -48px 0px', threshold:0.01 })
    for (const node of cues.keys()) observer.observe(node)
  }).catch(stop)
}

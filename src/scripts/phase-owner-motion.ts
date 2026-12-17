import { ease, motion } from './reveals'

const mounted = new WeakSet<Document>()

function playPseudo(node: Element, id: string, frames: Keyframe[], delay: number, duration: number,
  pseudoElement: '::before' | '::after') {
  if (!node.animate) return
  let effect: Animation
  try {
    effect = node.animate(frames, { delay, duration, fill: 'backwards', pseudoElement })
  } catch {
    return
  }
  if ((effect.effect as KeyframeEffect | null)?.pseudoElement !== pseudoElement) {
    effect.cancel()
    return
  }
  effect.id = 'vixie:owner-' + id
  return effect
}

/**
 * The still is the CSS default. On a fresh Home arrival, a press-sheet
 * register draw expands along the photograph field while a small type
 * margin tick settles. Both share the native document timeline; neither
 * moves the art, text, controls, nor the existing corner/strip handles.
 */
export function installOwnerMotion(resuming = false, doc = document) {
  const view = doc.defaultView
  if (!view || mounted.has(doc)) return
  mounted.add(doc)
  const root = doc.documentElement
  const forced = view.matchMedia('(forced-colors: active)')
  const handles = new Set<Animation>()

  const quiet = () => doc.hidden || forced.matches
  const syncQuiet = () => {
    root.toggleAttribute('data-owner-motion-quiet', quiet())
  }
  const settle = () => {
    for (const handle of handles) {
      handle.onfinish = handle.oncancel = null
      handle.cancel()
    }
    handles.clear()
  }
  const visibility = () => {
    syncQuiet()
    if (quiet()) settle()
  }
  syncQuiet()
  doc.addEventListener('visibilitychange', visibility)
  forced.addEventListener?.('change', visibility)
  // Persist only the lightweight visibility policy with the bfcached page.
  // A local visit either consumes the opening or keeps the exact still.
  view.addEventListener('pageshow', visibility)

  const navigation = view.performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
  if (resuming || motion.matches || quiet() || view.location.hash ||
      (navigation && navigation.type !== 'navigate')) return

  // The chapter's threshold is independent of whether the opener earned
  // an entrance. In particular a slow hydration can miss the opener only.
  let settleEntrance = settle
  watchResponseChapter(doc, view, forced, quiet, () => settleEntrance())

  const hero = doc.querySelector('#wallpaper_intro.hero-wallpaper')
  if (!hero || view.scrollY || (doc.activeElement && doc.activeElement !== doc.body)) return
  const entrance = new AbortController()
  const untilSettled = { capture: true, signal: entrance.signal }
  const stop = () => {
    settle()
    entrance.abort()
  }
  settleEntrance = stop
  const play = (node: Element | null, id: string, frames: Keyframe[], delay: number, duration: number, pseudoElement: '::before' | '::after' = '::before') => {
    if (!node?.animate || entrance.signal.aborted || motion.matches || quiet()) return
    const effect = playPseudo(node, id, frames, delay, duration, pseudoElement)
    if (!effect) return
    handles.add(effect)
    const release = () => {
      handles.delete(effect)
      if (!handles.size) entrance.abort()
    }
    effect.onfinish = effect.oncancel = release
  }

  // M01/M02: thin ink becomes an opposing pair of print plates, then
  // registers back to the still. No part of the picture is translated.
  const plate = hero.querySelector('figure.opening')
  play(plate, 'hero-registration', [
    { transform: 'scale(.06,.125)', offset: 0, easing: ease },
    { transform: 'scale(.64,1)', offset: .32, easing: 'cubic-bezier(.3,0,.3,1)' },
    { transform: 'scale(.92,.82)', offset: .68, easing: ease },
    { transform: 'scaleY(.125)', offset: 1 },
  ], 0, 900)
  play(plate, 'hero-overprint', [
    { transform: 'scale(.12,.125)', offset: 0, easing: ease },
    { transform: 'scale(.75,1)', offset: .42, easing: 'cubic-bezier(.3,0,.3,1)' },
    { transform: 'scale(.91,.73)', offset: .73, easing: ease },
    { transform: 'scaleY(.125)', offset: 1 },
  ], 120, 780, '::after')
  play(hero.querySelector('.hero-copy > p.lead'), 'hero-lead', [
    { transform: 'translateY(-2px) scaleY(.3)', easing: ease },
    { transform: 'none' },
  ], 80, 700)

  if (!handles.size) {
    entrance.abort()
    return
  }
  for (const type of ['pointerdown', 'keydown', 'focusin', 'input', 'platformchange', 'visibilitychange']) {
    doc.addEventListener(type, stop, untilSettled)
  }
  for (const type of ['hashchange', 'popstate', 'resize', 'pagehide']) {
    view.addEventListener(type, stop, { signal: entrance.signal })
  }
  view.addEventListener('scroll', stop, { passive: true, signal: entrance.signal })
  motion.addEventListener('change', stop, { signal: entrance.signal })
  motion.addEventListener('jump', stop, { signal: entrance.signal })
  forced.addEventListener?.('change', stop, { signal: entrance.signal })
}

// One native chapter threshold. The authored plate is only a registration
// cue for the paired story, whether its honest equivalent is art or text.
function watchResponseChapter(doc: Document, view: Window, forced: MediaQueryList,
  quiet: () => boolean, settleOpening: () => void) {
  const plate = doc.querySelector<HTMLElement>('#companion_response > .moments')
  const first = plate?.querySelector<HTMLElement>(':scope > .moment[data-order="0"]')
  const second = plate?.querySelector(':scope > .moment[data-order="1"]')
  if (!plate || !first || !second || typeof IntersectionObserver !== 'function' || !plate.animate) return

  const lifecycle = new AbortController()
  const { signal } = lifecycle
  const reached = () => first.getBoundingClientRect().top <= view.innerHeight - 48
  let effect: Animation | undefined
  let pendingEnd: KeyboardEvent | undefined
  let endFrame: number | undefined

  function stop() {
    if (signal.aborted) return
    lifecycle.abort()
    observer.disconnect()
    pendingEnd = undefined
    if (endFrame !== undefined) view.cancelAnimationFrame(endFrame)
    endFrame = undefined
    if (!effect) return
    effect.onfinish = effect.oncancel = null
    effect.cancel()
    effect = undefined
  }

  function consumeDocumentEnd() {
    const event = pendingEnd
    // A task for an actual rendering checkpoint is safe; an early
    // microtask between native listeners may still see bubbling.
    if (!event || event.eventPhase !== Event.NONE) return false
    pendingEnd = undefined
    if (event.defaultPrevented) return false
    stop()
    return true
  }

  function noteDocumentEnd(event: KeyboardEvent) {
    if (event.key !== 'End' || !event.isTrusted || event.defaultPrevented || event.repeat ||
        event.isComposing || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey ||
        quiet() || motion.matches || doc.designMode === 'on' || doc.querySelector('dialog[open], [aria-modal="true"]:not([hidden])')) return
    const scroller = doc.scrollingElement
    if (!scroller || scroller.scrollHeight - scroller.clientHeight <= scroller.scrollTop + 1) return
    for (const node of event.composedPath()) {
      if (!(node instanceof HTMLElement)) continue
      if (node.isContentEditable ||
          node.matches('a[href],button,input,select,textarea,summary,dialog,[role="combobox"],[role="grid"],[role="listbox"],[role="menu"],[role="slider"],[role="spinbutton"],[role="tablist"],[role="textbox"],[role="tree"]')) return
      if (node === doc.body || node === doc.documentElement) continue
      if (node.scrollHeight > node.clientHeight + 1 && /^(auto|scroll)$/.test(view.getComputedStyle(node).overflowY)) return
    }

    pendingEnd = event
    view.queueMicrotask(() => {
      if (signal.aborted || pendingEnd !== event) return
      if (event.eventPhase === Event.NONE) consumeDocumentEnd()
      else if (endFrame === undefined) {
        endFrame = view.requestAnimationFrame(() => {
          endFrame = undefined
          consumeDocumentEnd()
        })
      }
    })
  }

  const observer = new IntersectionObserver(entries => {
    if (signal.aborted || !entries.some(entry => entry.isIntersecting && entry.intersectionRect.height > 0) ||
        consumeDocumentEnd()) return
    observer.disconnect()
    if (quiet() || motion.matches || view.location.hash ||
        first.getBoundingClientRect().top < 0 || plate.contains(doc.activeElement)) {
      stop()
      return
    }
    settleOpening()
    effect = playPseudo(plate, 'response-register', [
      { transform: 'scale(.16,.125)', offset: 0, easing: ease },
      { transform: 'scale(.74,1)', offset: .34, easing: 'cubic-bezier(.3,0,.3,1)' },
      { transform: 'scale(1,.77)', offset: .66, easing: ease },
      { transform: 'scaleY(.125)', offset: 1 },
    ], 0, 820, '::after')
    if (!effect) { stop(); return }
    const finish = () => { effect = undefined; stop() }
    effect.onfinish = effect.oncancel = finish
  }, { rootMargin: '0px 0px -48px 0px' })

  const interruptIfReached = () => {
    if (effect || reached()) stop()
  }
  for (const type of ['pointerdown', 'focusin', 'input', 'platformchange']) {
    doc.addEventListener(type, interruptIfReached, { capture: true, signal })
  }
  doc.addEventListener('keydown', event => {
    // Dormant chapters defer End to the final native-intent check below.
    if (event.key !== 'End' || effect) interruptIfReached()
  }, { capture: true, signal })
  view.addEventListener('keydown', noteDocumentEnd, { signal })
  doc.addEventListener('visibilitychange', stop, { signal })
  for (const type of ['hashchange', 'popstate', 'pagehide']) {
    view.addEventListener(type, stop, { signal })
  }
  view.addEventListener('resize', interruptIfReached, { signal })
  motion.addEventListener('change', () => { if (motion.matches || effect) stop() }, { signal })
  motion.addEventListener('jump', interruptIfReached, { signal })
  forced.addEventListener?.('change', stop, { signal })

  // Initial or restored viewports do not restart anything already in view.
  if (reached()) stop()
  else observer.observe(first)
}

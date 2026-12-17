import { motion } from './reveals'

const installed = new WeakSet<Document>()
const sectionTitles = [
  ['#companion_response > h2', 'response', 16, .94, 600],
  ['#device_comparison > h2', 'comparison', 12, .92, 560],
  ['#wallpaper_setup #setup-heading', 'setup', 12, .94, 510],
  ['#cost_and_download > #cost-heading', 'closing', 10, .94, 470],
] as const

const utilityTitles = [
  ['#guides > h2', 'utility-guides'],
  ['#troubleshooting > h2', 'utility-troubleshooting'],
  ['#explore-release-title', 'utility-explore-release'],
  ['body[data-page="explore"] main#main > .utility.help > section:last-of-type > h2', 'utility-explore-product'],
  ['.utility.downloads #releases', 'utility-download-release'],
] as const

type Cue = {
  node: HTMLElement
  id: string
  offset: number
  scale: number
  duration: number
}

const editorOrControl = 'a[href],button,input,select,textarea,summary,dialog,[role="combobox"],[role="grid"],[role="listbox"],[role="menu"],[role="slider"],[role="spinbutton"],[role="tablist"],[role="textbox"],[role="tree"]'

// A real document End can smoothly pass an observer while its velocity
// event already fired elsewhere. Resolve the browser action, not a guess
// from velocity, and never claim keys edited or canceled by a control.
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

/** Bounded WAAPI beats, readable at every frame. Browser owns all scroll. */
export function installBoldMotion(resuming = false, doc = document) {
  const view = doc.defaultView
  if (!view || installed.has(doc)) return
  installed.add(doc)

  const nav = view.performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
  const forced = view.matchMedia('(forced-colors: active)')
  const surfaceQuiet = () => doc.hidden || forced.matches
  const syncSurface = () => doc.documentElement.toggleAttribute('data-owner-motion-quiet', surfaceQuiet())
  syncSurface()
  doc.addEventListener('visibilitychange', syncSurface)
  view.addEventListener('pageshow', syncSurface)
  forced.addEventListener?.('change', syncSurface)
  const quiet = () => surfaceQuiet() || motion.matches
  if (resuming || quiet() || view.location.hash || (nav && nav.type !== 'navigate')) return

  const controller = new AbortController()
  const { signal } = controller
  const active = new Set<Animation>()
  const cues = new Map<Element, Cue>()
  const pendingTitles = new Map<Element, Cue>()
  let observer: IntersectionObserver | undefined
  let opening = false
  let jumping = false
  let jumpTimer: number | undefined
  let pendingEnd: KeyboardEvent | undefined
  let endFrame: number | undefined

  function settle() {
    pendingTitles.clear()
    for (const item of active) {
      item.oncancel = item.onfinish = null
      item.cancel()
    }
    active.clear()
    opening = false
  }

  function stop() {
    if (signal.aborted) return
    controller.abort()
    observer?.disconnect()
    cues.clear()
    settle()
    pendingEnd = undefined
    if (endFrame !== undefined) view!.cancelAnimationFrame(endFrame)
    if (jumpTimer !== undefined) view!.clearTimeout(jumpTimer)
  }

  function play(node: Element, id: string, frames: Keyframe[], duration: number,
    delay = 0, pseudoElement?: '::before', afterFinish?: () => void) {
    if (!node.animate || signal.aborted || quiet()) return
    let effect: Animation
    try {
      effect = node.animate(frames, { duration, delay, pseudoElement, fill: 'backwards' })
    } catch {
      return
    }
    if (pseudoElement && (effect.effect as KeyframeEffect | null)?.pseudoElement !== pseudoElement) {
      effect.cancel()
      return
    }
    effect.id = 'vixie:bold-' + id
    active.add(effect)
    const release = () => {
      active.delete(effect)
      if (!active.size) opening = false
    }
    effect.oncancel = release
    effect.onfinish = afterFinish ? () => { release(); afterFinish() } : release
    return effect
  }

  function playTitle(cue: Cue, delay = 0, afterFinish?: () => void) {
    const rect = cue.node.getBoundingClientRect()
    if (!rect.height || !rect.width) return
    // Use available type spacing, not a fixed jump into the next control.
    const next = cue.node.nextElementSibling?.getBoundingClientRect()
    const room = next?.height ? Math.max(0, next.top - rect.bottom - 2) : cue.offset
    const y = Math.round(Math.min(cue.offset, rect.height * .28, room))
    return play(cue.node, cue.id, [
      { transform: `translateY(${y}px) scaleX(${cue.scale})`, easing: 'cubic-bezier(.38,.02,.26,1)' },
      { transform: 'none' },
    ], cue.duration, delay, undefined, afterFinish)
  }

  function drainTitles() {
    if (active.size || signal.aborted || quiet() || jumping || view!.location.hash) return
    const visible: { cue: Cue; top: number }[] = []
    for (const cue of pendingTitles.values()) {
      const rect = cue.node.getBoundingClientRect()
      // A queued heading may have moved away while the previous cue played.
      if (!rect.height || !rect.width || rect.top < 0 || rect.top >= view!.innerHeight - 48 ||
          rect.right <= 0 || rect.left >= view!.innerWidth ||
          cue.node.closest('section')?.contains(doc.activeElement) ||
          view!.getComputedStyle(cue.node).visibility !== 'visible') {
        pendingTitles.delete(cue.node)
      } else {
        visible.push({ cue, top: rect.top })
      }
    }
    visible.sort((a, b) => a.top - b.top)
    for (const { cue } of visible) {
      pendingTitles.delete(cue.node)
      if (playTitle(cue, 0, drainTitles)) break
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
    // A trusted dispatch can checkpoint microtasks between listeners.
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
    settle()
    consumePassed()
    waitForScrollEnd()
  }, { signal })
  view.addEventListener('scroll', () => {
    if (opening) settle()
    if (jumping) waitForScrollEnd()
  }, { passive: true, signal })
  doc.addEventListener('scrollend', () => { if (jumping) finishJump() }, { signal })
  for (const type of ['pointerdown', 'keydown', 'focusin', 'input', 'platformchange']) {
    doc.addEventListener(type, settle, { capture: true, signal })
  }
  for (const type of ['hashchange', 'popstate', 'pagehide']) view.addEventListener(type, stop, { signal })
  view.addEventListener('resize', () => { settle(); consumePassed() }, { signal })
  doc.addEventListener('visibilitychange', stop, { signal })
  motion.addEventListener('change', stop, { signal })
  forced.addEventListener?.('change', stop, { signal })

  const hero = doc.querySelector('#wallpaper_intro.hero-wallpaper')
  const title = hero?.querySelector<HTMLElement>(':scope > .hero-copy > h1[data-entrance="title"]')
  if (hero && title && !view.scrollY && (!doc.activeElement || doc.activeElement === doc.body)) {
    opening = true
    const rest = 'polygon(100% 0,100% 0,100% 100%,100% 100%)'
    if (CSS.supports('clip-path', rest)) play(hero, 'opening-field', [
      { clipPath: 'polygon(0 0,43% 0,23% 100%,0 100%)', offset: 0, easing: 'cubic-bezier(.26,.03,.38,1)' },
      { clipPath: 'polygon(53% 0,100% 0,80% 100%,31% 100%)', offset: .52, easing: 'cubic-bezier(.45,0,.32,1)' },
      { clipPath: rest, offset: 1 },
    ], 880, 0, '::before')
    playTitle({ node: title, id: 'home-title', offset: 22, scale: .92, duration: 620 }, 40)
    if (!active.size) opening = false
  }

  for (const [selector, id, offset, scale, duration] of sectionTitles) {
    const node = doc.querySelector<HTMLElement>(selector)
    if (node) cues.set(node, { node, id: 'title-' + id, offset, scale, duration })
  }
  const utility = doc.querySelector<HTMLElement>('main#main > .utility > h1, main#main > .utility.downloads > div > h1')
  if (utility) cues.set(utility, { node: utility, id: 'utility-title', offset: 12, scale: .93, duration: 520 })
  for (const [selector, id] of utilityTitles) {
    const node = doc.querySelector<HTMLElement>(selector)
    if (node) cues.set(node, { node, id, offset: 8, scale: .94, duration: 480 })
  }
  for (const node of doc.querySelectorAll<HTMLElement>('main#main > .reading > section[id] > h2[id]')) {
    cues.set(node, { node, id: 'reading-' + node.id, offset: 8, scale: .94, duration: 480 })
  }

  if (!cues.size || typeof IntersectionObserver !== 'function') return
  // Preserve the singular Home handoff and the recovery surface's still
  // alternatives. Co-visible utility and reading headings get one turn each.
  const serialTitles = !hero && doc.body.dataset.page !== '404'
  observer = new IntersectionObserver(entries => {
    if (signal.aborted || confirmEnd()) return
    let next: Cue | undefined
    for (const entry of entries) {
      if (!entry.isIntersecting || !entry.intersectionRect.height) continue
      const cue = consume(entry.target)
      if (!cue || quiet() || jumping || view.location.hash ||
          entry.boundingClientRect.top < 0 || cue.node.closest('section')?.contains(doc.activeElement)) continue
      if (serialTitles) pendingTitles.set(cue.node, cue)
      else if (!next || cue.node.offsetTop < next.node.offsetTop) next = cue
    }
    if (serialTitles) drainTitles()
    else if (next) {
      settle()
      playTitle(next)
    }
    if (!cues.size) observer?.disconnect()
  // Edge adjacency can intersect at zero area; notify again on positive entry.
  }, { rootMargin: '0px 0px -48px 0px', threshold: 0.01 })
  for (const node of cues.keys()) observer.observe(node)
}

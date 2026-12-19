import Lenis from 'lenis'
import '../styles/phase-lenis.css'

// Cover 64% in the first 22% of the trip. The two curves have the
// same velocity at the join, then brake to a complete stop.
const duration = 1.2
function sectionEase(t: number) {
  const join = 0.22
  const remaining = 0.36
  if (t >= join) return 1 - remaining * ((1 - t) / (1 - join)) ** 2
  const u = t / join
  const exitSpeed = 2 * remaining * join / (1 - join)
  return (1 - remaining) * u * u * (3 - 2 * u) + exitSpeed * u * u * (u - 1)
}

interface PhaseWheelOptions {
  motion: EventTarget & { readonly matches: boolean }
  sheet: HTMLDialogElement
}

function keepNative(event: Event) {
  for (const node of event.composedPath()) {
    if (!(node instanceof HTMLElement) || node === document.documentElement || node === document.body) continue
    // The platform radio covers its entire label. It needs the arrow
    // keys, but a wheel or vertical swipe here still turns the page.
    if (!(event instanceof KeyboardEvent) && node.matches('.platforms input[type="radio"]')) continue
    if (node.isContentEditable || node.matches(
      'input, select, textarea, [role="spinbutton"], [role="slider"], [data-lenis-prevent], [data-lenis-prevent-wheel], [data-lenis-prevent-vertical]',
    )) return true
    if (node.scrollHeight > node.clientHeight && /^(auto|overlay|scroll)$/.test(getComputedStyle(node).overflowY)) {
      return true
    }
  }
  return false
}

export function installPhaseWheel({ motion, sheet }: PhaseWheelOptions) {
  const root = document.documentElement
  const lifecycle = new AbortController()
  const { signal } = lifecycle
  let lenis: Lenis | undefined
  let frame: number | undefined
  let lastFrameAt: number | undefined
  let wheelTime = 1
  let parked = false
  let unavailable = false
  const available = () => !signal.aborted && !parked && !document.hidden && !motion.matches
  const eligible = () => available() && !sheet.open && (window.visualViewport?.scale ?? 1) === 1
  const movedNatively = (engine: Lenis) => Math.abs(window.scrollY - engine.animatedScroll) > 2

  const panels = Array.from(document.querySelectorAll<HTMLElement>(
    '#main > .opening-reel, #main > section, #main > .utility.help > section:not(:first-of-type), #site_footer',
  ))
  const mast = document.querySelector<HTMLElement>('.site-nav')
  let direction = 0
  let lastInput = 0
  let intent = 0

  // Each Home panel includes the mast. Utility pages start below it.
  const home = !!document.querySelector('#main > .opening-reel')
  let aligned: HTMLElement | undefined
  let alignedY = 0
  let resizeTimer = 0

  function rememberPanel() {
    if (!home || resizeTimer || lenis?.isSmooth) return
    aligned = panels.find(panel => Math.abs(panel.getBoundingClientRect().top) < 2)
    alignedY = scrollY
  }

  function resizePanels() {
    cancel()
    if (!aligned || !eligible() || Math.abs(scrollY - alignedY) > 2) return
    window.clearTimeout(resizeTimer)
    resizeTimer = window.setTimeout(() => {
      resizeTimer = 0
      if (!aligned || !eligible() || Math.abs(scrollY - alignedY) > 2) return
      alignedY = Math.round(scrollY + aligned.getBoundingClientRect().top)
      window.scrollTo({ top: alignedY, behavior: 'instant' })
    }, 180)
  }

  function destination(sign: number) {
    const top = mast && getComputedStyle(mast).position === 'sticky' ? mast.offsetHeight : 0
    const viewport = innerHeight - (parseFloat(getComputedStyle(root).getPropertyValue('--dock')) || 0)
    const bottom = root.scrollHeight - innerHeight
    const stops = [0, bottom]
    for (const panel of panels) {
      const rect = panel.getBoundingClientRect()
      if (!rect.height) continue
      const inset = home ? 0 : top
      const height = viewport - inset
      const y = Math.round(scrollY + rect.top - inset)
      stops.push(y)
      // Extra reading stops keep expanded help and short screens accessible.
      const first = panel.matches('.help') ? panel.querySelector('section') : null
      const panelEnd = first?.getBoundingClientRect().bottom ?? rect.bottom
      const overflow = Math.round(panelEnd - rect.top - height)
      if (overflow > 8) {
        const parts = Math.ceil(overflow / Math.max(1, height * 0.88))
        for (let i = 1; i <= parts; i++) stops.push(y + Math.round(overflow * i / parts))
      }
    }
    const next = stops.filter(y => sign * (y - scrollY) > 3 && y >= 0 && y <= bottom)
    return sign > 0 ? Math.min(bottom, ...next) : Math.max(0, ...next)
  }

  function clearClock() {
    if (frame !== undefined) window.cancelAnimationFrame(frame)
    frame = lastFrameAt = undefined
    delete root.dataset.phaseWheel
  }

  function cancel() {
    direction = intent = 0
    clearClock()
    if (lenis && (lenis.isSmooth || movedNatively(lenis))) {
      // Public API resets the wheel target to the actual scroll without a
      // document write. No vendor .lenis-stopped overflow rule is installed.
      lenis.stop()
      lenis.start()
    }
  }

  function advance(now: number) {
    frame = undefined
    const engine = lenis
    if (!engine || !engine.isSmooth || !eligible() || movedNatively(engine)) {
      cancel()
      return
    }
    // Lenis receives a continuous clock only across active frames. An
    // inactive interval must not count toward a later gesture's easing.
    wheelTime += Math.min(54, Math.max(0, now - (lastFrameAt ?? now)))
    lastFrameAt = now
    if (root.dataset.phaseWheel !== 'active') root.dataset.phaseWheel = 'active'
    engine.raf(wheelTime)
    if (engine.isSmooth) frame = window.requestAnimationFrame(advance)
    else {
      clearClock()
      rememberPanel()
    }
  }

  // Document pages accumulate wheel deltas, including fractional trackpad
  // input. A reversal discards only the distance still in flight.
  function scrollDocument(delta: number, seconds: number) {
    const engine = lenis
    if (!engine || !eligible() || !delta) return false
    if (movedNatively(engine) || (engine.isSmooth && Math.sign(delta) !== direction)) cancel()
    const start = engine.isSmooth ? engine.targetScroll : scrollY
    const target = Math.max(0, Math.min(engine.limit, start + delta))
    if (target === start) return engine.isSmooth
    direction = Math.sign(delta)
    engine.scrollTo(target, {
      duration: seconds,
      easing: t => 1 - (1 - t) ** 2,
      programmatic: false,
    })
    if (frame === undefined) {
      lastFrameAt = performance.now()
      frame = requestAnimationFrame(advance)
    }
    return true
  }

  function travel(sign: number, panel?: HTMLElement) {
    if (!lenis || !eligible() || panels.length < 2) return false
    if (movedNatively(lenis)) cancel()
    if (lenis.isSmooth) {
      if (!panel && direction === sign) return true
      cancel()
    }
    const target = panel
      ? Math.round(scrollY + panel.getBoundingClientRect().top - (home ? 0 : (mast?.offsetHeight ?? 0)))
      : destination(sign)
    if (Math.abs(target - scrollY) < 2) return false
    direction = sign
    lastFrameAt = performance.now()
    lenis.scrollTo(target, { duration, easing: sectionEase, programmatic: false })
    if (frame === undefined) frame = requestAnimationFrame(advance)
    return true
  }

  function release() {
    window.clearTimeout(resizeTimer)
    resizeTimer = 0
    delete root.dataset.panelMotion
    direction = intent = 0
    clearClock()
    lenis?.destroy()
    lenis = undefined
    wheelTime = 1
  }

  function sync() {
    if (!available()) {
      release()
      return
    }
    if (lenis || unavailable) return
    try {
      lenis = new Lenis({
        smoothWheel: true,
        syncTouch: false,
        anchors: false,
        autoToggle: false,
        autoRaf: false,
        autoResize: false,
        naiveDimensions: true,
        allowNestedScroll: true,
        respectReducedMotion: true,
        virtualScroll: ({ event, deltaX, deltaY }) => {
          // Touch and keyboard use travel() directly. Never start a second
          // native Lenis interpolation on top of a section transition.
          if (!(event instanceof WheelEvent)) return false
          if (!event.isTrusted || !event.cancelable || event.defaultPrevented ||
              event.ctrlKey || event.metaKey || event.altKey || event.shiftKey ||
              !Number.isFinite(deltaY) || Math.abs(deltaY) <= Math.abs(deltaX) ||
              !eligible() || keepNative(event)) {
            cancel()
            return false
          }
          if (!home) {
            // Shorter settling time for the tiny deltas of a trackpad.
            const seconds = 0.14 + Math.min(1, Math.abs(deltaY) / 100) * 0.12
            if (scrollDocument(deltaY, seconds)) event.preventDefault()
            return false
          }
          const now = performance.now()
          const sign = Math.sign(deltaY)
          const gap = now - lastInput
          lastInput = now
          if (direction === sign && (lenis?.isSmooth || gap < 165)) {
            event.preventDefault()
            return false
          }
          if (gap > 165 || Math.sign(intent) !== sign) intent = 0
          intent += deltaY
          if (Math.abs(intent) < 12) {
            event.preventDefault()
            return false
          }
          intent = 0
          if (travel(sign)) event.preventDefault()
          return false
        },
      })
      if (home && panels.length > 1) root.dataset.panelMotion = ''
    } catch {
      // A missing browser capability must leave native input usable.
      unavailable = true
      release()
    }
  }

  const capture = { capture: true, passive: true, signal }
  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.isComposing || event.metaKey || event.ctrlKey ||
        event.altKey || keepNative(event) || !eligible()) return
    const space = event.key === ' '
    if (space && event.target instanceof Element && event.target.closest('button,summary,[role="button"]')) return
    const down = event.key === 'PageDown' || event.key === 'ArrowDown' || (space && !event.shiftKey)
    const up = event.key === 'PageUp' || event.key === 'ArrowUp' || (space && event.shiftKey)
    if (down || up) {
      const sign = down ? 1 : -1
      if (home) {
        if (travel(sign)) event.preventDefault()
      } else {
        const line = event.key === 'ArrowDown' || event.key === 'ArrowUp'
        const distance = line ? 40 : Math.max(40, innerHeight - (mast?.offsetHeight ?? 0) - 48)
        if (scrollDocument(sign * distance, line ? 0.18 : 0.34)) event.preventDefault()
      }
    } else if (event.key === 'Home' || event.key === 'End' || event.key === 'Tab') cancel()
  }, { signal })

  // Keep fragment links and their history entries aligned with the wheel stops.
  document.addEventListener('click', event => {
    if (!home || !event.isTrusted || event.defaultPrevented || event.button !== 0 || event.metaKey ||
        event.ctrlKey || event.shiftKey || event.altKey || !eligible() ||
        !(event.target instanceof Element) || !mast || getComputedStyle(mast).position !== 'sticky') return
    const link = event.target.closest<HTMLAnchorElement>('a[href]')
    if (!link || !link.hash || link.target || link.hasAttribute('download') ||
        link.origin !== location.origin || link.pathname !== location.pathname || link.search !== location.search) return
    const panel = document.getElementById(link.hash.slice(1))
    if (!panel?.matches('#main > section') || !panels.includes(panel)) return
    const sign = Math.sign(panel.getBoundingClientRect().top - mast.offsetHeight)
    if (!travel(sign, panel)) return
    event.preventDefault()
    if (location.hash !== link.hash) history.pushState(null, '', link.hash)
    if (!panel.hasAttribute('tabindex')) {
      panel.tabIndex = -1
      panel.addEventListener('blur', () => panel.removeAttribute('tabindex'), { once: true })
    }
    panel.focus({ preventScroll: true })
  }, { signal })

  // Capture only a deliberate vertical swipe. Taps, native scrollers,
  // horizontal gestures and pinch zoom stay with the browser.
  let swipe: { x: number; y: number; taken: boolean } | undefined
  document.addEventListener('touchstart', event => {
    const point = event.touches[0]
    swipe = home && point && event.touches.length === 1 && eligible() && !keepNative(event) &&
      !window.getSelection()?.toString()
      ? { x: point.clientX, y: point.clientY, taken: false } : undefined
  }, capture)
  document.addEventListener('touchmove', event => {
    if (!swipe || event.touches.length !== 1 || !event.cancelable || !eligible() || event.defaultPrevented) return
    if (!swipe.taken) {
      const point = event.touches[0]
      const dy = swipe.y - point.clientY
      if (Math.abs(dy) <= Math.abs(swipe.x - point.clientX)) {
        swipe = undefined
        return
      }
      if (Math.abs(dy) < 8) return
      swipe.taken = travel(Math.sign(dy))
    }
    if (swipe.taken) event.preventDefault()
  }, { passive: false, signal })
  document.addEventListener('focusin', event => {
    if (home && event.target instanceof HTMLElement && panels.includes(event.target) && lenis?.isSmooth) return
    cancel()
  }, capture)
  for (const type of ['pointerdown', 'touchstart', 'click', 'input']) {
    document.addEventListener(type, cancel, capture)
  }
  window.addEventListener('hashchange', cancel, { signal })
  window.addEventListener('resize', resizePanels, { signal })
  window.addEventListener('scrollend', rememberPanel, { signal })
  window.addEventListener('popstate', cancel, { signal })
  window.visualViewport?.addEventListener('resize', cancel, { passive: true, signal })
  window.addEventListener('pagehide', () => { parked = true; sync() }, { signal })
  window.addEventListener('pageshow', () => {
    parked = false
    sync()
  }, { signal })
  document.addEventListener('visibilitychange', sync, { signal })
  motion.addEventListener('change', sync, { signal })
  sync()

  return { cancel, destroy: () => { lifecycle.abort(); release() } }
}

import Lenis from 'lenis'
import '../styles/phase-lenis.css'

interface PhaseWheelOptions {
  motion: EventTarget & { readonly matches: boolean }
  sheet: HTMLDialogElement
}

function keepNative(event: Event) {
  for (const node of event.composedPath()) {
    if (!(node instanceof HTMLElement) || node === document.documentElement || node === document.body) continue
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
  const navigation = window.performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
  let historyWheel = navigation?.type === 'back_forward'
  let homeIntent: KeyboardEvent | undefined

  const available = () => !signal.aborted && !parked && !document.hidden && !motion.matches
  const eligible = () => available() && !sheet.open && (window.visualViewport?.scale ?? 1) === 1
  const movedNatively = (engine: Lenis) => Math.abs(window.scrollY - engine.animatedScroll) > 2

  function clearClock() {
    if (frame !== undefined) window.cancelAnimationFrame(frame)
    frame = lastFrameAt = undefined
    delete root.dataset.phaseWheel
  }

  function cancel() {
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
    wheelTime += Math.max(0, now - (lastFrameAt ?? now))
    lastFrameAt = now
    if (root.dataset.phaseWheel !== 'active') root.dataset.phaseWheel = 'active'
    engine.raf(wheelTime)
    if (engine.isSmooth) frame = window.requestAnimationFrame(advance)
    else clearClock()
  }

  function release() {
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
        duration: .30,
        easing: progress => 1 - (1 - progress) ** 4,
        virtualScroll: ({ event, deltaX, deltaY }) => {
          if (!(event instanceof WheelEvent) || !event.isTrusted || !event.cancelable ||
              event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey ||
              !Number.isFinite(deltaY) || Math.abs(deltaY) <= Math.abs(deltaX) ||
              !eligible() || keepNative(event)) {
            cancel()
            return false
          }
          const afterHome = homeIntent?.eventPhase === Event.NONE && !homeIntent.defaultPrevented
          homeIntent = undefined
          if (historyWheel || afterHome) {
            // Do not swallow the first wheel while scroll ownership returns from native navigation.
            historyWheel = false
            cancel()
            return false
          }
          if (lenis && movedNatively(lenis)) cancel()
          if (frame === undefined) {
            lastFrameAt = window.performance.now()
            frame = window.requestAnimationFrame(advance)
          }
          return true
        },
      })
    } catch {
      // A missing browser capability must leave native input usable.
      unavailable = true
      release()
    }
  }

  // Yield before native focus, key, pointer, touch and navigation defaults.
  const capture = { capture: true, passive: true, signal }
  document.addEventListener('keydown', event => {
    cancel()
    if (event.repeat && event.key === 'Home') return
    homeIntent = event.key === 'Home' && event.isTrusted && !event.defaultPrevented && !event.isComposing &&
      !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey && window.scrollY > 0 &&
      document.designMode !== 'on' && !sheet.open && !keepNative(event) ? event : undefined
  }, capture)
  for (const type of ['pointerdown', 'touchstart', 'focusin', 'click', 'input']) {
    document.addEventListener(type, cancel, capture)
  }
  for (const type of ['hashchange', 'resize']) {
    window.addEventListener(type, cancel, { signal })
  }
  window.addEventListener('popstate', event => {
    if (event.isTrusted) historyWheel = true
    cancel()
  }, { signal })
  window.visualViewport?.addEventListener('resize', cancel, { passive: true, signal })
  window.addEventListener('pagehide', () => { parked = true; sync() }, { signal })
  window.addEventListener('pageshow', event => {
    if (event.isTrusted && event.persisted) historyWheel = true
    parked = false
    sync()
  }, { signal })
  document.addEventListener('visibilitychange', sync, { signal })
  motion.addEventListener('change', sync, { signal })
  sync()

  return { cancel, destroy: () => { lifecycle.abort(); release() } }
}

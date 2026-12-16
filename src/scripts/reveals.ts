export const ease = 'cubic-bezier(0.16, 1, 0.3, 1)'

type MotionChoice = 'system' | 'reduce'
const preferenceKey = 'vixie.reduce'

function readChoice(): MotionChoice {
  try {
    return localStorage.getItem(preferenceKey) === 'true' ? 'reduce' : 'system'
  } catch {
    return 'system'
  }
}

// One signal for the lifetime of the page, including its time in BFCache.
// A page preference can make motion stricter, never override the OS.
class MotionPreference extends EventTarget {
  private readonly system = matchMedia('(prefers-reduced-motion: reduce)')
  private selected = readChoice()
  private reduced = this.matches
  private volatile = false

  constructor() {
    super()
    this.sync()
    this.system.addEventListener('change', () => this.sync())
    window.addEventListener('storage', event => {
      if (event.key === preferenceKey || event.key === null) this.sync(readChoice())
    })
    window.addEventListener('pageshow', event => {
      if (event.persisted) this.sync(this.volatile ? this.selected : readChoice())
    })
  }

  get matches() { return this.system.matches || this.selected === 'reduce' }
  get choice() { return this.selected }

  setChoice(value: MotionChoice) {
    if (value !== 'system' && value !== 'reduce') return
    try {
      localStorage.setItem(preferenceKey, String(value === 'reduce'))
      this.volatile = false
    } catch {
      this.volatile = true
    }
    this.sync(value)
  }

  private sync(value = this.selected) {
    const changed = value !== this.selected
    this.selected = value
    document.documentElement.dataset.motion = this.matches ? 'reduce' : 'normal'
    if (!changed && this.reduced === this.matches) return
    this.reduced = this.matches
    this.dispatchEvent(new Event('change'))
  }
}

export const motion = new MotionPreference()

const edgeSelector = '#companion_response, #device_comparison, #wallpaper_setup, #cost_and_download'

// Name actual surfaces, not all descendants of a section. Scene also seeds
// its opening owners in the HTML before first paint and before image decode.
const registry = {
  A01: `html, main#main, #wallpaper_intro.hero, .hero-copy, .hero-art, ${edgeSelector}`,
  A02: '.skip, .plain-nav, .plain-nav a',
  A03: '.site-nav, .mast, .mast .logo, .mast .logo .wordmark',
  A04: '.action-bar .dock-language, .action-bar .dock-menu, .dock-menu .glyph, .mast .nav-links a, .utilities a, .utilities button, .utilities .glyph',
  A06: '#sheet, .sheet-body, .sheet-top, #menu-title, #sheet [data-close], #sheet nav, #sheet nav a, #sheet .sheet-actions',
  A07: '#sheet .appearance, #sheet .appearance :is(label, input, legend, .glyph)',
  A05: '.action-slot, .action-bar, .action-bar > a[data-download], .action-bar .primary .glyph, .action-bar .comparison-link, .comparison-link .glyph',
  A08: `.hero h1, .hero h1 > span[data-for], .hero .lead, :is(${edgeSelector}) :is(h2, h3, p):not(.label)`,
  A09: `fieldset.platforms, fieldset.platforms > label, fieldset.platforms input,
    .platforms .choice-copy, .platforms .choice-name, .choice-name .glyph,
    .platforms .hint, .platforms .check, .check .glyph, .check .label`,
  A10: '#availability, #availability > span[data-for], #cost-status, #cost-status h3, #cost-status span[data-for], #cost-status .label',
  'A11 A12': '.scene, .scene .art, .scene img.wallpaper',
  A11: `.scene figcaption, .scene figcaption > span[data-for], .opening .cmyk,
    .opening .cmyk > i, .scene .image-fallback, .scene .fallback-actions, .scene .fallback-actions a`,
  A12: `.scene .launcher, .scene .launcher > span, .scene .launcher > span > img,
    .scene .pointer, .scene .pointer .glyph, .scene .chat-shape, .scene .chat-shape .glyph`,
  A14: '.playback, .playback .play-actions, .playback button, .playback .glyph, .playback [data-size], .playback [data-item-name], .art .reaction',
  A15: '.scene .image-fallback p, .scene .image-fallback [data-description], .playback :is(progress,output,[role=status],[data-message],[data-stage])',
  A19: '.utility > h1, .release-copy > h1, .downloads > div > h1, .error-reason, .error-reason :is(h2,p,a,.glyph), .waiting-reason, .waiting-reason :is(p,a,.glyph)',
  A20: '.help, .help :is(h1, h2, details, summary, .glyph, p, a), .reading :is(h1, h2, p)',
  A21: '#site_footer, #site_footer :is(h2, h3, a, .support, .legal, .signature, .wordmark)',
  A17: '#wallpaper_setup :is(h2, .setup-title, ol, li, h3, li p, a, .setup-result, .lead)',
  A18: '#cost_and_download > :is(.label, h2, p, .cost-row), #cost_and_download [data-closing-download]',
} as const

const installed = new WeakMap<Document, () => void>()

export function installReferenceReveals(resuming = false, root = document) {
  installed.get(root)?.()
  for (const [owner, selector] of Object.entries(registry)) {
    root.querySelectorAll<HTMLElement>(selector).forEach(el => {
      // Keep component-level owners when a shared cue also targets a surface.
      const names = new Set((el.dataset.motionOwner ?? '').split(/\s+/).filter(Boolean))
      for (const name of owner.split(' ')) names.add(name)
      el.dataset.motionOwner = [...names].join(' ')
    })
  }

  const abort = new AbortController()
  const { signal } = abort
  const running = new Map<Animation, HTMLElement>()
  const edges = [...root.querySelectorAll<HTMLElement>(edgeSelector)]
  // A sliver of empty leading paper in the first viewport is not the
  // beginning of the response. Observe the heading at its real position.
  const edgeAnchor = (section: HTMLElement) => {
    if (section.id === 'cost_and_download') return section.querySelector<HTMLElement>('.cost-row') ?? section
    if (section.id === 'wallpaper_setup') return section.querySelector<HTMLElement>('ol') ?? section.querySelector<HTMLElement>('h2') ?? section
    return section.querySelector<HTMLElement>(':scope > h2') ?? section
  }
  const hero = root.querySelector<HTMLElement>('#wallpaper_intro.hero')
  const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
  const restore = resuming || navigation?.type === 'back_forward' || navigation?.type === 'reload' || !!location.hash
  const still = () => signal.aborted || motion.matches || root.hidden

  function play(el: HTMLElement, id: string, transform: string, delay: number, duration: number, pseudoElement?: string) {
    if (still() || !el.animate) return
    let animation: Animation
    try {
      animation = el.animate([{ transform }, { transform: 'none' }], {
        delay, duration, easing: ease, fill: 'backwards', pseudoElement,
      })
    } catch {
      return // Native resting styles are complete even without pseudo-element WAAPI.
    }
    if (pseudoElement && (animation.effect as KeyframeEffect | null)?.pseudoElement !== pseudoElement) {
      animation.cancel() // Older engines may silently target the heading or artwork.
      return
    }
    animation.id = 'vixie:' + id
    running.set(animation, el)
    animation.onfinish = animation.oncancel = () => { running.delete(animation) }
  }

  function settle(el?: HTMLElement) {
    // Decoding an image settles that image only, not its parent's paper edges.
    for (const [animation, target] of running) {
      if (el && !el.contains(target)) continue
      running.delete(animation)
      animation.cancel()
    }
  }

  function mark(section: HTMLElement) {
    section.dataset.revealPlayed = 'true'
    section.querySelectorAll<HTMLElement>('[data-reveal], [data-entrance]').forEach(el => {
      el.dataset.revealPlayed = 'true'
    })
  }

  if (hero && !hero.dataset.revealPlayed) {
    mark(hero)
    if (!restore && !scrollY && !still() && (!root.activeElement || root.activeElement === root.body)) {
      const title = hero.querySelector<HTMLElement>('h1')
      const art = hero.querySelector<HTMLElement>('.opening .art:not(.failed)')
      if (title) play(title, 'baseline', 'scaleX(0)', 0, 180, '::after')
      if (art) {
        play(art, 'corner-top', 'translateX(-8px)', 80, 300, '::before')
        play(art, 'corner-bottom', 'translateX(8px)', 200, 300, '::after')
        art.querySelectorAll<HTMLElement>('.cmyk > i').forEach((strip, index) => {
          play(strip, 'cmyk-' + index, 'translateY(4px)', 380 + index * 40, 160)
        })
      }
    }
  }

  const utility = root.querySelector<HTMLElement>('main#main > .utility')
  if (utility && !utility.dataset.revealPlayed) {
    mark(utility)
    if (!restore && !scrollY && !still() && (!root.activeElement || root.activeElement === root.body)) {
      const title = utility.querySelector<HTMLElement>('h1')
      if (title) play(title, 'utility-heading', 'translateY(2px)', 0, 180)
    }
  }

  // A reading cue, not an entrance. A one-pixel observation band follows
  // the setup steps through both scroll directions, including reduced mode.
  const steps = [...root.querySelectorAll<HTMLElement>('#wallpaper_setup .setup-steps > li')]
  let stepObserver: IntersectionObserver | undefined
  if (steps.length && typeof IntersectionObserver === 'function') {
    const watch = () => {
      stepObserver?.disconnect()
      const line = Math.floor(innerHeight * .35)
      const after = Math.max(0, innerHeight - line - 1)
      const active = new Set<Element>()
      stepObserver = new IntersectionObserver((entries, current) => {
        if (signal.aborted || current !== stepObserver) return
        for (const entry of entries) {
          if (entry.isIntersecting) active.add(entry.target)
          else active.delete(entry.target)
        }
        const step = steps.find(item => active.has(item))
        for (const item of steps) item.toggleAttribute('data-step-current', item === step)
      }, { rootMargin: `-${line}px 0px -${after}px` })
      for (const item of steps) stepObserver.observe(item)
    }
    watch()
    window.addEventListener('resize', watch, { signal })
  }

  // A section is consumed on entry, even if entry was instantaneous. Neither
  // reverse scrolling nor switching back to normal motion can replay it.
  const observer = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver(entries => {
        if (signal.aborted) return
        for (const entry of entries) {
          const section = entry.target.closest<HTMLElement>(edgeSelector)
          if (!section || section.dataset.revealPlayed || !entry.isIntersecting) continue
          consume(section)
          if (entry.boundingClientRect.top < 0 || section.contains(root.activeElement)) continue
          const line = section.id === 'cost_and_download' ? edgeAnchor(section) : section
          play(line, 'edge-' + section.id, 'scaleX(0)', 0, 180, '::before')
          if (section.id === 'wallpaper_setup') {
            section.querySelectorAll<HTMLElement>('ol > li').forEach((step, i) => {
              play(step, 'setup-' + i, 'scaleX(0)', 80 * i, 180, '::before')
            })
          }
          if (section.id === 'companion_response' || section.id === 'device_comparison') {
            const title = section.querySelector<HTMLElement>(':scope > h2')
            if (title) play(title, 'title-' + section.id, 'scaleX(0)', 0, 180, '::after')
          }
          if (section.id === 'companion_response') {
            // Register the two matched frames on one line, then the quieter
            // workspace. Never move, mask or redraw the subject itself.
            section.querySelectorAll<HTMLElement>('.moment').forEach((article, i) => {
              play(article, 'response-' + i, 'scaleX(0)', 80 * i, 180, '::before')
            })
          }
        }
      })
    : undefined

  function consume(section: HTMLElement) {
    observer?.unobserve(edgeAnchor(section))
    mark(section)
  }

  function consumeThrough(y: number) {
    for (const section of edges) {
      if (!section.dataset.revealPlayed && edgeAnchor(section).getBoundingClientRect().top + scrollY <= y) consume(section)
    }
  }

  const readY = restore ? Math.max(scrollY, history.state?.readY ?? 0) : scrollY
  consumeThrough(readY + innerHeight)
  // The native fragment jump may land after the first observer delivery.
  // Resolve by ID only; never wait for scroll to reveal a direct destination.
  const target = root.getElementById(location.hash.slice(1))?.closest<HTMLElement>(edgeSelector)
  if (target) {
    for (const section of edges) {
      if (!section.dataset.revealPlayed) consume(section)
      if (section === target) break
    }
  }
  for (const section of edges) {
    if (section.dataset.revealPlayed) continue
    if (observer) observer.observe(edgeAnchor(section))
    else consume(section)
  }

  function interrupt() {
    settle()
    consumeThrough(scrollY + innerHeight)
  }

  let previous = scrollY
  let start = performance.now()
  let travel = 0
  let jumped = false
  function scroll() {
    const now = performance.now()
    if (now - start > 180) {
      start = now
      travel = 0
      jumped = false
    }
    travel += Math.abs(scrollY - previous)
    previous = scrollY
    if (!jumped && travel > Math.min(320, innerHeight * .45)) {
      jumped = true
      motion.dispatchEvent(new Event('jump'))
    }
    if (jumped || still()) interrupt()
    else {
      if (hero && running.size) settle(hero)
      consumeThrough(scrollY)
    }
  }

  for (const event of ['focusin', 'pointerdown', 'keydown', 'input', 'change', 'platformchange', 'visibilitychange']) {
    root.addEventListener(event, interrupt, { capture: true, signal })
  }
  for (const event of ['hashchange', 'popstate', 'resize']) {
    window.addEventListener(event, interrupt, { signal })
  }
  motion.addEventListener('change', interrupt, { signal })
  window.addEventListener('scroll', scroll, { passive: true, signal })
  window.addEventListener('pagehide', stop, { signal })

  function stop() {
    if (signal.aborted) return
    abort.abort()
    observer?.disconnect()
    stepObserver?.disconnect()
    settle()
    installed.delete(root)
  }

  installed.set(root, stop)
  return { settle, stop }
}

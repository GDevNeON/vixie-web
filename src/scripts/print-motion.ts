import { rise } from './print-rise'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { approvedCinemaSource } from 'virtual:vixie-preview'
import { motion } from './reveals'
import { installStudies } from './print-studies'
import { trace, wordmark } from './print-type'

const clamp = (x: number) => Math.min(1, Math.max(0, x))
const smooth = (x: number) => clamp(x) ** 2 * (3 - 2 * clamp(x))
const percent = (x: number) => (100 * clamp(x)).toFixed(2) + '%'
const all = <T extends Element = HTMLElement>(selector: string, base: ParentNode = document) =>
  Array.from(base.querySelectorAll<T>(selector))
const ink = 'var(--plate)'
type Pen = {
  draw: (p: number, erase?: number) => void
  remove: () => void
  duration?: number
}
const interactive = 'a,button,label,summary'
const finePrint = 'p,figcaption,h3,legend:not(.sr-only),.label:not(span span),[data-news-list] li,dt,dd'
const cut = [
  'polygon(-35% 0,0 0,-22% 50%,0 100%,-35% 100%)',
  'polygon(-35% 0,65% 0,44% 50%,65% 100%,-35% 100%)',
  'polygon(-35% 0,135% 0,113% 50%,135% 100%,-35% 100%)',
]
const aperture = [
  'polygon(50% 0,50% 50%,50% 100%,50% 50%)',
  'polygon(50% -8%,100% 50%,50% 108%,0 50%)',
  'polygon(50% -60%,160% 50%,50% 160%,-60% 50%)',
]

/** The color plates fold on alternating diagonals. Nothing underneath
 * changes position, including the wallpaper's original touch point. */
function shutters(art: HTMLElement) {
  const screen = document.createElement('div')
  screen.className = 'press'
  screen.setAttribute('aria-hidden', 'true')
  const slats = Array.from({ length: 12 }, (_, i) => {
    const slat = document.createElement('i')
    slat.style.backgroundColor = i % 3 ? ink : 'var(--color-text)'
    screen.append(slat)
    return slat
  })
  art.append(screen)
  function draw(t: number) {
    slats.forEach((slat, i) => {
      const p = smooth((t - 0.034 * i - 0.075 * (i % 3)) / 0.475)
      const a = percent(p * 1.2),
        b = percent(p * 1.2 - 0.2)
      slat.style.clipPath =
        i % 2
          ? `polygon(0 100%,0 ${a},100% ${b},100% 100%)`
          : `polygon(0 0,100% 0,100% calc(100% - ${a}),0 calc(100% - ${b}))`
    })
  }
  return { draw, remove: () => screen.remove() }
}

export function installPrintMotion(resuming: boolean) {
  const root = document.documentElement
  const contrast = matchMedia('(forced-colors: active)')
  const muted = () => motion.matches || contrast.matches
  const studies = installStudies(muted)
  const hero = document.querySelector<HTMLElement>('#wallpaper_intro')
  const cover = hero?.closest<HTMLElement>('.opening-reel')
  const opening = hero?.querySelector<HTMLElement>('.opening')
  const strip = document.querySelector<HTMLElement>('.strip-run')
  const stage = strip?.querySelector<HTMLElement>('.strip-stage')
  const reel = stage?.querySelector<HTMLElement>('.moments')
  const shots = all('.moment')
  const bars = all('.strip-meter i')
  const head = document.querySelector<HTMLElement>('.site-nav')
  const live = new Map<Element, Animation>()
  const drawing = new Map<Element, () => void>()
  const replays = new Map<Element, () => void>()
  const copy = 'p,figcaption,h3:not(.caption h3),.subtitle'
  let reading: gsap.core.Tween | undefined
  // Keep the live DOM intact while indexing graphemes for the spot ink and its contrast shade.
  function inkRun(node: HTMLElement) {
    if (!('highlights' in CSS) || typeof Highlight === 'undefined' || !('Segmenter' in Intl)) return false
    const letters: Range[] = []
    const runs = document.createTreeWalker(node, NodeFilter.SHOW_TEXT)
    while (runs.nextNode()) {
      const text = runs.currentNode as Text
      const parent = text.parentElement
      if (!parent || !parent.getClientRects().length || getComputedStyle(parent).visibility === 'hidden')
        continue
      for (const { index, segment } of new Intl.Segmenter(root.lang).segment(text.data)) {
        if (!segment.trim()) continue
        const span = new Range()
        span.setStart(text, index)
        span.setEnd(text, index + segment.length)
        letters.push(span)
      }
    }
    if (!letters.length) return false
    reading?.kill()
    const cyan = new Highlight(),
      magenta = new Highlight()
    CSS.highlights.set('vixie-key', cyan)
    CSS.highlights.set('vixie-spot', magenta)
    const needle = { n: 0 }
    const clear = () => {
      CSS.highlights.delete('vixie-key')
      CSS.highlights.delete('vixie-spot')
    }
    reading = gsap.to(needle, {
      n: letters.length + 5,
      duration: Math.min(2.2, 0.42 + letters.length * 0.018),
      ease: 'sine.inOut',
      onComplete: clear,
      onInterrupt: clear,
      onUpdate: () => {
        const n = Math.floor(needle.n)
        cyan.clear()
        magenta.clear()
        for (let i = Math.max(0, n - 5); i < Math.min(letters.length, n); i++) {
          ;(i < n - 2 ? cyan : magenta).add(letters[i])
        }
      },
    })
    return true
  }
  let triggers: ScrollTrigger[] = []
  let film: gsap.core.Tween | undefined
  let fold: gsap.core.Tween | undefined
  const frame = { position: 0 }
  const background = { position: 0 }
  const firstVisit =
    !resuming &&
    !location.hash &&
    scrollY < 2 &&
    (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming)?.type !== 'back_forward'
  gsap.registerPlugin(ScrollTrigger)

  function play(node: Element, keyframes: Keyframe[], duration: number, delay = 0, replay = false) {
    if (muted() || document.hidden || !node.animate) return
    const active = live.get(node)
    if (replay && active?.id === 'ink-exit') return
    const options: KeyframeAnimationOptions = {
      duration,
      delay,
      easing: 'cubic-bezier(.62,0,.16,1)',
      fill: 'backwards',
    }
    if (replay) {
      // Trim from the beginning of the stroke while its tip stays in place.
      const length = Number(keyframes[0].strokeDasharray)
      const visible =
        length && active ? clamp(1 - parseFloat(getComputedStyle(node).strokeDashoffset) / length) : 1
      const span = length * visible
      const exit: Keyframe[] = length
        ? [
            {
              strokeDasharray: span + ' ' + 2 * length,
              strokeDashoffset: '0',
              stroke: getComputedStyle(node).stroke,
            },
            { strokeDasharray: '0 ' + 2 * length, strokeDashoffset: String(-span), visibility: 'hidden' },
          ]
        : [{ clipPath: 'inset(0 0 0 0)' }, { clipPath: 'inset(0 0 0 100%)' }]
      active?.cancel()
      const out = node.animate(exit, { ...options, duration: 380, fill: 'both', id: 'ink-exit' })
      live.set(node, out)
      out.onfinish = () => {
        if (live.get(node) !== out) return
        out.cancel()
        live.delete(node)
        play(node, keyframes, duration, delay)
      }
      out.oncancel = () => {
        if (live.get(node) === out) live.delete(node)
      }
      return
    }
    active?.cancel()
    const a = node.animate(keyframes, options)
    live.set(node, a)
    a.onfinish = a.oncancel = () => {
      if (live.get(node) === a) live.delete(node)
    }
  }
  function revealLine(line: SVGPathElement, i: number, replay = false) {
    play(
      line,
      [
        { strokeDasharray: '1', strokeDashoffset: '1' },
        { strokeDasharray: '1', strokeDashoffset: '0' },
      ],
      1560,
      i * 35,
      replay,
    )
  }
  for (const study of all<SVGSVGElement>('.time-study')) {
    study.addEventListener('pointerenter', () =>
      all<SVGPathElement>('path', study).forEach((line, i) => revealLine(line, i, true)),
    )
  }
  function reveal(node: Element, delay = 0, replay = false) {
    if (node instanceof HTMLElement && node.matches(copy)) {
      print(node, () => rise(node), 1, replay, delay)
      return
    }
    if (node.matches('.ink-glyph')) {
      all<SVGGeometryElement>('path,circle,rect,line,polyline,ellipse', node).forEach((stroke, i) => {
        const length = stroke.getTotalLength() + 1
        play(
          stroke,
          [
            {
              strokeDasharray: String(length),
              strokeDashoffset: String(length),
              stroke: ink,
            },
            {
              strokeDasharray: String(length),
              strokeDashoffset: String(length * 0.29),
              stroke: 'currentColor',
              offset: 0.56,
            },
            {
              strokeDasharray: String(length),
              strokeDashoffset: '0',
              stroke: 'currentColor',
            },
          ],
          780,
          delay + i * 118,
          replay,
        )
      })
      return
    }
    if (node.matches(interactive)) {
      // A pair of registration bars draws through the lower edge only.
      // The control's text and hit rectangle stay intact at every phase.
      const image = 'linear-gradient(var(--plate) 0 100%)'
      const plate = {
        backgroundImage: image,
        backgroundRepeat: 'no-repeat',
        backgroundSize: '0% 3px',
      }
      play(
        node,
        [
          { ...plate, backgroundPosition: 'left bottom' },
          {
            ...plate,
            backgroundSize: '100% 3px',
            backgroundPosition: 'left bottom',
            offset: 0.44,
          },
          {
            ...plate,
            backgroundSize: '100% 3px',
            backgroundPosition: 'right bottom',
            offset: 0.56,
          },
          { ...plate, backgroundPosition: 'right bottom' },
        ],
        1300,
        delay,
      )
      all('.glyph', node).forEach((icon, i) => reveal(icon, Math.min(delay, 360) + i * 90))
      return
    }
    if (node.matches('.hint,dd,dt,li')) {
      const maskImage =
        'linear-gradient(112deg,#000 0% calc(var(--ink-edge) - 15%), transparent calc(var(--ink-edge) - 15%) calc(var(--ink-edge) - 12%),#000 calc(var(--ink-edge) - 12%) calc(var(--ink-edge) - 5%),transparent calc(var(--ink-edge) - 5%) calc(var(--ink-edge) - 3%), #000 calc(var(--ink-edge) - 3%) var(--ink-edge),transparent var(--ink-edge))'
      play(
        node,
        [
          { maskImage, '--ink-edge': '0%' },
          { maskImage, '--ink-edge': '116%' },
        ],
        1370,
        delay,
        replay,
      )
      return
    }
    const icon = node.matches('.glyph,.launcher span')
    play(
      node,
      (icon ? aperture : cut).map((clipPath) => ({ clipPath })),
      icon ? 720 : 1040,
      delay,
      replay,
    )
  }
  function print(node: Element, create: () => Pen | undefined, duration: number, replay = false, delay = 0) {
    if (muted() || document.hidden) return
    if (replay && replays.has(node)) {
      replays.get(node)!()
      return
    }
    drawing.get(node)?.()
    const pen = create()
    if (!pen) {
      if (!node.matches(copy)) reveal(node, 0, replay)
      return
    }
    const { draw, remove } = pen
    const clock = { t: replay ? 1 : 0 }
    const seconds = pen.duration ?? duration
    const ease = pen.duration ? 'none' : 'sine.inOut'
    let tween: gsap.core.Tween
    let clearing = false
    function end() {
      tween.kill()
      remove()
      drawing.delete(node)
      replays.delete(node)
    }
    function write() {
      clearing = false
      tween = gsap.to(clock, {
        t: 1,
        delay: delay / 1000,
        duration: seconds,
        ease,
        onUpdate: () => draw(clock.t),
        onComplete: end,
      })
    }
    function clearInk() {
      if (clearing) return
      tween?.kill()
      delay = 0
      if (clock.t === 0) return write()
      clearing = true
      const exit = { progress: 0 }
      tween = gsap.to(exit, {
        progress: clock.t,
        duration: Math.max(0.24, clock.t * seconds * 0.52),
        ease: 'power1.inOut',
        onUpdate: () => draw(clock.t, exit.progress),
        onComplete: () => {
          clock.t = 0
          draw(0)
          write()
        },
      })
    }
    drawing.set(node, end)
    replays.set(node, clearInk)
    draw(clock.t)
    if (replay) clearInk()
    else write()
  }
  function heading(el: HTMLElement) {
    print(el, () => trace(el), el.matches('h1') ? 3.15 : 2.15)
  }
  function mark(el: SVGSVGElement, replay = false) {
    print(el, () => wordmark(el), el.closest('.signature') ? 3.3 : 1.65, replay)
  }
  function scene(el: HTMLElement) {
    print(el, () => shutters(el), 1.85)
    all('.launcher span,.pointer,.chat-shape', el).forEach((icon, i) => reveal(icon, 730 + i * 95))
  }
  const seen = new WeakSet<HTMLElement>()
  const entries = new IntersectionObserver(
    (items) => {
      let delay = 0
      for (const item of items) {
        if (!item.isIntersecting) continue
        const el = item.target as HTMLElement
        if (!el.offsetWidth || getComputedStyle(el).visibility === 'hidden') continue
        entries.unobserve(el)
        if (seen.has(el)) continue
        seen.add(el)
        if (
          muted() ||
          item.boundingClientRect.bottom < 0 ||
          el.contains(document.activeElement) ||
          el.matches(':target,:target *') ||
          (!firstVisit && item.time < 600)
        )
          continue
        if (el.matches('h1,h2,.caption h3')) heading(el)
        else if (el.matches('.time-study'))
          all<SVGPathElement>('path', el).forEach((line, i) => revealLine(line, i))
        else if (el.matches('section')) el.setAttribute('data-printed', '')
        else if (el.matches('.signature')) {
          const logo = el.querySelector<SVGSVGElement>('.wordmark')
          if (logo) mark(logo)
        } else if (el.matches('.art')) scene(el)
        else {
          reveal(el, delay)
          delay = Math.min(540, delay + 84)
        }
      }
    },
    { rootMargin: '0px 0px -6% 0px' },
  )
  function watch(base: ParentNode) {
    for (const el of all(
      `h1,h2,.caption h3,.time-study,#main > section,.utility.help > section,${finePrint},${interactive},.art,.signature`,
      base,
    )) {
      if (
        el.closest('.site-nav,dialog,.skip,.sr-only,.logo,.image-fallback[hidden]') ||
        (el.matches('span.label') && el.parentElement?.closest('label,p,button,figcaption')) ||
        (el.closest('.hero-wallpaper') && (!el.closest('.hero-art') || !!el.closest('[data-print]'))) ||
        (el.closest('.moment:not(:first-child)') && strip?.hasAttribute('data-track'))
      )
        continue
      entries.observe(el)
    }
  }

  // Scroll fires a cue. Once started, the clock carries each shot to its
  // resting pose even if there are no more wheel or touch events.
  function runFilm(from: number, to: number, speed = 1) {
    film?.kill()
    frame.position = from
    moveFilm(from)
    if (from === to) return
    film = gsap.to(frame, {
      position: to,
      duration: (12 * Math.abs(to - from)) / speed,
      ease: 'none',
      onUpdate: () => moveFilm(frame.position),
    })
  }
  function cueFilm() {
    if (!strip || !reel) return
    // The entire film fits in one panel. Crossing the panel edge starts
    // its own clock, independent of the easing of the page.
    const cue = ScrollTrigger.create({
      trigger: strip,
      start: 'top 72%',
      end: 'bottom 28%',
      onEnter: () => runFilm(frame.position, 1),
      onLeave: () => runFilm(frame.position, 1, 5),
      onEnterBack: () => runFilm(frame.position, 0),
      onLeaveBack: () => runFilm(frame.position, 0, 5),
    })
    triggers.push(cue)
    if (cue.isActive) runFilm(frame.position, 1)
    else runFilm(cue.progress, cue.progress)
  }
  let currentShot = -1
  function moveFilm(p: number) {
    if (!reel || shots.length !== 3) return
    // Keep the first plate live until the reader actually enters.
    const x = smooth((p - 0.23) / 0.17) + smooth((p - 0.62) / 0.17)
    reel.scrollLeft = ((reel.scrollWidth - reel.clientWidth) * x) / 2
    bars.forEach((bar, i) => bar.style.setProperty('--rest', percent(1 - (p * 3 - i))))
    shots.forEach((shot, i) => studies.seek(shot, clamp(p * 3 - i)))
    const active = x < 0.18 ? 0 : x < 1.18 ? 1 : 2
    if (active === currentShot) return
    currentShot = active
    const panel = shots[active]
    // The first shot enters vertically, so the intersection observer owns it.
    if (active === 0 || seen.has(panel) || p === 1) return
    seen.add(panel)
    const art = panel.querySelector<HTMLElement>('.art')
    if (art) scene(art)
    all('.caption h3', panel).forEach(heading)
    all('.caption p,figcaption,.playback button', panel).forEach((el, i) => reveal(el, 480 + 135 * i))
  }
  let wake = false
  let touched = false
  let sleepTimer = 0
  function alertPose() {
    opening?.toggleAttribute('data-alert', wake || touched)
  }
  function expose(p: number) {
    if (opening) studies.seek(opening, p)
    const next = p > 0.38
    if (next !== wake) {
      wake = next
      alertPose()
    }
    if (p > 0.08 && p < 0.99) prepareAnswer()
  }
  // Review-only second pose uses the existing local derivative policy.
  let answer: HTMLImageElement | undefined
  function prepareAnswer() {
    if (answer || !opening || muted()) return
    const picture = opening.querySelector<HTMLImageElement>('img.wallpaper')
    const os = root.dataset.os === 'windows' ? 'windows' : 'android'
    const url = picture?.getAttribute('data-cinema-answer-' + os)
    if (
      !picture ||
      !url ||
      !approvedCinemaSource(new URL(url, location.href), location.origin, os, 'opening')
    )
      return
    const image = new Image()
    answer = image
    image.alt = ''
    image.className = 'wallpaper print-answer'
    image.src = url
    image
      .decode()
      .then(() => {
        if (image === answer && !muted()) picture.after(image)
      })
      .catch(() => {
        if (image === answer) answer = undefined
      })
  }
  function stop() {
    reading?.kill()
    for (const cancel of drawing.values()) cancel()
    for (const animation of live.values()) animation.cancel()
    film?.kill()
    fold?.kill()
    for (const trigger of triggers) trigger.kill()
    triggers = []
  }
  function layout() {
    stop()
    studies.refresh()
    const enabled = !muted()
    const mast = head?.offsetHeight ?? 0
    if (cover && hero && opening) {
      if (enabled) {
        const morph = (end: number) => {
          fold?.kill()
          fold = gsap.to(background, {
            position: end,
            duration: end ? 2.45 : 1.65,
            ease: 'power2.inOut',
            onUpdate: () => expose(background.position),
          })
        }
        const start = cover.getBoundingClientRect().top + scrollY - mast
        const trigger = ScrollTrigger.create({
          trigger: cover,
          start: Math.max(0, start) + 1,
          end: 'bottom top',
          onEnter: () => morph(1),
          onLeaveBack: () => morph(0),
        })
        triggers.push(trigger)
        if (trigger.progress > 0) morph(1)
        else if (background.position) morph(0)
      } else {
        background.position = 0
        expose(0)
        touched = false
        alertPose()
      }
    }
    if (strip && stage && reel) {
      strip.toggleAttribute('data-track', enabled)
      if (stage.offsetHeight + mast > innerHeight + 2) strip.removeAttribute('data-track')
      currentShot = -1
      if (strip.hasAttribute('data-track')) cueFilm()
      else reel.scrollLeft = 0
    }
    if (enabled && head) {
      const read = (s: ScrollTrigger) => head.style.setProperty('--unread', percent(1 - s.progress))
      triggers.push(
        ScrollTrigger.create({
          trigger: document.body,
          start: 'top top',
          end: 'bottom bottom',
          onUpdate: read,
          onRefresh: read,
        }),
      )
    } else {
      head?.style.removeProperty('--unread')
      answer?.remove()
      answer = undefined
    }
    watch(document)
  }

  document.addEventListener('platformchange', () => {
    answer?.remove()
    answer = undefined
    if (muted()) return
    if (wake || touched) prepareAnswer()
    requestAnimationFrame(() => ScrollTrigger.refresh())
    for (const el of all('[data-rise],.caption h3')) drawing.get(el)?.()
    studies.refresh()
    for (const status of all('#availability,#cost-status p,[data-status]')) reveal(status)
    const title = hero?.querySelector('h1')
    if (title) {
      if (title.getBoundingClientRect().bottom > 0) heading(title)
      else drawing.get(title)?.()
    }
    all('[data-scene]:not(.opening[data-print]) .art').forEach((el) => {
      const r = el.getBoundingClientRect()
      if (r.bottom > 0 && r.top < innerHeight && r.left < innerWidth && r.right > 0) scene(el)
    })
    all('.platforms :checked').forEach((input) => {
      const label = input.closest('label')
      if (label) all('.glyph,.hint', label).forEach((el, i) => reveal(el, i * 90))
    })
  })
  // Scroll can move a title under an idle cursor, without a new hover gesture.
  let lastScroll = -Infinity
  window.addEventListener(
    'scroll',
    () => {
      lastScroll = performance.now()
    },
    { passive: true },
  )
  const respond = (e: Event) => {
    if (e.type === 'pointerover' && performance.now() - lastScroll < 100) return
    if (muted() || !(e.target instanceof Element)) return
    if (e instanceof PointerEvent && e.pointerType === 'touch') return
    const el = e.target.closest<HTMLElement>(
      interactive + ',h1,h2,h3,p,figcaption,.signature,.subtitle,dt,dd,[data-news-list] li',
    )
    if (!el || (e instanceof PointerEvent && e.relatedTarget instanceof Node && el.contains(e.relatedTarget)))
      return
    if (replays.has(el)) {
      replays.get(el)!()
      return
    }
    const logo = el.querySelector<SVGSVGElement>('.wordmark')
    if (logo) {
      mark(logo, true)
      return
    }
    if (el.matches('h1,h2,.caption h3')) {
      print(el, () => trace(el), el.matches('h1') ? 3.15 : 2.15, true)
      return
    }
    if (el.matches(copy + ',dd,dt,li')) {
      reveal(el, 0, true)
      return
    }
    all('.glyph', el).forEach((icon) => reveal(icon, 0, true))
    for (const hint of all('.hint', el)) if (live.has(hint)) reveal(hint, 0, true)
    if (el.matches('p,figcaption,a,summary,button,label,h1,h2,h3') && !drawing.has(el)) {
      if (!inkRun(el))
        play(
          el,
          [{ textShadow: 'none' }, { textShadow: '0.035em 0 var(--plate)' }, { textShadow: 'none' }],
          680,
        )
    }
    if (e.type === 'focusin' && el.closest('.moment') && strip?.hasAttribute('data-track')) {
      const panel = el.closest<HTMLElement>('.moment')!
      const index = shots.indexOf(panel)
      const position = [0.08, 0.5, 0.92][index]
      runFilm(position, position)
    }
  }
  document.addEventListener('pointerover', respond)
  document.addEventListener('focusin', respond)
  document.addEventListener('pointerdown', (event) => {
    const target = event.target
    if (!(target instanceof Element)) return
    const control = target.closest(interactive)
    if (control) live.get(control)?.cancel()
    if (!opening?.contains(target) || muted() || opening.hasAttribute('data-print')) return
    touched = true
    alertPose()
    prepareAnswer()
    window.clearTimeout(sleepTimer)
    sleepTimer = window.setTimeout(() => {
      touched = false
      alertPose()
    }, 3200)
  })
  document.addEventListener(
    'toggle',
    (e) => {
      const target = e.target
      if (target instanceof Element && target.matches('dialog[open],details[open]')) {
        all('h2,h3,p,button,a,label,legend', target).forEach((el, i) => reveal(el, Math.min(600, i * 54)))
      }
      if (target instanceof HTMLDetailsElement) ScrollTrigger.refresh()
      if (target instanceof HTMLDialogElement && target.open) {
        const title = target.querySelector('h2')
        if (title) heading(title)
      }
    },
    true,
  )
  motion.addEventListener('change', layout)
  contrast.addEventListener('change', layout)
  let size = innerWidth
  let height = innerHeight
  let resize = 0
  window.addEventListener('resize', () => {
    if (size === innerWidth && (innerWidth <= 760 || height === innerHeight)) return
    size = innerWidth
    height = innerHeight
    window.clearTimeout(resize)
    resize = window.setTimeout(layout, 140)
  })
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) layout()
  })
  window.addEventListener('pagehide', stop)
  layout()
  if (!firstVisit || !hero || muted()) delete root.dataset.printPending
  if (firstVisit && !muted()) {
    const logo = head?.querySelector<SVGSVGElement>('.wordmark')
    if (logo) mark(logo)
    all(
      '.nav-links a,.inside .action-bar > *,.opening-context,.hero-copy .lead,.hero-copy #availability,.intro label,.hero-copy .action-bar > *',
    ).forEach((el, i) => {
      if (el.offsetWidth) reveal(el, Math.min(i * 125, 1320))
    })
  }
  document.fonts.ready.then(() => {
    delete root.dataset.printPending
    const title = hero?.querySelector('h1')
    if (title && !muted()) {
      if (firstVisit && scrollY < innerHeight / 2) heading(title)
      else drawing.get(title)?.()
    }
    ScrollTrigger.refresh()
  })
}

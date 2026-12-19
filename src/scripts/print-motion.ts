import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { approvedCinemaSource } from 'virtual:vixie-preview'
import { motion } from './reveals'
import { chapter } from './print-chapter'
import { installStudies } from './print-studies'
import { trace, wordmark } from './print-type'

const clamp = (x: number) => Math.min(1, Math.max(0, x))
const smooth = (x: number) => clamp(x) ** 2 * (3 - 2 * clamp(x))
const percent = (x: number) => (100 * clamp(x)).toFixed(2) + '%'
const all = <T extends Element = HTMLElement>(selector: string, base: ParentNode = document) =>
  Array.from(base.querySelectorAll<T>(selector))
const inks = ['var(--color-cyan)', 'var(--color-magenta)', 'var(--color-yellow)', 'var(--color-text)']
type Pen = { draw: (p: number) => void; remove: () => void; finish?: () => void }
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
    slat.style.backgroundColor = inks[(i + (i % 5 === 0 ? 1 : 0)) % 4]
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
  const interlude = document.querySelector<HTMLElement>('.chapter-run')
  let titleCard: ReturnType<typeof chapter>
  const strip = document.querySelector<HTMLElement>('.strip-run')
  const stage = strip?.querySelector<HTMLElement>('.strip-stage')
  const reel = stage?.querySelector<HTMLElement>('.moments')
  const shots = all('.moment')
  const bars = all('.strip-meter i')
  const head = document.querySelector<HTMLElement>('.site-nav')
  const live = new Map<Element, Animation>()
  const drawing = new Map<Element, () => void>()
  let reading: gsap.core.Tween | undefined
  // Keep the live DOM intact while indexing graphemes for the two spot inks.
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
  // Scroll-bound type has one owner for both forward and reverse playback.
  const scrollType = new Map<HTMLElement, Pen>()
  const firstVisit =
    !resuming &&
    !location.hash &&
    scrollY < 2 &&
    (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming)?.type !== 'back_forward'
  gsap.registerPlugin(ScrollTrigger)

  function play(node: Element, keyframes: Keyframe[], duration: number, delay = 0) {
    if (muted() || document.hidden || !node.animate) return
    live.get(node)?.cancel()
    const a = node.animate(keyframes, {
      duration,
      delay,
      easing: 'cubic-bezier(.62,0,.16,1)',
      fill: 'backwards',
    })
    live.set(node, a)
    a.onfinish = a.oncancel = () => {
      if (live.get(node) === a) live.delete(node)
    }
  }
  function revealLine(line: SVGPathElement, i: number) {
    play(
      line,
      [
        { strokeDasharray: '1', strokeDashoffset: i % 2 ? '1' : '-1' },
        { strokeDasharray: '1', strokeDashoffset: '0' },
      ],
      1560,
      i * 35,
    )
  }
  for (const study of all<SVGSVGElement>('.time-study')) {
    study.addEventListener('pointerenter', () => all<SVGPathElement>('path', study).forEach(revealLine))
  }
  function reveal(node: Element, delay = 0) {
    if (node.matches('.ink-glyph')) {
      all<SVGGeometryElement>('path,circle,rect,line,polyline,ellipse', node).forEach((stroke, i) => {
        const length = stroke.getTotalLength() + 1
        play(
          stroke,
          [
            { strokeDasharray: String(length), strokeDashoffset: String(length), stroke: inks[i % 2] },
            {
              strokeDasharray: String(length),
              strokeDashoffset: String(length * 0.29),
              stroke: 'currentColor',
              offset: 0.56,
            },
            { strokeDasharray: String(length), strokeDashoffset: '0', stroke: 'currentColor' },
          ],
          780,
          delay + i * 118,
        )
      })
      return
    }
    if (node.matches(interactive)) {
      // A pair of registration bars draws through the lower edge only.
      // The control's text and hit rectangle stay intact at every phase.
      const image = 'linear-gradient(110deg,#00aeef 0 46%,#ed008c 46% 79%,#fff000 79%)'
      const plate = { backgroundImage: image, backgroundRepeat: 'no-repeat', backgroundSize: '0% 3px' }
      play(
        node,
        [
          { ...plate, backgroundPosition: 'left bottom' },
          { ...plate, backgroundSize: '100% 3px', backgroundPosition: 'left bottom', offset: 0.44 },
          { ...plate, backgroundSize: '100% 3px', backgroundPosition: 'right bottom', offset: 0.56 },
          { ...plate, backgroundPosition: 'right bottom' },
        ],
        1300,
        delay,
      )
      all('.glyph', node).forEach((icon, i) => reveal(icon, Math.min(delay, 360) + i * 90))
      return
    }
    if (node.matches('p,figcaption,.hint,dd,dt,li')) {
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
      )
      return
    }
    const icon = node.matches('.glyph,.launcher span')
    play(
      node,
      (icon ? aperture : cut).map((clipPath) => ({ clipPath })),
      icon ? 720 : 1040,
      delay,
    )
  }
  function print(node: Element, create: () => Pen | undefined, duration: number) {
    if (muted() || document.hidden) return
    drawing.get(node)?.()
    const pen = create()
    if (!pen) {
      reveal(node)
      return
    }
    pen.draw(0)
    const clock = { t: 0 }
    const end = () => {
      if (pen.finish) pen.finish()
      else pen.remove()
      drawing.delete(node)
    }
    const tween = gsap.to(clock, {
      t: 1,
      duration,
      ease: 'sine.inOut',
      onUpdate: () => pen.draw(clock.t),
      onComplete: end,
    })
    drawing.set(node, () => {
      tween.kill()
      end()
    })
  }
  function heading(el: HTMLElement) {
    print(el, () => trace(el), el.matches('h1') ? 3.15 : 2.15)
  }
  function mark(el: SVGSVGElement) {
    print(el, () => wordmark(el), el.closest('.signature') ? 3.3 : 1.65)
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
        if (!item.isIntersecting || scrollType.has(item.target as HTMLElement)) continue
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
        if (el.matches('h1,h2')) heading(el)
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
    for (const el of all(`h1,h2,${finePrint},${interactive},.art,.signature`, base)) {
      if (
        scrollType.has(el) ||
        el.closest('[data-chapter],.site-nav,dialog,.skip,.sr-only,.logo,.image-fallback[hidden]') ||
        (el.matches('span.label') && el.parentElement?.closest('label,p,button,figcaption')) ||
        (el.closest('.hero-wallpaper') && !el.closest('.hero-art')) ||
        (el.closest('.moment') && strip?.hasAttribute('data-track'))
      )
        continue
      entries.observe(el)
    }
  }

  // Use the actual scroll position as the playhead. A long native runway
  // gives each panel a reading interval between horizontal travel beats.
  function scrub(target: HTMLElement, start: string, end: string, render: (p: number) => void) {
    const update = (s: ScrollTrigger) => render(s.progress)
    const trigger = ScrollTrigger.create({ trigger: target, start, end, onUpdate: update, onRefresh: update })
    triggers.push(trigger)
    render(trigger.progress)
  }
  let currentShot = -1
  function moveFilm(p: number) {
    if (!reel || shots.length !== 3) return
    // Keep the first plate live until the reader actually enters.
    const x = smooth((p - 0.17) / 0.21) + smooth((p - 0.61) / 0.21)
    reel.scrollLeft = ((reel.scrollWidth - reel.clientWidth) * x) / 2
    bars.forEach((bar, i) => bar.style.setProperty('--rest', percent(1 - (p * 3 - i))))
    shots.forEach((shot, i) => studies.seek(shot, clamp(p * 3 - i)))
    const active = x < 0.18 ? 0 : x < 1.18 ? 1 : 2
    if (active === currentShot && seen.has(shots[active])) return
    currentShot = active
    const panel = shots[active]
    if (
      seen.has(panel) ||
      p === 1 ||
      (p === 0 && (strip?.getBoundingClientRect().top ?? innerHeight) > innerHeight * 0.72)
    )
      return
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
    hero?.style.setProperty('--opening-rest', percent(1 - p))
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
    for (const pen of scrollType.values()) pen.remove()
    scrollType.clear()
    titleCard?.remove()
    titleCard = undefined
    for (const trigger of triggers) trigger.kill()
    triggers = []
  }
  function layout() {
    stop()
    studies.refresh()
    const enabled = !muted()
    const mast = innerWidth > 760 ? (head?.offsetHeight ?? 0) : 0
    if (cover && hero && opening) {
      // The inline title and controls remain reachable even on short screens.
      const hold = enabled && innerWidth > 760 && hero.offsetHeight + mast <= innerHeight + 2
      cover.toggleAttribute('data-hold', hold)
      if (hold) scrub(cover, 'top ' + mast, 'bottom bottom', expose)
      else if (enabled) scrub(opening, 'top 65%', 'bottom 55%', expose)
      else {
        expose(0)
        touched = false
        alertPose()
      }
    }
    if (enabled && interlude && innerHeight >= 480) {
      interlude.dataset.chapter = ''
      titleCard = chapter(interlude)
      if (titleCard) scrub(interlude, 'top 65%', 'bottom bottom', (p) => titleCard?.draw(p))
      else interlude.removeAttribute('data-chapter')
    }
    if (strip && stage && reel) {
      strip.toggleAttribute('data-track', enabled)
      if (
        stage.offsetHeight + mast > innerHeight + 2 ||
        (innerWidth <= 760 && reel.offsetHeight + 125 > innerHeight)
      )
        strip.removeAttribute('data-track')
      currentShot = -1
      if (strip.hasAttribute('data-track')) {
        scrub(strip, 'top ' + mast, 'bottom bottom', moveFilm)
        scrub(strip, 'top 72%', 'top 56%', (p) => {
          if (p > 0 && p < 1 && !seen.has(shots[0])) moveFilm(0)
        })
      } else reel.scrollLeft = 0
    }
    if (enabled) {
      for (const section of all('#main > section,.utility.help > section')) {
        scrub(section, 'top 94%', 'top 42%', (p) => {
          section.style.setProperty('--rule-rest', percent(1 - smooth(p)))
          section.style.setProperty('--flood', percent(smooth(p * 1.7)))
        })
      }
      for (const art of all('.print-study')) {
        if (
          !art.closest('.hero-wallpaper,.moment') ||
          (art.closest('.moment') && !strip?.hasAttribute('data-track'))
        )
          scrub(art, 'top bottom', 'bottom top', (p) => studies.seek(art, p))
      }
      for (const study of all<SVGSVGElement>('.time-study')) {
        const lines = all<SVGPathElement>('path', study)
        const sink = study.closest<HTMLElement>('section')!
        if (sink.id === 'wallpaper_setup') {
          scrub(sink, 'top 96%', 'top 36%', (p) => {
            lines.forEach((line, i) => {
              line.style.strokeDasharray = '1'
              line.style.strokeDashoffset = String((i % 2 ? 1 : -1) * (1 - smooth((p - i * 0.011) / 0.65)))
            })
          })
        } else if (firstVisit) lines.forEach((line, i) => revealLine(line, i))
      }
      if (head)
        scrub(document.body, 'top top', 'bottom bottom', (p) =>
          head.style.setProperty('--unread', percent(1 - p)),
        )
    } else {
      for (const section of all('#main > section,.utility.help > section'))
        section.style.removeProperty('--rule-rest')
      head?.style.removeProperty('--unread')
      answer?.remove()
      answer = undefined
      all<SVGPathElement>('.time-study path').forEach((line) => (line.style.strokeDashoffset = '0'))
    }
    for (const el of all('.tracing:not([data-chapter] h2)')) {
      if (enabled && el.offsetWidth) trace(el)?.draw(1)
      else {
        el.querySelector('.trace-layer')?.remove()
        el.classList.remove('tracing')
      }
    }
    if (enabled) {
      for (const el of all('#device_comparison > h2,#setup-heading,#cost-heading,#site_footer .support h2')) {
        const pen = trace(el)
        if (!pen) continue
        scrollType.set(el, pen)
        scrub(el, 'top 100%', 'top 52%', (p) => scrollType.get(el)?.draw(0.04 + 0.96 * smooth(p)))
      }
    }
    watch(document)
  }

  document.addEventListener('platformchange', () => {
    answer?.remove()
    answer = undefined
    if (muted()) return
    if (wake || touched) prepareAnswer()
    requestAnimationFrame(() => ScrollTrigger.refresh())
    for (const el of all('.caption h3.tracing')) trace(el)?.draw(1)
    studies.refresh()
    for (const status of all('#availability,#cost-status p,[data-status]')) reveal(status)
    const title = hero?.querySelector('h1')
    if (title) {
      if (title.getBoundingClientRect().bottom > 0) heading(title)
      else trace(title)?.draw(1)
    }
    all('[data-scene] .art').forEach((el) => {
      const r = el.getBoundingClientRect()
      if (r.bottom > 0 && r.top < innerHeight && r.left < innerWidth && r.right > 0) scene(el)
    })
    all('.platforms :checked').forEach((input) => {
      const label = input.closest('label')
      if (label) all('.glyph,.hint', label).forEach((el, i) => reveal(el, i * 90))
    })
  })
  const respond = (e: Event) => {
    if (muted() || !(e.target instanceof Element)) return
    const el = e.target.closest<HTMLElement>(interactive + ',h1,h2,h3,p,figcaption,.signature')
    if (!el || (e instanceof PointerEvent && e.relatedTarget instanceof Node && el.contains(e.relatedTarget)))
      return
    live.get(el)?.cancel()
    const logo = el.querySelector<SVGSVGElement>('.wordmark')
    if (logo) {
      mark(logo)
      return
    }
    all('.glyph', el).forEach((icon) => reveal(icon))
    if (el.classList.contains('tracing') && !drawing.has(el)) {
      if (el.closest('[data-chapter]')) return
      all<SVGPathElement>('.trace-layer path', el).forEach((path, i) => {
        play(
          path,
          [{ stroke: 'currentColor' }, { stroke: inks[i % 2] }, { stroke: 'currentColor' }],
          550,
          i * 26,
        )
      })
    } else if (el.matches('p,figcaption,a,summary,button,label,h3') && !drawing.has(el)) {
      if (!inkRun(el))
        play(
          el,
          [
            { textShadow: 'none' },
            { textShadow: '-0.035em 0 #00aeef, .035em 0 #ed008c' },
            { textShadow: 'none' },
          ],
          680,
        )
    }
    if (e.type === 'focusin' && el.closest('.moment') && strip?.hasAttribute('data-track')) {
      const panel = el.closest<HTMLElement>('.moment')!
      const index = shots.indexOf(panel)
      if (index !== currentShot) {
        const cue = triggers.find((t) => t.trigger === strip)
        if (cue)
          scrollTo({ top: cue.start + (0.08 + index * 0.415) * (cue.end - cue.start), behavior: 'instant' })
      }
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
      '.nav-links a,.utilities a,.utilities button,.inside .action-bar > *,.opening-context,.hero-copy .lead,.intro label,.hero-copy .action-bar > *',
    ).forEach((el, i) => {
      if (el.offsetWidth) reveal(el, Math.min(i * 125, 1320))
    })
  }
  document.fonts.ready.then(() => {
    // Re-measure if Plex arrived after the initial layout.
    for (const el of scrollType.keys()) {
      const fresh = trace(el)
      if (fresh) scrollType.set(el, fresh)
    }
    if (interlude && titleCard && !muted()) {
      titleCard.remove()
      interlude.dataset.chapter = ''
      titleCard = chapter(interlude)
    }
    delete root.dataset.printPending
    const title = hero?.querySelector('h1')
    if (title && !muted()) {
      if (firstVisit && scrollY < innerHeight / 2) heading(title)
      else trace(title)?.draw(1)
    }
    ScrollTrigger.refresh()
  })
}

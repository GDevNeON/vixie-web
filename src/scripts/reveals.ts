export const ease = 'cubic-bezier(0.16, 1, 0.3, 1)'
const rise = 'translateY(12px)'
const slide = 'translateX(16px)'
const entrance = {
  title: [rise, 520, 0],
  actions: [rise, 480, 80],
  art: [slide, 640, 160],
} as const

export function installReferenceReveals(resuming = false, root = document) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const animations = new Map<HTMLElement, Animation>()
  const elements = [...root.querySelectorAll<HTMLElement>('[data-reveal]')]
  let active = true
  const finish = (element: HTMLElement) => {
    observer?.unobserve(element)
    element.dataset.revealPlayed = 'true'
    animations.get(element)?.cancel()
    animations.delete(element)
  }

  function prepare(element: HTMLElement, transform: string, duration: number, delay = 0, opacity?: number) {
    const frames = opacity === undefined
      ? [{ transform }, { transform: 'none' }]
      : [{ transform, opacity }, { transform: 'none', opacity: 1 }]
    const animation = element.animate(frames, { duration, delay, easing: ease, fill: 'backwards' })
    animations.set(element, animation)
    animation.onfinish = () => finish(element)
    return animation
  }

  const observer = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver(entries => {
        if (!active || reduced.matches) return
        const batch = new Map<string, number>()
        for (const entry of entries) {
          const element = entry.target as HTMLElement
          if (element.dataset.revealPlayed) continue
          if (entry.boundingClientRect.bottom <= 0) { finish(element); continue }
          if (!entry.isIntersecting) continue
          observer?.unobserve(element)
          element.dataset.revealPlayed = 'true'
          const animation = animations.get(element)
          if (!animation || document.hidden) { finish(element); continue }
          const section = element.closest('section')?.id
          const media = element.dataset.reveal === 'media'
          const group = media ? 'row-' + Math.round(entry.boundingClientRect.top) : section || ''
          const wide = innerWidth > (section === 'wallpaper_setup' ? 1023 : 760)
          const delay = wide ? batch.get(group) || 0 : 0
          batch.set(group, Math.min(delay + 80, 240))
          animation.effect?.updateTiming({delay})
          animation.play()
        }
      }, {threshold: 0, rootMargin: '0px 0px 96px 0px'})
    : undefined

  const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
  const restore = resuming || navigation?.type === 'back_forward' || navigation?.type === 'reload' || !!location.hash
  if (!scrollY && !restore && !reduced.matches && !document.hidden) {
    root.querySelectorAll<HTMLElement>('.hero [data-entrance]').forEach(el => {
      if (el.dataset.revealPlayed || !el.animate) return
      const [transform, duration, delay] = entrance[el.dataset.entrance as keyof typeof entrance]
      prepare(el, transform, duration, delay)
    })
  }

  // A jump can skip an observed rectangle entirely, without an intersection event.
  const settlePassed = () => {
    for (const el of elements) {
      if (!animations.has(el) && (!reduced.matches || el.dataset.revealPlayed)) continue
      const rect = el.getBoundingClientRect()
      if (rect.bottom <= 0 || (reduced.matches && rect.top < innerHeight)) finish(el)
    }
  }
  const configure = () => {
    observer?.disconnect()
    if (reduced.matches) {
      for (const el of animations.keys()) {
        if (el.dataset.entrance || el.dataset.revealPlayed) finish(el)
        else {
          animations.get(el)?.cancel()
          animations.delete(el)
        }
      }
    }
    for (const el of elements) {
      if (el.dataset.revealPlayed) continue
      const top = el.getBoundingClientRect().top
      if (!observer || !el.animate || document.hidden || top < innerHeight ||
          (restore && top + scrollY < (history.state?.readY ?? scrollY) + innerHeight + 96)) {
        finish(el)
        continue
      }
      if (reduced.matches) continue
      const media = el.dataset.reveal === 'media'
      const horizontal = el.dataset.reveal === 'slide'
      const transform = media ? 'scale(1.025)' : horizontal ? (el.closest('.instructions') ? 'translateX(-12px)' : slide) : rise
      const duration = media || horizontal ? 600 : el.closest('.cost-row') ? 480 : 520
      prepare(el, transform, duration, 0, media ? .82 : horizontal ? undefined : .85).pause()
      observer.observe(el)
    }
  }
  configure()
  reduced.addEventListener('change', configure)
  addEventListener('scroll', settlePassed, { passive: true })
  addEventListener('resize', settlePassed)
  return {
    settle(el: HTMLElement) {
      if (animations.has(el) && (el.dataset.entrance || el.dataset.revealPlayed)) finish(el)
    },
    stop() {
      active = false
      observer?.disconnect()
      for (const el of animations.keys()) finish(el)
      reduced.removeEventListener('change', configure)
      removeEventListener('scroll', settlePassed)
      removeEventListener('resize', settlePassed)
    },
  }
}

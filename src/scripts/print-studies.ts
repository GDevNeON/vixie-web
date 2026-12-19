// Neutrals carry the form. Each study inherits its single spot ink from CSS.
const paper = '#f7f7f5',
  black = '#101010'
const tau = 2 * Math.PI
const { sin, cos } = Math

// Two bundles of continuous cubic curves share a waist. On phones the long
// axis turns so that the folds frame the copy from above and below.
function fold(
  c: CanvasRenderingContext2D,
  width: number,
  height: number,
  time: number,
  morph: number,
  turn: number,
  press: number,
  ink: string,
  reach: number,
) {
  const portrait = width < height * 1.03
  const long = portrait ? height : width
  const short = portrait ? width : height
  const bend = morph + 0.045 * turn
  c.save()
  if (portrait) c.rotate(Math.PI / 2)
  c.strokeStyle = ink
  for (let side = 0; side < 2; side++) {
    c.rotate(Math.PI)
    c.save()
    c.translate(-long / 2, -short / 2)
    c.scale(long * reach, short)
    for (let i = 0; i < 54; i++) {
      const t = i / 53
      const d = sin(t * Math.PI)
      const flow = sin(time * 2.9 + t * 4.8 + side * 0.36) * 0.034
      const u = 0.012 * press + flow * d
      const x = 0.035 + t * 0.116 + u + bend * (0.09 - 0.11 * t)
      const y = 0.37 + t * 0.29 + flow + bend * (0.25 - 0.43 * t)
      c.beginPath()
      c.moveTo(-0.08 + 0.43 * t - 0.2 * bend * t, -0.08)
      c.bezierCurveTo(
        0.36 * t + u - bend * 0.29,
        0.11 + 0.22 * t,
        0.25 - 0.27 * t + u + bend * (0.32 * t - 0.16),
        y - 0.17,
        x,
        y,
      )
      c.bezierCurveTo(
        x + 0.19 * t - 0.14 + bend * (0.21 - 0.32 * t),
        y + 0.16,
        0.32 - 0.57 * t + u + 0.22 * bend,
        0.69 + 0.27 * t,
        0.36 - 0.56 * t + 0.2 * bend * t,
        1.09,
      )
      c.lineWidth = (0.00134 + 0.00062 * d) * (portrait ? 1.48 : 1)
      c.stroke()
    }
    c.restore()
  }
  c.restore()
}

function loop(c: CanvasRenderingContext2D, phase: number, turn: number, pressed: number, ink: string) {
  const total = 144
  for (let i = 0; i < total; i++) {
    const a = (i * tau) / total
    const b = a + phase
    const twist = sin(1.5 * a + turn * 0.8 + phase)
    const radius = 212 + 32 * cos(3 * b + turn)
    const x = radius * cos(a)
    const y = radius * sin(a)
    const band = (i + Math.floor((total * phase) / tau) + total * 4) % total
    c.strokeStyle = band < 48 ? paper : ink
    c.lineWidth = 5
    c.beginPath()
    c.ellipse(x, y, 148 + pressed * 38, 17 + 96 * twist * twist, a + 0.68 * sin(3 * b) + turn, 0, tau)
    c.stroke()
  }
}

function aperture(c: CanvasRenderingContext2D, time: number, turn: number, press: number, ink: string) {
  for (let j = 0; j < 52; j++) {
    const a = j / 52
    c.beginPath()
    const w = 390 - 340 * a
    const height = 10 + (0.16 + 0.84 * press) * w * (0.35 + 0.26 * cos(time + turn))
    c.moveTo(-w, 0)
    c.bezierCurveTo(-0.28 * w, -height * 1.65, 0.28 * w, -height * 1.65, w, 0)
    c.bezierCurveTo(0.28 * w, height * 1.65, -0.28 * w, height * 1.65, -w, 0)
    c.lineWidth = 3.5
    c.strokeStyle = j < 14 ? paper : ink
    c.stroke()
  }
}

function pupil(c: CanvasRenderingContext2D, x: number, y: number, radius: number, turn: number) {
  c.fillStyle = paper
  c.beginPath()
  c.ellipse(x, y, radius, radius * 0.74, 0, 0, tau)
  c.fill()
  c.fillStyle = black
  c.beginPath()
  c.arc(x + turn * radius * 0.36, y, radius * 0.52, 0, tau)
  c.fill()
  c.fillStyle = paper
  c.beginPath()
  c.arc(x + turn * radius * 0.36 + radius * 0.16, y - radius * 0.18, radius * 0.11, 0, tau)
  c.fill()
}

function fan(c: CanvasRenderingContext2D, phase: number, turn: number, pressed: number, ink: string) {
  const n = 80
  for (let i = 0; i < n; i++) {
    const a = (i * tau) / n
    const petal = cos(6 * a + turn + phase)
    const depth = 280 + 90 * petal
    const l = a + 0.14 * sin(phase + turn) + 0.24 * pressed
    const r = 88 + 38 * sin(3 * a + phase)
    c.beginPath()
    c.moveTo(r * cos(a), r * sin(a))
    c.quadraticCurveTo(165 * cos(l), 165 * sin(l), depth * cos(a + 0.38), depth * sin(a + 0.38))
    c.lineWidth = 13
    c.strokeStyle = i < 24 ? paper : i < 47 ? ink : black
    c.stroke()
  }
  pupil(c, 0, 0, 83, turn)
}

function imprint(c: CanvasRenderingContext2D, phase: number, turn: number, pressed: number, ink: string) {
  const colors = [black, ink, black, ink]
  c.lineJoin = c.lineCap = 'round'
  c.lineWidth = 7
  for (let i = 0; i < 57; i++) {
    const t = i / 56
    const y = -294 + t * 340
    const tilt = sin(phase + 3 * t + turn) * 58
    c.beginPath()
    c.moveTo(-194 + tilt, y)
    c.lineTo(tilt * 0.42, y + 265 + pressed * 25)
    c.lineTo(194 + tilt, y)
    c.strokeStyle = colors[Math.floor(t * 3.99)]
    c.stroke()
  }
  pupil(c, 176, 236, 54, turn)
}

export function installStudies(muted: () => boolean) {
  const studies = Array.from(document.querySelectorAll<HTMLElement>('.print-study'))
  const paints = studies.map((host) => {
    const index = Number(host.dataset.study)
    const ink = getComputedStyle(host).getPropertyValue('--plate').trim()
    const canvas = host.querySelector('canvas')!
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    let reach = 0.45
    let width = 0,
      height = 0
    let visible = false,
      frame = 0,
      until = 0,
      begin = 0
    let target = 0,
      press = 0,
      turn = 0,
      angle = 0,
      scroll = 0
    function paint(now: number) {
      frame = 0
      if (!ctx || !width || !height) return
      const still = muted()
      if (still) press = turn = target = angle = scroll = 0
      const elapsed = Math.min(1, Math.max(0, (now - begin) / 5200))
      const time = still ? 0 : 1 - (1 - elapsed) ** 3
      press += (target - press) * 0.085
      turn += (angle - turn) * 0.078
      const phase =
        time * 1.1 +
        scroll * 2.75 +
        turn * 0.16 +
        (index === 4 && host.closest('[data-picture="android"]') ? 1.4 : 0)
      const size = Math.min(width, height) / 835
      ctx.setTransform(size, 0, 0, size, width / 2, height / 2)
      ctx.clearRect(-width / size, -height / size, (width * 2) / size, (height * 2) / size)
      if (index === 0) {
        ctx.setTransform(1, 0, 0, 1, width / 2, height / 2)
        fold(ctx, width, height, time, scroll, turn, press, ink, reach)
      } else if (index === 1) aperture(ctx, phase, turn, press, ink)
      else if (index === 2) fan(ctx, phase, turn, press, ink)
      else if (index === 3 || index === 5) imprint(ctx, phase, turn, press, ink)
      else loop(ctx, phase, turn, press, ink)
      host.dataset.ready = ''
      if (!still && visible && (now < until || Math.abs(target - press) + Math.abs(angle - turn) > 0.001))
        frame = requestAnimationFrame(paint)
    }
    function queue() {
      if (!frame && visible && !document.hidden) frame = requestAnimationFrame(paint)
    }
    const watch = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      if (!visible) return
      if (!begin) {
        begin = performance.now()
        until = begin + 5200
      }
      queue()
    })
    watch.observe(host)
    const copy = host.closest('.hero-wallpaper')?.querySelector<HTMLElement>('.hero-copy')
    const resize = new ResizeObserver(() => {
      const w = host.clientWidth,
        h = host.clientHeight
      if (copy && w && h) {
        const portrait = w < h * 1.03
        const title = copy.querySelector('h1')!.getBoundingClientRect()
        const actions = copy.querySelector('.action-slot')!.getBoundingClientRect()
        const span = copy.querySelector('.lead')!.getBoundingClientRect()
        const lettering = document.createRange()
        lettering.selectNodeContents(copy.querySelector('h1')!)
        const measure = lettering.getBoundingClientRect().width
        const text = portrait
          ? actions.bottom - title.top
          : Math.max(measure, actions.width, Math.min(span.width, w * 0.62))
        const axis = portrait ? h : w
        // The widest curve reaches 42% of its drawing space.
        reach = Math.max(0.075, Math.min(1, (axis - text - 38) / (axis * 0.84)))
      }
      if (!w || !h) return
      const ratio = Math.min(2, devicePixelRatio, 1700 / Math.max(w, h))
      width = canvas.width = Math.round(w * ratio)
      height = canvas.height = Math.round(h * ratio)
      queue()
    })
    resize.observe(host)
    if (copy) resize.observe(copy)
    const surface = host.closest<HTMLElement>('.hero-wallpaper') ?? host
    surface.addEventListener('pointermove', (event) => {
      if (muted()) return
      const rect = host.getBoundingClientRect()
      angle = ((event.clientX - rect.left) / rect.width) * 2 - 1
      target = 1 - (event.clientY - rect.top) / rect.height
      queue()
    })
    surface.addEventListener('pointerdown', () => {
      target = 1
      queue()
    })
    surface.addEventListener('pointerleave', () => {
      angle = target = 0
      queue()
    })
    return {
      host,
      queue,
      seek: (progress: number) => {
        scroll = progress
        queue()
      },
    }
  })
  return {
    refresh: () => paints.forEach((p) => p?.queue()),
    seek: (el: HTMLElement, p: number) => paints.find((item) => item && el.contains(item.host))?.seek(p),
  }
}

// Each impression is drawn parametrically at the final pixel density.
// The three process inks and key plate share a moving registration point.
const paper = '#f7f7f5',
  black = '#101010',
  cyan = '#00aeef',
  pink = '#ed008c',
  yellow = '#fff000'
const tau = 2 * Math.PI
const { sin, cos } = Math

function loop(c: CanvasRenderingContext2D, phase: number, turn: number, pressed: number, alternate: boolean) {
  const palette = alternate ? [paper, cyan, pink, yellow] : [black, cyan, pink, yellow]
  const total = 144
  for (let i = 0; i < total; i++) {
    const a = (i * tau) / total
    const b = a + phase
    const twist = sin(1.5 * a + turn * 0.8 + phase)
    const radius = 212 + 32 * cos(3 * b + turn)
    const x = radius * cos(a)
    const y = radius * sin(a)
    const band = (i + Math.floor((total * phase) / tau) + total * 4) % total
    c.strokeStyle = palette[band < 57 ? 0 : band < 84 ? 1 : band < 113 ? 2 : 3]
    c.lineWidth = alternate ? 5 : 5.8
    c.beginPath()
    c.ellipse(x, y, 148 + pressed * 38, 17 + 96 * twist * twist, a + 0.68 * sin(3 * b) + turn, 0, tau)
    c.stroke()
  }
}

function aperture(c: CanvasRenderingContext2D, time: number, turn: number, press: number) {
  for (let j = 0; j < 52; j++) {
    const a = j / 52
    c.beginPath()
    const w = 390 - 340 * a
    const height = 10 + (0.16 + 0.84 * press) * w * (0.35 + 0.26 * cos(time + turn))
    c.moveTo(-w, 0)
    c.bezierCurveTo(-0.28 * w, -height * 1.65, 0.28 * w, -height * 1.65, w, 0)
    c.bezierCurveTo(0.28 * w, height * 1.65, -0.28 * w, height * 1.65, -w, 0)
    c.lineWidth = 3.5
    c.strokeStyle = j < 14 ? paper : j < 25 ? cyan : j < 39 ? pink : yellow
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

function fan(c: CanvasRenderingContext2D, phase: number, turn: number, pressed: number) {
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
    c.strokeStyle = i < 24 ? pink : i < 47 ? cyan : black
    c.stroke()
  }
  pupil(c, 0, 0, 83, turn)
}

function imprint(c: CanvasRenderingContext2D, phase: number, turn: number, pressed: number) {
  const colors = [paper, black, yellow, pink]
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
    const canvas = host.querySelector('canvas')!
    const ctx = canvas.getContext('2d')
    if (!ctx) return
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
      if (index === 1) aperture(ctx, phase, turn, press)
      else if (index === 2) fan(ctx, phase, turn, press)
      else if (index === 3 || index === 5) imprint(ctx, phase, turn, press)
      else loop(ctx, phase, turn, press, index === 4)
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
    const resize = new ResizeObserver(([entry]) => {
      const { width: w, height: h } = entry.contentRect
      if (!w || !h) return
      const ratio = Math.min(2, devicePixelRatio, 1700 / Math.max(w, h))
      width = canvas.width = Math.round(w * ratio)
      height = canvas.height = Math.round(h * ratio)
      queue()
    })
    resize.observe(host)
    host.addEventListener('pointermove', (event) => {
      if (muted()) return
      const rect = host.getBoundingClientRect()
      angle = ((event.clientX - rect.left) / rect.width) * 2 - 1
      target = 1 - (event.clientY - rect.top) / rect.height
      queue()
    })
    host.addEventListener('pointerdown', () => {
      target = 1
      queue()
    })
    host.addEventListener('pointerleave', () => {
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

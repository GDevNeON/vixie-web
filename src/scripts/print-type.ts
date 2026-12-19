import { letter } from './pen-alphabet'

const ns = 'http://www.w3.org/2000/svg'
const clamp = (n: number) => Math.min(1, Math.max(0, n))
const inks = ['var(--color-cyan)', 'var(--color-magenta)', 'currentColor']

/** The original text supplies line breaks, hit testing and the accessible name.
 * The pen follows hand-authored centerlines, never the perimeter of a glyph. */
export function trace(node: HTMLElement) {
  node.querySelector('.trace-layer')?.remove()
  node.classList.remove('tracing')
  const em = parseFloat(getComputedStyle(node).fontSize)
  if (em < 20 || !CSS.supports('-webkit-text-fill-color', 'transparent')) return
  const box = node.getBoundingClientRect()
  const layer = document.createElementNS(ns, 'svg')
  layer.setAttribute('aria-hidden', 'true')
  layer.classList.add('trace-layer')
  const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT)
  const range = new Range()
  const letters: { pen: SVGPathElement; start: number; duration: number }[] = []
  const scale = em * 0.0067
  let beat = 0
  function stroke(path: string, x: number, y: number, sx: number, duration: number) {
    const pen = document.createElementNS(ns, 'path')
    // Resolve anisotropic advances before stroking so round caps stay round
    // and pathLength follows the same arc on narrow i and wide m.
    const d = path.replace(/([a-z])([^a-z]*)/gi, (_, command: string, points: string) => {
      let axis = command.toUpperCase() === 'V' ? 1 : 0
      return (
        command +
        points.replace(/-?(?:\d*\.)?\d+/g, (value) => {
          const result = Number(value) * (axis ? scale : sx)
          axis = 1 - axis
          return ' ' + result.toFixed(3) + ' '
        })
      )
    })
    pen.setAttribute('d', d)
    pen.setAttribute('transform', `translate(${x} ${y})`)
    pen.setAttribute('pathLength', '1')
    pen.setAttribute('stroke-dasharray', '1 1')
    pen.setAttribute('stroke-width', String(em * 0.089))
    layer.append(pen)
    letters.push({ pen, start: beat, duration })
    beat += duration * 0.42
  }
  while (walker.nextNode()) {
    const text = walker.currentNode as Text
    if (!text.parentElement || getComputedStyle(text.parentElement).visibility !== 'visible') continue
    for (let i = 0; i < text.length; i++) {
      const char = text.data[i]
      if (/\s|\u00ad/.test(char)) continue
      range.setStart(text, i)
      range.setEnd(text, i + 1)
      const rect = range.getBoundingClientRect()
      if (!rect.width) continue
      const glyph = letter(char)
      if (!glyph) return
      const width = Math.max(em * 0.08, rect.width - em * 0.173)
      const cx = rect.left - box.left - node.clientLeft + rect.width * 0.5
      const top = rect.top - box.top - node.clientTop + rect.height / 2 - em * 0.295
      const strokes = glyph.body.split(/(?=M)/)
      for (const segment of strokes)
        stroke(segment, cx - width / 2, top, width / 100, 1 / Math.sqrt(strokes.length))
      for (const mark of glyph.accents)
        stroke(mark.path, cx + mark.x * scale, top + mark.y * scale, scale, 0.44)
    }
  }
  if (!letters.length) return
  node.append(layer)
  node.classList.add('tracing')
  const length = beat + 0.58
  const prior = new Array<number>(letters.length)
  function draw(progress: number) {
    letters.forEach(({ pen, start, duration }, i) => {
      const p = clamp((progress * length - start) / duration)
      if (prior[i] === p) return
      prior[i] = p
      pen.style.visibility = p === 0 ? 'hidden' : ''
      pen.style.strokeDashoffset = String(1 - p * p * (3 - 2 * p))
      pen.style.stroke = p < 0.4 ? inks[i % 2] : 'currentColor'
    })
  }
  function remove() {
    layer.remove()
    node.classList.remove('tracing')
  }
  return { draw, remove, finish: () => draw(1) }
}

/** Preserve the thirteen original pen lifts and round caps, including
 * the very short dot paths. Only the dash clock changes. */
export function wordmark(svg: SVGSVGElement) {
  const original = svg.querySelector('path')
  if (!original) return
  if (svg.querySelectorAll('path').length === 1) {
    const strokes = original.getAttribute('d')?.match(/M[^M]+/g)
    if (!strokes) return
    original.replaceWith(
      ...strokes.map((d) => {
        const pen = original.cloneNode() as SVGPathElement
        pen.setAttribute('d', d)
        return pen
      }),
    )
  }
  const pens = Array.from(svg.querySelectorAll('path'))
  const lengths = pens.map((p) => Math.max(1, p.getTotalLength()))
  const ticks = lengths.map((len) => Math.max(50, len ** 0.82))
  let time = 0
  const starts = ticks.map((t) => {
    const start = time
    time += t * 0.55
    return start
  })
  time += ticks.at(-1)! * 0.45
  function draw(progress: number) {
    pens.forEach((pen, i) => {
      const p = clamp((progress * time - starts[i]) / ticks[i])
      pen.style.visibility = p === 0 ? 'hidden' : ''
      pen.style.strokeDasharray = String(lengths[i] + 1)
      pen.style.strokeDashoffset = String((1 - p * p * (3 - 2 * p)) * (lengths[i] + 1))
      pen.style.stroke = p < 0.65 ? inks[i % 2] : ''
    })
  }
  function remove() {
    for (const pen of pens) {
      pen.style.visibility = pen.style.strokeDasharray = pen.style.strokeDashoffset = pen.style.stroke = ''
    }
  }
  return { draw, remove }
}

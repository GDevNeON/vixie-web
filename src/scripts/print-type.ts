import { letter } from './pen-alphabet'

const ns = 'http://www.w3.org/2000/svg'
const clamp = (n: number) => Math.min(1, Math.max(0, n))
const inks = ['var(--color-cyan)', 'var(--color-magenta)', 'currentColor']

// A single dash spans the ink between the writing tip and the trailing cut.
function strokeWindow(pen: SVGPathElement, length: number, tip: number, cut: number) {
  const start = cut * cut * (3 - 2 * cut)
  const end = tip * tip * (3 - 2 * tip)
  pen.style.visibility = start >= end ? 'hidden' : ''
  pen.style.strokeDasharray = Math.max(0, end - start) * length + ' ' + 2 * length
  pen.style.strokeDashoffset = String(-start * length)
}

let serial = 0

/** The browser typesets Plex, including ligatures, kerning and accents.
 * A broad invisible nib opens a mask on the real text, one pen lift at a time. */
export function trace(node: HTMLElement) {
  const em = parseFloat(getComputedStyle(node).fontSize)
  if (em < 20 || !CSS.supports('mask-image', 'url(#trace)')) return
  const box = node.getBoundingClientRect()
  const layer = document.createElementNS(ns, 'svg')
  layer.setAttribute('aria-hidden', 'true')
  layer.classList.add('trace-layer')
  const mask = document.createElementNS(ns, 'mask')
  mask.id = 'plex-pen-' + ++serial
  // Percentages resolve against the SVG viewport, which is intentionally
  // tiny. Use the actual heading box, including room for accents.
  mask.setAttribute('maskUnits', 'userSpaceOnUse')
  mask.setAttribute('x', String(-em))
  mask.setAttribute('y', String(-em))
  mask.setAttribute('width', String(box.width + 2 * em))
  mask.setAttribute('height', String(box.height + 2 * em))
  mask.setAttribute('mask-type', 'alpha')
  mask.setAttribute('fill', 'none')
  mask.setAttribute('stroke', 'white')
  mask.setAttribute('stroke-linecap', 'round')
  mask.setAttribute('stroke-linejoin', 'round')
  layer.append(mask)
  const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT)
  const range = new Range()
  const letters: { pen: SVGPathElement; start: number; duration: number }[] = []
  const scale = em * 0.00698
  let lineTop = -Infinity
  let line: SVGGElement
  const lineHeight = parseFloat(getComputedStyle(node).lineHeight) || em * 1.12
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
    pen.setAttribute('stroke-width', String(em * (duration < 0.5 ? 0.176 : 0.225)))
    line.append(pen)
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
      const width = Math.max(em * 0.08, rect.width - em * 0.15)
      const cx = rect.left - box.left - node.clientLeft + rect.width * 0.5
      const top = rect.top - box.top - node.clientTop + rect.height / 2 - em * 0.323
      // Keep descenders from exposing tone marks on the line below.
      if (Math.abs(top - lineTop) > em * 0.5) {
        lineTop = top
        line = document.createElementNS(ns, 'g')
        const clip = document.createElementNS(ns, 'clipPath')
        clip.id = mask.id + '-row-' + mask.childElementCount
        const rect = document.createElementNS(ns, 'rect')
        rect.setAttribute('x', String(-em))
        rect.setAttribute('y', String(top + em * 0.909 - lineHeight))
        rect.setAttribute('width', String(box.width + 2 * em))
        rect.setAttribute('height', String(lineHeight))
        clip.append(rect)
        layer.append(clip)
        line.setAttribute('clip-path', 'url(#' + clip.id + ')')
        mask.append(line)
      }
      const strokes = glyph.body.split(/(?=M)/)
      for (const segment of strokes)
        stroke(segment, cx - width / 2, top, width / 100, 1 / Math.sqrt(strokes.length))
      for (const mark of glyph.accents)
        stroke(mark.path, cx + mark.x * scale, top + mark.y * scale, scale, 0.44)
    }
  }
  if (!letters.length) return
  document.body.append(layer)
  node.style.maskImage = 'url(#' + mask.id + ')'
  const length = letters.reduce((max, s) => Math.max(max, s.start + s.duration), 0)
  function draw(progress: number, erase = 0) {
    for (const { pen, start, duration } of letters) {
      const tip = clamp((progress * length - start) / duration)
      const cut = clamp((erase * length - start) / duration)
      strokeWindow(pen, 1, tip, cut)
    }
  }
  function remove() {
    layer.remove()
    if (node.style.maskImage.includes(mask.id)) node.style.removeProperty('mask-image')
  }
  return { draw, remove }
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
  function draw(progress: number, erase = 0) {
    pens.forEach((pen, i) => {
      const p = clamp((progress * time - starts[i]) / ticks[i])
      const cut = clamp((erase * time - starts[i]) / ticks[i])
      strokeWindow(pen, lengths[i] + 1, p, cut)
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

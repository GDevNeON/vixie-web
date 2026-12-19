import { trace, wordmark } from './print-type'

const colors = ['#00aeef', '#ed008c', '#fff000', '#f7f7f5']
const ease = (v: number) => {
  const p = Math.max(0, Math.min(1, v))
  return p * p * (3 - 2 * p)
}

/** Each cell has its own ink order. Two opposing triangles meet
 * to replace a letter with a new sheet of black, then open the next title. */
export function chapter(element: HTMLElement) {
  const canvas = element.querySelector('canvas')!
  const ctx = canvas.getContext('2d')
  const title = element.querySelector('h2')!
  const mark = element.querySelector<SVGSVGElement>('.wordmark')!
  const logo = wordmark(mark)
  const pen = trace(title)
  if (!ctx || !pen || !logo) {
    logo?.remove()
    pen?.remove()
    return
  }
  const width = canvas.clientWidth,
    height = canvas.clientHeight
  const ratio = Math.min(2, devicePixelRatio)
  canvas.width = Math.round(width * ratio)
  canvas.height = Math.round(height * ratio)
  ctx.scale(ratio, ratio)
  const columns = width < 760 ? 8 : 16
  const unit = width / columns
  const rows = Math.ceil(height / unit)
  function tile(x: number, y: number, side: number, index: number, reverse: boolean) {
    if (side <= 0 || !ctx) return
    ctx.fillStyle = colors[index % 4]
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + side, y)
    ctx.lineTo(x, reverse ? y - side : y + side)
    ctx.closePath()
    ctx.fill()
  }
  function draw(p: number) {
    if (!ctx || !logo || !pen) return
    ctx.clearRect(0, 0, width, height)
    logo.draw(0.08 + 0.92 * ease(p / 0.4))
    mark.style.visibility = p >= 0.58 ? 'hidden' : ''
    // The pen paths set visibility separately, so clip the whole group at the cut.
    mark.style.clipPath = p < 0.58 ? 'none' : 'inset(50%)'
    pen.draw(ease((p - 0.52) / 0.38))
    const change = ease((p - 0.33) / 0.36)
    const arc = ease((p - 0.57) / 0.43)
    const compact = width < 760
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < columns; i++) {
        const x = i * unit,
          y = j * unit
        const k = i + 2 * j
        const order = (0.52 * i) / columns + (0.28 * j) / rows + (0.2 * (k % 3)) / 3
        const closed = ease(change * 2.8 - order * 1.4)
        const open = ease(change * 2.8 - 1.43 - order * 0.45)
        const side = (closed - open) * (unit + 1)
        const index = Math.floor(i / 3) + Math.floor(j / 3)
        if (p >= 0.58) ctx.fillStyle = '#101010'
        if (p >= 0.58) ctx.fillRect(x, y, unit + 1, unit + 1)
        if (side > 0.01) {
          tile(x, y, side, index, false)
          ctx.fillStyle = colors[(index + 1) % 4]
          ctx.beginPath()
          ctx.moveTo(x + unit, y + unit)
          ctx.lineTo(x + unit - side, y + unit)
          ctx.lineTo(x + unit, y + unit - side)
          ctx.fill()
        }
        // A sparse crop at first. After the cut the grid locks into
        // an oversized cross drawn from the diagonal of the brand's x.
        const margin = compact ? j === 0 || j === rows - 2 : i === 0 || i === columns - 1
        if (margin && change < 0.15) tile(x, y + unit, unit * 0.29 * ease(p * 6 + 0.75 - order), k, true)
        const u = (i + 0.5) / columns,
          v = (j + 0.5) / rows
        const dx = compact ? u - 0.5 : u - 0.905
        const dy = compact ? ((v - 0.88) * height) / width : ((v - 0.5) * height) / width
        const arm = Math.min(Math.abs(dx + dy), Math.abs(dx - dy))
        const visible = compact ? v > 0.715 : u > 0.735
        const s = ease((arc - order * 0.5) * 3.4)
        if (visible && s > 0) {
          const size = unit * (arm < 0.069 ? 0.97 : 0.16 + 0.18 * Math.sin(arc * 8 + i + j) ** 2) * s
          tile(x, y + unit, size, arm < 0.069 ? (dx * dy > 0 ? 0 : 1) : 2, true)
        }
      }
    }
  }
  function remove() {
    logo?.remove()
    pen?.remove()
    mark.style.clipPath = mark.style.visibility = ''
    element.removeAttribute('data-chapter')
  }
  return { draw, remove }
}

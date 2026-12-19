// Leave copy, wrapping, links and live regions in place. Each temporary
// window follows a word or an actual typeset line, including Vietnamese accents.
export function rise(node: HTMLElement) {
  const words = node.matches('.lead,.opening-context,h3,.subtitle')
  const box = node.getBoundingClientRect()
  if (!box.width || !box.height) return
  const rows: { left: number; top: number; right: number; height: number; copy: string }[] = []
  const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT)
  const range = document.createRange()
  while (walker.nextNode()) {
    const text = walker.currentNode as Text
    if (text.parentElement?.closest('svg,[hidden],.sr-only')) continue
    for (const hit of text.data.matchAll(/\S+/gu)) {
      range.setStart(text, hit.index)
      range.setEnd(text, hit.index + hit[0].length)
      const rects = range.getClientRects()
      if (!rects.length) continue
      // Avoid overlaying a broken URL or a hyphenated word with an unbroken copy.
      // A change of font subset can split Vietnamese within the same word.
      if (rects.length > 1 && Array.from(rects).some((rect) => Math.abs(rect.top - rects[0].top) > 1)) return
      const { top, left, right, height } = range.getBoundingClientRect()
      if (!height || left === right) continue
      const last = rows.at(-1)
      if (!words && last && Math.abs(last.top - top) < 1) {
        last.copy += (left > last.right + 1 ? ' ' : '') + hit[0]
        last.right = right
      } else rows.push({ top, left, right, height, copy: hit[0] })
    }
  }
  if (!rows.length) return
  const layer = document.createElement('span')
  layer.className = 'rise-layer'
  layer.setAttribute('aria-hidden', 'true')
  const parts = rows.map(({ left, top, height, copy }) => {
    const slot = document.createElement('span')
    const part = document.createElement('span')
    part.dataset.copy = copy
    slot.style.left = left - box.left - node.clientLeft + 'px'
    slot.style.top = top - box.top - node.clientTop + 'px'
    slot.style.lineHeight = height + 'px'
    slot.append(part)
    layer.append(slot)
    return part
  })
  node.toggleAttribute('data-rise-static', getComputedStyle(node).position === 'static')
  node.setAttribute('data-rise', words ? 'words' : 'lines')
  node.append(layer)
  const beat = Math.min(words ? 0.105 : 0.2, 1.25 / parts.length)
  const duration = (words ? 0.62 : 0.82) + beat * (parts.length - 1)
  return {
    duration,
    draw(progress: number, erase = 0) {
      parts.forEach((part, i) => {
        const t = Math.max(0, Math.min(1, (progress * duration - i * beat) / (words ? 0.62 : 0.82)))
        // Erase each visible row towards its right edge, in reading order.
        const cut = Math.max(0, Math.min(1, (erase * duration - i * beat) / (words ? 0.62 : 0.82)))
        part.style.clipPath = cut ? 'inset(0 0 0 ' + 100 * Math.min(1, cut / (t || 1)) + '%)' : ''
        part.style.transform = 'translateY(' + 105 * (1 - t) ** 3 + '%)'
      })
    },
    remove() {
      layer.remove()
      node.removeAttribute('data-rise')
      node.removeAttribute('data-rise-static')
    },
  }
}

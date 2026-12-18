import { engine } from 'animejs/engine'
import { createTimeline } from 'animejs/timeline'

engine.useDefaultMainLoop = false

type Options = { done?: () => void; subscribe: (step: () => void) => () => void }
type RangeBox = { start: number; end: number; box: DOMRect }
type Run = { node: HTMLElement; box: DOMRect }
type Group = { runs: Run[]; restore: () => void }

const known = new Set([
  'opening', 'response', 'comparison', 'setup', 'closing', 'utility',
  'utility-guides', 'utility-troubleshooting', 'utility-explore-release',
  'utility-explore-product', 'utility-download-release', 'micro',
])
let users = 0
let off: (() => void) | undefined
const running = new WeakMap<HTMLElement, () => void>()

function holdTicker(subscribe: Options['subscribe']) {
  if (users === 0) off = subscribe(() => engine.update())
  users++
  return () => {
    if (--users !== 0) return
    const release = off
    off = undefined
    release?.()
  }
}

function bounds(range: Range, text: Text, start: number, end: number) {
  range.setStart(text, start)
  range.setEnd(text, end)
  const rects = Array.from(range.getClientRects()).filter(box => box.width > 0 && box.height > 0)
  return rects.length === 1 ? rects[0] : undefined
}

function sameBox(a: DOMRect, b: DOMRect) {
  return Math.max(
    Math.abs(a.left - b.left), Math.abs(a.top - b.top),
    Math.abs(a.right - b.right), Math.abs(a.bottom - b.bottom),
  ) <= 1
}

/* Run boundaries come from the font and the current line layout. Keep the
   spaces, apostrophes and Vietnamese marks in the single original name.
   A split soft hyphen is already an intentional reading break: leave it alone. */
function groupText(heading: HTMLElement, owner: HTMLElement): Group | undefined {
  const doc = owner.ownerDocument
  const child = owner.firstChild
  if (owner.childNodes.length !== 1 || !child || child.nodeType !== Node.TEXT_NODE ||
      doc.getSelection()?.isCollapsed === false) return
  const original = child as Text
  const value = original.data
  if (value.length > 220) return
  const range = doc.createRange()
  const lines: RangeBox[][] = []
  for (const match of value.matchAll(/\S+/gu)) {
    const start = match.index
    const end = start + match[0].length
    const box = bounds(range, original, start, end)
    if (!box) return
    const last = lines.at(-1)
    if (last && Math.abs(last[0].box.top - box.top) <= 1) last.push({ start, end, box })
    else lines.push([{ start, end, box }])
  }
  if (lines.length === 1 && lines[0].length >= 2) {
    const words = lines[0]
    const split = Math.ceil(words.length / 2)
    lines.splice(0, 1, words.slice(0, split), words.slice(split))
  }
  if (lines.length < 2 || lines.length > 5) return
  const groups: RangeBox[] = []
  for (const line of lines) {
    const start = line[0].start, end = line.at(-1)!.end
    const box = bounds(range, original, start, end)
    if (!box) return
    groups.push({ start, end, box })
  }

  const stage = doc.createDocumentFragment()
  let end = 0
  const runs = groups.map(({ start, end: last, box }, index) => {
    stage.append(value.slice(end, start))
    const run = doc.createElement('span')
    run.dataset.animeRun = String(index)
    run.textContent = value.slice(start, last)
    stage.append(run)
    end = last
    return { node: run, box }
  })
  stage.append(value.slice(end))
  const headingBox = heading.getBoundingClientRect(), ownerBox = owner.getBoundingClientRect()
  const restore = () => {
    if (owner.textContent === value && runs.every(({ node }) => node.parentNode === owner)) {
      owner.replaceChildren(original)
    } else {
      // Do not overwrite any legitimate text replacement during playback.
      for (const { node } of runs) if (node.parentNode === owner) node.replaceWith(...node.childNodes)
    }
  }
  owner.replaceChildren(stage)
  const same = owner.textContent === value && sameBox(headingBox, heading.getBoundingClientRect()) &&
    sameBox(ownerBox, owner.getBoundingClientRect()) && runs.every(({ node, box }) => {
      const text = node.firstChild as Text | null
      const painted = text && bounds(range, text, 0, text.length)
      return !!painted && sameBox(box, painted)
    })
  if (!same) { restore(); return }
  return { runs, restore }
}

function hShift(box: DOMRect, dx: number, viewport: number) {
  const room = dx < 0 ? box.left : viewport - box.right
  return Math.sign(dx) * Math.max(0, Math.min(Math.abs(dx), room - 6))
}

function vShift(node: HTMLElement, dy: number, height: number) {
  const box = node.getBoundingClientRect()
  const sibling = (dy < 0 ? node.previousElementSibling : node.nextElementSibling)?.getBoundingClientRect()
  const boundary = dy < 0
    ? box.top - Math.max(0, sibling?.height ? sibling.bottom : 0)
    : Math.min(height, sibling?.height ? sibling.top : height) - box.bottom
  return Math.sign(dy) * Math.max(0, Math.min(Math.abs(dy), boundary - 3))
}

// Read the ink rather than the full heading block. A title may occupy only
// half that block; the unused space is real room for a horizontal handoff.
function inkBox(node: HTMLElement, view: Window) {
  const doc = node.ownerDocument, range = doc.createRange()
  const walker = doc.createTreeWalker(node, NodeFilter.SHOW_TEXT)
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity
  for (let text = walker.nextNode(); text; text = walker.nextNode()) {
    if (!text.textContent?.trim() || !text.parentElement ||
        view.getComputedStyle(text.parentElement).visibility !== 'visible') continue
    range.selectNodeContents(text)
    for (const r of range.getClientRects()) {
      if (!r.width || !r.height) continue
      left = Math.min(left, r.left)
      right = Math.max(right, r.right)
      top = Math.min(top, r.top)
      bottom = Math.max(bottom, r.bottom)
    }
  }
  return Number.isFinite(left) ? { left, right, top, bottom } : node.getBoundingClientRect()
}

function inkVertical(node: HTMLElement, dy: number, view: Window, ink: ReturnType<typeof inkBox>) {
  const doc = node.ownerDocument
  const mast = doc.querySelector<HTMLElement>('.site-nav--persistent')
  const mastEdge = mast && /^(sticky|fixed)$/.test(view.getComputedStyle(mast).position)
    ? mast.getBoundingClientRect().bottom : 0
  const dock = doc.querySelector<HTMLElement>('.action-bar.docked')
  const dockEdge = dock?.getBoundingClientRect().top ?? view.innerHeight
  const other = (dy < 0 ? node.previousElementSibling : node.nextElementSibling)?.getBoundingClientRect()
  const edge = dy < 0
    ? Math.max(0, mastEdge, other?.height ? other.bottom : 0)
    : Math.min(view.innerHeight, dockEdge, other?.height ? other.top : view.innerHeight)
  const room = dy < 0 ? ink.top - edge : edge - ink.bottom
  return Math.sign(dy) * Math.max(0, Math.min(Math.abs(dy), room - 4))
}

type Box = Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>
type Pose = readonly [x: number, y: number, sx: number, sy: number]
type Beat = readonly [pose: Pose, ms: number, ease: 'inOutSine' | 'out(2)']
type Track = { start: Pose; beats: readonly Beat[] }
type HeadingPlan = { track: Track; amount: number; profile: 'wide' | 'compact' }

const rest = [0, 0, 1, 1] as const
const horizontal = (x: number, s = 1): Pose => [x, 0, s, 1]
const register = (x: number, y: number, s = 1): Pose => [x, y, 1, s]
const stamp = (x: number, y: number, s: number): Pose => [x, y, s, s]
const controls = 'a[href],button,input,select,textarea,summary,[role="button"],[tabindex]:not(h1,h2)'

function isEditorialHeading(node: HTMLElement, role: string) {
  const page = node.ownerDocument.body.dataset.page
  return (page === 'docs' && (
    (role === 'utility' && node.matches('.utility.help > h1')) ||
    (role === 'utility-guides' && node.matches('#guides > h2')) ||
    (role === 'utility-troubleshooting' && node.matches('#troubleshooting > h2')))) ||
    (page === 'reading' && (
    (role === 'utility' && node.matches('.reading > h1')) ||
    (/^reading-step-[0-4]$/.test(role) && node.matches('.reading > section > h2'))))
}

export function wideAnimeType(node: HTMLElement, role: string) {
  const doc = node.ownerDocument, view = doc.defaultView
  if (!view || !isEditorialHeading(node, role)) return false
  const root = Number.parseFloat(view.getComputedStyle(doc.documentElement).fontSize)
  return root <= 20 && doc.documentElement.clientWidth >= Math.max(1152, 72 * root) &&
    view.innerHeight >= 640 && Math.abs((view.visualViewport?.scale ?? 1) - 1) <= .01
}

function area(box: Box) { return box.right > box.left && box.bottom > box.top }

function hits(a: Box, b: Box, gap = 6) {
  return a.left < b.right + gap && a.right > b.left - gap &&
    a.top < b.bottom + gap && a.bottom > b.top - gap
}

function fits(box: Box, outer: Box, gap: number) {
  return box.left >= outer.left + gap && box.right <= outer.right - gap &&
    box.top >= outer.top + gap && box.bottom <= outer.bottom - gap
}

function positioned(box: Box, ox: number, oy: number, [x, y, sx, sy]: Pose, amount: number): Box {
  const kx = 1 + (sx - 1) * amount, ky = 1 + (sy - 1) * amount
  return {
    left: ox + (box.left - ox) * kx + x * amount,
    right: ox + (box.right - ox) * kx + x * amount,
    top: oy + (box.top - oy) * ky + y * amount,
    bottom: oy + (box.bottom - oy) * ky + y * amount,
  }
}

function sweep(box: Box, ox: number, oy: number, poses: readonly Pose[], amount: number): Box {
  // Each segment uses one monotone easing for all four properties. Its
  // painted rectangle lies inside the union of its two endpoint bounds.
  return poses.reduce<Box>((all, pose) => {
    const at = positioned(box, ox, oy, pose, amount)
    return { left: Math.min(all.left, at.left), right: Math.max(all.right, at.right),
      top: Math.min(all.top, at.top), bottom: Math.max(all.bottom, at.bottom) }
  }, box)
}

function motionRoom(node: HTMLElement, view: Window) {
  const doc = node.ownerDocument, scope = node.closest('.utility')!
  const mast = doc.querySelector<HTMLElement>('.site-nav--persistent')
  const mastBottom = mast && /^(sticky|fixed)$/.test(view.getComputedStyle(mast).position)
    ? mast.getBoundingClientRect().bottom : 0
  const dock = doc.querySelector<HTMLElement>('.action-bar.docked')
  const band = { left: 0, right: doc.documentElement.clientWidth, top: Math.max(0, mastBottom),
    bottom: Math.min(view.innerHeight - 48, (dock?.getBoundingClientRect().top ?? view.innerHeight) - 2) }
  for (let parent = node.parentElement; parent && parent !== doc.body; parent = parent.parentElement) {
    const style = view.getComputedStyle(parent), box = parent.getBoundingClientRect()
    const clipX = /^(clip|hidden|auto|scroll)$/.test(style.overflowX)
    const clipY = /^(clip|hidden|auto|scroll)$/.test(style.overflowY)
    if (clipX) {
      const left = box.left + parent.clientLeft
      band.left = Math.max(band.left, left)
      band.right = Math.min(band.right, left + parent.clientWidth)
    }
    if (clipY) {
      const top = box.top + parent.clientTop
      band.top = Math.max(band.top, top)
      band.bottom = Math.min(band.bottom, top + parent.clientHeight)
    }
  }
  const controlBoxes: Box[] = [], inkBoxes: Box[] = []
  for (const other of scope.querySelectorAll<HTMLElement>(`${controls},h1,h2,p`)) {
    if (other === node || other.contains(node) || node.contains(other) ||
        view.getComputedStyle(other).visibility !== 'visible') continue
    const layout = other.getBoundingClientRect()
    if (!area(layout) || !hits(layout, band, 80)) continue
    if (other.matches(controls)) controlBoxes.push(layout)
    else inkBoxes.push(inkBox(other, view))
  }
  // A Reading chapter rule is paint, not a box filled by its section.
  for (const section of scope.querySelectorAll<HTMLElement>(':scope > section')) {
    const size = Number.parseFloat(view.getComputedStyle(section).borderTopWidth)
    if (size > 0) {
      const box = section.getBoundingClientRect()
      inkBoxes.push({ left: box.left, right: box.right, top: box.top, bottom: box.top + size })
    }
  }
  return { band, controlBoxes, inkBoxes }
}

function track(start: Pose, pick: Pose, attack: number, settle: number): Track {
  return { start, beats: [[pick, attack, 'inOutSine'], [rest, settle, 'out(2)']] }
}

function prepareHeadingType(node: HTMLElement, role: string, readingTitle: boolean,
  chapter: number, view: Window): HeadingPlan | undefined {
  const wide = wideAnimeType(node, role)
  if ((!wide && role === 'utility' && !readingTitle) ||
      Math.abs((view.visualViewport?.scale ?? 1) - 1) > .01) return
  const room = motionRoom(node, view)
  const [x, y] = role === 'utility' && !readingTitle ? [0.5, 0.5]
    : role === 'utility-troubleshooting' ? [0, 0] : [0, 0.5]
  const box = node.getBoundingClientRect(), ink = inkBox(node, view)
  const ox = box.left + x * box.width, oy = box.top + y * box.height
  const accept = (track: Track, minimum: number, profile: HeadingPlan['profile']): HeadingPlan | undefined => {
    const poses = [track.start, ...track.beats.map(([pose]) => pose)]
    const safe = (amount: number) => {
      const actual = sweep(ink, ox, oy, poses, amount)
      const layout = sweep(box, ox, oy, poses, amount)
      // A whole block may cover a larger area than its glyphs. Check that
      // invisible part too so it neither enlarges scrollWidth nor sits on a control.
      return fits(actual, room.band, 4) &&
        layout.left >= room.band.left && layout.right <= room.band.right &&
        !room.inkBoxes.some(other => hits(actual, other, 4)) &&
        !room.controlBoxes.some(other => hits(layout, other))
    }
    if (!safe(0)) return
    if (safe(1)) return { track, amount: 1, profile }
    let low = 0, high = 1
    for (let n = 0; n < 8; n++) {
      const middle = (low + high) / 2
      if (safe(middle)) low = middle
      else high = middle
    }
    if (low >= minimum) return { track, amount: low, profile }
  }

  const desktop = (item: Track, minimum: number) => wide ? accept(item, minimum, 'wide') : undefined
  const compact = (item: Track, minimum: number) => accept(item, minimum, 'compact')
  if (readingTitle) {
    return desktop(track(horizontal(-55, .98), horizontal(-30, .99), 114, 316), 38 / 55) ??
      compact(track(horizontal(-22, .87), horizontal(-14, .90), 144, 276), 9 / 22)
  }
  if (role === 'utility') {
    return desktop(track(horizontal(-74, .97), horizontal(-45, .99), 118, 342), 38 / 74)
  }
  if (role === 'utility-guides') {
    // Keep the displaced phrase readable, then register quickly into its grid.
    return desktop({ start: horizontal(-78, .92),
      beats: [[horizontal(-70, .94), 154, 'inOutSine'], [horizontal(-8, .99), 176, 'inOutSine'],
        [rest, 82, 'out(2)']] }, 60 / 78) ??
      compact({ start: horizontal(20, .78),
        beats: [[horizontal(17, .81), 144, 'inOutSine'], [horizontal(3, .98), 174, 'inOutSine'],
          [rest, 82, 'out(2)']] }, 9 / 20)
  }
  if (role === 'utility-troubleshooting') {
    return desktop({ start: register(20, -46),
      beats: [[register(8, -34), 138, 'inOutSine'], [register(0, 3), 188, 'inOutSine'],
        [rest, 84, 'out(2)']] }, 30 / 46) ??
      compact(track(register(8, -16, .79), register(4, -11, .83), 138, 272), .55) ??
      compact(track(register(0, 12, .79), register(0, 8, .83), 138, 272), .55)
  }
  if (chapter === 0) {
    // Pick a device: a leftward pickup latches into the reading measure.
    return desktop(track(horizontal(-48), horizontal(-34), 140, 260), 30 / 48) ??
      compact(track(horizontal(-16), horizontal(-11), 140, 210), 9 / 16) ??
      compact(track(register(0, -12), register(0, -8), 140, 210), .55)
  }
  if (chapter === 1) {
    // Room opens from the other side, not another left-entry scale cue.
    return desktop(track(register(46, 0, 1.08), register(31, 0, 1.12), 144, 234), 30 / 46) ??
      compact(track(register(18, 0, 1.06), register(13, 0, 1.09), 144, 218), 9 / 18) ??
      compact(track(register(0, 12, 1.06), register(0, 8, 1.09), 144, 218), .55)
  }
  if (chapter === 2) {
    return desktop(track(register(-36, 12), register(-24, 8), 140, 250), 26 / 36) ??
      compact(track(register(14, 10), register(9, 7), 144, 242), 9 / 14) ??
      compact(track(register(0, 12), register(0, 8), 144, 242), .55)
  }
  if (chapter === 3) {
    // The result alone gets a full-size press and a brief recoil.
    return desktop({ start: stamp(-28, 8, 1.34),
      beats: [[stamp(-18, 3, 1.44), 132, 'inOutSine'], [stamp(5, -5, 1.08), 148, 'out(2)'],
        [rest, 120, 'out(2)']] }, .35 / .44) ??
      compact({ start: register(0, 8, 1.17),
        beats: [[register(0, 5, 1.23), 144, 'inOutSine'], [register(0, -3, 1.06), 132, 'out(2)'],
          [rest, 118, 'out(2)']] }, .58)
  }
  return desktop(track(register(18, -14, .94), register(9, -10, .97), 132, 208), .65) ??
    compact(track(register(0, -12, .92), register(0, -8, .95), 136, 204), .55)
}

function animateHeadingType(timeline: ReturnType<typeof createTimeline>, node: HTMLElement, plan: HeadingPlan) {
  const pose = ([x, y, sx, sy]: Pose): Pose => [
    x * plan.amount, y * plan.amount, 1 + (sx - 1) * plan.amount, 1 + (sy - 1) * plan.amount,
  ]
  let from = pose(plan.track.start)
  for (const [target, duration, ease] of plan.track.beats) {
    const to = pose(target)
    timeline.add(node, {
      '--vixie-type-x': [from[0] + 'px', to[0] + 'px'],
      '--vixie-type-y': [from[1] + 'px', to[1] + 'px'],
      '--vixie-type-sx': [from[2], to[2]], '--vixie-type-sy': [from[3], to[3]], duration, ease,
    })
    from = to
  }
}

function recoveryReason(node: HTMLElement, view: Window) {
  const section = node.parentElement, doc = node.ownerDocument
  if (!section?.matches('main#main .error-recovery[data-error-document]') ||
      Math.abs((view.visualViewport?.scale ?? 1) - 1) > .01 ||
      Number.parseFloat(view.getComputedStyle(doc.documentElement).fontSize) > 20) return
  const locale = node.lang === 'vi' || node.lang === 'en' ? node.lang : section.dataset.errorDocument
  if (locale !== 'vi' && locale !== 'en') return
  const matches = section.querySelectorAll<HTMLElement>(
    ':scope > .error-reason[lang="' + locale + '"] > p[data-error-reason]',
  )
  if (matches.length !== 1) return
  const reason = matches[0]
  if (view.getComputedStyle(reason).visibility !== 'visible') return
  const layout = reason.getBoundingClientRect(), ink = inkBox(reason, view)
  if (!area(layout) || !area(ink)) return
  const { band, inkBoxes, controlBoxes } = motionRoom(reason, view)
  const safe = (x: number, y: number, sx: number) => {
    const poses = [rest, [x, y, sx, 1] as const]
    const inkPath = sweep(ink, layout.left, layout.top, poses, 1)
    const layoutPath = sweep(layout, layout.left, layout.top, poses, 1)
    return fits(inkPath, band, 4) && fits(layoutPath, band, 0) &&
      !inkBoxes.some(box => hits(inkPath, box, 3)) &&
      !controlBoxes.some(box => hits(layoutPath, box, 2))
  }

  // Create real travel without letting a full-width paragraph grow the
  // scroll area. A small left-origin squeeze can free the trailing room.
  const extent = Math.max(layout.width, ink.right - layout.left)
  for (const x of [24, 22, 20, 18]) {
    const sx = Math.min(1, (band.right - 4 - layout.left - x) / extent)
    const visibleTravel = x + (sx - 1) * (ink.left - layout.left)
    if (sx >= .96 && visibleTravel >= 18 && safe(x, 0, sx)) return { reason, x, y: 0, sx, safe }
  }
  for (const y of [24, -24, 21, -21, 18, -18]) {
    if (safe(0, y, 1)) return { reason, x: 0, y, sx: 1, safe }
  }
}

function recoveryHandoff(node: HTMLElement, view: Window) {
  const section = node.parentElement
  if (!section?.matches('main#main .error-recovery[data-error-document]') ||
      Math.abs((view.visualViewport?.scale ?? 1) - 1) > .01) return
  const locale = node.lang === 'vi' || node.lang === 'en' ? node.lang : section.dataset.errorDocument
  if (locale !== 'vi' && locale !== 'en') return
  const targets = section.querySelectorAll<HTMLElement>(
    ':scope > .error-reason[lang="' + locale + '"] > .release-actions > a.secondary[href] > [data-recovery-affordance]',
  )
  if (targets.length !== 1) return
  const affordance = targets[0], anchor = affordance.parentElement!
  const glyph = affordance.querySelector<HTMLElement>(':scope > .glyph')
  if (!glyph || view.getComputedStyle(affordance).visibility !== 'visible') return
  const hit = anchor.getBoundingClientRect()
  const layout = affordance.getBoundingClientRect(), icon = glyph.getBoundingClientRect()
  if (!area(hit) || !area(layout) || !area(icon)) return
  const words = inkBox(affordance, view)
  const content = {
    left: Math.min(layout.left, words.left, icon.left),
    top: Math.min(layout.top, words.top, icon.top),
    right: Math.max(layout.right, words.right, icon.right),
    bottom: Math.max(layout.bottom, words.bottom, icon.bottom),
  }
  const { band, inkBoxes, controlBoxes } = motionRoom(affordance, view)
  const room = {
    left: Math.max(hit.left, band.left + 2), right: Math.min(hit.right, band.right - 2),
    top: Math.max(hit.top + 1, band.top + 2), bottom: Math.min(hit.bottom - 1, band.bottom - 2),
  }
  const safe = (x: number, y: number) => {
    const path = sweep(content, 0, 0, [rest, horizontal(x), register(x, y)], 1)
    return fits(path, room, 0) && !inkBoxes.some(box => hits(path, box, 2)) &&
      !controlBoxes.some(box => hits(path, box, 2))
  }
  // Move only the ink inside the native hitbox; never add room to the link.
  const ys = [Math.min(14, Math.max(0, room.bottom - content.bottom)), -Math.min(14, Math.max(0, content.top - room.top))]
  const xs = [Math.min(4, Math.max(0, room.right - content.right)), -Math.min(4, Math.max(0, content.left - room.left))]
  for (const y of ys) {
    if (Math.abs(y) < 10 || !safe(0, y)) continue
    const x = xs.find(offset => Math.abs(offset) >= 2 && safe(offset, y)) ?? 0
    return { affordance, x, y, safe }
  }
}

function recoveryTitleLift(node: HTMLElement, view: Window, ink: Box) {
  const doc = node.ownerDocument, section = node.parentElement
  const visual = view.visualViewport
  if (!section?.matches('main#main .error-recovery[data-error-document]') ||
      Number.parseFloat(view.getComputedStyle(doc.documentElement).fontSize) > 20 ||
      (visual && (Math.abs(visual.scale - 1) > .01 ||
        Math.abs(visual.offsetTop) > .5 || Math.abs(visual.offsetLeft) > .5))) return 0
  const layout = node.getBoundingClientRect()
  if (!area(layout) || !area(ink)) return 0

  const { band, controlBoxes, inkBoxes } = motionRoom(node, view)
  band.right = Math.min(band.right, visual?.width ?? Infinity)
  band.bottom = Math.min(band.bottom, visual?.height ?? Infinity)
  // The compact mast is not sticky, but it still paints above the first title.
  const mast = doc.querySelector('.site-nav')
  if (mast && view.getComputedStyle(mast).visibility === 'visible') {
    const box = mast.getBoundingClientRect()
    if (area(box)) band.top = Math.max(band.top, box.bottom)
  }
  const prior = []
  for (let element = node.previousElementSibling; element; element = element.previousElementSibling) {
    if (view.getComputedStyle(element).visibility !== 'visible') continue
    const box = element.getBoundingClientRect()
    if (area(box)) prior.push(box)
  }
  for (const reason of section.querySelectorAll(':scope > .error-reason')) {
    const thickness = Number.parseFloat(view.getComputedStyle(reason).borderTopWidth)
    const box = reason.getBoundingClientRect()
    if (thickness > 0 && area(box)) {
      inkBoxes.push({ left: box.left, right: box.right, top: box.top, bottom: box.top + thickness })
    }
  }
  const first = Math.floor(Math.min(38, Math.min(layout.top, ink.top) - band.top - 6))
  for (let lift = first; lift >= 26; lift--) {
    const poses: Pose[] = [[0, -lift, .890, 1], [0, -.75 * lift, .915, 1], rest]
    const letters = sweep(ink, layout.left, layout.top, poses, 1)
    const entire = sweep(layout, layout.left, layout.top, poses, 1)
    if (fits(letters, band, 4) && fits(entire, band, 0) &&
        ![...prior, ...inkBoxes].some(box => hits(letters, box, 3)) &&
        !controlBoxes.some(box => hits(entire, box, 2))) return lift
  }
  return 0
}

function localType(timeline: ReturnType<typeof createTimeline>, node: HTMLElement, role: string,
  readingTitle: boolean, index: number, view: Window) {
  const ink = inkBox(node, view)
  const viewport = node.ownerDocument.documentElement.clientWidth
  const x = (distance: number) => {
    const room = distance < 0 ? ink.left : viewport - ink.right
    return Math.sign(distance) * Math.max(0, Math.min(Math.abs(distance), room - 6))
  }
  const y = (distance: number) => inkVertical(node, distance, view, ink) + 'px'
  if (readingTitle) {
    timeline.add(node, { '--vixie-type-x': [x(-22) + 'px', '0px'], '--vixie-type-sx': [.87, 1], duration: 420 })
  } else if (role === 'utility' && node.ownerDocument.body.dataset.page === '404') {
    const lift = recoveryTitleLift(node, view, ink)
    if (lift) {
      // Keep the first beat visibly high, then settle the whole title down.
      const middle = -.75 * lift + 'px'
      timeline.add(node, {
        '--vixie-type-y': [-lift + 'px', middle],
        '--vixie-type-sx': [.890, .915], duration: 142, ease: 'inOutSine',
      }).add(node, {
        '--vixie-type-y': [middle, '0px'],
        '--vixie-type-sx': [.915, 1], duration: 298, ease: 'inOutSine',
      })
      return
    }
    const drift = x(-24)
    timeline.add(node, {
      '--vixie-type-x': [drift + 'px', drift * .64 + 'px'],
      '--vixie-type-sx': [.890, .915], duration: 142, ease: 'inOutSine',
    }).add(node, {
      '--vixie-type-x': [drift * .64 + 'px', '0px'],
      '--vixie-type-sx': [.915, 1], duration: 298, ease: 'inOutSine',
    })
  } else if (role === 'utility') {
    const drift = x(-20)
    timeline.add(node, {
      '--vixie-type-x': [drift + 'px', drift * .72 + 'px'],
      '--vixie-type-sx': [.84, .86], duration: 112, ease: 'inOutSine',
    }).add(node, {
      '--vixie-type-x': [drift * .72 + 'px', '0px'], '--vixie-type-sx': [.86, .98], duration: 160,
    }).add(node, { '--vixie-type-sx': [.98, .94], duration: 86, ease: 'inOutSine' })
      .add(node, { '--vixie-type-sx': [.94, 1], duration: 168 })
  } else if (role === 'utility-guides') {
    timeline.add(node, {
      '--vixie-type-x': [x(-22) + 'px', '0px'], '--vixie-type-sx': [.78, .98], duration: 222, ease: 'inOutSine',
    }).add(node, { '--vixie-type-sx': [.98, 1], duration: 178 })
  } else if (role === 'utility-troubleshooting') {
    timeline.add(node, { '--vixie-type-y': [y(16), '0px'], '--vixie-type-sy': [.79, .99], duration: 168, ease: 'inOutSine' })
      .add(node, { '--vixie-type-sy': [.99, .93], duration: 78, ease: 'inOutSine' })
      .add(node, { '--vixie-type-sy': [.93, 1], duration: 164 })
  } else if (index === 3) {
    // The proof step registers, rebounds briefly, then reads at full weight.
    timeline.add(node, {
      '--vixie-type-x': [x(15) + 'px', '0px'], '--vixie-type-sx': [.84, .98], duration: 152, ease: 'inOutSine',
    }).add(node, { '--vixie-type-sx': [.98, .90], duration: 84, ease: 'inOutSine' })
      .add(node, { '--vixie-type-sx': [.90, 1], duration: 158 })
  } else if (index === 4) {
    timeline.add(node, {
      '--vixie-type-y': [y(-12), '0px'], '--vixie-type-sy': [.82, .845], duration: 100, ease: 'inOutSine',
    }).add(node, { '--vixie-type-sy': [.845, 1], duration: 240, ease: 'out(2)' })
  } else if (role === 'utility-download-release') {
    timeline.add(node, {
      '--vixie-type-y': [y(-12), '0px'], '--vixie-type-sy': [.82, 1], duration: 384,
    })
  } else {
    const move = index === 0 ? -20 : index === 1 ? 16 :
      index === 2 ? -24 : role === 'utility-explore-release' ? 18 : -20
    const scale = index === 1 ? .89 : index === 2 ? .86 : .84
    const duration = index === 0 ? 350 : index === 1 ? 362 : index === 2 ? 386 :
      role === 'utility-explore-release' ? 404 : 374
    timeline.add(node, {
      '--vixie-type-x': [x(move) + 'px', '0px'], '--vixie-type-sx': [scale, 1], duration,
    })
  }
}

/** Finite presentation of existing text or a genuinely selected check.
 *  The page owns admission, interruption, and the only animation clock. */
export function playAnimeType(node: HTMLElement, role: string, { done, subscribe }: Options): (() => void) | undefined {
  const doc = node.ownerDocument, view = doc.defaultView
  if (!view || !node.isConnected || (!known.has(role) && !/^reading-step-\d+$/.test(role))) return
  const micro = role === 'micro'
  if (micro ? !node.matches('.platforms label:has(:checked) .check > .glyph') : !node.matches('h1,h2')) return
  if (view.getComputedStyle(node).visibility !== 'visible' || !node.getBoundingClientRect().height) return

  running.get(node)?.()
  const activeTitle = role === 'opening' ? Array.from(node.querySelectorAll<HTMLElement>(':scope > [data-for]'))
    .find(span => view.getComputedStyle(span).display !== 'none' && view.getComputedStyle(span).visibility === 'visible') : node
  const chapter = role.startsWith('reading-step-') ? Number(role.slice('reading-step-'.length)) : -1
  const readingTitle = role === 'utility' && node.matches('.reading > h1')
  const recovery = role === 'utility' && doc.body.dataset.page === '404'
  const reason = recovery ? recoveryReason(node, view) : undefined
  const affordance = recovery ? recoveryHandoff(node, view) : undefined
  const utility = role === 'utility' || role.startsWith('utility-') || chapter >= 0
  const editorial = isEditorialHeading(node, role)
  const heading = editorial ? prepareHeadingType(node, role, readingTitle, chapter, view) : undefined
  const localRuns = role === 'utility-guides' && !editorial
    ? { shift: 22, scale: .84, duration: 388, wait: 48 } : undefined
  let grouped = activeTitle && (role === 'opening' || role === 'comparison' || role === 'setup' ||
      (localRuns && doc.fonts?.status !== 'loading'))
    ? groupText(node, activeTitle) : undefined
  const viewport = doc.documentElement.clientWidth
  const widthOfRun = (box: DOMRect, value: number) => hShift(box, value, viewport)
  const shiftFor = (index: number) => (index % 2 === 0 ? -1 : 1) *
    (localRuns?.shift ?? (role === 'opening' ? 42 : role === 'comparison' ? 28 : Math.min(30, 14 + index * 8)))
  if (grouped && !grouped.runs.some(({ box }, index) => Math.abs(widthOfRun(box, shiftFor(index))) >= 12)) {
    grouped.restore()
    grouped = undefined
  }
  node.dataset.animeType = role
  node.dataset.animeCadence = grouped ? 'runs' : micro ? 'detent' : 'whole'
  if (heading) node.dataset.animeProfile = heading.profile

  let timeline: ReturnType<typeof createTimeline> | undefined
  let releaseTick: (() => void) | undefined
  let live = true
  const finish = (natural: boolean) => {
    if (!live) return
    live = false
    running.delete(node)
    try { timeline?.revert() }
    finally {
      grouped?.restore()
      node.removeAttribute('data-anime-type')
      node.removeAttribute('data-anime-cadence')
      if (heading) node.removeAttribute('data-anime-profile')
      reason?.reason.removeAttribute('data-recovery-reason-active')
      affordance?.affordance.removeAttribute('data-recovery-affordance-active')
      releaseTick?.()
    }
    if (natural) done?.()
  }
  const cancel = () => finish(false)
  running.set(node, cancel)
  try {
    timeline = createTimeline({
      autoplay: false,
      defaults: { ease: 'out(4)' },
      onComplete: () => view.queueMicrotask(() => finish(true)),
    })
    if (heading) {
      animateHeadingType(timeline, node, heading)
    } else if (grouped && localRuns) {
      const latest = chapter >= 0 ? 420 - localRuns.duration : 128
      grouped.runs.forEach(({ node: run, box }, index) => {
        timeline!.add(run, {
          '--vixie-type-x': [widthOfRun(box, shiftFor(index)) + 'px', '0px'],
          '--vixie-type-sx': [localRuns.scale, 1],
          duration: localRuns.duration,
        }, Math.min(latest, localRuns.wait * index))
      })
    } else if (grouped) {
      const duration = role === 'opening' ? 492 : role === 'comparison' ? 420 : 366
      const wait = role === 'opening' ? 56 : role === 'comparison' ? 45 : 42
      grouped.runs.forEach(({ node: run, box }, index) => {
        timeline!.add(run, {
          '--vixie-type-x': [widthOfRun(box, shiftFor(index)) + 'px', '0px'],
          '--vixie-type-sx': [role === 'opening' ? .93 : .97, 1],
          duration,
        }, Math.min(156, index * wait))
      })
    } else if (micro) {
      timeline.add(node, { '--vixie-type-sx': [.78, 1], '--vixie-type-sy': [.78, 1], duration: 132 })
    } else if (role === 'opening' || role === 'response') {
      const opening = role === 'opening'
      // Let the response's compressed pickup register before it rebounds.
      timeline.add(node, { '--vixie-type-sx': [opening ? .84 : .81, .985], duration: opening ? 205 : 158,
        ease: opening ? 'inOutSine' : 'inOut(2)' })
        .add(node, { '--vixie-type-sx': [.985, .95], duration: 94, ease: 'inOutSine' })
        .add(node, { '--vixie-type-sx': [.95, 1], duration: opening ? 222 : 238 })
    } else if (role === 'closing') {
      timeline.add(node, {
        '--vixie-type-y': [vShift(node, -14, view.innerHeight) + 'px', '0px'],
        '--vixie-type-sy': [.84, 1],
        duration: 416,
      })
    } else if (role === 'setup') {
      timeline.add(node, {
        '--vixie-type-y': [vShift(node, 18, view.innerHeight) + 'px', '0px'],
        '--vixie-type-sx': [.90, 1],
        duration: 382,
      })
    } else if (utility) {
      localType(timeline, node, role, readingTitle, chapter, view)
    } else {
      const major = role === 'utility'
      const compared = role === 'comparison'
      const offset = major ? -24 : compared ? 24 : -16
      timeline.add(node, {
        '--vixie-type-x': [widthOfRun(node.getBoundingClientRect(), offset) + 'px', '0px'],
        '--vixie-type-sx': [major ? .89 : compared ? .89 : .95, 1],
        duration: major ? 440 : compared ? 440 : role.startsWith('reading-') ? 262 : 302,
      })
    }
    if (reason) {
      const { reason: target, x, y, sx } = reason
      timeline
        .call(() => {
          const current = recoveryReason(node, view)
          if (current?.reason === target && current.safe(x, y, sx)) target.setAttribute('data-recovery-reason-active', '')
        }, 110)
        .add(target, {
          '--vixie-reason-x': ['0px', x + 'px'], '--vixie-reason-y': ['0px', y + 'px'],
          '--vixie-reason-sx': [1, sx], duration: 74, ease: 'inOutSine',
        }, 110)
        .add(target, {
          '--vixie-reason-x': [x + 'px', '0px'], '--vixie-reason-y': [y + 'px', '0px'],
          '--vixie-reason-sx': [sx, 1], duration: 121, ease: 'inOutSine',
        }, 184)
        .call(() => target.removeAttribute('data-recovery-reason-active'), 305)
    }
    if (affordance) {
      const { affordance: target, x, y } = affordance
      timeline
        .call(() => {
          // Font/layout may have settled since title admission. Never
          // paint the displaced affordance if its room no longer holds.
          const current = recoveryHandoff(node, view)
          if (current?.affordance === target && current.safe(x, y)) target.setAttribute('data-recovery-affordance-active', '')
        }, 252)
        .add(target, {
          '--vixie-recovery-x': ['0px', x + 'px'], '--vixie-recovery-y': ['0px', y + 'px'],
          duration: 90, ease: 'inOutSine',
        }, 252)
        .add(target, {
          '--vixie-recovery-x': [x + 'px', '0px'], '--vixie-recovery-y': [y + 'px', '0px'],
          duration: 98, ease: 'inOutSine',
        }, 342)
    }
    releaseTick = holdTicker(subscribe)
    timeline.play()
    return cancel
  } catch {
    cancel()
    return
  }
}

import { ease, motion } from './reveals'
import type { Platform } from '../components/phase/content'

const maxBytes = 1_500_000
const canvas = { android: [1260, 900], windows: [1428, 1020] } as const

type TransferFailure = 'previewUnavailable' | 'previewInvalid' | 'previewIncomplete'
class PreviewTransferError extends Error {
  constructor(readonly reason: TransferFailure) { super(reason) }
}

type Stage = 'idle' | 'requesting' | 'receiving' | 'decoding' | 'ready' |
  'playing' | 'stopped' | 'retryable' | 'unsupported'
type Entry = { os: Platform; path: string; bytes: number; poster: string; still: string }
type Attempt = {
  id: number
  entry: Entry
  controller: AbortController
  reader?: ReadableStreamDefaultReader<Uint8Array>
  waiting?: MutationObserver
  url?: string
  frame?: HTMLImageElement
  effect?: Animation
  stopSampling?: () => void
}

// Scene emits only the two allowlisted, measured originals. Pin the local pair
// before interaction; neither the item name nor the address bar supplies a URL.
function source(os: Platform, before: HTMLImageElement, after: HTMLImageElement): Entry | undefined {
  const poster = before.dataset[os]
  const still = after.dataset[os]
  const path = after.getAttribute('data-full-' + os)
  const size = after.getAttribute('data-size-' + os)
  if (!poster || !still || !path || !size ||
      !new RegExp('^/_astro/' + os + '_contact_after\\.[a-zA-Z0-9_-]{8}\\.webp$').test(path) ||
      !/^[1-9]\d{0,6}$/.test(size) || +size > maxBytes) return
  return { os, path, bytes: +size, poster, still }
}

// Both registered files are single lossless VP8L stills. Check the actual
// canvas before giving the decoder any bytes (no animation or giant canvas).
function registered(data: Uint8Array, os: Platform) {
  if (data.length < 25) return false
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  const packed = view.getUint32(21, true)
  const width = (packed & 0x3fff) + 1
  const height = ((packed >>> 14) & 0x3fff) + 1
  return view.getUint32(0) === 0x52494646 && view.getUint32(4, true) === data.length - 8 &&
    view.getUint32(8) === 0x57454250 && view.getUint32(12) === 0x5650384c &&
    view.getUint32(16, true) === data.length - 20 && data[20] === 0x2f && (packed >>> 29) === 0 &&
    width === canvas[os][0] && height === canvas[os][1]
}

async function transfer(attempt: Attempt, current: () => boolean,
  receive: (known: boolean, bytes: number) => void) {
  const { entry, controller } = attempt
  const url = location.origin + entry.path
  const response = await fetch(url, { signal: controller.signal, mode: 'same-origin', redirect: 'error' })
  const { headers, body } = response
  const mime = headers.get('content-type')?.split(';')[0].trim().toLowerCase()
  const length = headers.get('content-length')
  const encoding = headers.get('content-encoding')?.trim().toLowerCase()
  const known = (!encoding || encoding === 'identity') && length === String(entry.bytes)
  if (!current() || response.status !== 200) {
    void body?.cancel().catch(() => {})
    throw new PreviewTransferError('previewUnavailable')
  }
  if (response.redirected || (response.url && response.url !== url) || mime !== 'image/webp' ||
      (length && +length > maxBytes)) {
    void body?.cancel().catch(() => {})
    throw new PreviewTransferError('previewInvalid')
  }
  if (!body) throw new PreviewTransferError('previewIncomplete')
  receive(known, 0)
  // Allocate once from bounded catalog metadata. Fetch streams decompressed
  // bytes, so a compressed Content-Length cannot be the progress denominator.
  const data = new Uint8Array(entry.bytes)
  const reader = attempt.reader = body.getReader()
  let received = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (!current()) return
      if (done) break
      if (value.byteLength > data.length - received) {
        void reader.cancel().catch(() => {})
        throw new PreviewTransferError('previewInvalid')
      }
      data.set(value, received)
      received += value.byteLength
      if (known) receive(true, received)
    }
    if (received !== data.length) throw new PreviewTransferError('previewIncomplete')
    return data
  } finally {
    attempt.reader = undefined
    reader.releaseLock()
  }
}

// One page clock for all actively animated previews. Sample history stays
// local to each attempt; no timestamp survives a Stop or leaves this page.
function previewClock() {
  const samples = new Set<(now: number) => void>()
  let pending: number | undefined
  let generation = 0

  function schedule() {
    if (pending !== undefined || !samples.size) return
    const turn = ++generation
    pending = requestAnimationFrame(function measurePreview(now) {
      if (turn !== generation) return
      pending = undefined
      for (const sample of samples) sample(now)
      schedule()
    })
  }

  return (sample: (now: number) => void) => {
    samples.add(sample)
    schedule()
    return () => {
      samples.delete(sample)
      if (!samples.size && pending !== undefined) {
        generation++
        cancelAnimationFrame(pending)
        pending = undefined
      }
    }
  }
}

function contactPair(panel: HTMLElement) {
  const article = panel.closest('article')
  const before = article?.querySelector<HTMLImageElement>('.contact_before img.wallpaper')
  const scene = before?.closest<HTMLElement>('[data-scene]')
  const after = panel.closest('.moments')?.querySelector<HTMLImageElement>('.contact_after img.wallpaper')
  if (article && before && scene && after) return { article, before, scene, after }
}

const playbackKeys = [
  'itemAndroid', 'itemWindows', 'load', 'loading', 'queued', 'cancel', 'preparing',
  'ready', 'playing', 'play', 'stop', 'reset', 'retry', 'failed', 'previewUnavailable', 'previewInvalid', 'previewIncomplete', 'decodeFailed', 'unsupported', 'lowDetail',
] as const
type PlaybackKey = typeof playbackKeys[number]
type PlaybackLabels = Record<PlaybackKey, string>

function readLabels(data: string): PlaybackLabels | undefined {
  try {
    const value: unknown = JSON.parse(data)
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return
    const labels = value as Record<string, unknown>
    if (playbackKeys.every(key => Object.prototype.hasOwnProperty.call(labels, key) &&
        typeof labels[key] === 'string' && labels[key].trim())) return labels as PlaybackLabels
  } catch {
    // An invalid optional panel must not stop the page shell.
  }
}

function panelControls(panel: HTMLElement) {
  const button = panel.querySelector<HTMLButtonElement>('button[data-play]')
  const label = button?.querySelector('[data-item-name]')
  const reset = panel.querySelector<HTMLButtonElement>('button[data-reset]')
  const status = panel.querySelector('[data-message]')
  const output = panel.querySelector('output')
  const progress = panel.querySelector('progress')
  const size = panel.querySelector('[data-size]')
  if (!button || !reset || reset === button || !(label instanceof HTMLElement) ||
      !(status instanceof HTMLElement) || !output || !progress || !(size instanceof HTMLElement)) return
  return { button, label, reset, status, output, progress, size }
}

function mount(panel: HTMLElement, settle: (img: HTMLImageElement) => void, sample: ReturnType<typeof previewClock>) {
  const pair = contactPair(panel)
  const labels = panel.dataset.labels && readLabels(panel.dataset.labels)
  const controls = panelControls(panel)
  if (!pair || !panel.dataset.item || !labels || !controls) {
    panel.hidden = true
    return
  }
  const { article, before, scene, after } = pair
  const { button, label, reset, status, output, progress, size } = controls
  const catalog = { android: source('android', before, after), windows: source('windows', before, after) }
  const { itemAndroid, itemWindows } = labels
  const format = new Intl.NumberFormat(document.documentElement.lang, { maximumFractionDigits: 2 })
  let item = ''
  let stage: Stage = 'idle'
  let sequence = 0
  let active: Attempt | undefined
  const copy = (key: PlaybackKey) => labels[key].replaceAll('{item}', () => item)

  function selected() {
    const os = document.documentElement.dataset.os
    if (os !== 'android' && os !== 'windows') return
    const entry = catalog[os]
    if (entry && entry.poster === before.dataset[os] && entry.still === after.dataset[os] &&
        entry.path === after.getAttribute('data-full-' + os) &&
        String(entry.bytes) === after.getAttribute('data-size-' + os)) return entry
  }

  function focusBounds() {
    const view = window.visualViewport
    const top = view?.offsetTop ?? 0
    const dock = document.querySelector('.action-bar.docked')?.getBoundingClientRect().top
    return { top, bottom: Math.min(top + (view?.height ?? innerHeight), dock ?? innerHeight) }
  }

  function focusHalo(control: HTMLElement) {
    const style = getComputedStyle(control)
    return Math.max(6, (parseFloat(style.outlineWidth) || 0) + (parseFloat(style.outlineOffset) || 0))
  }

  function retainVisibleFocus() {
    const active = document.activeElement
    if (!(active instanceof HTMLElement) || !panel.contains(active) || !active.matches(':focus-visible')) return
    const before = active.getBoundingClientRect()
    const inset = focusHalo(active)
    const viewport = focusBounds()
    if (before.top < viewport.top + inset - 1 || before.bottom > viewport.bottom - inset + 1) return

    // Only keep an already visible keyboard task in reach after its own
    // text reflows. Do not scroll a visitor back to a task they left.
    return () => {
      const control = document.activeElement
      if (!(control instanceof HTMLElement) || !panel.contains(control) ||
          !control.matches(':focus-visible') || !control.getClientRects().length) return
      const area = focusBounds()
      const halo = focusHalo(control) + 1
      const after = control.getBoundingClientRect()
      if (after.height + 2 * halo > area.bottom - area.top) return
      const delta = after.bottom > area.bottom - halo
        ? Math.ceil(after.bottom - area.bottom + halo)
        : after.top < area.top + halo ? Math.floor(after.top - area.top - halo) : 0
      if (delta) scrollBy({ top: delta, behavior:'instant' })
    }
  }

  function show(next: Stage, action: PlaybackKey | '', message?: PlaybackKey) {
    const align = retainVisibleFocus()
    const focused = panel.contains(document.activeElement)
    stage = next
    panel.dataset.state = stage
    const text = message ? copy(message) : ''
    if (status.textContent !== text) status.textContent = text
    if (action && label.textContent !== copy(action)) label.textContent = copy(action)
    button.hidden = stage === 'unsupported'
    reset.hidden = stage !== 'ready' && stage !== 'playing'
    progress.hidden = true
    output.value = ''
    if (focused && button.hidden) status.focus({ preventScroll: true })
    else if (focused && reset.hidden && document.activeElement !== button) button.focus({ preventScroll: true })
    align?.()
  }

  function stopSampling(attempt: Attempt) {
    attempt.stopSampling?.()
    attempt.stopSampling = undefined
  }

  function restore(attempt: Attempt) {
    stopSampling(attempt)
    if (attempt.effect) {
      attempt.effect.onfinish = null
      attempt.effect.cancel()
      attempt.effect = undefined
    }
    delete article.dataset.previewDetail
    delete panel.dataset.detail
    attempt.frame?.remove()
    before.removeAttribute('aria-hidden')
  }

  function release() {
    const old = active
    active = undefined
    if (!old) return
    old.waiting?.disconnect()
    old.waiting = undefined
    old.controller.abort()
    void old.reader?.cancel().catch(() => {})
    restore(old)
    old.frame?.removeAttribute('src')
    old.frame = undefined
    if (old.url) URL.revokeObjectURL(old.url)
    old.url = undefined
  }

  function clear(stopped = false, reason?: 'lowDetail') {
    release()
    delete panel.dataset.detail
    const entry = selected()
    panel.hidden = button.disabled = !entry
    if (!entry) {
      show('idle', '')
      return
    }
    item = entry.os === 'android' ? itemAndroid : itemWindows
    size.textContent = format.format(entry.bytes / 1e6) + ' MB'
    progress.setAttribute('aria-label', copy('loading'))
    if (reason) panel.dataset.detail = 'still'
    show(stopped ? 'stopped' : 'idle', 'load', reason)
  }

  function current(attempt: Attempt) {
    if (attempt.id !== active?.id) return false
    if (!document.hidden && panel.isConnected && selected() === attempt.entry) return true
    clear(true)
    return false
  }

  function unsupported() {
    release()
    show('unsupported', '', 'unsupported')
  }

  function posterReady(entry: Entry) {
    return scene.dataset.ready === entry.os && scene.dataset.picture === entry.os &&
      before.getAttribute('src') === entry.poster
  }

  function prepare(attempt: Attempt) {
    if (!current(attempt)) return
    if (posterReady(attempt.entry)) {
      attempt.waiting?.disconnect()
      attempt.waiting = undefined
      show('ready', 'play', 'ready')
    } else if (scene.dataset.pending === attempt.entry.os) {
      // The platform choice is immediate, but the old scene can remain on
      // screen until its replacement decodes. Never play on that old plane.
      if (attempt.waiting) return
      attempt.waiting = new MutationObserver(() => prepare(attempt))
      attempt.waiting.observe(scene, { attributes: true, attributeFilter: ['data-ready', 'data-pending'] })
    } else {
      clear()
      panel.hidden = true
    }
  }

  async function load(entry: Entry) {
    delete panel.dataset.detail
    if (typeof fetch !== 'function' || typeof ReadableStream !== 'function' ||
        typeof AbortController !== 'function' || typeof URL.createObjectURL !== 'function' ||
        typeof before.decode !== 'function' || (!motion.matches && typeof before.animate !== 'function')) {
      unsupported()
      return
    }
    const attempt: Attempt = { id: ++sequence, controller: new AbortController(), entry }
    active = attempt
    show('requesting', 'cancel', 'loading')
    try {
      const data = await transfer(attempt, () => current(attempt), (known, received) => {
        if (stage !== 'receiving') show('receiving', 'cancel', known ? 'loading' : 'queued')
        if (!known) return
        const align = progress.hidden ? retainVisibleFocus() : undefined
        if (!received) progress.max = entry.bytes
        progress.value = received
        progress.hidden = false
        const percent = Math.floor(100 * received / entry.bytes) + '%'
        if (output.value !== percent) output.value = percent
        align?.()
      })
      if (!data || !current(attempt)) return
      show('decoding', 'cancel', 'preparing')
      if (!registered(data, entry.os)) throw Error('Unexpected preview frame')
      const frame = attempt.frame = new Image()
      frame.className = 'wallpaper reaction'
      frame.dataset.motionOwner = 'A11 A14'
      frame.alt = after.getAttribute('data-alt-' + entry.os) || item
      attempt.url = URL.createObjectURL(new Blob([data], { type: 'image/webp' }))
      frame.src = attempt.url
      await frame.decode()
      if (!current(attempt)) return
      const [width, height] = canvas[entry.os]
      if (frame.naturalWidth !== width || frame.naturalHeight !== height) throw Error('Invalid preview size')
      prepare(attempt)
    } catch (error) {
      if (!current(attempt)) return
      release()
      show('retryable', 'retry', stage === 'decoding' ? 'decodeFailed' :
        error instanceof PreviewTransferError ? error.reason : 'failed')
    }
  }

  function assessWhileAnimating(attempt: Attempt, effect: Animation) {
    let last: number | undefined
    let slow = 0
    attempt.stopSampling = sample(now => {
      if (!current(attempt) || attempt.effect !== effect) return
      if (effect.playState === 'finished' || effect.playState === 'idle') {
        stopSampling(attempt)
        return
      }
      slow = last !== undefined && now - last > 32 ? slow + 1 : 0
      last = now
      if (slow < 3) return
      slow = 0
      // One downgrade per consecutive window. Fast frames do not upgrade
      // the active preview, and the final fallback never fetches another asset.
      if (panel.dataset.detail === 'full') {
        panel.dataset.detail = article.dataset.previewDetail = 'limited'
      } else {
        clear(true, 'lowDetail')
      }
    })
    effect.onfinish = () => {
      if (attempt.effect === effect) {
        effect.onfinish = null
        stopSampling(attempt)
      }
    }
  }

  function play(attempt: Attempt) {
    if (!current(attempt)) return
    const frame = attempt.frame
    if (!frame || !posterReady(attempt.entry)) return clear(true)
    settle(before)
    before.setAttribute('aria-hidden', 'true')
    before.after(frame)
    if (!motion.matches) {
      try {
        // A four-sided aperture opens at the original contact point.
        const at = attempt.entry.os === 'android' ? '22%' : '30.6%'
        const start = at + ' 61%'
        attempt.effect = frame.animate([
          {clipPath:`polygon(${start},${start},${start},${start})`, easing:ease},
          {clipPath:`polygon(${at} -130%,220% 61%,${at} 240%,-150% 61%)`},
        ], { duration: 960, id: 'vixie:response' })
      } catch {
        unsupported()
        return
      }
    }
    panel.dataset.detail = 'full'
    show('playing', 'stop', 'playing')
    if (attempt.effect) assessWhileAnimating(attempt, attempt.effect)
  }

  button.onclick = () => {
    if (document.hidden || panel.hidden || stage === 'unsupported') return
    if (active) {
      if (stage === 'ready') play(active)
      else clear(true)
      return
    }
    const entry = selected()
    if (entry) void load(entry)
    else clear()
  }
  reset.onclick = () => { clear(); button.focus({ preventScroll: true }) }
  motion.addEventListener('change', () => {
    if (motion.matches && active?.effect) {
      restore(active)
      show('ready', 'play', 'ready')
    }
  })
  document.addEventListener('visibilitychange', () => { if (document.hidden && active) clear(true) })
  window.addEventListener('pagehide', () => clear())
  return clear
}

export function playback(settle: (img: HTMLImageElement) => void) {
  const sample = previewClock()
  const resets = Array.from(document.querySelectorAll<HTMLElement>('.moments .playback[data-item]'),
    panel => mount(panel, settle, sample))
  return () => { for (const reset of resets) reset?.() }
}

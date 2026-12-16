import { devices, platforms, type Platform, type ReleaseLabels } from '../components/phase/content'

type State = 'unverified' | 'closed' | 'paused' | 'available'
type Fact = { state: State; valid: boolean }
type Facts = Record<Platform, Fact>
type News = { id?: string; platform: Platform; date: string; utc: number; en: string; vi: string }
type Feed = { platforms: Facts; news: News[] | null }
type Stage = 'initial' | 'ready' | 'failed' | 'retrying'

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

// A missing or malformed fact is unknown, not an instruction to close
// downloads. Keep that distinct from a confirmed "unverified" record on Home.
function fact(value: unknown): Fact {
  switch (value) {
    case 'unverified':
    case 'closed':
    case 'paused':
    case 'available':
      return { state: value, valid: true }
    default:
      return { state: 'unverified', valid: false }
  }
}

function announcement(value: unknown): News | null {
  if (!record(value) || value.verified !== true ||
      (value.platform !== 'android' && value.platform !== 'windows') ||
      typeof value.en !== 'string' || typeof value.vi !== 'string' ||
      typeof value.date !== 'string' || value.date.length !== 10 ||
      !/^\d{4}-\d{2}-\d{2}$/.test(value.date) || value.date.startsWith('0000-')) return null

  const en = value.en.trim(), vi = value.vi.trim()
  const text = /[^\s\p{Default_Ignorable_Code_Point}]/u
  if (!text.test(en) || !text.test(vi)) return null
  const utc = Date.parse(value.date + 'T00:00:00.000Z')
  // Date.parse can normalize February 30; require the exact same UTC day.
  if (!Number.isFinite(utc) || new Date(utc).toISOString().slice(0, 10) !== value.date) return null
  const id = typeof value.id === 'string' ? value.id.trim() || undefined : undefined
  return { id, platform: value.platform, date: value.date, utc, en, vi }
}

function parseNews(values: unknown[]) {
  const seenIds = new Set<string>()
  const seenContents = new Set<string>()
  const entries: News[] = []
  for (const value of values) {
    const item = announcement(value)
    if (!item) continue
    const id = item.id ? item.platform + ':' + item.id : null
    const content = JSON.stringify([item.platform, item.date, item.en, item.vi])
    if (id !== null) {
      if (seenIds.has(id)) continue
      seenIds.add(id)
    }
    if (seenContents.has(content)) continue
    seenContents.add(content)
    entries.push(item)
  }
  // Array sort is stable: preserve curated input order within the same day.
  return entries.sort((a, b) => b.utc - a.utc)
}

function parseFeed(value: unknown): Feed {
  const source = record(value) ? value : {}
  const os = record(source.platforms) ? source.platforms : {}
  return {
    platforms: { android: fact(os.android), windows: fact(os.windows) },
    news: Array.isArray(source.news) ? parseNews(source.news) : null,
  }
}

function setText(target: Element | null, text: string) {
  if (target && target.textContent !== text) target.textContent = text
}

function inView(target: HTMLElement) {
  const rect = target.getBoundingClientRect()
  const viewport = window.visualViewport
  const top = viewport?.offsetTop ?? 0
  const left = viewport?.offsetLeft ?? 0
  const dock = document.querySelector('.action-bar.docked')?.getBoundingClientRect().top ?? Infinity
  const bottom = Math.min(top + (viewport?.height ?? window.innerHeight), dock)
  return rect.width > 0 && rect.height > 0 && rect.bottom > top && rect.top < bottom &&
    rect.right > left && rect.left < left + (viewport?.width ?? window.innerWidth)
}

export async function releases() {
  const root = document.documentElement
  const lang = root.lang === 'vi' ? 'vi' : 'en'
  const news = document.querySelector<HTMLElement>('[data-news]')
  const message = news?.querySelector('[data-news-message]') ?? null
  const list = news?.querySelector<HTMLOListElement>('[data-news-list]')
  const retry = news?.querySelector<HTMLButtonElement>('[data-news-retry]')
  const home = document.getElementById('availability')
  const cost = document.querySelector('#cost-status p')
  const raw = document.body.dataset.releaseCopy
  if ((!news && !home) || !raw) return
  const labels = JSON.parse(raw) as ReleaseLabels
  const formatDate = news && new Intl.DateTimeFormat(lang, { dateStyle: 'long', timeZone: 'UTC' })
  let stage: Stage = 'initial'
  let facts: Facts | undefined
  let entries: News[] = []
  let rendered: { os: Platform; entries: News[] } | undefined
  let active: AbortController | undefined

  function renderFacts(os: Platform) {
    const current = facts
    if (!current) {
      setText(home, labels[os].pending)
      return
    }
    const status = (key: Platform) => labels[key][current[key].state]
    const describe = (key: Platform) => devices[key] + ' · ' + status(key)
    const split = (current.android.state === 'available') !== (current.windows.state === 'available')
    const selected = current[os]

    for (const key of platforms) {
      setText(document.querySelector('[data-status="' + key + '"]'), status(key))
    }
    if (split) setText(home, platforms.map(describe).join(' / '))
    else if (!selected.valid) setText(home, labels[os].unverified)
    else setText(home, selected.state === 'unverified' ? labels[os].pending : describe(os))
    setText(cost, selected.state === 'unverified' ? labels.shortPending : status(os))
  }

  function renderNews(os: Platform, followFocus: boolean | undefined) {
    if (!news || !list || !retry || !formatDate) return
    if (stage === 'retrying') news.setAttribute('aria-busy', 'true')
    else news.removeAttribute('aria-busy')

    if (stage === 'ready' && (rendered?.entries !== entries || rendered.os !== os)) {
      const rows = document.createDocumentFragment()
      for (const item of entries) {
        if (item.platform !== os) continue
        const row = document.createElement('li')
        const meta = document.createElement('p')
        const date = document.createElement('time')
        const device = document.createElement('span')
        const title = document.createElement('p')
        meta.className = 'release-meta'
        date.dateTime = item.date
        date.textContent = formatDate.format(item.utc)
        device.textContent = devices[item.platform]
        title.className = 'release-title'
        title.textContent = item[lang]
        meta.append(date, device)
        row.append(meta, title)
        rows.append(row)
      }
      list.replaceChildren(rows)
      rendered = { os, entries }
    }

    list.hidden = stage !== 'ready' || !list.childElementCount
    setText(message, stage === 'failed' ? labels.newsError
      : stage === 'retrying' ? news.dataset.retrying ?? labels.newsError
      : list.hidden ? labels.news : '')

    const showRetry = stage === 'failed' || stage === 'retrying'
    retry.hidden = !showRetry
    if (followFocus === undefined) return
    const heading = document.getElementById(news.getAttribute('aria-labelledby') ?? '')
    if (!heading) return
    if (!followFocus) heading.setAttribute('data-focus-without-scroll', '')
    try {
      heading.focus({ preventScroll: true })
    } finally {
      if (!followFocus) heading.removeAttribute('data-focus-without-scroll')
    }
    if (followFocus) heading.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' })
  }

  function render() {
    const os = root.dataset.os === 'windows' ? 'windows' : 'android'
    // Snapshot intent before replacing facts or inserting rows. Don't pull
    // back a reader who scrolled away while Retry had focus.
    const followFocus = stage === 'ready' && retry != null && document.activeElement === retry
      ? inView(retry)
      : undefined
    renderFacts(os)
    renderNews(os, followFocus)
  }

  async function refresh() {
    const prior = active
    const request = new AbortController()
    active = request
    prior?.abort()
    if (stage !== 'initial') {
      stage = 'retrying'
      render()
    }
    let value: unknown
    try {
      const response = await fetch('/release-news.json', {
        redirect: 'error',
        cache: 'no-store',
        signal: request.signal,
      })
      if (response.ok) value = await response.json()
    } catch {
      // An unavailable feed cannot retract a previously validated OS fact.
    }
    if (active !== request) return
    active = undefined

    const feed = parseFeed(value)
    if (feed.news) {
      facts = feed.platforms
      entries = feed.news
      stage = 'ready'
    } else {
      const known = (os: Platform) => feed.platforms[os].valid
        ? feed.platforms[os]
        : facts?.[os] ?? feed.platforms[os]
      facts = { android: known('android'), windows: known('windows') }
      stage = 'failed'
    }
    render()
  }

  // phase.ts owns the controls, links and scene; the current platform, not
  // the one at request time, wins every render. Retries share the listeners.
  document.addEventListener('platformchange', render)
  retry?.addEventListener('click', () => { void refresh() })
  render()
  await refresh()
}

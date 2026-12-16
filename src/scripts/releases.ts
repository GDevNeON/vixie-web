import { devices, platforms, type Platform, type ReleaseLabels } from '../components/phase/content'

type State = 'unverified' | 'closed' | 'paused' | 'available'
type Fact = { state: State; valid: boolean }
type News = { verified: true; platform: Platform; date: string; en: string; vi: string }
type Feed = { platforms: Record<Platform, Fact>; news: News[] | null }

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

function announcement(value: unknown): value is News {
  return record(value) && value.verified === true &&
    (value.platform === 'android' || value.platform === 'windows') &&
    typeof value.en === 'string' && typeof value.vi === 'string' &&
    typeof value.date === 'string' && /^\d{4}-\d\d-\d\d$/.test(value.date) &&
    Number.isFinite(Date.parse(value.date))
}

function parseFeed(value: unknown): Feed {
  const source = record(value) ? value : {}
  const os = record(source.platforms) ? source.platforms : {}
  return {
    platforms: { android: fact(os.android), windows: fact(os.windows) },
    news: Array.isArray(source.news)
      ? source.news.filter(announcement).sort((a, b) => b.date.localeCompare(a.date))
      : null,
  }
}

function setText(target: Element | null, text: string) {
  if (target && target.textContent !== text) target.textContent = text
}

export async function releases() {
  const root = document.documentElement
  const lang = root.lang === 'vi' ? 'vi' : 'en'
  const news = document.querySelector('[data-news]')
  const home = document.getElementById('availability')
  const cost = document.querySelector('#cost-status p')
  const raw = document.body.dataset.releaseCopy
  if ((!news && !home) || !raw) return
  const labels = JSON.parse(raw) as ReleaseLabels
  let feed: Feed | undefined

  function render() {
    const os = root.dataset.os === 'windows' ? 'windows' : 'android'
    if (!feed) {
      setText(home, labels[os].pending)
      return
    }

    const facts = feed.platforms
    const status = (key: Platform) => labels[key][facts[key].state]
    const describe = (key: Platform) => devices[key] + ' · ' + status(key)
    const split = (facts.android.state === 'available') !== (facts.windows.state === 'available')
    const selected = facts[os]

    for (const key of platforms) {
      setText(document.querySelector('[data-status="' + key + '"]'), status(key))
    }
    if (split) setText(home, platforms.map(describe).join(' / '))
    else if (!selected.valid) setText(home, labels[os].unverified)
    else setText(home, selected.state === 'unverified' ? labels[os].pending : describe(os))
    setText(cost, selected.state === 'unverified' ? labels.shortPending : status(os))

    if (news) {
      const entries = feed.news?.filter(item => item.platform === os)
      setText(news, entries
        ? entries.map(item => item.date + ' · ' + item[lang]).join('\n') || labels.news
        : labels.newsError)
    }
  }

  // phase.ts owns the controls, links and scene. Read the latest selection
  // on every change and again on completion, never the OS at request time.
  document.addEventListener('platformchange', render)
  render()
  try {
    const response = await fetch('/release-news.json', { redirect: 'error' })
    feed = parseFeed(response.ok ? await response.json() : null)
  } catch {
    feed = parseFeed(null)
  }
  render()
}

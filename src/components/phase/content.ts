import { languages } from '@/i18n/ui'
import { useTranslations } from '@/i18n/utils'
import type { Message } from '@/i18n/phase'

export type Locale = keyof typeof languages
export type Page = 'home'|'docs'|'404'|'download'|'coming-soon'|'explore'|'demo'|'reading'
export type Platform = 'android' | 'windows'
export const devices = {android:'Android',windows:'Windows'} as const
export const platforms = Object.keys(devices) as Platform[]
type SetupEvidence = Record<Platform, readonly boolean[]>
const verifiedSteps: SetupEvidence = {
  android: [false, false, false],
  windows: [false, false, false],
}

// Static Home can switch OS after it loads. A complete sequence for only one
// device is not proof for the other, and extra or missing entries never pass.
export function setupState(evidence: SetupEvidence) {
  let any = false
  let complete = true
  for (const os of platforms) {
    const steps = evidence && Object.hasOwn(evidence, os) ? evidence[os] : null
    if (!Array.isArray(steps)) {
      complete = false
      continue
    }
    if (steps.length !== 3) complete = false
    // Ignore inherited entries, holes and truthy strings. A fourth entry
    // cannot substitute for a missing selection, preview or device check.
    for (let i = 0; i < 3; i++) {
      if (Object.hasOwn(steps, i) && steps[i] === true) any = true
      else complete = false
    }
  }
  return complete ? 'complete' : any ? 'partial' : 'empty'
}
export const setupVerified = setupState(verifiedSteps) === 'complete'
export function setupForBuild(review: boolean) {
  return review ? 'review' : setupState(verifiedSteps)
}

export function copy(lang: Locale) {
  const translate = useTranslations(lang)
  const t = (key:Message extends `phase.${infer S}` ? S : never, os?:Platform) =>
    translate(`phase.${key}`,{
      os: devices[os ?? 'android'],
      item: translate(os === 'windows' ? 'phase.itemWindows' : 'phase.itemAndroid')
    })
  const path = (route='') => '/' + lang + '/' + route
  const other = lang === 'en' ? 'vi' : 'en'
  const link = {
    home:path(),compare:path('#device_comparison'),try:path('demo/'),help:path('docs/'),
    explore:path('explore/'),download:path('download/?platform=android'),guides:path('docs/#guides'),
    trouble:path('docs/#troubleshooting'),updates:path('explore/#releases'),
    creator:path('coming-soon/?topic=creators'),privacy:path('coming-soon/?topic=privacy'),
    terms:path('coming-soon/?topic=terms'),setup:path('#wallpaper_setup'),response:path('#companion_response')
  }
  const nav = ['compare','try','help','explore'] as const
  return {t,link,nav,other,otherName:languages[other]}
}

/** Serialize only the consented media panel's localized text and templates. */
export function playbackLabels(lang: Locale) {
  const t = useTranslations(lang)
  const keys = ['itemAndroid', 'itemWindows', 'load', 'loading', 'queued', 'cancel',
    'preparing', 'ready', 'playing', 'lowDetail', 'play', 'stop', 'reset', 'retryItem', 'failed', 'previewUnavailable', 'previewInvalid', 'previewIncomplete', 'decodeFailed', 'unsupported'] as const
  return Object.fromEntries(keys.map(key => [key === 'retryItem' ? 'retry' : key, t(`phase.${key}`, { item: '{item}' })]))
}

/** Only these labels need to cross into the browser. Do not ship the
 *  full locale tables or private setup instructions to update a status. */
export function releaseLabels(lang: Locale) {
  const {t} = copy(lang)
  const labels = (os: Platform) => ({
    pending: t('pending',os),
    unverified: t('unverified',os),
    closed: t('closed',os),
    paused: t('paused',os),
    available: t('available',os),
  })
  return {
    android: labels('android'), windows: labels('windows'),
    shortPending: t('shortPending'), news: t('news'), newsError: t('newsError'),
  }
}
export type ReleaseLabels = ReturnType<typeof releaseLabels>

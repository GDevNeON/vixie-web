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
  const complete = platforms.every(os =>
    evidence[os].length === 3 && [0, 1, 2].every(i => evidence[os][i] === true))
  if (complete) return 'complete'
  return platforms.some(os => evidence[os].includes(true)) ? 'partial' : 'empty'
}
export const setupVerified = setupState(verifiedSteps) === 'complete'
export function setupForBuild(review: boolean) {
  return review ? 'review' : setupState(verifiedSteps)
}

export function copy(lang: Locale) {
  const translate = useTranslations(lang)
  const t = (key:Message extends `phase.${infer S}` ? S : never, os?:Platform) =>
    translate(`phase.${key}`,{os: devices[os ?? 'android']})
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

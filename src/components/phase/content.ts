import { languages } from '@/i18n/ui'
import { useTranslations } from '@/i18n/utils'
import type { Message } from '@/i18n/phase'

export type Locale = keyof typeof languages
export type Page = 'home'|'docs'|'404'|'download'|'coming-soon'|'explore'|'demo'|'reading'
export type Platform = 'android' | 'windows'
export const devices = {android:'Android',windows:'Windows'} as const
export const platforms = Object.keys(devices) as Platform[]
export const setupVerified = false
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

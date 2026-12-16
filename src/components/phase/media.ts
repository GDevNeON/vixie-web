import { getImage } from 'astro:assets'
import { review, sources } from 'virtual:vixie-media'
import type { Platform } from './content'

export type SceneKind =
  | 'wallpaper_dozing' | 'wallpaper_contact' | 'wallpaper_applied'
  | 'contact_before' | 'contact_after' | 'quiet_workspace'

interface Original {
  width: number
  height: number
  bytes: number
  lightWidth: number
  focal: readonly [number, number]
  altKey: 'dozing' | 'beforeAlt' | 'androidEyes' | 'windowsEyes' | 'quietAlt' | 'applied'
}

// Source: src/assets/phase-01/{os}_{kind}.webp from 8894129. No independent
// publication clearance. astro.config.mjs owns the pre-import allowlist; remove a
// source's hash there to withhold it before Vite can emit the raw asset.
// Intrinsic width/height define the original aspect. Focal coordinates are
// percentages of the uncropped frame: contact point for matched poses, face otherwise.
const originals: Record<Platform, Record<SceneKind, Original>> = {
  android: {
    wallpaper_dozing:  { width: 1024, height: 1536, bytes: 402732,  lightWidth: 960, focal: [66, 40], altKey: 'dozing' },
    contact_before:    { width: 1260, height: 900,  bytes: 1144144, lightWidth: 840, focal: [22, 61], altKey: 'beforeAlt' },
    contact_after:     { width: 1260, height: 900,  bytes: 1145760, lightWidth: 840, focal: [22, 61], altKey: 'androidEyes' },
    quiet_workspace:   { width: 1260, height: 900,  bytes: 264150,  lightWidth: 840, focal: [75, 48], altKey: 'quietAlt' },
    wallpaper_contact: { width: 1024, height: 1536, bytes: 378434,  lightWidth: 768, focal: [26, 60], altKey: 'androidEyes' },
    wallpaper_applied: { width: 1024, height: 1536, bytes: 394504,  lightWidth: 768, focal: [66, 40], altKey: 'applied' },
  },
  windows: {
    wallpaper_dozing:  { width: 1536, height: 1024, bytes: 336872,  lightWidth: 1296, focal: [76, 36], altKey: 'dozing' },
    contact_before:    { width: 1428, height: 1020, bytes: 1412234, lightWidth: 840,  focal: [30.6, 60.5], altKey: 'beforeAlt' },
    contact_after:     { width: 1428, height: 1020, bytes: 1414116, lightWidth: 840,  focal: [30.6, 60.5], altKey: 'windowsEyes' },
    quiet_workspace:   { width: 1428, height: 1020, bytes: 309338,  lightWidth: 840,  focal: [75, 48], altKey: 'quietAlt' },
    wallpaper_contact: { width: 1536, height: 1024, bytes: 305334,  lightWidth: 960,  focal: [35.2, 60], altKey: 'windowsEyes' },
    wallpaper_applied: { width: 1536, height: 864,  bytes: 281962,  lightWidth: 960,  focal: [76, 36], altKey: 'applied' },
  },
}

export async function media(os: Platform, kind: SceneKind) {
  const item = { os, kind, ...originals[os][kind] }
  const entry = review ? sources[os + '_' + kind] : undefined
  if (!entry?.source?.src || entry.bytes !== item.bytes ||
      entry.source.width !== item.width || entry.source.height !== item.height) {
    return { ...item, rights: 'withheld' as const, light: '', full: undefined }
  }

  const light = await getImage({ src: entry.source, width: item.lightWidth, format: 'webp', quality: 86 })
  return { ...item, rights: 'review-only' as const, light: light.src, full: kind === 'contact_after' ? entry.source.src : undefined }
}

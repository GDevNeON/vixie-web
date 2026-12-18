// REVIEW client only via the existing compile-time media boundary.
const lightDerivative = /^\/_astro\/(android|windows)_(wallpaper_contact|contact_before|contact_after)\.[\w-]{8}_[\w-]+\.webp$/

export function approvedCinemaSource(source:URL, origin:string, os:'android'|'windows', use:'opening'|'response'|'response-before') {
  if (source.origin !== origin || source.username || source.password || source.search || source.hash) return false
  const name = lightDerivative.exec(source.pathname)
  return !!name && name[1] === os && name[2] === (use === 'opening' ? 'wallpaper_contact' : use === 'response-before' ? 'contact_before' : 'contact_after')
}

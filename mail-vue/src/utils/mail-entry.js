export function mailEntry(origin, path, language) {
  const target = new URL(path, origin)
  if (path === '/login') {
    target.hostname = target.hostname === 'temp.okkmail.cc'
      ? 'panel.okkmail.cc'
      : target.hostname.replace(/^temp\./, 'box.')
  } else if (path === '/find' && target.hostname === 'panel.okkmail.cc') {
    target.hostname = 'temp.okkmail.cc'
  }
  if (language) target.searchParams.set('lang', language)
  return target.href
}

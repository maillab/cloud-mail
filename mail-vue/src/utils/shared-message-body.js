import DOMPurify from 'dompurify'

// Message bodies in the shared inbox come from outside the company, so they are
// untrusted. Everything is sanitised here before it can reach the DOM. Beyond
// DOMPurify's defaults this also drops constructs that cannot be allowed to
// restyle or overlay the application: <style>, inline style attributes, forms,
// and SVG/MathML (frequent mutation-XSS vehicles).
const SHARED_BODY_CONFIG = {
  FORBID_TAGS: ['style', 'form', 'input', 'button', 'textarea', 'select', 'iframe', 'frame', 'object', 'embed', 'svg', 'math', 'base', 'link', 'meta'],
  FORBID_ATTR: ['style', 'srcdoc', 'formaction'],
  ALLOW_DATA_ATTR: false,
}

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, ch => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
))

export function sharedMessageHtml(msg) {
  const html = msg?.content || msg?.html || ''
  if (html) return DOMPurify.sanitize(html, SHARED_BODY_CONFIG)
  const text = escapeHtml(msg?.text || '')
  return `<p>${text.replace(/\n/g, '<br>')}</p>`
}

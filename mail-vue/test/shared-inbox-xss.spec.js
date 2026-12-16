import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { sharedMessageHtml } from '@/utils/shared-message-body.js'

const attackerMail = [
  '<p>Hello</p><script>window.__pwned = 1</script>',
  '<img src=x onerror="window.__pwned=1">',
  '<a href="javascript:window.__pwned=1">click</a>',
  '<svg onload="window.__pwned=1"><circle/></svg>',
  '<iframe srcdoc="<script>parent.__pwned=1</script>"></iframe>',
  '<form action="https://evil.example"><input name=password></form>',
  '<div style="position:fixed;inset:0;background:#fff">phish</div>',
  '<style>body{display:none}</style>',
  '<object data="data:text/html,<script>1</script>"></object>',
].join('')

describe('shared inbox message rendering', () => {
  it('removes every script-capable construct from attacker-controlled HTML', () => {
    const out = sharedMessageHtml({ content: attackerMail })
    const doc = new DOMParser().parseFromString(out, 'text/html')
    expect(doc.querySelector('script, iframe, object, embed, form, style')).toBeNull()
    for (const el of doc.querySelectorAll('*')) {
      for (const attr of el.attributes) {
        expect(attr.name.toLowerCase().startsWith('on')).toBe(false)
        if (['href', 'src', 'xlink:href'].includes(attr.name)) {
          expect(attr.value.trim().toLowerCase().startsWith('javascript:')).toBe(false)
        }
      }
    }
    expect(doc.body.textContent).toContain('Hello')
    expect(window.__pwned).toBeUndefined()
  })

  it('does not let inline styles take over the page', () => {
    const out = sharedMessageHtml({ content: '<div style="position:fixed;inset:0">x</div>' })
    expect(out).not.toMatch(/position\s*:\s*fixed/i)
  })

  it('escapes plain-text bodies instead of interpreting them', () => {
    const out = sharedMessageHtml({ text: '<img src=x onerror=alert(1)> & done' })
    expect(out).not.toContain('<img')
    expect(out).toContain('&lt;img')
    expect(out).toContain('&amp; done')
  })

  it('keeps ordinary formatting', () => {
    const out = sharedMessageHtml({ content: '<p>Hi <b>there</b></p><a href="https://example.com">link</a>' })
    expect(out).toContain('<b>there</b>')
    expect(out).toContain('https://example.com')
  })
})

describe('shared inbox view', () => {
  it('never binds raw message content with v-html', () => {
    const file = resolve(process.cwd(), 'src/views/mail/shared-inbox.vue')
    const source = readFileSync(file, 'utf8')
    const bindings = [...source.matchAll(/v-html="([^"]*)"/g)].map(m => m[1])
    // Any remaining v-html must go through the sanitising helper.
    for (const expr of bindings) expect(expr).toContain('sharedMessageHtml')
    expect(source).not.toMatch(/v-html="renderBody\(/)
  })
})

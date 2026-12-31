import DOMPurify from 'dompurify'

DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName !== 'A' || node.getAttribute('target')?.toLowerCase() !== '_blank') return
    const rel = new Set((node.getAttribute('rel') || '').split(/\s+/).filter(Boolean))
    rel.add('noopener')
    rel.add('noreferrer')
    node.setAttribute('rel', [...rel].join(' '))
})

export function sanitizeEmailHtml(html: string, options: { returnDom: true }): HTMLElement
export function sanitizeEmailHtml(html: string, options?: { returnDom?: false }): string
export function sanitizeEmailHtml(html: string, { returnDom = false } = {}): string | HTMLElement {
    return DOMPurify.sanitize(html || '', {
        RETURN_DOM: returnDom,
        WHOLE_DOCUMENT: true,
        ADD_ATTR: ['target'],
    })
}

export function escapeEmailText(value?: string | null) {
    const span = document.createElement('span')
    span.textContent = value ?? ''
    return span.innerHTML
}

const IMAGE_URL_ATTRIBUTES = ['src', 'poster', 'background', 'data-src', 'data-original', 'data-lazy-src']
const IMAGE_TAGS = 'img,source,video,audio,track,input'

function emailProxyUrl(value: string, emailId: number) {
    const original = String(value || '').trim()
    if (!original || /^(data:|blob:|cid:|#|\/)/i.test(original)) return value
    try {
        const url = new URL(original.startsWith('//') ? `https:${original}` : original)
        if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return value
        const sourceUrl = original.startsWith('//') ? `https:${original}` : original
        return '/proxy?' + new URLSearchParams({ url: sourceUrl, emailId: String(emailId) })
    } catch {
        return value
    }
}

// 与后端预览保持一致，内联样式优先于 HTML 尺寸属性。
function imageDimension(image: HTMLImageElement, name: 'width' | 'height') {
    const value = (image.style.getPropertyValue(name) || image.getAttribute(name) || '')
        .replace(/\s*!important$/i, '')
        .trim()
    if (/^(?:0+(?:\.0+)?|\.0+)(?:px|%)?$/i.test(value)) {
        return 0
    }
    if (/^0*1(?:\.0+)?(?:px)?$/i.test(value)) {
        return 1
    }
}

function isExternalImageUrl(value: string | null) {
    const url = String(value || '').trim()
    if (/^https?:\/\//i.test(url) || url.startsWith('//')) return true
    try {
        const resolved = new URL(url, window.location.origin)
        return resolved.pathname === '/proxy' && resolved.searchParams.has('url')
    } catch {
        return false
    }
}

function hasExternalImageSource(element: Element) {
    if (IMAGE_URL_ATTRIBUTES.some(attribute => isExternalImageUrl(element.getAttribute(attribute)))) {
        return true
    }
    return String(element.getAttribute('srcset') || '').split(',').some(candidate => {
        const url = candidate.trim().split(/\s+/, 1)[0]
        return isExternalImageUrl(url)
    })
}

function rewriteEmailImageSrcset(value: string | null, emailId: number) {
    return String(value || '').split(',').map(candidate => {
        const parts = candidate.trim().split(/\s+/)
        if (parts[0]) parts[0] = emailProxyUrl(parts[0], emailId)
        return parts.join(' ')
    }).join(', ')
}

function rewriteEmailImageCss(css: string | null, emailId: number) {
    return String(css || '').replace(/url\(\s*(['"]?)(.*?)\1\s*\)/gi, (match, quote, value) => {
        const rewritten = emailProxyUrl(value, emailId)
        return rewritten === value ? match : `url(${quote}${rewritten}${quote})`
    })
}

export function proxyEmailImages(html: string, emailId: number) {
    if (!html || !emailId) return html
    const document = new DOMParser().parseFromString(String(html), 'text/html')
    document.querySelectorAll('img').forEach(image => {
        const width = imageDimension(image, 'width')
        const height = imageDimension(image, 'height')
        if (width !== 0 && height !== 0 && !(width === 1 && height === 1)) {
            return
        }

        const picture = image.parentElement?.localName === 'picture' ? image.parentElement : null
        const hasExternalSource = hasExternalImageSource(image)
            || (picture && Array.from(picture.querySelectorAll('source')).some(hasExternalImageSource))
        if (hasExternalSource) {
            (picture || image).remove()
        }
    })

    document.querySelectorAll(IMAGE_TAGS).forEach(element => {
        for (const attribute of IMAGE_URL_ATTRIBUTES) {
            if (element.hasAttribute(attribute)) {
                element.setAttribute(attribute, emailProxyUrl(element.getAttribute(attribute) ?? '', emailId))
            }
        }
        if (element.hasAttribute('srcset')) {
            element.setAttribute('srcset', rewriteEmailImageSrcset(element.getAttribute('srcset'), emailId))
        }
    })
    document.querySelectorAll('[background]').forEach(element => {
        element.setAttribute('background', emailProxyUrl(element.getAttribute('background') ?? '', emailId))
    })
    document.querySelectorAll('[style]').forEach(element => {
        element.setAttribute('style', rewriteEmailImageCss(element.getAttribute('style'), emailId))
    })
    document.querySelectorAll('style').forEach(element => {
        element.textContent = rewriteEmailImageCss(element.textContent, emailId)
    })
    return document.documentElement.outerHTML
}

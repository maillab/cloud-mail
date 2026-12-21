export const languages = {
    'zh-CN': '简体中文', 'zh-TW': '繁體中文', en: 'English', ja: '日本語', ko: '한국어',
    ru: 'Русский', fr: 'Français', de: 'Deutsch', es: 'Español'
}

export function translationText(data, mode) {
    return data.lines.map((text, i) => {
        const original = data.input.lines[i]
        return mode === 'both' && original !== text ? original + '\n' + text : text
    }).join('\n')
}

// Run after sanitization. Only replace text nodes in the current document.
// Never interpret model output as markup or replace any URL or attribute.
export function applyTranslation(root, data, mode) {
    const walker = root.ownerDocument.createTreeWalker(root, 4)
    const nodes = []
    let node
    while ((node = walker.nextNode())) {
        if (node.data.trim() && !node.parentElement?.closest(
            'head,script,style,noscript,template,iframe,object,embed,svg,math,code,pre[translate="no"],[hidden],[translate="no"]'
        )) nodes.push(node)
    }
    if (nodes.length !== data.lines.length || nodes.some((n, i) => n.data.trim() !== data.input.lines[i])) {
        const fallback = root.ownerDocument.createElement('div')
        fallback.style.whiteSpace = 'pre-wrap'
        fallback.textContent = translationText(data, mode)
        root.replaceChildren(fallback)
        return
    }
    nodes.forEach((n, i) => {
        const text = data.lines[i]
        if (text === data.input.lines[i]) return
        if (mode === 'both') {
            const line = root.ownerDocument.createElement('span')
            line.style.cssText = 'display:block;font-weight:600;margin:3px 0 6px'
            line.textContent = text
            n.after(line)
        } else {
            n.data = n.data.replace(n.data.trim(), () => text)
        }
    })
}

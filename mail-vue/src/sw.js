self.addEventListener('install', () => {
    // Injection point for vite-plugin-pwa. This project intentionally precaches nothing.
    const precacheEntries = self.__WB_MANIFEST
    self.__CLOUD_MAIL_PRECACHE_COUNT__ = Array.isArray(precacheEntries) ? precacheEntries.length : 0
    self.skipWaiting()
})

self.addEventListener('activate', event => {
    event.waitUntil(self.clients.claim())
})

self.addEventListener('push', event => {
    let payload = {}
    if (event.data) {
        try {
            payload = event.data.json()
        } catch {
            payload = { body: event.data.text() }
        }
    }
    if (!payload || typeof payload !== 'object') {
        payload = {}
    }

    const icon = new URL('mail-pwa.png', self.registration.scope).href
    const title = typeof payload.title === 'string' && payload.title ? payload.title : 'Cloud Mail'
    const options = {
        body: typeof payload.body === 'string' ? payload.body : '',
        icon,
        badge: icon,
        data: {
            url: typeof payload.url === 'string' ? payload.url : '/inbox'
        }
    }
    if (typeof payload.tag === 'string' && payload.tag) {
        options.tag = payload.tag
    }
    event.waitUntil(self.registration.showNotification(title, options))
})

self.addEventListener('notificationclick', event => {
    event.notification.close()
    let target
    try {
        const raw = event.notification.data?.url
        target = new URL(typeof raw === 'string' ? raw : '/inbox', self.location.origin)
        if (target.origin !== self.location.origin) {
            target = new URL('/inbox', self.location.origin)
        }
    } catch {
        target = new URL('/inbox', self.location.origin)
    }

    event.waitUntil((async () => {
        const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
        for (const client of windows) {
            if (new URL(client.url).origin !== self.location.origin) continue
            try {
                const focused = await client.focus()
                focused.postMessage({ type: 'webpush:navigate', url: target.href })
                return
            } catch {
                // Try the next window, then open a new one below.
            }
        }
        await self.clients.openWindow(target.href)
    })())
})

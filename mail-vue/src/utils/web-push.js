import {
    getPushConfig,
    getPushStatus,
    subscribePush,
    unsubscribePush
} from '@/request/push.js';

function isAppleMobile() {
    return /iPad|iPhone|iPod/.test(navigator.userAgent)
        || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}

export function getWebPushSupport() {
    if (typeof window === 'undefined') {
        return { supported: false, reason: 'unsupported' }
    }
    if (!window.isSecureContext) {
        return { supported: false, reason: 'insecure' }
    }
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
        return { supported: false, reason: 'unsupported' }
    }
    if (isAppleMobile()) {
        const standalone = window.matchMedia?.('(display-mode: standalone)')?.matches
            || window.navigator.standalone === true
        if (!standalone) {
            return { supported: false, reason: 'iosInstall' }
        }
    }
    return { supported: true, reason: '' }
}

export function urlBase64ToUint8Array(value) {
    const padding = '='.repeat((4 - value.length % 4) % 4)
    const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/')
    const raw = atob(base64)
    const output = new Uint8Array(raw.length)
    for (let i = 0; i < raw.length; i += 1) {
        output[i] = raw.charCodeAt(i)
    }
    return output
}

function sameKey(buffer, bytes) {
    if (!buffer) return false
    const current = new Uint8Array(buffer)
    if (current.length !== bytes.length) return false
    return current.every((value, index) => value === bytes[index])
}

function subscriptionPayload(subscription) {
    const json = subscription.toJSON()
    return {
        endpoint: subscription.endpoint,
        expirationTime: subscription.expirationTime ?? null,
        keys: {
            p256dh: json.keys?.p256dh,
            auth: json.keys?.auth
        }
    }
}

async function getRegistrationIfAny() {
    if (!('serviceWorker' in navigator)) return null
    try {
        return await navigator.serviceWorker.getRegistration() || null
    } catch {
        return null
    }
}

async function ensureServiceWorker() {
    let registration = await navigator.serviceWorker.getRegistration()
    if (!registration) {
        let base = import.meta.env.BASE_URL || '/'
        if (/^https?:\/\//i.test(base)) {
            const parsed = new URL(base)
            base = parsed.origin === window.location.origin ? parsed.pathname : '/'
        }
        const swUrl = new URL(`${base.replace(/\/?$/, '/')}sw.js`, window.location.origin).href
        registration = await navigator.serviceWorker.register(swUrl)
    }
    return navigator.serviceWorker.ready
}

export async function getCurrentPushSubscription() {
    const registration = await getRegistrationIfAny()
    if (!registration?.pushManager) return null
    try {
        return await registration.pushManager.getSubscription()
    } catch {
        return null
    }
}

export async function getWebPushState() {
    const support = getWebPushSupport()
    if (!support.supported) {
        return {
            supported: false,
            reason: support.reason,
            enabled: false,
            configured: false,
            permission: support.reason === 'unsupported' || support.reason === 'insecure'
                ? 'unsupported'
                : (typeof Notification === 'undefined' ? 'unsupported' : Notification.permission)
        }
    }

    const config = await getPushConfig()
    const permission = Notification.permission
    const subscription = await getCurrentPushSubscription()
    let subscribed = false
    if (subscription && config?.enabled) {
        try {
            const status = await getPushStatus(subscription.endpoint)
            subscribed = !!status?.subscribed && !!status?.enabled
        } catch {
            subscribed = false
        }
    }

    return {
        supported: true,
        reason: '',
        enabled: !!(config?.enabled && permission === 'granted' && subscription && subscribed),
        configured: !!config?.enabled,
        permission,
        hasSubscription: !!subscription
    }
}

export async function enableWebPush() {
    const support = getWebPushSupport()
    if (!support.supported) {
        throw Object.assign(new Error('webPushUnsupported'), { reason: support.reason })
    }
    if (Notification.permission === 'denied') {
        throw Object.assign(new Error('webPushPermissionDenied'), { reason: 'denied' })
    }

    // Keep requestPermission inside the click gesture so browsers show the prompt.
    const permissionPromise = Notification.permission === 'default'
        ? Notification.requestPermission()
        : Promise.resolve(Notification.permission)
    const [permission, config] = await Promise.all([permissionPromise, getPushConfig()])
    if (permission !== 'granted') {
        throw Object.assign(new Error('webPushPermissionDenied'), { reason: 'denied' })
    }
    if (!config?.enabled || !config?.publicKey) {
        throw Object.assign(new Error('webPushDisabled'), { reason: 'disabled' })
    }

    const registration = await ensureServiceWorker()
    let subscription = await registration.pushManager.getSubscription()
    const applicationServerKey = urlBase64ToUint8Array(config.publicKey)
    let created = false

    if (subscription && !sameKey(subscription.options?.applicationServerKey, applicationServerKey)) {
        try {
            await unsubscribePush(subscription.endpoint)
        } catch {
            // The server also removes the old binding when its push endpoint returns 404/410.
        }
        await subscription.unsubscribe().catch(() => {})
        subscription = null
    }

    if (!subscription) {
        subscription = await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey
        })
        created = true
    }

    try {
        await subscribePush({
            subscription: subscriptionPayload(subscription),
            origin: window.location.origin
        })
    } catch (error) {
        if (created) {
            await subscription.unsubscribe().catch(() => {})
        }
        throw error
    }
    return subscription
}

export async function disableWebPush() {
    const subscription = await getCurrentPushSubscription()
    if (!subscription) return
    let requestError = null
    try {
        await unsubscribePush(subscription.endpoint)
    } catch (error) {
        requestError = error
    }
    // Always stop local delivery; the server drops stale endpoints on the next push.
    await subscription.unsubscribe().catch(() => {})
    if (requestError) throw requestError
}

export async function clearWebPushOnLogout() {
    try {
        await disableWebPush()
    } catch {
        // Logout must not be blocked by a push cleanup failure.
    }
}

export function initWebPushNavigation(router) {
    if (!('serviceWorker' in navigator)) return
    navigator.serviceWorker.addEventListener('message', event => {
        if (event.data?.type !== 'webpush:navigate' || typeof event.data.url !== 'string') return
        try {
            const target = new URL(event.data.url, window.location.origin)
            if (target.origin !== window.location.origin) return
            router.push({ path: target.pathname, query: Object.fromEntries(target.searchParams), hash: target.hash })
        } catch {
            // Ignore malformed navigation payloads from the service worker.
        }
    })
}

export const BARK_DEFAULT_SERVER_URL = 'https://api.day.app';
export const BARK_GROUP = 'Cloud Mail';
export const BARK_MAX_DEVICE_KEYS = 20;
export const BARK_MAX_PUSH_URLS = 20;

const BARK_KEY_PATTERN = /^[\x21-\x7E]{1,256}$/;

function truncateText(value, maxLength) {
	const chars = Array.from(String(value ?? '').replace(/\s+/g, ' ').trim());
	return chars.slice(0, maxLength).join('');
}

export function normalizeBarkServerUrl(input) {
	const raw = String(input ?? '').trim() || BARK_DEFAULT_SERVER_URL;
	let url;

	try {
		url = new URL(raw);
	} catch {
		throw new Error('barkInvalidUrl');
	}

	if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
		throw new Error('barkInvalidUrl');
	}

	let path = url.pathname.replace(/\/+$/, '');
	if (path.endsWith('/push')) {
		path = path.slice(0, -5).replace(/\/+$/, '');
	}

	if (path.length > 256) {
		throw new Error('barkInvalidUrl');
	}

	url.pathname = path || '/';
	return url.toString().replace(/\/$/, '');
}

export function parseBarkDeviceKeys(input) {
	const raw = Array.isArray(input) ? input.join('\n') : String(input ?? '');
	const keys = [...new Set(
		raw.split(/[\n\r,，;；]+/).map(key => key.trim()).filter(Boolean)
	)];

	if (keys.length === 0) {
		throw new Error('barkKeysRequired');
	}
	if (keys.length > BARK_MAX_DEVICE_KEYS || keys.some(key => !BARK_KEY_PATTERN.test(key))) {
		throw new Error('barkKeysInvalid');
	}

	return keys;
}

export function normalizeBarkPushUrl(input) {
	const raw = String(input ?? '').trim();
	let url;

	try {
		url = new URL(raw);
	} catch {
		throw new Error('barkInvalidPushUrl');
	}

	if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
		throw new Error('barkInvalidPushUrl');
	}

	const path = url.pathname.replace(/\/+$/, '');
	if (!path || path === '/' || path.endsWith('/push') || path.length > 512) {
		throw new Error('barkInvalidPushUrl');
	}

	url.pathname = path;
	const normalized = url.toString().replace(/\/$/, '');
	if (normalized.length > 2048) {
		throw new Error('barkInvalidPushUrl');
	}
	return normalized;
}

export function parseBarkPushUrls(input) {
	const raw = Array.isArray(input) ? input.join('\n') : String(input ?? '');
	const urls = [...new Set(
		raw.split(/[\n\r,，;；]+/).map(item => item.trim()).filter(Boolean).map(normalizeBarkPushUrl)
	)];

	if (urls.length === 0) {
		throw new Error('barkPushUrlsRequired');
	}
	if (urls.length > BARK_MAX_PUSH_URLS) {
		throw new Error('barkPushUrlsInvalid');
	}
	return urls;
}

export function buildBarkPushUrlsFromLegacy(serverUrl, deviceKeysInput) {
	const server = normalizeBarkServerUrl(serverUrl);
	const keys = parseBarkDeviceKeys(deviceKeysInput);
	return keys.map(key => normalizeBarkPushUrl(`${server}/${encodeURIComponent(key)}`));
}

export function resolveBarkPushUrls(settings) {
	if (settings?.barkPushUrls) {
		return parseBarkPushUrls(settings.barkPushUrls);
	}
	if (settings?.barkDeviceKeys) {
		return buildBarkPushUrlsFromLegacy(settings.barkServerUrl, settings.barkDeviceKeys);
	}
	return [];
}

export function buildBarkEmailMessage(emailRow) {
	const subject = truncateText(emailRow?.subject, 160) || '(No subject)';
	const toEmail = truncateText(emailRow?.toEmail, 180) || '-';
	const fromAddress = truncateText(emailRow?.sendEmail || emailRow?.senderEmail, 180) || '-';
	const fromName = truncateText(emailRow?.name, 100);
	const from = fromName && fromName.toLowerCase() !== fromAddress.toLowerCase()
		? `${fromName} <${fromAddress}>`
		: fromAddress;

	return {
		title: subject,
		body: `To: ${toEmail}\nFrom: ${from}`
	};
}

export function buildBarkTestMessage() {
	return {
		title: 'Cloud Mail',
		body: 'Bark 测试通知 / Test notification'
	};
}

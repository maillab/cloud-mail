export const BARK_GROUP = 'Cloud Mail';
export const BARK_MAX_PUSH_URLS = 20;

function truncateText(value, maxLength) {
	const chars = Array.from(String(value ?? '').replace(/\s+/g, ' ').trim());
	return chars.slice(0, maxLength).join('');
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

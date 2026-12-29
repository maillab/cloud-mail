import settingService from './setting-service';
import { settingConst } from '../const/entity-const';
import BizError from '../error/biz-error';
import { t } from '../i18n/i18n';
import domainUtils from '../utils/domain-uitls';
import {
	BARK_GROUP,
	buildBarkEmailMessage,
	buildBarkTestMessage,
	normalizeBarkServerUrl,
	parseBarkDeviceKeys
} from '../utils/bark-utils';

const BARK_TIMEOUT_MS = 8000;

function classifyBarkFailure(error) {
	if (error?.type === 'http' || error?.barkStatus) {
		return { type: 'http', status: error.status ?? error.barkStatus };
	}
	if (error?.type === 'timeout' || error?.name === 'TimeoutError' || error?.name === 'AbortError') {
		return { type: 'timeout' };
	}
	return { type: 'network' };
}

function summarizeFailures(failures) {
	return failures.map(item => item.type === 'http' ? `http_${item.status}` : item.type).join(', ');
}

function getTestFailureMessage(failures) {
	const first = failures[0] || { type: 'network' };
	if (first.type === 'http') {
		if (first.status === 400 || first.status === 401) return { key: 'barkTestFailedRejected' };
		if (first.status === 403) return { key: 'barkTestFailedForbidden' };
		if (first.status === 404) return { key: 'barkTestFailedNotFound' };
		if (first.status === 429) return { key: 'barkTestFailedRateLimited' };
		if (first.status >= 500) return { key: 'barkTestFailedServer' };
		return { key: 'barkTestFailedHttp', values: { status: first.status } };
	}
	if (first.type === 'timeout') return { key: 'barkTestFailedTimeout' };
	return { key: 'barkTestFailedNetwork' };
}

export async function sendBarkNotifications({
	serverUrl,
	deviceKeys,
	title,
	body,
	url,
	fetchImpl = fetch,
	timeoutMs = BARK_TIMEOUT_MS
}) {
	const endpoint = `${serverUrl}/push`;
	const results = await Promise.allSettled(deviceKeys.map(async deviceKey => {
		const payload = {
			device_key: deviceKey,
			title,
			body,
			group: BARK_GROUP
		};
		if (url) {
			payload.url = url;
		}

		let response;
		try {
			response = await fetchImpl(endpoint, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json; charset=utf-8' },
				body: JSON.stringify(payload),
				signal: AbortSignal.timeout(timeoutMs)
			});
		} catch (error) {
			throw Object.assign(new Error('Bark request failed'), classifyBarkFailure(error));
		}

		let data = null;
		try {
			const text = await response.text();
			data = text ? JSON.parse(text) : null;
		} catch {
			data = null;
		}
		const barkCode = typeof data?.code === 'number' ? data.code : null;
		if (!response.ok || (barkCode !== null && barkCode !== 200)) {
			throw Object.assign(new Error('Bark request failed'), {
				type: 'http',
				status: barkCode !== null && barkCode !== 200 ? barkCode : response.status
			});
		}
	}));

	let success = 0;
	let failure = 0;
	const failures = [];
	for (const result of results) {
		if (result.status === 'fulfilled') {
			success += 1;
		} else {
			failure += 1;
			failures.push(classifyBarkFailure(result.reason));
		}
	}

	return { success, failure, failures };
}

function buildBarkClickUrl(settings, emailId) {
	const baseUrl = domainUtils.toOssDomain(settings.customDomain);
	if (!baseUrl) {
		return '';
	}
	return emailId
		? `${baseUrl}/inbox/messages?emailId=${encodeURIComponent(emailId)}`
		: `${baseUrl}/inbox`;
}

function readBarkConfig(settings) {
	if (!settings?.barkDeviceKeys) {
		throw new Error('barkKeysRequired');
	}
	return {
		serverUrl: normalizeBarkServerUrl(settings.barkServerUrl),
		deviceKeys: parseBarkDeviceKeys(settings.barkDeviceKeys)
	};
}

const barkService = {
	async sendEmailToBark(c, emailRow) {
		try {
			const settings = await settingService.query(c);
			if (settings.barkStatus !== settingConst.barkStatus.OPEN) {
				return;
			}

			const { serverUrl, deviceKeys } = readBarkConfig(settings);
			const message = buildBarkEmailMessage(emailRow);
			const result = await sendBarkNotifications({
				serverUrl,
				deviceKeys,
				...message,
				url: buildBarkClickUrl(settings, emailRow.emailId)
			});

			if (result.failure > 0) {
				console.error(`Bark 推送失败: ${result.failure}/${deviceKeys.length} (${summarizeFailures(result.failures)})`);
			}
		} catch (error) {
			console.error(`Bark 推送失败: ${error.message || 'unknown error'}`);
		}
	},

	async sendTest(c) {
		const settings = await settingService.query(c);
		let config;
		try {
			config = readBarkConfig(settings);
		} catch {
			throw new BizError(t('barkNotConfigured'));
		}

		const message = buildBarkTestMessage();
		const result = await sendBarkNotifications({
			...config,
			...message,
			url: buildBarkClickUrl(settings)
		});

		if (result.success === 0) {
			const failure = getTestFailureMessage(result.failures);
			throw new BizError(t(failure.key, failure.values));
		}
		return result;
	}
};

export default barkService;

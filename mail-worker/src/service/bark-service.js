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

		const response = await fetchImpl(endpoint, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json; charset=utf-8' },
			body: JSON.stringify(payload),
			signal: AbortSignal.timeout(timeoutMs)
		});

		if (!response.ok) {
			throw new Error(`HTTP ${response.status}`);
		}
	}));

	let success = 0;
	let failure = 0;
	for (const result of results) {
		if (result.status === 'fulfilled') {
			success += 1;
		} else {
			failure += 1;
		}
	}

	return { success, failure };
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
				console.error(`Bark 推送失败: ${result.failure}/${deviceKeys.length}`);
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
			throw new BizError(t('barkTestFailed'));
		}
		return result;
	}
};

export default barkService;

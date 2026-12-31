import type { ServiceContext } from '../hono/context';
import BizError from '../error/biz-error';
import settingService from './setting-service';
import { t } from '../i18n/i18n'

// Turnstile 验证。

const turnstileService = {

	// 向验证服务校验令牌。
	async verify(c: ServiceContext, token?: string): Promise<void> {

		if (!token) {
			throw new BizError(t('emptyBotToken'),400);
		}

		const settingRow = await settingService.query(c)

		if (!settingRow.secretKey) {
			throw new BizError(t('botVerifyFail'), 400);
		}
		const ip = c.req?.header('cf-connecting-ip');
		const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
			method: 'POST',
			headers: {
				'Content-Type': 'application/x-www-form-urlencoded'
			},
			body: new URLSearchParams({
				secret: settingRow.secretKey,
				response: token,
				...(ip ? { remoteip: ip } : {})
			})
		});

		const result = await res.json<{ success: boolean }>();

		if (!result.success) {
			throw new BizError(t('botVerifyFail'),400)
		}
	}
};

export default turnstileService;

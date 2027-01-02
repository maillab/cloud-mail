import { runWithContext, type WorkerEnv } from './hono/context';
import cache from './infra/cache';
import app from './hono/webs';
import { email } from './email/email';
import userService from './service/user-service';
import verifyRecordService from './service/verify-record-service';
import emailService from './service/email-service';
import r2Service from './service/r2-service';
import oauthService from './service/oauth-service';
import analysisService from './service/analysis-service';
import publicApi from './api/public-api';
export { MailHub } from './websocket/hub'; // Durable Object 必须从 Worker 入口导出
export default {
	async fetch(req: Request, env: WorkerEnv, ctx: ExecutionContext) {

		const url = new URL(req.url)

		if (url.pathname === '/realtime' || url.pathname === '/proxy') {
			return publicApi.fetch(req, env, ctx);
		}

		if (url.pathname.startsWith('/api/')) {
			url.pathname = url.pathname.replace('/api', '')
			req = new Request(url.toString(), req)
			return app.fetch(req, env, ctx);
		}

		if (['/oss/', '/static/', '/attachments/'].some(prefix => url.pathname.startsWith(prefix))) {
			const key = url.pathname.slice(url.pathname.startsWith('/oss/') ? '/oss/'.length : 1);
			// Public file routes only serve stored files.
			if (!['attachments/', 'static/'].some(prefix => key.startsWith(prefix))) {
				return new Response('Not Found', { status: 404 });
			}
			return runWithContext({ env, executionCtx: ctx }, async () => {
				const resp = await r2Service.toObjResp(key);
				return resp || new Response('Not Found', { status: 404 });
			});
		}

		return env.assets.fetch(req);
	},
	email,
	scheduled(controller: ScheduledController, env: WorkerEnv, ctx: ExecutionContext) {
		return runWithContext({ env, executionCtx: ctx }, async () => {
			if (controller.cron === '*/30 * * * *') {
				await analysisService.refreshEchartsCache();
				return;
			}

			await cache().clearExpired();
			await verifyRecordService.clearRecord();
			await userService.resetDaySendCount();
			await emailService.autoClean();
			await analysisService.refreshEchartsCache();
			await oauthService.clearNoBindOathUser();
		});
	}
};

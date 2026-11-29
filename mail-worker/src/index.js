import app from './hono/webs';
import { handleMcpRequest } from './mcp/handler';
import { email } from './email/email';
import userService from './service/user-service';
import verifyRecordService from './service/verify-record-service';
import emailService from './service/email-service';
import r2Service from './service/r2-service';
import oauthService from './service/oauth-service';
import analysisService from './service/analysis-service';
import { handleWsUpgrade } from './websocket/connect';
import proxyService from './service/proxy-service';
export { MailHub } from './websocket/hub'; // Durable Object 必须从 Worker 入口导出
export default {
	 async fetch(req, env, ctx) {

		const url = new URL(req.url)

		// WebSocket：浏览器连 /realtime，转到 MailHub Durable Object
		if (url.pathname === '/realtime') {
			return handleWsUpgrade(req, env);
		}

		// 邮件图片代理：校验链接签名后，由 Worker 代拉外链图。
		if (url.pathname === '/proxy') {
			return proxyService.fetchImage(env, url.searchParams);
		}

		if (url.pathname.startsWith('/api/')) {
			url.pathname = url.pathname.replace('/api', '')
			req = new Request(url.toString(), req)
			return app.fetch(req, env, ctx);
		}

		// MCP endpoint (Streamable HTTP, stateless). Must stay BEFORE the
		// static-assets fallback below, otherwise /mcp/ would serve the SPA.
		// Only POST (MCP calls) and OPTIONS (CORS preflight) are intercepted:
		// a plain GET /mcp must still fall through to the SPA so the Vue
		// landing page (route /mcp) loads on refresh and direct links.
		// Auth: Bearer MCP_AUTH_KEY (Worker secret; unset = all calls rejected).
		// Write tools only when MCP_WRITE_ENABLED === 'true'. See src/mcp/README.md.
		if ((url.pathname === '/mcp' || url.pathname === '/mcp/') &&
			(req.method === 'POST' || req.method === 'OPTIONS')) {
			return handleMcpRequest(req, env);
		}

		// MCP clients (Streamable HTTP) open a server->client stream with
		// GET + Accept: text/event-stream. This server is stateless and never
		// pushes messages, so answer 405 (allowed by the spec) instead of
		// falling through to the SPA: a text/html body makes the client treat
		// the stream as broken and reconnect in a tight loop (~12 req/s).
		// Browser visits to /mcp send Accept: text/html and still get the SPA.
		if ((url.pathname === '/mcp' || url.pathname === '/mcp/') && req.method === 'GET') {
			const accept = req.headers.get('Accept') || '';
			if (accept.includes('text/event-stream')) {
				return new Response(null, {
					status: 405,
					headers: { 'Allow': 'POST, OPTIONS' }
				});
			}
		}

		if (url.pathname.startsWith('/oss/')) {
			const key = url.pathname.slice('/oss/'.length);
			const resp = await r2Service.toObjResp({ env }, key);
			return resp || new Response('Not Found', { status: 404 });
		}

		 if (['/static/','/attachments/'].some(p => url.pathname.startsWith(p))) {
			 const resp = await r2Service.toObjResp({ env }, url.pathname.substring(1));
			 return resp || new Response('Not Found', { status: 404 });
		 }

		return env.assets.fetch(req);
	},
	email: email,
	async scheduled(c, env, ctx) {
		if (c.cron === '*/30 * * * *') {
			await analysisService.refreshEchartsCache({ env })
			return;
		}

		await verifyRecordService.clearRecord({ env })
		await userService.resetDaySendCount({ env })
		await emailService.completeReceiveAll({ env })
		await emailService.autoClean({ env })
		await analysisService.refreshEchartsCache({ env })
		await oauthService.clearNoBindOathUser({ env })
	},
};

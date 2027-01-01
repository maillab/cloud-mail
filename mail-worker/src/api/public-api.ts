import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { httpContext, type AppEnv } from '../hono/context';
import { proxyDto, realtimeDto } from '../entity/dto/public';
import { handleWsUpgrade } from '../websocket/connect';
import proxyService from '../service/proxy-service';

// 独立于 /api 的入口保留原来的鉴权和非 JSON 响应。
const publicApi = new Hono<AppEnv>();
publicApi.use('*', httpContext);

publicApi.all('/proxy', zValidator('query', proxyDto, parsed => {
	if (!parsed.success) {
		return new Response(null, { status: 403 });
	}
}), c => proxyService.fetchImage(c.req.valid('query')));

publicApi.all('/realtime', zValidator('query', realtimeDto, parsed => {
	if (!parsed.success) {
		return new Response(null, { status: 400 });
	}
}), c => handleWsUpgrade(c.req.raw, c.req.valid('query')));

export default publicApi;

import { canWatchAllEmail, getWsUser, hasValidWsOrigin } from './auth';
import { ALL_EMAIL_HUB } from './notify';
import constant from '../const/constant';

// 鑑權失敗用 WebSocket 關閉碼 4401，前端可據此停止重連（瀏覽器讀不到握手階段的 HTTP 401）。
const CLOSE_UNAUTHORIZED = 4401;

// Worker 入口：先完成 Upgrade，再校驗 Origin / 登入態 / 全部郵件權限。
// 失敗則發錯誤訊息並以 4401 關閉；成功則轉到對應 Durable Object。
// scope=inbox（預設）→ 使用者自己的 hub；scope=all-email → 全部郵件共享 hub。
export async function handleWsUpgrade(request, env) {
	if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
		return new Response('Expected WebSocket upgrade', { status: 426 });
	}

	if (!env.ws) {
		return new Response('WebSocket unavailable', { status: 503 });
	}

	const url = new URL(request.url);
	const token = url.searchParams.get('token') || request.headers.get(constant.TOKEN_HEADER);
	const user = await getWsUser(env, token);
	const scope = url.searchParams.get('scope') || 'inbox';

	// Origin 不合法、未登入、無全部郵件權限，一律按 401 用 4401 關掉。
	if (!hasValidWsOrigin(request) || !user?.userId) {
		return rejectUnauthorized();
	}
	if (scope === 'all-email' && !await canWatchAllEmail(env, user)) {
		return rejectUnauthorized();
	}

	const hubName = scope === 'all-email' ? ALL_EMAIL_HUB : String(user.userId);
	const stub = env.ws.getByName(hubName);
	return stub.fetch(new Request('https://mail-ws/connect', request));
}

// 先 Upgrade 再告訴用戶端失敗，關閉碼 4401。
function rejectUnauthorized() {
	const pair = new WebSocketPair();
	const client = pair[0];
	const server = pair[1];
	server.accept();
	try {
		server.send(JSON.stringify({ type: 'error', code: 401 }));
	} catch {
		// ignore
	}
	server.close(CLOSE_UNAUTHORIZED, 'Unauthorized');
	return new Response(null, { status: 101, webSocket: client });
}

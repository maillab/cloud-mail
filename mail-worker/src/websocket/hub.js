import { DurableObject } from 'cloudflare:workers';

// 每個使用者一個實例（按 userId 命名），全部郵件共用 ALL_EMAIL_HUB。
// 使用 Hibernation WebSocket：空閒可休眠，連線仍保持。
export class MailHub extends DurableObject {

	// 接受瀏覽器的 WebSocket 升級，接入當前 hub。
	async fetch(request) {
		if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
			return new Response('Expected WebSocket upgrade', { status: 426 });
		}

		const pair = new WebSocketPair();
		this.ctx.acceptWebSocket(pair[1]);
		return new Response(null, { status: 101, webSocket: pair[0] });
	}

	// 向本 hub 上所有連線推送新郵件摘要。出站消息不計請求。
	async notify(payload) {
		const message = JSON.stringify(payload);
		for (const socket of this.ctx.getWebSockets()) {
			try {
				socket.send(message);
			} catch {
				socket.close(1011, 'Delivery failed');
			}
		}
	}

	// 處理用戶端心跳：ping / { type: 'ping' } 回 pong，避免中間代理掐線。
	async webSocketMessage(socket, message) {
		if (message === 'ping') {
			socket.send('pong');
			return;
		}
		if (typeof message !== 'string') {
			return;
		}
		try {
			const parsed = JSON.parse(message);
			if (parsed?.type === 'ping') {
				socket.send('pong');
			}
		} catch {
			// ignore malformed client frames
		}
	}

	// 用戶端斷開時關閉服務端套接字，便於對象休眠。
	async webSocketClose(socket) {
		socket.close();
	}
}

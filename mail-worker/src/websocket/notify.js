// 全部郵件頁共用的 Durable Object 名；個人收件匣用 userId。
export const ALL_EMAIL_HUB = 'all-email';

// 新郵件入庫後推送：有 userId 則通知該使用者收件匣；始終通知全部郵件通道。
// 無人收件時 userId 為 0，沒有個人收件匣，只推全部郵件。
// 失敗不影響收信，用 waitUntil 掛到當前 Worker 生命週期。
export function notifyMailWs(env, ctx, emailRow) {
	if (!env?.ws) {
		return;
	}

	const payload = {
		type: 'new_message',
		emailId: emailRow?.emailId,
		accountId: emailRow?.accountId,
		userId: emailRow?.userId || 0
	};

	const tasks = [];
	if (emailRow?.userId) {
		tasks.push(env.ws.getByName(String(emailRow.userId)).notify(payload));
	}
	tasks.push(env.ws.getByName(ALL_EMAIL_HUB).notify(payload));

	const task = Promise.all(tasks).catch(err => {
		console.error('ws notify failed', err);
	});

	if (ctx && typeof ctx.waitUntil === 'function') {
		ctx.waitUntil(task);
	} else {
		void task;
	}
}

// Hono 請求裡取 executionCtx 再推送（站內互發走 HTTP，沒有獨立的 email handler ctx）。
export function notifyMailWsFromContext(c, emailRow) {
	let ctx;
	try {
		ctx = c.executionCtx;
	} catch {
		ctx = undefined;
	}
	notifyMailWs(c.env, ctx, emailRow);
}

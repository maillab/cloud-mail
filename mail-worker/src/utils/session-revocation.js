import KvConst from '../const/kv-const';
import constant from '../const/constant';

// Ends sessions in BOTH places the middleware trusts: the durable `user_session`
// rows (consulted when KV is missing a token) and the cached KV session list.
// Revoking only KV is not enough: the middleware falls back to D1 for a token
// that KV has forgotten, which silently re-admitted logged-out, banned and
// password-reset sessions.
export async function revokeUserSessions(c, userId, { exceptTokenId = null, reason = 'revoked' } = {}) {
	if (exceptTokenId) {
		await c.env.db.prepare(
			`UPDATE user_session SET revoked_at = CURRENT_TIMESTAMP, revoked_reason = ?
			 WHERE user_id = ? AND revoked_at IS NULL AND token_id != ?`
		).bind(reason, userId, exceptTokenId).run();
	} else {
		await c.env.db.prepare(
			`UPDATE user_session SET revoked_at = CURRENT_TIMESTAMP, revoked_reason = ?
			 WHERE user_id = ? AND revoked_at IS NULL`
		).bind(reason, userId).run();
	}

	const authInfo = await c.env.kv.get(KvConst.AUTH_INFO + userId, { type: 'json' });
	if (!authInfo) return;
	authInfo.tokens = exceptTokenId ? (authInfo.tokens || []).filter(t => t === exceptTokenId) : [];
	await c.env.kv.put(KvConst.AUTH_INFO + userId, JSON.stringify(authInfo), { expirationTtl: constant.TOKEN_EXPIRE });
}

export async function revokeSessionToken(c, userId, tokenId, reason = 'logout') {
	if (!tokenId) return;
	await c.env.db.prepare(
		`UPDATE user_session SET revoked_at = CURRENT_TIMESTAMP, revoked_reason = ?
		 WHERE user_id = ? AND token_id = ? AND revoked_at IS NULL`
	).bind(reason, userId, tokenId).run();

	const authInfo = await c.env.kv.get(KvConst.AUTH_INFO + userId, { type: 'json' });
	if (!authInfo) return;
	authInfo.tokens = (authInfo.tokens || []).filter(t => t !== tokenId);
	await c.env.kv.put(KvConst.AUTH_INFO + userId, JSON.stringify(authInfo), { expirationTtl: constant.TOKEN_EXPIRE });
}

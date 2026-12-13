import jwtUtils from '../utils/jwt-utils';
import constant from '../const/constant';
import KvConst from '../const/kv-const';
import permService from '../service/perm-service';

// 校驗握手 token（query 或 Authorization），確認會話仍在 KV 中。
export async function getWsUser(env, token) {
	if (!token) {
		return null;
	}

	const result = await jwtUtils.verifyToken({ env }, token);
	if (!result || result.gen !== constant.AUTH_GEN) {
		return null;
	}

	const { userId, token: sessionToken } = result;
	if (!userId || !sessionToken) {
		return null;
	}

	const authInfo = await env.kv.get(KvConst.AUTH_INFO + userId, { type: 'json' });
	if (!authInfo?.tokens?.includes(sessionToken)) {
		return null;
	}

	return authInfo.user;
}

// 全部郵件通道：管理員或具備 all-email:query 的使用者才能訂閱。
export async function canWatchAllEmail(env, user) {
	if (!user?.userId) {
		return false;
	}
	if (user.email && env.admin && user.email === env.admin) {
		return true;
	}
	const keys = await permService.userPermKeys({ env }, user.userId);
	return keys.includes('all-email:query');
}

// 校驗 Origin，防止其它站點拿 token 連上。
// 生產要求 host 一致；本地允許 localhost / 127.0.0.1 跨端口（Vite + wrangler）。
export function hasValidWsOrigin(request) {
	const origin = request.headers.get('Origin');
	if (!origin) {
		return true;
	}

	try {
		const originHost = new URL(origin).hostname;
		const reqHost = new URL(request.url).hostname;
		if (originHost === reqHost) {
			return true;
		}
		return isLocalHostname(originHost) && isLocalHostname(reqHost);
	} catch {
		return false;
	}
}

function isLocalHostname(host) {
	return host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host.endsWith('.local');
}

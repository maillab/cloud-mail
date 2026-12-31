import { db } from '../hono/context';
import type { SelectResultFields as InferRow } from 'drizzle-orm/query-builders/select.types';
import type { RegKey } from '../entity/reg-key';
import type { regKeyUserRow } from '../entity/row/user';
import type { RegKeyAddDto, RegKeyListDto, RegKeyHistoryDto, RegKeyDeleteDto } from '../entity/dto/reg-key';
import type { RegKeyVo } from '../entity/vo/reg-key';
import regKey from '../entity/reg-key';
import { inArray, like, eq, desc, sql, or, and, gt } from 'drizzle-orm';
import roleService from './role-service';
import BizError from '../error/biz-error';
import { toUtc } from '../utils/date-uitil';
import userService from './user-service';
import { t } from '../i18n/i18n.js';

// 注册邀请码。

const regKeyService = {

	// 创建注册码。
	async add(params: RegKeyAddDto, userId: number): Promise<void> {

		let {code,roleId,count,expireTime} = params;

		if (!code) {
			throw new BizError(t('emptyRegKey'));
		}

		if (!count) {
			throw new BizError(t('emptyRegKey'));
		}

		if (!expireTime) {
			throw new BizError(t('emptyRegKeyExpire'));
		}

		const regKeyRow = await db().select().from(regKey).where(eq(regKey.code, code)).get();

		if (regKeyRow) {
			throw new BizError(t('isExistRegKye'));
		}

		const roleRow = await roleService.selectById(roleId);
		if (!roleRow) {
			throw new BizError(t('roleNotExist'));
		}

		const expireUtc = toUtc(expireTime)
		if (!expireUtc.isValid()) {
			throw new BizError(t('emptyRegKeyExpire'));
		}
		expireTime = expireUtc.format('YYYY-MM-DD HH:mm:ss')

		await db().insert(regKey).values({code,roleId,count,userId,expireTime}).run();
	},

	// 批量删除注册码。
	async delete(params: RegKeyDeleteDto): Promise<void> {
		const regKeyIds = params.regKeyIds;
		await db().delete(regKey).where(inArray(regKey.regKeyId,regKeyIds)).run();
	},

	// 清理失效注册码。
	async clearNotUse(): Promise<void> {
		const now = toUtc().format('YYYY-MM-DD HH:mm:ss')
		await db().delete(regKey).where(or(eq(regKey.count, 0), sql`datetime(${regKey.expireTime}) <= datetime(${now})`)).run();
	},

	// 按码值查询。
	selectByCode(code: string): Promise<RegKey | undefined> {
		return db().select().from(regKey).where(eq(regKey.code, code)).get();
	},

	// 查询注册码和角色。
	async list(params: RegKeyListDto): Promise<RegKeyVo[]> {

		const {code} = params
		let query = db().select().from(regKey).$dynamic()

		if (code) {
			query = query.where(like(regKey.code, `${code}%`))
		}

		const regKeyList = await query.orderBy(desc(regKey.regKeyId)).all();
		const roleList = await roleService.roleSelectUse();

		const now = toUtc()

		return regKeyList.map(row => ({
			...row,
			roleName: roleList.find(role => role.roleId === row.roleId)?.name ?? '',
			expireTime: toUtc(row.expireTime).isAfter(now) ? row.expireTime : null
		}));
	},

	// 扣减可用次数。
	async consumeCount(code: string): Promise<boolean> {
		const rows = await db().update(regKey)
			.set({ count: sql`${regKey.count} - 1` })
			.where(and(eq(regKey.code, code), gt(regKey.count, 0)))
			.returning({ regKeyId: regKey.regKeyId });
		return rows.length > 0;
	},

	// 恢复可用次数。
	async restoreCount(code: string): Promise<void> {
		await db().update(regKey)
			.set({ count: sql`${regKey.count} + 1` })
			.where(eq(regKey.code, code))
			.run();
	},

	// 查询注册记录。
	async history(params: RegKeyHistoryDto): Promise<InferRow<typeof regKeyUserRow>[]> {
		const { regKeyId } = params;
		return userService.listByRegKeyId(regKeyId);
	}
}

export default regKeyService;

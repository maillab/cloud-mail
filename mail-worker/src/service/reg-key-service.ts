import type { SelectResultFields as InferRow } from 'drizzle-orm/query-builders/select.types';
import type { RegKey } from '../entity/reg-key';
import type { regKeyUserRow } from '../entity/row/user';
import type { RegKeyAddDto, RegKeyListDto, RegKeyHistoryDto, RegKeyDeleteDto } from '../entity/dto/reg-key';
import type { RegKeyVo } from '../entity/vo/reg-key';
import type { ServiceContext } from '../hono/context';
import orm from '../entity/orm';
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
	async add(c: ServiceContext, params: RegKeyAddDto, userId: number): Promise<void> {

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

		const regKeyRow = await orm(c).select().from(regKey).where(eq(regKey.code, code)).get();

		if (regKeyRow) {
			throw new BizError(t('isExistRegKye'));
		}

		const roleRow = await roleService.selectById(c, roleId);
		if (!roleRow) {
			throw new BizError(t('roleNotExist'));
		}

		const expireUtc = toUtc(expireTime)
		if (!expireUtc.isValid()) {
			throw new BizError(t('emptyRegKeyExpire'));
		}
		expireTime = expireUtc.format('YYYY-MM-DD HH:mm:ss')

		await orm(c).insert(regKey).values({code,roleId,count,userId,expireTime}).run();
	},

	// 批量删除注册码。
	async delete(c: ServiceContext, params: RegKeyDeleteDto): Promise<void> {
		const regKeyIds = params.regKeyIds;
		await orm(c).delete(regKey).where(inArray(regKey.regKeyId,regKeyIds)).run();
	},

	// 清理失效注册码。
	async clearNotUse(c: ServiceContext): Promise<void> {
		const now = toUtc().format('YYYY-MM-DD HH:mm:ss')
		await orm(c).delete(regKey).where(or(eq(regKey.count, 0), sql`datetime(${regKey.expireTime}) <= datetime(${now})`)).run();
	},

	// 按码值查询。
	selectByCode(c: ServiceContext, code: string): Promise<RegKey | undefined> {
		return orm(c).select().from(regKey).where(eq(regKey.code, code)).get();
	},

	// 查询注册码和角色。
	async list(c: ServiceContext, params: RegKeyListDto): Promise<RegKeyVo[]> {

		const {code} = params
		let query = orm(c).select().from(regKey).$dynamic()

		if (code) {
			query = query.where(like(regKey.code, `${code}%`))
		}

		const regKeyList = await query.orderBy(desc(regKey.regKeyId)).all();
		const roleList = await roleService.roleSelectUse(c);

		const now = toUtc()

		return regKeyList.map(row => ({
			...row,
			roleName: roleList.find(role => role.roleId === row.roleId)?.name ?? '',
			expireTime: toUtc(row.expireTime).isAfter(now) ? row.expireTime : null
		}));
	},

	// 扣减可用次数。
	async consumeCount(c: ServiceContext, code: string): Promise<boolean> {
		const rows = await orm(c).update(regKey)
			.set({ count: sql`${regKey.count} - 1` })
			.where(and(eq(regKey.code, code), gt(regKey.count, 0)))
			.returning({ regKeyId: regKey.regKeyId });
		return rows.length > 0;
	},

	// 恢复可用次数。
	async restoreCount(c: ServiceContext, code: string): Promise<void> {
		await orm(c).update(regKey)
			.set({ count: sql`${regKey.count} + 1` })
			.where(eq(regKey.code, code))
			.run();
	},

	// 查询注册记录。
	async history(c: ServiceContext, params: RegKeyHistoryDto): Promise<InferRow<typeof regKeyUserRow>[]> {
		const { regKeyId } = params;
		return userService.listByRegKeyId(c, regKeyId);
	}
}

export default regKeyService;

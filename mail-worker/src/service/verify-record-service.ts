import type { VerifyRecord } from '../entity/verify-record';
import type { ServiceContext } from '../hono/context';
import orm from '../entity/orm';
import verifyRecord from '../entity/verify-record';
import { eq, sql, and } from 'drizzle-orm';
import dayjs from 'dayjs';
import reqUtils from '../utils/req-utils';
import { verifyRecordType } from '../const/entity-const';

// 访问验证计数。

const verifyRecordService = {

	// 查询当前 IP 的验证记录。
	async selectListByIP(c: ServiceContext): Promise<VerifyRecord[]> {
		const ip = reqUtils.getIp(c)
		return orm(c).select().from(verifyRecord).where(eq(verifyRecord.ip, ip)).all();
	},

	// 清理过期记录。
	async clearRecord(c: ServiceContext): Promise<void> {
		// 仅 UTC 0 点执行，便于配合每小时 cron
		if (new Date().getUTCHours() !== 0) {
			return;
		}
		await orm(c).delete(verifyRecord).run();
	},

	// 记录一次登录尝试。
	async consumeLoginAttempt(c: ServiceContext, limit: number): Promise<boolean> {
		const ip = reqUtils.getIp(c);
		const type = verifyRecordType.LOGIN;
		const db = c.env.db;

		// Reserve a free attempt atomically so concurrent requests share the same limit.
		const [, updated] = await db.batch([
			db.prepare(`INSERT INTO verify_record (ip, type, count)
				SELECT ?, ?, 0 WHERE NOT EXISTS (SELECT 1 FROM verify_record WHERE ip = ? AND type = ?)`)
				.bind(ip, type, ip, type),
			db.prepare(`UPDATE verify_record SET count = count + 1, update_time = CURRENT_TIMESTAMP
				WHERE ip = ? AND type = ? AND count < ? RETURNING vr_id`)
				.bind(ip, type, limit)
		]);
		return updated.results.length > 0;
	},

	// 判断注册是否需要验证。
	async isOpenRegVerify(c: ServiceContext, regVerifyCount: number): Promise<boolean> {

		const ip = reqUtils.getIp(c)

		const row = await orm(c).select().from(verifyRecord).where(and(eq(verifyRecord.ip, ip),eq(verifyRecord.type,verifyRecordType.REG))).get();

		if (row) {
			if (row.count >= regVerifyCount){
				return true
			}

		}

		return false

	},

	// 判断新增邮箱是否需要验证。
	async isOpenAddVerify(c: ServiceContext, addVerifyCount: number): Promise<boolean> {

		const ip = reqUtils.getIp(c)

		const row = await orm(c).select().from(verifyRecord).where(and(eq(verifyRecord.ip, ip),eq(verifyRecord.type,verifyRecordType.ADD))).get();

		if (row) {

			if (row.count >= addVerifyCount){
				return true
			}

		}

		return false

	},

	// 累加注册次数。
	async increaseRegCount(c: ServiceContext): Promise<VerifyRecord> {

		const ip = reqUtils.getIp(c)

		const row = await orm(c).select().from(verifyRecord).where(and(eq(verifyRecord.ip, ip),eq(verifyRecord.type,verifyRecordType.REG))).get();
		const now = dayjs().format('YYYY-MM-DD HH:mm:ss');

		if (row) {
			return  orm(c).update(verifyRecord).set({
				count: sql`${verifyRecord.count}
		+ 1`, updateTime: now
			}).where(and(eq(verifyRecord.ip, ip),eq(verifyRecord.type,verifyRecordType.REG))).returning().get();
		} else {
			return  orm(c).insert(verifyRecord).values({ip, type: verifyRecordType.REG}).returning().get();
		}
	},

	// 累加新增邮箱次数。
	async increaseAddCount(c: ServiceContext): Promise<VerifyRecord> {

		const ip = reqUtils.getIp(c)

		const row = await orm(c).select().from(verifyRecord).where(and(eq(verifyRecord.ip, ip),eq(verifyRecord.type,verifyRecordType.ADD))).get();
		const now = dayjs().format('YYYY-MM-DD HH:mm:ss');

		if (row) {
			return orm(c).update(verifyRecord).set({
				count: sql`${verifyRecord.count}
		+ 1`, updateTime: now
			}).where(and(eq(verifyRecord.ip, ip),eq(verifyRecord.type,verifyRecordType.ADD))).returning().get();
		} else {
			return orm(c).insert(verifyRecord).values({ip, type: verifyRecordType.ADD}).returning().get();
		}
	}

};

export default verifyRecordService;

import { db, env } from '../hono/context';
import type { VerifyRecord } from '../entity/verify-record';
import verifyRecord from '../entity/verify-record';
import { eq, sql, and } from 'drizzle-orm';
import dayjs from 'dayjs';
import reqUtils from '../utils/req-utils';
import { verifyRecordType } from '../const/entity-const';

// 访问验证计数。

const verifyRecordService = {

	// 查询当前 IP 的验证记录。
	async selectListByIP(): Promise<VerifyRecord[]> {
		const ip = reqUtils.getIp()
		return db().select().from(verifyRecord).where(eq(verifyRecord.ip, ip)).all();
	},

	// 清理过期记录。
	async clearRecord(): Promise<void> {
		// 仅 UTC 0 点执行，便于配合每小时 cron
		if (new Date().getUTCHours() !== 0) {
			return;
		}
		await db().delete(verifyRecord).run();
	},

	// 记录一次登录尝试。
	async consumeLoginAttempt(limit: number): Promise<boolean> {
		const ip = reqUtils.getIp();
		const type = verifyRecordType.LOGIN;
		const d1 = env().db;

		// Reserve a free attempt atomically so concurrent requests share the same limit.
		const [, updated] = await d1.batch([
			d1.prepare(`INSERT INTO verify_record (ip, type, count)
				SELECT ?, ?, 0 WHERE NOT EXISTS (SELECT 1 FROM verify_record WHERE ip = ? AND type = ?)`)
				.bind(ip, type, ip, type),
			d1.prepare(`UPDATE verify_record SET count = count + 1, update_time = CURRENT_TIMESTAMP
				WHERE ip = ? AND type = ? AND count < ? RETURNING vr_id`)
				.bind(ip, type, limit)
		]);
		return updated.results.length > 0;
	},

	// 判断注册是否需要验证。
	async isOpenRegVerify(regVerifyCount: number): Promise<boolean> {

		const ip = reqUtils.getIp()

		const row = await db().select().from(verifyRecord).where(and(eq(verifyRecord.ip, ip),eq(verifyRecord.type,verifyRecordType.REG))).get();

		if (row) {
			if (row.count >= regVerifyCount){
				return true
			}

		}

		return false

	},

	// 判断新增邮箱是否需要验证。
	async isOpenAddVerify(addVerifyCount: number): Promise<boolean> {

		const ip = reqUtils.getIp()

		const row = await db().select().from(verifyRecord).where(and(eq(verifyRecord.ip, ip),eq(verifyRecord.type,verifyRecordType.ADD))).get();

		if (row) {

			if (row.count >= addVerifyCount){
				return true
			}

		}

		return false

	},

	// 累加注册次数。
	async increaseRegCount(): Promise<VerifyRecord> {

		const ip = reqUtils.getIp()

		const row = await db().select().from(verifyRecord).where(and(eq(verifyRecord.ip, ip),eq(verifyRecord.type,verifyRecordType.REG))).get();
		const now = dayjs().format('YYYY-MM-DD HH:mm:ss');

		if (row) {
			return  db().update(verifyRecord).set({
				count: sql`${verifyRecord.count}
		+ 1`, updateTime: now
			}).where(and(eq(verifyRecord.ip, ip),eq(verifyRecord.type,verifyRecordType.REG))).returning().get();
		} else {
			return  db().insert(verifyRecord).values({ip, type: verifyRecordType.REG}).returning().get();
		}
	},

	// 累加新增邮箱次数。
	async increaseAddCount(): Promise<VerifyRecord> {

		const ip = reqUtils.getIp()

		const row = await db().select().from(verifyRecord).where(and(eq(verifyRecord.ip, ip),eq(verifyRecord.type,verifyRecordType.ADD))).get();
		const now = dayjs().format('YYYY-MM-DD HH:mm:ss');

		if (row) {
			return db().update(verifyRecord).set({
				count: sql`${verifyRecord.count}
		+ 1`, updateTime: now
			}).where(and(eq(verifyRecord.ip, ip),eq(verifyRecord.type,verifyRecordType.ADD))).returning().get();
		} else {
			return db().insert(verifyRecord).values({ip, type: verifyRecordType.ADD}).returning().get();
		}
	}

};

export default verifyRecordService;

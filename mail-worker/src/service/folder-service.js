import { and, asc, eq, exists, inArray, sql } from 'drizzle-orm';
import orm from '../entity/orm';
import folder from '../entity/folder';
import email from '../entity/email';
import { isDel } from '../const/entity-const';
import BizError from '../error/biz-error';
import { t } from '../i18n/i18n';

function ownedFolder(userId, folderId) {
	if (!Number.isSafeInteger(folderId) || folderId < 0) throw new BizError(t('folderInvalid'));
	return and(eq(folder.userId, userId), eq(folder.folderId, folderId));
}

const folderService = {
	list(c, userId) {
		return orm(c).select({ folderId: folder.folderId, name: folder.name }).from(folder)
			.where(eq(folder.userId, userId)).orderBy(asc(folder.sort), asc(folder.folderId)).all();
	},

	// 新建和改名共用名称校验，由唯一索引阻止并发创建重名文件夹。
	async save(c, userId, name, folderId) {
		if (typeof name !== 'string' || !name.trim()) throw new BizError(t('folderNameRequired'));
		const db = orm(c);
		try {
			if (folderId === undefined) {
				// 数量校验和排序在同一条 INSERT 内完成，防止并发创建超额。
				const added = await c.env.db.prepare(`
					INSERT INTO folder (user_id, name, sort)
					SELECT u.user_id, ?, (SELECT COALESCE(MAX(sort), 0) + 1 FROM folder WHERE user_id = u.user_id)
					FROM user u LEFT JOIN role r ON r.role_id = u.type
					WHERE u.user_id = ? AND (
						u.email = ? OR r.folder_count = 0 OR
						(SELECT COUNT(*) FROM folder WHERE user_id = u.user_id) < r.folder_count
					)
					RETURNING folder_id
				`).bind(name.trim(), userId, c.env.admin ?? null).first();
				if (!added) throw new BizError(t('folderLimit'), 403);
				return added.folder_id;
			} else {
				const updated = await db.update(folder).set({ name: name.trim() })
					.where(ownedFolder(userId, folderId)).returning({ folderId: folder.folderId }).get();
				if (!updated) throw new BizError(t('folderMissing'));
			}
		} catch (error) {
			const message = error.cause?.message || error.message;
			if (message.includes('UNIQUE constraint failed: folder.user_id, folder.name')) {
				throw new BizError(t('folderDuplicate'));
			}
			throw error;
		}
	},

	// 固定交换前的两行，在同一条 SQL 内交换排序值。首尾越界时没有相邻行可交换。
	async sort(c, userId, { folderId, direction }) {
		if (!Number.isSafeInteger(folderId) || !['up', 'down'].includes(direction)) throw new BizError(t('folderInvalid'));
		const up = direction === 'up';
		await c.env.db.prepare(`
			WITH current AS MATERIALIZED (
				SELECT folder_id, sort FROM folder WHERE user_id = ? AND folder_id = ?
			), neighbor AS MATERIALIZED (
				SELECT folder_id, sort FROM folder
				WHERE user_id = ? AND sort ${up ? '<' : '>'} (SELECT sort FROM current)
				ORDER BY sort ${up ? 'DESC' : 'ASC'} LIMIT 1
			)
			UPDATE folder SET sort = CASE WHEN folder_id = (SELECT folder_id FROM current)
				THEN (SELECT sort FROM neighbor) ELSE (SELECT sort FROM current) END
			WHERE EXISTS (SELECT 1 FROM neighbor)
				AND folder_id IN (SELECT folder_id FROM current UNION ALL SELECT folder_id FROM neighbor)
		`).bind(userId, folderId, userId).run();
	},

	// 同时清除回收站邮件的原文件夹归属，恢复后按收发类型回到默认位置。
	async delete(c, userId, folderId) {
		const db = orm(c);
		await db.batch([
			db.update(email).set({ folderId: 0 }).where(and(
				eq(email.userId, userId), eq(email.folderId, folderId), sql`${email.folderId} > 0`
			)),
			db.delete(folder).where(ownedFolder(userId, folderId))
		]);
	},

	async move(c, userId, { folderId, emailIds }) {
		if (!Number.isSafeInteger(folderId) || folderId < 0 || !Array.isArray(emailIds) ||
			!emailIds.length || emailIds.length > 95 || !emailIds.every(Number.isSafeInteger)) {
			throw new BizError(t('folderInvalid'));
		}
		// 写入时校验目标文件夹，防止并发删除留下无效的 folder_id。
		const db = orm(c);
		const target = db.select({ folderId: folder.folderId }).from(folder).where(ownedFolder(userId, folderId));
		const moved = await db.update(email).set({ folderId }).where(and(
			eq(email.userId, userId), eq(email.isDel, isDel.NORMAL), inArray(email.emailId, emailIds),
			folderId ? exists(target) : undefined
		)).returning({ emailId: email.emailId }).all();
		if (!moved.length) throw new BizError(t('folderInvalid'));
		return moved.map(row => row.emailId);
	}
};

export default folderService;

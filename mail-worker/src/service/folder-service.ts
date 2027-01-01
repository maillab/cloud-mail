import { db, env } from '../hono/context';
import type { SelectResultFields as InferRow } from 'drizzle-orm/query-builders/select.types';
import { folderListRow } from '../entity/row/folder';
import type { FolderSortDto, FolderMoveDto, FolderSaveDto } from '../entity/dto/folder';
import type { SQL } from 'drizzle-orm';
import { and, asc, count, desc, eq, exists, gt, inArray, lt, max, or, sql } from 'drizzle-orm';
import user from '../entity/user';
import role from '../entity/role';
import folder from '../entity/folder';
import email from '../entity/email';
import { isDel } from '../const/entity-const';
import BizError from '../error/biz-error';
import { t } from '../i18n/i18n';

// 邮件文件夹。

const folderService = {

	// 按排序值列出当前用户的文件夹，排序值相同时按文件夹 ID 升序排列。
	list(userId: number): Promise<InferRow<typeof folderListRow>[]> {
		return db().select(folderListRow).from(folder)
			.where(eq(folder.userId, userId)).orderBy(asc(folder.sort), asc(folder.folderId)).all();
	},

	// 未传 folderId 时新建并返回 ID，传入时改名。两者都检查重名，只有新建受数量限制。
	async save({ name, folderId }: FolderSaveDto, userId: number): Promise<number | void> {
		if (typeof name !== 'string' || !name.trim()) {
			throw new BizError(t('folderNameRequired'));
		}
		name = name.trim();
		if ([...name].length > 50) {
			throw new BizError(t('folderNameTooLong'));
		}
		const duplicate = await db().select({ folderId: folder.folderId }).from(folder)
			.where(and(eq(folder.userId, userId), sql`${folder.name} COLLATE NOCASE = ${name}`)).get();
		if (duplicate && duplicate.folderId !== folderId) {
			throw new BizError(t('folderDuplicate'));
		}
		if (folderId === undefined) {
			// 数量校验和排序在同一条 INSERT 内完成，防止并发创建超额。
			const admin = env().admin;
			const added = await db().insert(folder).select(db().select({
				folderId: sql`NULL`.as('folderId'),
				userId: user.userId,
				name: sql`${name}`.as('name'),
				sort: sql`COALESCE(${max(folder.sort)}, 0) + 1`.as('sort'),
				createTime: (folder.createTime.default as SQL).as('createTime')
			}).from(user)
				.leftJoin(role, eq(role.roleId, user.type))
				.leftJoin(folder, eq(folder.userId, user.userId))
				.where(eq(user.userId, userId))
				.groupBy(user.userId)
				.having(or(
					admin ? eq(user.email, admin) : undefined,
					eq(role.folderCount, 0),
					lt(count(folder.folderId), role.folderCount)
				))
			).returning({ folderId: folder.folderId }).get();
			if (!added) {
				throw new BizError(t('folderLimit'), 403);
			}
			return added.folderId;
		} else {
			const updated = await db().update(folder).set({ name })
				.where(this.ownedFolder(userId, folderId)).returning({ folderId: folder.folderId }).get();
			if (!updated) {
				throw new BizError(t('folderMissing'));
			}
		}
	},

	// 与上一个或下一个文件夹交换排序值，已到首尾时跳过对应方向的移动。
	async sort({ folderId, direction }: FolderSortDto, userId: number): Promise<void> {
		if (!Number.isSafeInteger(folderId) || folderId <= 0 || !['up', 'down'].includes(direction)) {
			return;
		}
		const up = direction === 'up';
		const currentSort = db().select({ sort: folder.sort }).from(folder).where(this.ownedFolder(userId, folderId));
		const neighbor = db().select({ folderId: folder.folderId, sort: folder.sort }).from(folder)
			.where(and(eq(folder.userId, userId), up ? lt(folder.sort, currentSort) : gt(folder.sort, currentSort)))
			.orderBy(up ? desc(folder.sort) : asc(folder.sort))
			.limit(1).as('neighbor');

		await db().update(folder).set({
			sort: sql`CASE WHEN ${folder.folderId} = ${folderId} THEN ${neighbor.sort} ELSE ${currentSort} END`
		}).from(neighbor).where(and(
			eq(folder.userId, userId),
			or(eq(folder.folderId, folderId), eq(folder.folderId, neighbor.folderId))
		)).run();
	},

	// 批量解除邮件归属并删除文件夹，保留所有邮件，包括回收站中的邮件。
	async delete(folderId: number, userId: number): Promise<void> {
		await db().batch([
			db().update(email).set({ folderId: 0 }).where(and(
				eq(email.userId, userId), eq(email.folderId, folderId), sql`${email.folderId} > 0`
			)),
			db().delete(folder).where(this.ownedFolder(userId, folderId))
		]);
	},

	// 将当前用户的正常邮件移入指定文件夹，folderId 为 0 时移出。返回实际更新的邮件 ID。
	async move({ folderId, emailIds }: FolderMoveDto, userId: number): Promise<number[]> {
		if (!Number.isSafeInteger(folderId) || folderId < 0 || !Array.isArray(emailIds) ||
			!emailIds.length || emailIds.length > 95 || !emailIds.every(Number.isSafeInteger)) {
			throw new BizError(t('folderInvalid'));
		}
		// 写入时校验目标文件夹，防止并发删除留下无效的 folder_id。
		const target = db().select({ folderId: folder.folderId }).from(folder).where(this.ownedFolder(userId, folderId));
		const moved = await db().update(email).set({ folderId }).where(and(
			eq(email.userId, userId), eq(email.isDel, isDel.NORMAL), inArray(email.emailId, emailIds),
			folderId ? exists(target) : undefined
		)).returning({ emailId: email.emailId }).all();
		if (!moved.length) {
			throw new BizError(t('folderInvalid'));
		}
		return moved.map(row => row.emailId);
	},

	// 校验文件夹 ID 并构造当前用户的归属条件，由调用方执行查询或更新。
	ownedFolder(userId: number, folderId: number): SQL {
		if (!Number.isSafeInteger(folderId) || folderId < 0) {
			throw new BizError(t('folderInvalid'));
		}
		const filter = and(eq(folder.userId, userId), eq(folder.folderId, folderId));
		if (!filter) {
			throw new BizError(t('folderInvalid'));
		}
		return filter;
	}
};

export default folderService;

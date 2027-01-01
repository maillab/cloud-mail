import { z } from 'zod';
import { cursor, id, ids } from './common';

// 移动到默认邮箱时 folderId 为 0。
export const folderIdDto = z.object({
	folderId: id
});

export const folderAddDto = z.object({
	name: z.string()
});

export const folderUpdateDto = folderAddDto.extend(folderIdDto.shape);

export const folderSortDto = folderIdDto.extend({
	direction: z.enum(['up', 'down'])
});

export const folderMoveDto = z.object({
	folderId: cursor,
	emailIds: ids.pipe(z.array(z.number()).max(95))
});

export type FolderSaveDto = FolderAddDto & Partial<FolderIdDto>;

export type FolderIdDto = z.infer<typeof folderIdDto>;
export type FolderAddDto = z.infer<typeof folderAddDto>;
export type FolderUpdateDto = z.infer<typeof folderUpdateDto>;
export type FolderSortDto = z.infer<typeof folderSortDto>;
export type FolderMoveDto = z.infer<typeof folderMoveDto>;

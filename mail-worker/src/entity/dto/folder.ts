import type { Folder } from '../folder';

// 文件夹及邮件移动操作。
export type FolderAddDto = Pick<Folder, 'name'>;
export type FolderSaveDto = FolderAddDto & Partial<Pick<Folder, 'folderId'>>;
export type FolderUpdateDto = Pick<Folder, 'folderId' | 'name'>;

export interface FolderSortDto extends Pick<Folder, 'folderId'> {
	direction: 'up' | 'down';
}

export interface FolderMoveDto extends Pick<Folder, 'folderId'> {
	emailIds: number[];
}

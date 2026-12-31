import type { Folder } from '@entity/folder'
import type { FolderAddDto, FolderUpdateDto, FolderIdDto, FolderSortDto } from '@entity/dto/folder'
import type { FolderRow } from '@/types/folder'
import http from '@/axios/index'

export function folderList() {
    return http.get<FolderRow[]>('/folder/list')
}

export function folderAdd(name: string) {
    return http.post<Folder['folderId']>('/folder/add', {name} satisfies FolderAddDto)
}

export function folderUpdate(folderId: number, name: string) {
    return http.put('/folder/update', {folderId, name} satisfies FolderUpdateDto)
}

export function folderSort(folderId: number, direction: FolderSortDto['direction']) {
    return http.put('/folder/sort', {folderId, direction} satisfies FolderSortDto)
}

export function folderDelete(folderId: number) {
    return http.delete('/folder/delete', {params: {folderId} satisfies FolderIdDto})
}

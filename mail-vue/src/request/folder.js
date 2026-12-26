import http from '@/axios/index.js'

export function folderList() {
    return http.get('/folder/list')
}

export function folderAdd(name) {
    return http.post('/folder/add', {name})
}

export function folderUpdate(folderId, name) {
    return http.put('/folder/update', {folderId, name})
}

export function folderSort(folderId, direction) {
    return http.put('/folder/sort', {folderId, direction})
}

export function folderDelete(folderId) {
    return http.delete('/folder/delete', {params: {folderId}})
}

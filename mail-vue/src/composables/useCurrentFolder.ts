import {computed} from 'vue'
import {useRoute} from 'vue-router'
import {useEmailStore} from '@/store/email'

// 浏览器会把单独的 . 和 .. 当作相对路径，给它们和以 ~ 开头的名称加转义前缀。
function folderParam(name: string) {
    return name === '.' || name === '..' || name.startsWith('~') ? '~' + name : name
}

export function folderRoute(name: string) {
    return {name: 'folder', params: {folderName: folderParam(name)}}
}

export function useCurrentFolder() {
    const route = useRoute()
    const store = useEmailStore()
    return computed(() => route.name === 'folder'
        ? store.folders.find(item => folderParam(item.name) === route.params.folderName)
        : undefined)
}

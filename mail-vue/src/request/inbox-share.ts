import type { ShareCreateDto, ShareListDto } from '@entity/dto/inbox-share'
import type { InboxShare } from '@entity/vo/inbox-share'
import http from '@/axios/index'

export const listShares = (params: ShareListDto) =>
  http.get<{ items: InboxShare[], total: number }>('/inbox-shares/list', { params })
export const createShares = (data: ShareCreateDto) => http.post<InboxShare[]>('/inbox-shares/create', data)
export const rotateShare = (id: number, hours: ShareCreateDto['hours']) =>
  http.post<InboxShare>('/inbox-shares/rotate', { id, hours })
export const revokeShare = (id: number) => http.delete('/inbox-shares/revoke', { params: { id } })

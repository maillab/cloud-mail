export interface ApiResult<T = unknown> {
  code: number;
  message: string;
  data: T;
}

export interface PageResult<T> {
  list: T[];
  total: number;
}

export interface UserRow {
  userId: number;
  email: string;
  type: number;
  status: number;
  createTime?: string | null;
  sendCount?: string | number | null;
  name?: string | null;
  avatar?: string | null;
}

export interface AccountRow {
  accountId: number;
  userId?: number;
  email: string;
  name?: string | null;
  sort?: number | string | null;
  isDel?: number;
  allReceive?: number;
}

export interface FolderRow {
  folderId: number;
  name: string;
}

export interface EmailRow {
  emailId: number;
  accountId?: number | null;
  folderId?: number | null;
  senderEmail?: string | null;
  name?: string | null;
  subject?: string | null;
  summary?: string | null;
  message?: string | null;
  unread?: number;
  isDel?: number;
  createTime?: string | null;
  [key: string]: unknown;
}

export interface EmailDetail extends EmailRow {
  content?: string | null;
  text?: string | null;
  attList?: AttachmentRow[];
}

export interface AttachmentRow {
  attId?: number;
  emailId?: number;
  name?: string;
  key?: string;
  size?: number;
  type?: string;
  [key: string]: unknown;
}

export interface SearchParams {
  text?: string;
  type?: string;
  startDate?: string;
  endDate?: string;
}

export interface EmailListParams extends SearchParams {
  emailId?: number;
  folderId?: number;
  accountId?: number;
  size?: number;
  lastSort?: string | number;
}

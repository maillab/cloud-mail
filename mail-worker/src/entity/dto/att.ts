import type { AttInto } from '../att';

// 上传附件可以携带二进制内容，也可引用已有的存储键。
export interface AttachmentDto extends Partial<Omit<AttInto, 'type' | 'related'>> {
	type?: string | number;
	related?: boolean | string;
	contentType?: string;
	content?: string | ArrayBuffer | Uint8Array;
	buff?: ArrayBuffer | Uint8Array;
}

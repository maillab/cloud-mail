import type { AttachmentDto } from '../dto/att';

// 正文图片和渠道附件转换结果。
export interface InlineHtmlVo {
	imageDataList: AttachmentDto[];
	html: string;
}

export interface BinaryAttachmentVo extends AttachmentDto {
	content: ArrayBuffer;
}

export type CloudflareAttachmentVo = {
	content: ArrayBuffer;
	filename: string;
	type: string;
} & (
	| { disposition: 'inline'; contentId: string }
	| { disposition: 'attachment'; contentId?: never }
);

import { z } from 'zod';

// 图片代理继续使用原有的正整数长度限制。
export const proxyDto = z.object({
	url: z.string().min(1),
	emailId: z.string().regex(/^[1-9]\d{0,12}$/).transform(Number)
});

export const realtimeDto = z.object({
	token: z.string().optional(),
	scope: z.string().optional()
});

export type ProxyDto = z.infer<typeof proxyDto>;
export type RealtimeDto = z.infer<typeof realtimeDto>;

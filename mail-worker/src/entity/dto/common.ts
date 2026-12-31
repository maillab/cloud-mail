import { z } from 'zod';
// 先限定十进制整数，避免空字符串、布尔值和 null 被转换成有效 ID。
export const integer = z.union([z.number(), z.string().regex(/^-?\d+$/)]).pipe(z.coerce.number<string | number>().int());
export const id = integer.pipe(z.int().positive());
export const cursor = integer.pipe(z.int().nonnegative());
export const flag = integer.pipe(z.union([z.literal(0), z.literal(1)]));

// 批量操作兼容 URL 中的逗号列表和 JSON 数组。
export const ids = z.union([
	z.string().transform(value => value.split(',')),
	z.array(z.union([z.number(), z.string()]))
]).pipe(z.array(id).min(1));

export const pageSize = (limit: number, fallback = limit) =>
	id.transform(value => Math.min(value, limit)).default(fallback);

export const pageDto = z.object({
	num: id.default(1),
	size: pageSize(50)
});

export type PageDto = z.infer<typeof pageDto>;

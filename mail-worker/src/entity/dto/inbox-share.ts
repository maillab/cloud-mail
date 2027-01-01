import { z } from 'zod';
import { id, pageDto } from './common';

const duration = z.union([z.literal(1), z.literal(24), z.literal(168), z.literal(720)]);
export const shareListDto = pageDto.extend({ search: z.string().trim().max(254).default('') });
export const shareCreateDto = z.union([
	z.strictObject({ addresses: z.array(z.string().trim().toLowerCase().max(254).email()).min(1).max(50), hours: duration }),
	z.strictObject({ domain: z.string().trim().toLowerCase().max(253), count: z.int().min(1).max(50), hours: duration })
]);
export const shareIdDto = z.object({ id });
export const shareRotateDto = shareIdDto.extend({ hours: duration });

export type ShareListDto = z.infer<typeof shareListDto>;
export type ShareCreateDto = z.infer<typeof shareCreateDto>;

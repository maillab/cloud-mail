import { z } from 'zod';
// 时区名称由运行环境校验。
export const analysisDto = z.object({
	timeZone: z.string().refine(value => {
		try {
			new Intl.DateTimeFormat('en', { timeZone: value });
			return true;
		} catch {
			return false;
		}
	}).optional()
});

export type AnalysisDto = z.infer<typeof analysisDto>;

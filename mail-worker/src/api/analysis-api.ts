import { zValidator } from '../hono/validator';
import { analysisDto } from '../entity/dto/analysis';
import app from '../hono/hono';
import analysisService from '../service/analysis-service';
import result from '../model/result';

// 统计接口。

// 获取图表数据。
app.get('/analysis/echarts', zValidator('query', analysisDto), async (c) => {
	const data = await analysisService.echarts(c, c.req.valid('query'));
	return c.json(result.ok(data));
})

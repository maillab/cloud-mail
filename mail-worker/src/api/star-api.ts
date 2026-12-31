import { zValidator } from '../hono/validator';
import { emailIdDto, starListDto } from '../entity/dto/email';
import app from '../hono/hono';
import starService from '../service/star-service';
import userContext from '../security/user-context';
import result from '../model/result';

// 星标接口。

// 新增记录。
app.post('/star/add', zValidator('json', emailIdDto), async (c) => {
	await starService.add(c, c.req.valid('json'), userContext.getUserId(c));
	return c.json(result.ok());
});

// 查询列表。
app.get('/star/list', zValidator('query', starListDto), async (c) => {
	const data = await starService.list(c, c.req.valid('query'), userContext.getUserId(c));
	return c.json(result.ok(data));
});

// 取消星标。
app.delete('/star/cancel', zValidator('query', emailIdDto), async (c) => {
	await starService.cancel(c, c.req.valid('query'), userContext.getUserId(c));
	return c.json(result.ok());
});

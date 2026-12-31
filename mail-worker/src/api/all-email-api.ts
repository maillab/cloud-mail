import { zValidator } from '../hono/validator';
import { emailIdDto, allEmailListDto, emailIdsDto, emailBatchDeleteDto, allEmailLatestDto } from '../entity/dto/email';
import app from '../hono/hono';
import emailService from '../service/email-service';
import result from '../model/result';

// 管理端邮件接口。

// 获取邮件详情。
app.get('/allEmail/message', zValidator('query', emailIdDto), async (c) => {
	const data = await emailService.message(c, c.req.valid('query').emailId, { admin: true });
	c.header('Cache-Control', 'private, max-age=3600');
	c.header('Vary', 'Authorization', { append: true });
	return c.json(result.ok(data));
});

// 查询列表。
app.get('/allEmail/list', zValidator('query', allEmailListDto), async (c) => {
	const data = await emailService.allList(c, c.req.valid('query'));
	return c.json(result.ok(data));
})

// 删除记录。
app.delete('/allEmail/delete', zValidator('query', emailIdsDto), async (c) => {
	await emailService.physicsDelete(c, c.req.valid('query'));
	return c.json(result.ok());
})

// 按条件批量删除。
app.delete('/allEmail/batchDelete', zValidator('query', emailBatchDeleteDto), async (c) => {
	await emailService.batchDelete(c, c.req.valid('query'));
	return c.json(result.ok());
})

// 拉取最新邮件。
app.get('/allEmail/latest', zValidator('query', allEmailLatestDto), async (c) => {
	const list = await emailService.allEmailLatest(c, c.req.valid('query'));
	return c.json(result.ok(list));
})

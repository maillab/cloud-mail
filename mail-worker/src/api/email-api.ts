import { zValidator } from '../hono/validator';
import { emailIdDto, emailListDto, emailLatestDto, emailIdsDto, emailSendDto, emailReadDto } from '../entity/dto/email';
import app from '../hono/hono';
import emailService from '../service/email-service';
import result from '../model/result';
import userContext from '../security/user-context';
import attService from '../service/att-service';

// 邮件接口。

// 获取邮件详情。
app.get('/email/message', zValidator('query', emailIdDto), async (c) => {
	const data = await emailService.message(c, c.req.valid('query').emailId, { userId: userContext.getUserId(c) });
	c.header('Cache-Control', 'private, max-age=3600');
	c.header('Vary', 'Authorization', { append: true });
	return c.json(result.ok(data));
});

// 查询列表。
app.get('/email/list', zValidator('query', emailListDto), async (c) => {
	const data = await emailService.list(c, c.req.valid('query'), userContext.getUserId(c));
	return c.json(result.ok(data));
});

// 拉取最新邮件。
app.get('/email/latest', zValidator('query', emailLatestDto), async (c) => {
	const list = await emailService.latest(c, c.req.valid('query'), userContext.getUserId(c));
	return c.json(result.ok(list));
});

// 恢复记录。
app.put('/email/restore', zValidator('json', emailIdsDto), async (c) => {
	await emailService.restore(c, c.req.valid('json'), userContext.getUserId(c));
	return c.json(result.ok());
});

// 彻底删除回收站邮件。
app.delete('/email/trashDelete', zValidator('query', emailIdsDto), async (c) => {
	await emailService.trashDelete(c, c.req.valid('query'), userContext.getUserId(c));
	return c.json(result.ok());
});

// 删除记录。
app.delete('/email/delete', zValidator('query', emailIdsDto), async (c) => {
	await emailService.delete(c, c.req.valid('query'), userContext.getUserId(c));
	return c.json(result.ok());
});

// 查询附件。
app.get('/email/attList', zValidator('query', emailIdDto), async (c) => {
	const attList = await attService.list(c, c.req.valid('query'), userContext.getUserId(c));
	return c.json(result.ok(attList));
});

// 发送邮件。
app.post('/email/send', zValidator('json', emailSendDto), async (c) => {
	const email = await emailService.send(c, c.req.valid('json'), userContext.getUserId(c));
	return c.json(result.ok(email));
});

// 设置已读状态。
app.put('/email/read', zValidator('json', emailReadDto), async (c) => {
	await emailService.read(c, c.req.valid('json'), userContext.getUserId(c));
	return c.json(result.ok());
})


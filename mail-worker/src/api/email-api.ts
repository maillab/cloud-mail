import type { EmailIdsDto, EmailReadDto, EmailSendDto } from '../entity/dto/email';
import app from '../hono/hono';
import emailService from '../service/email-service';
import result from '../model/result';
import userContext from '../security/user-context';
import attService from '../service/att-service';

// 邮件接口。

// 获取邮件详情。
app.get('/email/message', async (c) => {
	const data = await emailService.message(c, c.req.query('emailId'), { userId: userContext.getUserId(c) });
	c.header('Cache-Control', 'private, max-age=3600');
	c.header('Vary', 'Authorization', { append: true });
	return c.json(result.ok(data));
});

// 查询列表。
app.get('/email/list', async (c) => {
	const data = await emailService.list(c, c.req.query(), userContext.getUserId(c));
	return c.json(result.ok(data));
});

// 拉取最新邮件。
app.get('/email/latest', async (c) => {
	const list = await emailService.latest(c, { ...c.req.query(), emailId: c.req.query('emailId'), accountId: c.req.query('accountId') }, userContext.getUserId(c));
	return c.json(result.ok(list));
});

// 恢复记录。
app.put('/email/restore', async (c) => {
	await emailService.restore(c, await c.req.json<EmailIdsDto>(), userContext.getUserId(c));
	return c.json(result.ok());
});

// 彻底删除回收站邮件。
app.delete('/email/trashDelete', async (c) => {
	await emailService.trashDelete(c, { emailIds: c.req.query('emailIds') }, userContext.getUserId(c));
	return c.json(result.ok());
});

// 删除记录。
app.delete('/email/delete', async (c) => {
	await emailService.delete(c, { emailIds: c.req.query('emailIds') }, userContext.getUserId(c));
	return c.json(result.ok());
});

// 查询附件。
app.get('/email/attList', async (c) => {
	const attList = await attService.list(c, { emailId: Number(c.req.query('emailId')) }, userContext.getUserId(c));
	return c.json(result.ok(attList));
});

// 发送邮件。
app.post('/email/send', async (c) => {
	const email = await emailService.send(c, await c.req.json<EmailSendDto>(), userContext.getUserId(c));
	return c.json(result.ok(email));
});

// 设置已读状态。
app.put('/email/read', async (c) => {
	await emailService.read(c, await c.req.json<EmailReadDto>(), userContext.getUserId(c));
	return c.json(result.ok());
})


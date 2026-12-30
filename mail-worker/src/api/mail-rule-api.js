import app from '../hono/hono';
import result from '../model/result';
import mailRuleService from '../service/mail-rule-service';
import userContext from '../security/user-context';

app.get('/mailRule/list', async (c) => {
	const data = await mailRuleService.list(c, userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.post('/mailRule/add', async (c) => {
	const ruleId = await mailRuleService.add(c, userContext.getUserId(c), await c.req.json());
	return c.json(result.ok({ ruleId }));
});

app.put('/mailRule/update', async (c) => {
	await mailRuleService.update(c, userContext.getUserId(c), await c.req.json());
	return c.json(result.ok());
});

app.delete('/mailRule/delete', async (c) => {
	await mailRuleService.delete(c, userContext.getUserId(c), c.req.query('ruleId'));
	return c.json(result.ok());
});

app.put('/mailRule/sort', async (c) => {
	await mailRuleService.sort(c, userContext.getUserId(c), await c.req.json());
	return c.json(result.ok());
});

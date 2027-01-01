import app from '../hono/hono';
import { current } from '../hono/context';
import { zValidator } from '../hono/validator';
import { shareCreateDto, shareIdDto, shareListDto, shareRotateDto } from '../entity/dto/inbox-share';
import BizError from '../error/biz-error';
import { t } from '../i18n/i18n';
import result from '../model/result';
import { createShares, listShares, revokeShare, rotateShare } from '../service/inbox-share-service';

// Registered after the normal session middleware. A delegated settings role cannot share mail.
app.use('/inbox-shares/*', async (c, next) => {
	if (!c.env.admin || c.get('user')?.email !== c.env.admin) throw new BizError(t('unauthorized'), 403);
	c.header('Cache-Control', 'private, no-store');
	await next();
});

app.get('/inbox-shares/list', zValidator('query', shareListDto), async c =>
	c.json(result.ok(await listShares(c.req.valid('query')))));

app.post('/inbox-shares/create', zValidator('json', shareCreateDto), async c =>
	c.json(result.ok(await createShares(c.req.valid('json'), current().setting?.domainList ?? []))));

app.post('/inbox-shares/rotate', zValidator('json', shareRotateDto), async c => {
	const { id, hours } = c.req.valid('json');
	return c.json(result.ok(await rotateShare(id, hours)));
});

app.delete('/inbox-shares/revoke', zValidator('query', shareIdDto), async c => {
	await revokeShare(c.req.valid('query').id);
	return c.json(result.ok());
});

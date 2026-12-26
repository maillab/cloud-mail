import app from '../hono/hono';
import folderService from '../service/folder-service';
import result from '../model/result';
import userContext from '../security/user-context';

app.get('/folder/list', async c => {
	return c.json(result.ok(await folderService.list(c, userContext.getUserId(c))));
});

app.post('/folder/add', async c => {
	const { name } = await c.req.json();
	const folderId = await folderService.save(c, userContext.getUserId(c), name);
	return c.json(result.ok(folderId));
});

app.put('/folder/update', async c => {
	const { name, folderId } = await c.req.json();
	await folderService.save(c, userContext.getUserId(c), name, Number(folderId));
	return c.json(result.ok());
});

app.put('/folder/sort', async c => {
	await folderService.sort(c, userContext.getUserId(c), await c.req.json());
	return c.json(result.ok());
});

app.delete('/folder/delete', async c => {
	await folderService.delete(c, userContext.getUserId(c), Number(c.req.query('folderId')));
	return c.json(result.ok());
});

app.put('/email/move', async c => {
	const ids = await folderService.move(c, userContext.getUserId(c), await c.req.json());
	return c.json(result.ok(ids));
});

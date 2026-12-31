import type { FolderAddDto, FolderUpdateDto, FolderSortDto, FolderMoveDto } from '../entity/dto/folder';
import app from '../hono/hono';
import folderService from '../service/folder-service';
import result from '../model/result';
import userContext from '../security/user-context';

// 文件夹接口。

// 查询列表。
app.get('/folder/list', async c => {
	return c.json(result.ok(await folderService.list(c, userContext.getUserId(c))));
});

// 新增记录。
app.post('/folder/add', async c => {
	const { name } = await c.req.json<FolderAddDto>();
	const folderId = await folderService.save(c, { name }, userContext.getUserId(c));
	return c.json(result.ok(folderId));
});

// 更新记录。
app.put('/folder/update', async c => {
	const { name, folderId } = await c.req.json<FolderUpdateDto>();
	await folderService.save(c, { name, folderId: Number(folderId) }, userContext.getUserId(c));
	return c.json(result.ok());
});

// 调整文件夹顺序。
app.put('/folder/sort', async c => {
	await folderService.sort(c, await c.req.json<FolderSortDto>(), userContext.getUserId(c));
	return c.json(result.ok());
});

// 删除记录。
app.delete('/folder/delete', async c => {
	await folderService.delete(c, Number(c.req.query('folderId')), userContext.getUserId(c));
	return c.json(result.ok());
});

// 移动邮件到目标文件夹。
app.put('/email/move', async c => {
	const ids = await folderService.move(c, await c.req.json<FolderMoveDto>(), userContext.getUserId(c));
	return c.json(result.ok(ids));
});

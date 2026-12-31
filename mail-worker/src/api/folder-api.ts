import { userId } from '../hono/context';
import { zValidator } from '../hono/validator';
import { folderAddDto, folderUpdateDto, folderSortDto, folderIdDto, folderMoveDto } from '../entity/dto/folder';
import app from '../hono/hono';
import folderService from '../service/folder-service';
import result from '../model/result';

// 文件夹接口。

// 查询列表。
app.get('/folder/list', async c => {
	return c.json(result.ok(await folderService.list(userId())));
});

// 新增记录。
app.post('/folder/add', zValidator('json', folderAddDto), async c => {
	const folderId = await folderService.save(c.req.valid('json'), userId());
	return c.json(result.ok(folderId));
});

// 更新记录。
app.put('/folder/update', zValidator('json', folderUpdateDto), async c => {
	await folderService.save(c.req.valid('json'), userId());
	return c.json(result.ok());
});

// 调整文件夹顺序。
app.put('/folder/sort', zValidator('json', folderSortDto), async c => {
	await folderService.sort(c.req.valid('json'), userId());
	return c.json(result.ok());
});

// 删除记录。
app.delete('/folder/delete', zValidator('query', folderIdDto), async c => {
	await folderService.delete(c.req.valid('query').folderId, userId());
	return c.json(result.ok());
});

// 移动邮件到目标文件夹。
app.put('/email/move', zValidator('json', folderMoveDto), async c => {
	const ids = await folderService.move(c.req.valid('json'), userId());
	return c.json(result.ok(ids));
});

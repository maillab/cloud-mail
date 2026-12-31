import { zValidator } from '../hono/validator';
import { roleAddDto, roleIdDto, roleSetDto } from '../entity/dto/role';
import app from '../hono/hono';
import roleService from '../service/role-service';
import userContext from '../security/user-context';
import result from '../model/result';
import permService from '../service/perm-service';

// 角色权限接口。

// 新增记录。
app.post('/role/add', zValidator('json', roleAddDto), async (c) => {
	await roleService.add(c, c.req.valid('json'), userContext.getUserId(c));
	return c.json(result.ok());
});

// 切换默认角色。
app.put('/role/setDefault', zValidator('json', roleIdDto), async (c) => {
	await roleService.setDefault(c, c.req.valid('json'));
	return c.json(result.ok());
});

// 更新配置。
app.put('/role/set', zValidator('json', roleSetDto), async (c) => {
	await roleService.setRole(c, c.req.valid('json'));
	return c.json(result.ok());
});

// 获取权限树。
app.get('/role/tree', async (c) => {
	const tree = await permService.tree(c);
	return c.json(result.ok(tree));
});

// 删除记录。
app.delete('/role/delete', zValidator('query', roleIdDto), async (c) => {
	await roleService.delete(c, c.req.valid('query'));
	return c.json(result.ok());
});

// 查询列表。
app.get('/role/list', async (c) => {
	const roleList = await roleService.roleList(c);
	return c.json(result.ok(roleList));
});

// 列出可选角色。
app.get('/role/selectUse', async (c) => {
	const roleList = await roleService.roleSelectUse(c);
	return c.json(result.ok(roleList));
});




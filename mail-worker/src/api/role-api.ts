import type { RoleAddDto, RoleSetDto, RoleIdDto } from '../entity/dto/role';
import app from '../hono/hono';
import roleService from '../service/role-service';
import userContext from '../security/user-context';
import result from '../model/result';
import permService from '../service/perm-service';

// 角色权限接口。

// 新增记录。
app.post('/role/add', async (c) => {
	await roleService.add(c, await c.req.json<RoleAddDto>(), userContext.getUserId(c));
	return c.json(result.ok());
});

// 切换默认角色。
app.put('/role/setDefault', async (c) => {
	await roleService.setDefault(c, await c.req.json<RoleIdDto>());
	return c.json(result.ok());
});

// 更新配置。
app.put('/role/set', async (c) => {
	await roleService.setRole(c, await c.req.json<RoleSetDto>());
	return c.json(result.ok());
});

// 获取权限树。
app.get('/role/tree', async (c) => {
	const tree = await permService.tree(c);
	return c.json(result.ok(tree));
});

// 删除记录。
app.delete('/role/delete', async (c) => {
	await roleService.delete(c, { roleId: Number(c.req.query('roleId')) });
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




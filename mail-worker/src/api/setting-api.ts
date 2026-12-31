import { zValidator } from '../hono/validator';
import { settingDto, backgroundDto, blacklistDto } from '../entity/dto/setting';
import app from '../hono/hono';
import result from '../model/result';
import settingService from '../service/setting-service';

// 系统配置接口。

// 更新配置。
app.put('/setting/set', zValidator('json', settingDto), async (c) => {
	await settingService.set(c, c.req.valid('json'));
	return c.json(result.ok());
});

// 读取后台设置。
app.get('/setting/query', async (c) => {
	const setting = await settingService.get(c);
	return c.json(result.ok(setting));
});

// 读取公开配置。
app.get('/setting/websiteConfig', async (c) => {
	const setting = await settingService.websiteConfig(c);
	return c.json(result.ok(setting));
})

// 设置背景图。
app.put('/setting/setBackground', zValidator('json', backgroundDto), async (c) => {
	const key = await settingService.setBackground(c, c.req.valid('json'));
	return c.json(result.ok(key));
});

// 移除背景图。
app.delete('/setting/deleteBackground', async (c) => {
	await settingService.deleteBackground(c);
	return c.json(result.ok());
});

// 保存黑名单。
app.put('/setting/setBlacklist', zValidator('json', blacklistDto), async (c) => {
	const setting = await settingService.setBlacklist(c, c.req.valid('json'));
	return c.json(result.ok(setting));
})


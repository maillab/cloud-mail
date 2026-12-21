import app from '../hono/hono';
import result from '../model/result';
import settingService from '../service/setting-service';
import { translateMail } from '../service/translation-service';
import { cleanTranslations } from '../service/translation-cache';

function handler(scope) {
	return async c => {
		const { translation } = await settingService.query(c);
		const params = scope === 'test' ? {} : await c.req.json();
		const data = await translateMail(c, translation, params, scope);
		c.header('Cache-Control', 'private, no-store');
		return c.json(result.ok(data));
	};
}

app.post('/email/translate', handler('personal'));
app.post('/allEmail/translate', handler('all'));
app.post('/setting/testTranslation', handler('test'));
app.delete('/setting/translationCache', async c => {
	await c.env.db.prepare('UPDATE translation_cache SET expires = 0 WHERE expires > 0').run();
	await cleanTranslations(c.env);
	return c.json(result.ok());
});

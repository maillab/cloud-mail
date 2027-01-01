import type { Context } from 'hono';
import app from '../hono/hono';
import { t } from '../i18n/i18n';

const notice = (c: Context) => c.text(t('autoInitNotice'));

app.get('/init/*', notice);
app.get('/int/*', notice);

import app from '../hono/hono';
import { t } from '../i18n/i18n';

const notice = c => c.text(t('autoInitNotice'));

app.get('/init/*', notice);
app.get('/int/*', notice);

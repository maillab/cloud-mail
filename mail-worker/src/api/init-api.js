import app from '../hono/hono';
import { t } from '../i18n/i18n';

app.get('/int/*', c => c.text(t('autoInitNotice')));

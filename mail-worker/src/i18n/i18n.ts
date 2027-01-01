import i18next from 'i18next';
import zh from './zh.js'
import en from './en.js'
import zhTW from './zh-TW.js'
import { resolveLanguage } from './language';
import { request } from '../hono/storage';

const resources = {
	en: {
		translation: en
	},
	zh: {
		translation: zh,
	},
	'zh-TW': {
		translation: zhTW,
	},
};

i18next.init({
	fallbackLng: 'en',
	resources,
});

export const t = (key: string, values?: Record<string, unknown>): string => {
	const lang = resolveLanguage(request()?.header('accept-language'));
	return i18next.t(key, { ...values, lng: lang });
}

export default i18next;

import i18next from 'i18next';
import zh from './zh.js'
import en from './en.js'
import { request } from '../hono/storage';

const resources = {
	en: {
		translation: en
	},
	zh: {
		translation: zh,
	},
};

i18next.init({
	fallbackLng: 'en',
	resources,
});

export const t = (key: string, values?: Record<string, unknown>): string => {
	const lang = request()?.header('accept-language')?.split(/[-,;]/, 1)[0].trim().toLowerCase() || 'en';
	return i18next.t(key, { ...values, lng: lang });
}

export default i18next;

import i18next from './resources.js';
import { resolveLanguage } from './language.js';

// Resolve the language only for this response, never on the shared i18next instance.
export function translatorFor(c) {
	return i18next.getFixedT(resolveLanguage(c.req.header('accept-language')));
}

// BizError can be raised in helpers without a request context. Translate it at the HTTP boundary.
export function t(key, values) {
	return (translate = i18next.t) => translate(key, values);
}

export default i18next;

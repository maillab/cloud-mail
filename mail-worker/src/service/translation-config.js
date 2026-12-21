export const languages = {
	'zh-CN': 'Simplified Chinese', 'zh-TW': 'Traditional Chinese', en: 'English',
	ja: 'Japanese', ko: 'Korean', ru: 'Russian', fr: 'French', de: 'German', es: 'Spanish'
};

const defaults = {
	enabled: true, auto: false, target: 'zh-CN', mode: 'translated', skipSame: true,
	cache: true, days: 30, maxChars: 30000, daily: 100, model: '@cf/google/gemma-4-26b-a4b-it'
};

export function translationConfig(value = {}) {
	if (typeof value === 'string') value = JSON.parse(value);
	if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError();
	const config = { ...defaults };
	for (const key of Object.keys(defaults)) {
		if (Object.hasOwn(value, key)) {
			if (typeof value[key] !== typeof defaults[key]) throw new TypeError();
			config[key] = value[key];
		}
	}
	const inRange = (n, max) => Number.isInteger(n) && n >= 1 && n <= max;
	if (!Object.hasOwn(languages, config.target) || !['translated', 'both'].includes(config.mode)
		|| !inRange(config.days, 365) || !inRange(config.daily, 10000) || !inRange(config.maxChars, 60000)
		|| !/^@cf\/[\w.-]+\/[\w.-]{1,100}$/.test(config.model)) throw new RangeError();
	return config;
}

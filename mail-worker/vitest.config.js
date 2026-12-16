import { cloudflareTest } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	plugins: [
		cloudflareTest({
			config: false,
			miniflare: {
				compatibilityDate: '2025-06-04',
				compatibilityFlags: ['nodejs_compat'],
				d1Databases: ['db'],
				kvNamespaces: ['kv']
			}
		})
	]
});

import { defineConfig } from 'vitest/config';
import { cloudflareTest } from '@cloudflare/vitest-plugin';

export default defineConfig({
	plugins: [
		cloudflareTest({
			remoteBindings: false,
			wrangler: {
				configPath: './wrangler-test.toml'
			}
		})
	],
	test: {
		include: ['test/**/*.spec.js']
	}
});

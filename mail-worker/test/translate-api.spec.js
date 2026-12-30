import { describe, it, expect } from 'vitest';
import app from '../src/hono/hono';
import '../src/api/translate-api';

describe('email translation API route', () => {
	it('registers POST /email/translate', () => {
		const route = app.routes.find(item => item.method === 'POST' && item.path === '/email/translate');
		expect(route).toBeTruthy();
	});
});

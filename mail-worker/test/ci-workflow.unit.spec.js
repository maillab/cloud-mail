import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(process.cwd(), '..');
const workflow = readFileSync(resolve(root, '.github/workflows/deploy-cloudflare.yml'), 'utf8');
const generatedConfig = readFileSync(resolve(process.cwd(), 'wrangler-action.toml'), 'utf8');
const trackedConfig = readFileSync(resolve(process.cwd(), 'wrangler.toml'), 'utf8');

const SENSITIVE = ['JWT_SECRET', 'JWT_SECRET_PREVIOUS', 'PASSWORD', 'CLOUDFLARE_API_TOKEN',
	'ENCRYPTION_KEY', 'PROXY_SIGNING_KEY', 'INIT_SECRET', 'RESEND_WEBHOOK_SECRET'];

describe('deployment workflow supply chain', () => {
	it('uses no third-party action that is not pinned to a full commit SHA', () => {
		const uses = [...workflow.matchAll(/^\s*uses:\s*(\S+)/gm)].map(m => m[1]);
		expect(uses.length).toBeGreaterThan(0);
		for (const ref of uses) {
			expect(ref, `${ref} must be pinned to a 40-character commit SHA`).toMatch(/@[0-9a-f]{40}$/);
		}
	});

	it('does not run the unpinned third-party run-deleter with deployment secrets', () => {
		expect(workflow).not.toMatch(/delete-workflow-runs/i);
		expect(workflow).not.toMatch(/@(main|master|latest)\b/);
	});

	it('limits the workflow token to read-only repository access', () => {
		expect(workflow).toMatch(/^permissions:\s*\n\s+contents:\s*read/m);
	});
});

describe('credentials are never plain text', () => {
	it('reads every sensitive value from GitHub secrets only, never repository variables', () => {
		for (const name of SENSITIVE) {
			const line = workflow.split('\n').find(l => new RegExp(`^\\s+${name}:`).test(l));
			if (!line) continue;
			expect(line, `${name} must come from secrets.*`).toMatch(/\$\{\{\s*secrets\.[A-Z_]+\s*\}\}/);
			expect(line, `${name} must not fall back to vars.*`).not.toMatch(/vars\./);
		}
	});

	it('no longer aliases the signing secret to a repository variable for rotation', () => {
		expect(workflow).not.toMatch(/JWT_SECRET_PREVIOUS:\s*\$\{\{\s*vars\./);
	});

	it('does not template credentials into the generated Wrangler [vars] block', () => {
		const vars = generatedConfig.split(/\[vars\]/)[1]?.split(/\n\[/)[0] ?? '';
		for (const key of ['password', 'jwt_secret', 'jwt_secret_previous', 'encryption_key', 'init_secret']) {
			expect(vars).not.toMatch(new RegExp(`^\\s*${key}\\s*=`, 'm'));
		}
		const python = workflow.slice(workflow.indexOf('python3'), workflow.indexOf('Set up KV database'));
		expect(python).not.toMatch(/JWT_SECRET|PASSWORD/);
	});

	it('uploads credentials as encrypted Worker secrets together with the deploy and cleans up', () => {
		expect(workflow).toMatch(/wrangler deploy[^\n]*--secrets-file/);
		expect(workflow).toMatch(/if:\s*always\(\)[\s\S]*rm -f[^\n]*\.worker-secrets\.json/);
		expect(readFileSync(resolve(root, '.gitignore'), 'utf8')).toContain('.worker-secrets.json');
	});

	it('the committed local config carries no credential values', () => {
		const active = trackedConfig.split('\n').filter(l => !l.trim().startsWith('#')).join('\n');
		expect(active).not.toMatch(/^\s*(jwt_secret|password|jwt_secret_previous|encryption_key|init_secret)\s*=/m);
	});
});

import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { getPlatformProxy } from 'wrangler';
import worker from '../src/index';
import { emailConst, isDel, settingConst } from '../src/const/entity-const';
import { dbInit } from '../src/init/init';
import accountService from '../src/service/account-service';
import analysisService from '../src/service/analysis-service';
import emailService from '../src/service/email-service';
import oauthService from '../src/service/oauth-service';
import settingService from '../src/service/setting-service';
import userService from '../src/service/user-service';
import verifyRecordService from '../src/service/verify-record-service';
import webhookService from '../src/service/webhook-service';

vi.mock('../src/websocket/hub', () => ({ MailHub: class {} }));

const from = 'sender@example.test';
const to = 'inbox@example.test';

function message(withAttachments = true) {
	const body = withAttachments ? [
		'Content-Type: multipart/mixed; boundary="example-boundary"',
		'',
		'--example-boundary',
		'Content-Type: text/plain; charset=utf-8',
		'',
		'Mail body',
		...['one', 'two'].flatMap(name => [
			'--example-boundary',
			'Content-Type: text/plain',
			`Content-Disposition: attachment; filename="${name}.txt"`,
			'',
			name,
		]),
		'--example-boundary--',
	] : ['Content-Type: text/plain; charset=utf-8', '', 'Mail body'];

	return {
		from,
		to,
		raw: new Response([
			`From: ${from}`,
			`To: ${to}`,
			'Subject: Local receive test',
			'Message-ID: <receive-test@example.test>',
			'MIME-Version: 1.0',
			...body,
			'',
		].join('\r\n')).body,
		setReject: vi.fn(),
		forward: vi.fn(),
	};
}

describe('inbound attachment persistence', () => {
	let platform, env, notify, put, bindings, ctx, webhook;

	const listMail = async () => (await env.db.prepare(
		'SELECT email_id, status, is_del FROM email ORDER BY email_id'
	).all()).results;

	const listAttachments = async () => (await env.db.prepare(
		'SELECT email_id, filename, key FROM attachments ORDER BY att_id'
	).all()).results;

	beforeAll(async () => {
		platform = await getPlatformProxy({
			configPath: fileURLToPath(new URL('./wrangler.toml', import.meta.url)),
			envFiles: [],
			persist: false,
			remoteBindings: false,
		});
		env = platform.env;
		await dbInit.intDB({ env });
		await dbInit.v2_5DB({ env });
		await dbInit.v3_0DB({ env });
		await dbInit.v3_4DB({ env });
	});

	afterAll(async () => {
		await platform?.dispose();
	});

	beforeEach(async () => {
		await env.db.batch([
			env.db.prepare('DROP TRIGGER IF EXISTS fail_receive_update'),
			env.db.prepare('DELETE FROM attachments'),
			env.db.prepare('DELETE FROM email'),
		]);
		const { objects } = await env.r2.list();
		if (objects.length) {
			await env.r2.delete(objects.map(({ key }) => key));
		}
		vi.spyOn(settingService, 'query').mockResolvedValue({
			aiCode: settingConst.aiCode.CLOSE,
			noRecipient: settingConst.noRecipient.OPEN,
			forwardStatus: settingConst.forwardStatus.OPEN,
			forwardEmail: 'forward@example.test',
			webhookStatus: settingConst.webhookStatus.OPEN,
			webhookUrl: 'https://webhook.example.test/',
		});
		vi.spyOn(accountService, 'selectByEmailIncludeDel').mockResolvedValue({ accountId: 10, userId: 20 });
		vi.spyOn(userService, 'selectByIdIncludeDel').mockResolvedValue({ email: to });
		vi.spyOn(console, 'error').mockImplementation(() => {});
		webhook = vi.spyOn(webhookService, 'sendEmail').mockResolvedValue();
		notify = vi.fn().mockResolvedValue();
		put = vi.fn((...args) => env.r2.put(...args));
		bindings = { db: env.db, r2: { put }, admin: to, ws: { getByName: () => ({ notify }) } };
		ctx = { waitUntil: vi.fn() };
	});

	afterEach(() => vi.restoreAllMocks());

	it('publishes mail, attachment indexes and downloadable objects together', async () => {
		await worker.email(message(), bindings, ctx);

		const [mail] = await listMail();
		expect(mail).toMatchObject({ status: emailConst.status.RECEIVE, is_del: isDel.NORMAL });
		const attachments = await listAttachments();
		expect(attachments.map(({ email_id, filename }) => ({ email_id, filename }))).toEqual([
			{ email_id: mail.email_id, filename: 'one.txt' },
			{ email_id: mail.email_id, filename: 'two.txt' },
		]);
		expect(await (await env.r2.get(attachments[0].key)).text()).toBe('one\n');
		expect(await (await env.r2.get(attachments[1].key)).text()).toBe('two\n');
		expect(notify).toHaveBeenCalledTimes(2);
		expect(webhook).toHaveBeenCalledOnce();
	});

	it('retries a failed object write without duplicating mail or attachment rows', async () => {
		put.mockImplementationOnce((...args) => env.r2.put(...args))
			.mockRejectedValueOnce(new Error('temporary storage failure'));

		await worker.email(message(), bindings, ctx);

		expect(put).toHaveBeenCalledTimes(3);
		expect(put.mock.calls[1][0]).toBe(put.mock.calls[2][0]);
		expect(await listMail()).toEqual([
			expect.objectContaining({ status: emailConst.status.RECEIVE, is_del: isDel.NORMAL }),
		]);
		expect(await listAttachments()).toHaveLength(2);
		expect(webhook).toHaveBeenCalledOnce();
	});

	it('keeps incomplete mail hidden and does not forward it even after maintenance', async () => {
		put.mockImplementationOnce((...args) => env.r2.put(...args))
			.mockRejectedValue(new Error('attachment storage unavailable'));
		const delivery = message();

		await expect(worker.email(delivery, bindings, ctx)).rejects.toThrow('attachment storage unavailable');

		vi.spyOn(verifyRecordService, 'clearRecord').mockResolvedValue();
		vi.spyOn(userService, 'resetDaySendCount').mockResolvedValue();
		vi.spyOn(emailService, 'autoClean').mockResolvedValue();
		vi.spyOn(analysisService, 'refreshEchartsCache').mockResolvedValue();
		vi.spyOn(oauthService, 'clearNoBindOathUser').mockResolvedValue();
		await worker.scheduled({ cron: '0 0 * * *' }, bindings, ctx);

		expect(put).toHaveBeenCalledTimes(3);
		expect(await listMail()).toEqual([
			expect.objectContaining({ status: emailConst.status.SAVING, is_del: isDel.DELETE }),
		]);
		expect(await listAttachments()).toEqual([]);
		expect(notify).not.toHaveBeenCalled();
		expect(delivery.forward).not.toHaveBeenCalled();
		expect(webhook).not.toHaveBeenCalled();
	});

	it('rolls back the attachment index if the final status update fails', async () => {
		await env.db.prepare(`
			CREATE TRIGGER fail_receive_update BEFORE UPDATE OF status ON email
			BEGIN SELECT RAISE(ABORT, 'status update unavailable'); END
		`).run();

		await expect(worker.email(message(), bindings, ctx)).rejects.toThrow('status update unavailable');

		expect(await listMail()).toEqual([
			expect.objectContaining({ status: emailConst.status.SAVING, is_del: isDel.DELETE }),
		]);
		expect(await listAttachments()).toEqual([]);
		expect(notify).not.toHaveBeenCalled();
		expect(webhook).not.toHaveBeenCalled();
	});

	it('preserves the no-recipient status for text-only mail', async () => {
		vi.mocked(accountService.selectByEmailIncludeDel).mockResolvedValue(null);

		await worker.email(message(false), bindings, ctx);

		expect(await listMail()).toEqual([
			expect.objectContaining({ status: emailConst.status.NOONE, is_del: isDel.NORMAL }),
		]);
		expect(put).not.toHaveBeenCalled();
		expect(notify).toHaveBeenCalledOnce();
	});
});

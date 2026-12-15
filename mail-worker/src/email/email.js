import PostalMime from 'postal-mime';
import emailService from '../service/email-service';
import accountService from '../service/account-service';
import settingService from '../service/setting-service';
import attService from '../service/att-service';
import constant from '../const/constant';
import fileUtils from '../utils/file-utils';
import { emailConst, isDel, settingConst } from '../const/entity-const';
import emailUtils from '../utils/email-utils';
import roleService from '../service/role-service';
import userService from '../service/user-service';
import telegramService from '../service/telegram-service';
import aiService from '../service/ai-service';
import webhookService from '../service/webhook-service';
import { notifyMailWs } from '../websocket/notify';
import orm from '../entity/orm';
import accountEntity from '../entity/account';
import { and, eq, sql } from 'drizzle-orm';

export async function email(message, env, ctx) {

	try {

		const {
			receive,
			tgChatId,
			tgBotStatus,
			forwardStatus,
			forwardEmail,
			webhookStatus,
			webhookUrl,
			webhookRetry,
			webhookSecret,
			ruleEmail,
			ruleType,
			r2Domain,
			noRecipient,
			blackSubject,
			blackContent,
			blackFrom,
			aiCode,
			aiCodeFilter,
			groupConfig,
			domainList
		} = await settingService.query({ env });

		let parsedGroupConfig = {};
		try {
			parsedGroupConfig = typeof groupConfig === 'string' ? JSON.parse(groupConfig || '{}') : (groupConfig || {});
		} catch (e) {
			console.error('Lỗi parse groupConfig:', e);
		}

		if (receive === settingConst.receive.CLOSE) {
			message.setReject('Service suspended');
			return;
		}

		const reader = message.raw.getReader();
		let content = '';

		while (true) {
			const { done, value } = await reader.read();
			if (done) break;
			content += new TextDecoder().decode(value);
		}

		const email = await PostalMime.parse(content);

		const blockFlag = checkBlock(blackSubject, blackContent, blackFrom, email);

		if (blockFlag) {
			message.setReject('Message rejected');
			return;
		}

		const toLower = message.to.toLowerCase();
		const isGroupMail = Object.prototype.hasOwnProperty.call(parsedGroupConfig, toLower);
		const fromAddress = email.from?.address || '';
		const senderAddr = (fromAddress || message.from || '').toLowerCase();

		let groupMembers = [];
		let groupSenders = '*';
		let canBroadcastGroup = false;
		const groupDomainSuffix = toLower.includes('@') ? '@' + toLower.split('@')[1] : '';

		if (isGroupMail) {
			const validDomains = Array.isArray(domainList) ? domainList.map(d => d.toLowerCase()) : [];
			const isInternalSender = validDomains.length > 0
				? validDomains.some(d => senderAddr.endsWith(d))
				: (groupDomainSuffix && senderAddr.endsWith(groupDomainSuffix));

			if (!isInternalSender) {
				message.setReject('Only internal domain addresses can send to company groups.');
				return;
			}

			const rawRule = parsedGroupConfig[toLower];
			if (rawRule === '*' || Array.isArray(rawRule)) {
				groupMembers = rawRule;
				groupSenders = '*';
			} else if (rawRule && typeof rawRule === 'object') {
				groupMembers = rawRule.members ?? [];
				groupSenders = rawRule.senders ?? '*';
			}

			if (groupSenders === '*') {
				canBroadcastGroup = true;
			} else if (Array.isArray(groupSenders)) {
				canBroadcastGroup = groupSenders.map(e => e.toLowerCase()).includes(senderAddr);
			}

			if (!canBroadcastGroup) {
				message.setReject(`You do not have permission to send emails to ${toLower}.`);
				return;
			}
		}

		let account = await accountService.selectByEmailIncludeDel({ env: env }, message.to);

		if (!account) {
			const baseEmail = emailUtils.getBaseEmail(message.to);
			if (baseEmail && baseEmail !== message.to) {
				account = await accountService.selectByEmailIncludeDel({ env: env }, baseEmail);
			}
		}

		if (!account && noRecipient === settingConst.noRecipient.CLOSE) {
			message.setReject('Recipient not found');
			return;
		}

		let userRow = {};

		if (account) {
			userRow = await userService.selectByIdIncludeDel({ env: env }, account.userId);
		}

		if (account && userRow.email !== env.admin) {

			let { banEmail, availDomain } = await roleService.selectByUserId({ env: env }, account.userId);

			if (!roleService.hasAvailDomainPerm(availDomain, message.to)) {
				message.setReject('The recipient is not authorized to use this domain.');
				return;
			}

			if (roleService.isBanEmail(banEmail, email.from.address)) {
				message.setReject('The recipient is disabled from receiving emails.');
				return;
			}

		}

		if (!email.to) {
			email.to = [{ address: message.to, name: emailUtils.getName(message.to) }];
		}

		const toName = email.to.find(item => item.address === message.to)?.name || '';
		const code = await aiService.extractCode({ env }, email, { aiCode, aiCodeFilter });

		const params = {
			toEmail: message.to,
			toName: toName,
			sendEmail: fromAddress,
			name: email.from?.name || emailUtils.getName(fromAddress),
			senderEmail: message.from || '',
			subject: email.subject,
			code,
			content: email.html,
			text: email.text,
			cc: email.cc ? JSON.stringify(email.cc) : '[]',
			bcc: email.bcc ? JSON.stringify(email.bcc) : '[]',
			recipient: JSON.stringify(email.to),
			inReplyTo: email.inReplyTo,
			relation: email.references,
			messageId: email.messageId,
			userId: account ? account.userId : 0,
			accountId: account ? account.accountId : 0,
			isDel: isDel.DELETE,
			status: emailConst.status.SAVING
		};

		const attachments = [];
		const cidAttachments = [];

		for (let item of email.attachments) {
			let attachment = { ...item };
			attachment.key = constant.ATTACHMENT_PREFIX + await fileUtils.getBuffHash(attachment.content) + fileUtils.getExtFileName(item.filename);
			attachment.size = item.content.length ?? item.content.byteLength;
			attachments.push(attachment);
			if (attachment.contentId) {
				cidAttachments.push(attachment);
			}
		}

		let emailRow = null;

		if (!isGroupMail || !canBroadcastGroup) {
			emailRow = await emailService.receive({ env }, params, cidAttachments, r2Domain);

			attachments.forEach(attachment => {
				attachment.emailId = emailRow.emailId;
				attachment.userId = emailRow.userId;
				attachment.accountId = emailRow.accountId;
			});

			try {
				if (attachments.length > 0) {
					await attService.addAtt({ env }, attachments);
				}
			} catch (e) {
				console.error(e);
			}

			emailRow = await emailService.completeReceive({ env }, account ? emailConst.status.RECEIVE : emailConst.status.NOONE, emailRow.emailId);
			notifyMailWs(env, ctx, emailRow);
		}

		if (isGroupMail && canBroadcastGroup) {
			const allGroupAddresses = Object.keys(parsedGroupConfig).map(e => e.toLowerCase());
			const domainLikePattern = `%${groupDomainSuffix}`;

			try {
				const allAccounts = await orm({ env })
					.select()
					.from(accountEntity)
					.where(
						and(
							eq(accountEntity.isDel, isDel.NORMAL),
							sql`lower(${accountEntity.email}) LIKE ${domainLikePattern}`
						)
					)
					.all();

				const targetAccounts = allAccounts.filter(memberAcc => {
					const memberEmailLower = memberAcc.email.toLowerCase();

					// Bỏ qua địa chỉ nhóm và người gửi
					if (allGroupAddresses.includes(memberEmailLower) || memberEmailLower === senderAddr) {
						return false;
					}

					if (groupMembers === '*') {
						return true;
					}

					if (Array.isArray(groupMembers)) {
						return groupMembers.map(e => e.toLowerCase()).includes(memberEmailLower);
					}

					return false;
				});

				console.log(`[GroupMail] ${toLower} -> Phân phối từ ${senderAddr} tới ${targetAccounts.length} thành viên:`, targetAccounts.map(a => a.email));

				for (const memberAcc of targetAccounts) {
					const memberParams = {
						...params,
						toEmail: memberAcc.email,
						toName: emailUtils.getName(memberAcc.email),
						userId: memberAcc.userId,
						accountId: memberAcc.accountId,
						isDel: isDel.DELETE,
						status: emailConst.status.SAVING
					};

					let memberEmailRow = await emailService.receive({ env }, memberParams, cidAttachments, r2Domain);

					if (attachments.length > 0) {
						const memberAtts = attachments.map(att => ({
							...att,
							emailId: memberEmailRow.emailId,
							userId: memberEmailRow.userId,
							accountId: memberEmailRow.accountId
						}));
						try {
							await attService.addAtt({ env }, memberAtts);
						} catch (e) {
							console.error(e);
						}
					}

					memberEmailRow = await emailService.completeReceive({ env }, emailConst.status.RECEIVE, memberEmailRow.emailId);
					notifyMailWs(env, ctx, memberEmailRow);
				}
			} catch (groupErr) {
				console.error(`Lỗi phân phối thư nhóm ${toLower}:`, groupErr);
			}
		})();

			if (ctx && typeof ctx.waitUntil === 'function') {
				ctx.waitUntil(distributeTask);
			} else {
				await distributeTask;
			}
		}

		if (ruleType === settingConst.ruleType.RULE) {
			if (!emailService.matchForwardRule({
				ruleEmail,
				userEmail: userRow?.email
			})) {
				return;
			}
		}

		if (tgBotStatus === settingConst.tgBotStatus.OPEN && tgChatId && emailRow) {
			await telegramService.sendEmailToBot({ env }, emailRow);
		}

		if (forwardStatus === settingConst.forwardStatus.OPEN && forwardEmail) {

			const emails = forwardEmail.split(',');

			await Promise.all(emails.map(async email => {

				try {
					await message.forward(email);
				} catch (e) {
					console.error(`转发邮箱 ${email} 失败：`, e);
				}

			}));

		}

		if (webhookStatus === settingConst.webhookStatus.OPEN && webhookUrl && emailRow) {
			await webhookService.sendEmail({ env }, emailRow, webhookUrl, webhookRetry, webhookSecret);
		}

	} catch (e) {
		console.error('邮件接收异常: ', e);
		throw e;
	}
}

function checkBlock(blackSubjectStr, blackContentStr, blackFromStr, email) {

	const blackFromList = blackFromStr ? blackFromStr.split(',') : [];
	const blackContentList = blackContentStr ? blackContentStr.split(',') : [];
	const blackSubjectList = blackSubjectStr ? blackSubjectStr.split(',') : [];

	for (const blackSubject of blackSubjectList) {
		if (email.subject?.includes(blackSubject)) {
			return true;
		}
	}

	for (const blackContent of blackContentList) {
		if (email.html?.includes(blackContent) || email.text?.includes(blackContent)) {
			return true;
		}
	}

	for (const blackFrom of blackFromList) {
		if (email.from.address === blackFrom || emailUtils.getDomain(email.from.address) === blackFrom) {
			return true;
		}
	}

	return false;

}

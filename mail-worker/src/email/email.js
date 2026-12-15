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
			groupConfig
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

		// Bảo vệ các nhóm nội bộ: Chỉ cho phép địa chỉ @tdcgroup.vn gửi vào nhóm công ty
		if (isGroupMail) {
			const senderAddr = (email.from?.address || message.from || '').toLowerCase();
			if (!senderAddr.endsWith('@tdcgroup.vn')) {
				message.setReject('Only internal @tdcgroup.vn addresses can send to company groups.');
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

		let userRow = {}

		if (account) {
			 userRow = await userService.selectByIdIncludeDel({ env: env }, account.userId);
		}

		if (account && userRow.email !== env.admin) {

			let { banEmail, availDomain } = await roleService.selectByUserId({ env: env }, account.userId);

			if (!roleService.hasAvailDomainPerm(availDomain, message.to)) {
				message.setReject('The recipient is not authorized to use this domain.');
				return;
			}

			if(roleService.isBanEmail(banEmail, email.from.address)) {
				message.setReject('The recipient is disabled from receiving emails.');
				return;
			}

		}


		if (!email.to) {
			email.to = [{ address: message.to, name: emailUtils.getName(message.to)}]
		}

		const toName = email.to.find(item => item.address === message.to)?.name || '';
		const code = await aiService.extractCode({ env }, email, { aiCode, aiCodeFilter });
		const fromAddress = email.from?.address || '';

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

		let emailRow = await emailService.receive({ env }, params, cidAttachments, r2Domain);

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

		// 有账号才推个人收件箱；无人收件（无 account / userId=0）只推全部邮件。
		notifyMailWs(env, ctx, emailRow);

		// Tự động phân phối bản sao tới các thành viên thuộc nhóm cấu hình trong D1
		if (isGroupMail) {
			const groupMembers = parsedGroupConfig[toLower];
			const allGroupAddresses = Object.keys(parsedGroupConfig).map(e => e.toLowerCase());

			const distributeTask = (async () => {
				try {
					const allAccounts = await orm({ env })
						.select()
						.from(accountEntity)
						.where(
							and(
								eq(accountEntity.isDel, isDel.NORMAL),
								sql`lower(${accountEntity.email}) LIKE '%@tdcgroup.vn'`
							)
						)
						.all();

					const targetAccounts = allAccounts.filter(memberAcc => {
						const memberEmailLower = memberAcc.email.toLowerCase();

						// Bỏ qua các địa chỉ nhóm và người gửi
						if (allGroupAddresses.includes(memberEmailLower) || memberEmailLower === fromAddress.toLowerCase()) {
							return false;
						}

						// Nếu nhóm chọn 'Tất cả (*)', gửi cho toàn bộ tài khoản nhân viên
						if (groupMembers === '*') {
							return true;
						}

						// Nếu nhóm có danh sách thành viên cụ thể, chỉ gửi cho các địa chỉ trong danh sách
						if (Array.isArray(groupMembers)) {
							return groupMembers.map(e => e.toLowerCase()).includes(memberEmailLower);
						}

						return false;
					});

					await Promise.all(targetAccounts.map(async (memberAcc) => {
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
					}));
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

		//转发到TG
		if (tgBotStatus === settingConst.tgBotStatus.OPEN && tgChatId) {
			await telegramService.sendEmailToBot({ env }, emailRow)
		}

		//转发到其他邮箱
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

		//转发到 Webhook
		if (webhookStatus === settingConst.webhookStatus.OPEN && webhookUrl) {
			await webhookService.sendEmail({ env }, emailRow, webhookUrl, webhookRetry, webhookSecret);
		}

	} catch (e) {
		console.error('邮件接收异常: ', e);
		throw e
	}
}

function checkBlock(blackSubjectStr, blackContentStr, blackFromStr, email) {

	const blackFromList = blackFromStr ? blackFromStr.split(',') : []
	const blackContentList = blackContentStr ? blackContentStr.split(',') : []
	const blackSubjectList = blackSubjectStr ? blackSubjectStr.split(',') : []

	for (const blackSubject of blackSubjectList) {
		if (email.subject?.includes(blackSubject)) {
			return true
		}
	}

	for (const blackContent of blackContentList) {
		if (email.html?.includes(blackContent) || email.text?.includes(blackContent)) {
			return true
		}
	}

	for (const blackFrom of blackFromList) {
		if (email.from.address === blackFrom || emailUtils.getDomain(email.from.address) === blackFrom) {
			return true
		}
	}

	return false

}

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

// 单封邮件附件数量上限，超限直接拒收
const MAX_ATTACHMENT_COUNT = 100;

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
			aiCodeFilter
		} = await settingService.query({ env });

		if (receive === settingConst.receive.CLOSE) {
			message.setReject('Service suspended');
			return;
		}

		const reader = message.raw.getReader();
		const decoder = new TextDecoder();
		let content = '';

		while (true) {
			const { done, value } = await reader.read();
			if (done) break;
			content += decoder.decode(value, { stream: true });
		}
		content += decoder.decode();

		const email = await PostalMime.parse(content);


		const blockFlag = checkBlock(blackSubject, blackContent, blackFrom, email);

		if (blockFlag) {
			message.setReject('Message rejected');
			return;
		}

		// 别名投递顺序：带 `+` 的收件人**优先投给基础地址**。
		//
		// 顺序在这里是安全性质，不是风格问题：
		// 若先按完整地址精确匹配，任何人只要抢先注册 `别人+标签@域名`，
		// 就能截走发往该别名的邮件 —— 而 `+标签` 正是很多服务区分注册来源的
		// 常规写法（victim+github@、victim+paypal@），抢注一批即可持续截信。
		// 优先投基础地址后，别名始终回到真正的拥有者手里，**存量被抢注的别名也一并失效**。
		//
		// 正常语义下 `名字+标签@域名` 本来就该投给 `名字@域名`，所以这不改变
		// 别名的预期行为，只是在"恰好存在同名带 + 账号"时不再被它劫走。
		const baseEmail = emailUtils.getBaseEmail(message.to);

		let account = null;

		if (baseEmail && baseEmail !== message.to) {
			account = await accountService.selectByEmailIncludeDel({ env: env }, baseEmail);
		}

		if (!account) {
			account = await accountService.selectByEmailIncludeDel({ env: env }, message.to);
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

			const roleRow = await roleService.selectByUserId({ env: env }, account.userId);
			if (roleRow) {
				let { banEmail, availDomain } = roleRow;

				if (!roleService.hasAvailDomainPerm(availDomain, message.to)) {
					message.setReject('The recipient is not authorized to use this domain.');
					return;
				}

				if (roleService.isBanEmail(banEmail, email.from?.address || '')) {
					message.setReject('The recipient is disabled from receiving emails.');
					return;
				}
			}

		}


		if (!email.to) {
			email.to = [{ address: message.to, name: emailUtils.getName(message.to)}]
		}

		const fromAddress = email.from?.address || '';
		const toName = email.to.find(item => item.address === message.to)?.name || '';
		const code = await aiService.extractCode({ env }, email, { aiCode, aiCodeFilter });

		const params = {
			toEmail: message.to,
			toName: toName,
			sendEmail: fromAddress,
			name: email.from?.name || emailUtils.getName(fromAddress),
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

		// 附件数量上限校验：超限明确拒收，避免后续入库失败导致附件静默丢失
		if (email.attachments.length > MAX_ATTACHMENT_COUNT) {
			console.error(`附件数量超限：${email.attachments.length}，最多 ${MAX_ATTACHMENT_COUNT}`);
			message.setReject('Too many attachments');
			return;
		}

		for (let item of email.attachments) {
			let attachment = { ...item };
			attachment.key = constant.ATTACHMENT_PREFIX + fileUtils.genObjectName() + fileUtils.getExtFileName(item.filename);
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
			// 不再静默吞异常：记录明确的错误信息便于定位附件丢失
			console.error(`保存附件失败（emailId=${emailRow.emailId}，附件数=${attachments.length}）：`, e);
		}

		emailRow = await emailService.completeReceive({ env }, account ? emailConst.status.RECEIVE : emailConst.status.NOONE, emailRow.emailId);


		if (ruleType === settingConst.ruleType.RULE) {

			const emails = ruleEmail.split(',');

			if (!emails.includes(message.to)) {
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

	const blackFromList = blackFromStr ? blackFromStr.split(',').map(s => s.trim()).filter(Boolean) : []
	const blackContentList = blackContentStr ? blackContentStr.split(',').map(s => s.trim()).filter(Boolean) : []
	const blackSubjectList = blackSubjectStr ? blackSubjectStr.split(',').map(s => s.trim()).filter(Boolean) : []
	const fromAddress = email.from?.address || '';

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
		if (fromAddress === blackFrom || emailUtils.getDomain(fromAddress) === blackFrom) {
			return true
		}
	}

	return false

}

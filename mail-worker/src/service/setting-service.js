import KvConst from '../const/kv-const';
import setting from '../entity/setting';
import orm from '../entity/orm';
import {verifyRecordType} from '../const/entity-const';
import fileUtils from '../utils/file-utils';
import r2Service from './r2-service';
import constant from '../const/constant';
import BizError from '../error/biz-error';
import {t} from '../i18n/i18n'
import verifyRecordService from './verify-record-service';
import userContext from '../security/user-context';
import domainUtils from '../utils/domain-uitls';
import eciesUtils from '../utils/crypto-ecies';

const SETTING_WRITABLE_FIELDS = [
	'register', 'receive', 'title', 'manyEmail', 'addEmail', 'autoRefresh',
	'addEmailVerify', 'registerVerify', 'regVerifyCount', 'addVerifyCount',
	'send', 'r2Domain', 'secretKey', 'siteKey', 'regKey',
	'tgBotToken', 'tgChatId', 'tgBotStatus', 'forwardEmail', 'forwardStatus',
	'ruleEmail', 'ruleType', 'loginOpacity', 'resendTokens',
	'noticeTitle', 'noticeContent', 'noticeType', 'noticeDuration',
	'noticePosition', 'noticeOffset', 'noticeWidth', 'notice',
	'noRecipient', 'loginDomain', 'bucket', 'region', 'endpoint',
	's3AccessKey', 's3SecretKey', 'forcePathStyle', 'customDomain',
	'tgMsgFrom', 'tgMsgTo', 'tgMsgText', 'minEmailPrefix', 'emailPrefixFilter',
	'blackSubject', 'blackContent', 'blackFrom', 'aiCode', 'syncDelete',
	'aiCodeFilter', 'linuxdoClientId', 'linuxdoClientSecret', 'linuxdoSwitch',
	'githubClientId', 'githubClientSecret', 'githubSwitch',
	'googleClientId', 'googleClientSecret', 'googleSwitch',
	'autoCleanDays', 'autoCleanExclude',
	'webhookUrl', 'webhookStatus', 'webhookRetry', 'webhookSecret'
];

const SECRET_FIELDS = [
	'secretKey',
	's3AccessKey',
	's3SecretKey',
	'tgBotToken',
	'linuxdoClientSecret',
	'githubClientSecret',
	'googleClientSecret',
	'webhookSecret'
];

function isMaskedValue(val) {
	return typeof val === 'string' && val.includes('******');
}

const settingService = {

	async refresh(c) {
		const settingRow = await orm(c).select().from(setting).get();
		settingRow.resendTokens = JSON.parse(settingRow.resendTokens);
		c.set('setting', settingRow);
		await c.env.kv.put(KvConst.SETTING, JSON.stringify(settingRow));
	},

	async query(c) {

		if (c.get?.('setting')) {
			return c.get('setting')
		}

		const setting = await c.env.kv.get(KvConst.SETTING, { type: 'json' });

		if (!setting) {
			throw new BizError('数据库未初始化 Database not initialized.');
		}

		let domainList = c.env.domain;

		if (typeof domainList === 'string') {
			try {
				domainList = JSON.parse(domainList)
			} catch (error) {
				throw new BizError(t('notJsonDomain'));
			}
		}

		if (!c.env.domain) {
			throw new BizError(t('noDomainVariable'));
		}

		domainList = domainList.map(item => '@' + item);
		setting.domainList = domainList;

		let projectLink = c.env.project_link;
		if (typeof projectLink === 'string' && projectLink === 'false') {
			projectLink = false
		} else if (projectLink === false) {
			projectLink = false
		} else {
			projectLink = true
		}

		setting.projectLink = projectLink;

		setting.emailPrefixFilter = setting.emailPrefixFilter.split(",").filter(Boolean);

		c.set?.('setting', setting);
		return setting;
	},

	async get(c, showSiteKey = false) {

		const [settingData, recordList] = await Promise.all([
			await this.query(c),
			verifyRecordService.selectListByIP(c)
		]);

		// 返回浅拷贝再脱敏,避免直接改动 c.get('setting') / KV 中的共享配置对象
		const settingRow = { ...settingData, resendTokens: { ...settingData.resendTokens } };

		if (!showSiteKey) {
			settingRow.siteKey = settingRow.siteKey ? `${settingRow.siteKey.slice(0, 6)}******` : null;
		}

		settingRow.secretKey = settingRow.secretKey ? `${settingRow.secretKey.slice(0, 6)}******` : null;

		Object.keys(settingRow.resendTokens).forEach(key => {
			settingRow.resendTokens[key] = `${settingRow.resendTokens[key].slice(0, 12)}******`;
		});

		settingRow.s3AccessKey = settingRow.s3AccessKey ? `${settingRow.s3AccessKey.slice(0, 12)}******` : null;
		settingRow.s3SecretKey = settingRow.s3SecretKey ? `${settingRow.s3SecretKey.slice(0, 12)}******` : null;
		settingRow.tgBotToken = settingRow.tgBotToken ? `${settingRow.tgBotToken.slice(0, 20)}******` : null;
		settingRow.linuxdoClientSecret = settingRow.linuxdoClientSecret ? `${settingRow.linuxdoClientSecret.slice(0, 6)}******` : '';
		settingRow.githubClientSecret = settingRow.githubClientSecret ? `${settingRow.githubClientSecret.slice(0, 6)}******` : '';
		settingRow.googleClientSecret = settingRow.googleClientSecret ? `${settingRow.googleClientSecret.slice(0, 6)}******` : '';
		settingRow.webhookSecret = settingRow.webhookSecret ? `${settingRow.webhookSecret.slice(0, 6)}******` : '';
		settingRow.hasR2 = !!c.env.r2
		settingRow.hasCfEmail = !!c.env.email

		let regVerifyOpen = false
		let addVerifyOpen = false

		recordList.forEach(row => {
			if (row.type === verifyRecordType.REG) {
				regVerifyOpen = row.count >= settingRow.regVerifyCount
			}
			if (row.type === verifyRecordType.ADD) {
				addVerifyOpen = row.count >= settingRow.addVerifyCount
			}
		})

		settingRow.regVerifyOpen = regVerifyOpen
		settingRow.addVerifyOpen = addVerifyOpen

		settingRow.storageType = await r2Service.storageType(c);

		return settingRow;
	},

	async set(c, params) {
		const settingData = await this.query(c);
		const updateData = {};

		for (const key of SETTING_WRITABLE_FIELDS) {
			if (params[key] === undefined) continue;
			if (SECRET_FIELDS.includes(key) && isMaskedValue(params[key])) continue;
			updateData[key] = params[key];
		}

		if (params.resendTokens && typeof params.resendTokens === 'object') {
			const resendTokens = { ...settingData.resendTokens };
			Object.keys(params.resendTokens).forEach(domain => {
				const tokenVal = params.resendTokens[domain];
				if (isMaskedValue(tokenVal)) return;
				if (!tokenVal) {
					delete resendTokens[domain];
				} else {
					resendTokens[domain] = tokenVal;
				}
			});
			updateData.resendTokens = JSON.stringify(resendTokens);
		}

		if (Array.isArray(updateData.emailPrefixFilter)) {
			updateData.emailPrefixFilter = updateData.emailPrefixFilter + '';
		}

		if (Array.isArray(updateData.aiCodeFilter)) {
			updateData.aiCodeFilter = updateData.aiCodeFilter + '';
		}

		if (updateData.webhookUrl !== undefined) {
			updateData.webhookUrl = domainUtils.toOssDomain(updateData.webhookUrl) || '';
		}

		if (Object.keys(updateData).length === 0) {
			return;
		}

		await orm(c).update(setting).set(updateData).returning().get();
		await this.refresh(c);
	},

	async deleteBackground(c) {

		const { background } = await this.query(c);
		if (!background) return

		if (background.startsWith('http')) {
			await orm(c).update(setting).set({ background: '' }).run();
			await this.refresh(c)
			return;
		}

		// 仅允许删除背景前缀下的对象，防止误删或越权删除其他存储键
		if (background.startsWith(constant.BACKGROUND_PREFIX) && !background.includes('..')) {
			await r2Service.delete(c, background);
		}
		await orm(c).update(setting).set({ background: '' }).run();
		await this.refresh(c)
	},

	async setBackground(c, params) {

		let { background } = params

		if (background && typeof background !== 'string') {
			throw new BizError(t('notConfigOss'));
		}

		await this.deleteBackground(c);

		if (background && /^https?:\/\//i.test(background)) {
			await orm(c).update(setting).set({ background }).run();
			await this.refresh(c);
			return background;
		}

		if (background) {

			const file = fileUtils.base64ToFile(background)

			const arrayBuffer = await file.arrayBuffer();
			background = constant.BACKGROUND_PREFIX + await fileUtils.getBuffHash(arrayBuffer) + fileUtils.getExtFileName(file.name);


			await r2Service.putObj(c, background, arrayBuffer, {
				contentType: file.type,
				cacheControl: `public, max-age=31536000, immutable`,
				contentDisposition: `inline; filename="${fileUtils.sanitizeFilename(file.name, 'background')}"`
			});

		}

		await orm(c).update(setting).set({ background: background || '' }).run();
		await this.refresh(c);
		return background;
	},


	async setBlacklist(c, params) {
		const { blackSubject, blackContent, blackFrom  } = params
		await orm(c).update(setting).set({ blackSubject, blackContent, blackFrom }).run();
		await this.refresh(c);
		return this.get(c);
	},

	async websiteConfig(c) {

		const settingRow = await this.get(c, true);
		const token = await userContext.getToken(c);

		// 登录密码的应用层加密：前端拿这个公钥加密后再提交。
		// 未配置 login_private_key 时返回 null，前端自动按明文提交（向后兼容）。
		const loginPubKey = await eciesUtils.publicKeyBase64(c);

		return {
			loginPubKey,
			register: settingRow.register,
			title: settingRow.title,
			manyEmail: settingRow.manyEmail,
			addEmail: settingRow.addEmail,
			autoRefresh: settingRow.autoRefresh,
			addEmailVerify: settingRow.addEmailVerify,
			registerVerify: settingRow.registerVerify,
			send: settingRow.send,
			r2Domain: settingRow.r2Domain,
			siteKey: settingRow.siteKey,
			loginTurnstile: !!(settingRow.siteKey && settingRow.secretKey),
			background: settingRow.background,
			loginOpacity: settingRow.loginOpacity,
			domainList: settingRow.loginDomain === 1 && !token ? [] : settingRow.domainList,
			regKey: settingRow.regKey,
			regVerifyOpen: settingRow.regVerifyOpen,
			addVerifyOpen: settingRow.addVerifyOpen,
			noticeTitle: settingRow.noticeTitle,
			noticeContent: settingRow.noticeContent,
			noticeType: settingRow.noticeType,
			noticeDuration: settingRow.noticeDuration,
			noticePosition: settingRow.noticePosition,
			noticeWidth: settingRow.noticeWidth,
			noticeOffset: settingRow.noticeOffset,
			notice: settingRow.notice,
			loginDomain: settingRow.loginDomain,
			linuxdoClientId: settingRow.linuxdoClientId,
			linuxdoSwitch: settingRow.linuxdoSwitch,
			githubClientId: settingRow.githubClientId,
			githubSwitch: settingRow.githubSwitch,
			googleClientId: settingRow.googleClientId,
			googleSwitch: settingRow.googleSwitch,
			minEmailPrefix: settingRow.minEmailPrefix,
			projectLink: settingRow.projectLink
		};
	},

};

export default settingService;

import KvConst from '../const/kv-const';
import setting from '../entity/setting';
import orm from '../entity/orm';
import {settingConst, verifyRecordType} from '../const/entity-const';
import fileUtils from '../utils/file-utils';
import r2Service from './r2-service';
import constant from '../const/constant';
import BizError from '../error/biz-error';
import {t} from '../i18n/i18n'
import verifyRecordService from './verify-record-service';
import userContext from '../security/user-context';
import domainUtils from '../utils/domain-uitls';
import userService from './user-service';
import { dbInit } from '../init/init';
import { normalizeBarkServerUrl, parseBarkDeviceKeys, parseBarkPushUrls, resolveBarkPushUrls } from '../utils/bark-utils';
import { generateVapidKeys, normalizeVapidSubject } from '../utils/web-push-crypto';

const settingService = {

	async refresh(c) {
		const [settingRow, cached] = await Promise.all([
			orm(c).select().from(setting).get(),
			c.env.kv.get(KvConst.SETTING, { type: 'json' })
		]);
		settingRow.resendTokens = JSON.parse(settingRow.resendTokens);
		settingRow.r2Domain = '';
		settingRow.version = constant.SETTING_VERSION;
		settingRow.admin = cached?.admin;
		await this.syncAdmin(c, settingRow);
		await c.env.kv.put(KvConst.SETTING, JSON.stringify(settingRow));
		return this.load(c, settingRow);
	},

	async query(c) {

		const current = c.get?.('setting');
		if (current?.version === constant.SETTING_VERSION && this.adminCacheMatches(c.env, current)) {
			return current;
		}

		const setting = await c.env.kv.get(KvConst.SETTING, { type: 'json' });

		if (setting?.version !== constant.SETTING_VERSION) {
			await dbInit.init(c);
			return this.refresh(c);
		}

		if (await this.syncAdmin(c, setting)) {
			await c.env.kv.put(KvConst.SETTING, JSON.stringify(setting));
		}

		return this.load(c, setting);
	},

	async syncAdmin(c, setting) {
		if (this.adminCacheMatches(c.env, setting)) return false;
		setting.admin = c.env.admin && c.env.password ? await userService.initAdmin(c) : undefined;
		return true;
	},

	adminCacheMatches(env, cached) {
		if (cached?.admin) return cached.admin === env.admin;
		return !env.admin || !env.password;
	},

	load(c, setting) {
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
		setting.loginVerify ??= settingConst.loginVerify.CLOSE;
		setting.loginVerifyCount ??= 1;

		setting.emailPrefixFilter = setting.emailPrefixFilter.split(",").filter(Boolean);
		setting.autoRefresh = Number(setting.autoRefresh) === 1 ? 1 : 2; // 1 关闭，2 开启

		c.set?.('setting', setting);
		return setting;
	},

	async get(c) {

		const [settingData, recordList] = await Promise.all([
			await this.query(c),
			verifyRecordService.selectListByIP(c)
		]);
		const settingRow = { ...settingData, resendTokens: { ...settingData.resendTokens } };

		settingRow.secretKey = settingRow.secretKey ? `${settingRow.secretKey.slice(0, 6)}******` : null;

		Object.keys(settingRow.resendTokens).forEach(key => {
			settingRow.resendTokens[key] = `${settingRow.resendTokens[key].slice(0, 12)}******`;
		});

		settingRow.s3AccessKey = settingRow.s3AccessKey ? `${settingRow.s3AccessKey.slice(0, 12)}******` : null;
		settingRow.s3SecretKey = settingRow.s3SecretKey ? `${settingRow.s3SecretKey.slice(0, 12)}******` : null;
		settingRow.tgBotToken = settingRow.tgBotToken ? `${settingRow.tgBotToken.slice(0, 20)}******` : null;
		settingRow.hasR2 = !!c.env.r2
		settingRow.hasCfEmail = !!c.env.email
		settingRow.barkDeviceKeyCount = String(settingRow.barkDeviceKeys || '')
			.split(/[\n\r,，;；]+/).map(key => key.trim()).filter(Boolean).length;
		let barkPushUrls = [];
		try {
			barkPushUrls = resolveBarkPushUrls(settingRow);
		} catch {
			barkPushUrls = [];
		}
		settingRow.barkDeviceKeys = settingRow.barkDeviceKeys ? '********' : '';
		settingRow.barkPushUrls = barkPushUrls;
		settingRow.barkPushUrlCount = barkPushUrls.length;
		settingRow.webPushConfigured = !!(settingRow.vapidPublicKey && settingRow.vapidPrivateKey);
		delete settingRow.vapidPrivateKey;
		delete settingRow.vapidPublicKey;

		let regVerifyOpen = false
		let addVerifyOpen = false
		let loginVerifyOpen = false

		recordList.forEach(row => {
			if (row.type === verifyRecordType.REG) {
				regVerifyOpen = row.count >= settingRow.regVerifyCount
			}
			if (row.type === verifyRecordType.ADD) {
				addVerifyOpen = row.count >= settingRow.addVerifyCount
			}
			if (row.type === verifyRecordType.LOGIN) {
				loginVerifyOpen = row.count >= settingRow.loginVerifyCount
			}
		})

		settingRow.regVerifyOpen = regVerifyOpen
		settingRow.addVerifyOpen = addVerifyOpen
		settingRow.loginVerifyOpen = loginVerifyOpen

		settingRow.storageType = await r2Service.storageType(c);

		return settingRow;
	},

	async set(c, params) {
		// VAPID 私钥只能由密钥重置接口写入；客户端提交的只读派生字段一律忽略。
		delete params.vapidPrivateKey;
		delete params.vapidPublicKey;
		delete params.webPushConfigured;
		delete params.barkDeviceKeyCount;
		delete params.barkPushUrlCount;

		if (params.barkDeviceKeys === '********' || params.barkDeviceKeys === '') {
			delete params.barkDeviceKeys;
		}
		if (params.barkPushUrls === '********') {
			delete params.barkPushUrls;
		}

		try {
			if (params.barkServerUrl !== undefined) {
				params.barkServerUrl = normalizeBarkServerUrl(params.barkServerUrl);
			}
			if (params.barkDeviceKeys !== undefined) {
				params.barkDeviceKeys = parseBarkDeviceKeys(params.barkDeviceKeys).join('\n');
			}
			if (params.barkPushUrls !== undefined) {
				const values = Array.isArray(params.barkPushUrls)
					? params.barkPushUrls
					: String(params.barkPushUrls ?? '').split(/[\n\r,，;；]+/);
				const urls = values.map(value => String(value ?? '').trim()).filter(Boolean);
				params.barkPushUrls = urls.length ? parseBarkPushUrls(urls).join('\n') : '';
				// Migrated to full push URLs; drop legacy credentials so there is one source of truth.
				params.barkDeviceKeys = '';
			}
			if (params.vapidSubject !== undefined) {
				params.vapidSubject = normalizeVapidSubject(params.vapidSubject);
			}
		} catch (error) {
			throw new BizError(t(error.message));
		}

		if (params.barkStatus !== undefined) {
			params.barkStatus = Number(params.barkStatus) === settingConst.barkStatus.OPEN ? 0 : 1;
		}
		if (params.webPushStatus !== undefined) {
			params.webPushStatus = Number(params.webPushStatus) === settingConst.webPushStatus.OPEN ? 0 : 1;
		}

		const days = params.trashCleanDays;
		if (days !== undefined && (!Number.isSafeInteger(days) || days < 0 || days > 3650)) {
			throw new BizError(t('invalidTrashCleanDays'));
		}
		const settingData = await this.query(c);

		const webPushStatus = params.webPushStatus ?? settingData.webPushStatus;
		if (webPushStatus === settingConst.webPushStatus.OPEN) {
			if (!(params.vapidSubject ?? settingData.vapidSubject)) {
				const email = userContext.getUser(c)?.email || c.env?.admin || 'admin@localhost';
				params.vapidSubject = `mailto:${email}`;
			}
			if (!settingData.vapidPublicKey || !settingData.vapidPrivateKey) {
				const keys = await generateVapidKeys();
				params.vapidPublicKey = keys.publicKey;
				params.vapidPrivateKey = keys.privateKey;
			}
		}

		let resendTokens = { ...settingData.resendTokens, ...params.resendTokens };
		Object.keys(resendTokens).forEach(domain => {
			if (!resendTokens[domain]) delete resendTokens[domain];
		});

		if (Array.isArray(params.emailPrefixFilter)) {
			params.emailPrefixFilter = params.emailPrefixFilter + '';
		}

		if (Array.isArray(params.aiCodeFilter)) {
			params.aiCodeFilter = params.aiCodeFilter + '';
		}

		if (params.webhookUrl !== undefined) {
			params.webhookUrl = domainUtils.toOssDomain(params.webhookUrl) || '';
		}

		params.resendTokens = JSON.stringify(resendTokens);

		if (params.autoRefresh !== undefined) {
			params.autoRefresh = Number(params.autoRefresh) === 1 ? 1 : 2;
		}

		if (params.loginVerifyCount !== undefined && (!Number.isSafeInteger(params.loginVerifyCount) || params.loginVerifyCount < 1)) {
			params.loginVerifyCount = 1;
		}

		await orm(c).update(setting).set({ ...params }).returning().get();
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

		if (background) {
			await r2Service.delete(c,background)
			await orm(c).update(setting).set({ background: '' }).run();
			await this.refresh(c)
		}
	},

	async setBackground(c, params) {

		let { background } = params

		await this.deleteBackground(c);

		if (background && !background.startsWith('http')) {

			const file = fileUtils.base64ToFile(background)

			const arrayBuffer = await file.arrayBuffer();
			background = constant.BACKGROUND_PREFIX + await fileUtils.getBuffHash(arrayBuffer) + fileUtils.getExtFileName(file.name);


			await r2Service.putObj(c, background, arrayBuffer, {
				contentType: file.type,
				cacheControl: `public, max-age=31536000, immutable`,
				contentDisposition: `inline; filename="${file.name}"`
			});

		}

		await orm(c).update(setting).set({ background }).run();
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

		const settingRow = await this.get(c);
		const token = await userContext.getToken(c);

		return {
			register: settingRow.register,
			title: settingRow.title,
			manyEmail: settingRow.manyEmail,
			addEmail: settingRow.addEmail,
			autoRefresh: settingRow.autoRefresh,
			trashCleanDays: settingRow.trashCleanDays,
			addEmailVerify: settingRow.addEmailVerify,
			registerVerify: settingRow.registerVerify,
			loginVerify: settingRow.loginVerify,
			send: settingRow.send,
			r2Domain: settingRow.r2Domain,
			siteKey: settingRow.siteKey,
			background: settingRow.background,
			loginOpacity: settingRow.loginOpacity,
			domainList: settingRow.loginDomain === 1 && !token ? [] : settingRow.domainList,
			regKey: settingRow.regKey,
			regVerifyOpen: settingRow.regVerifyOpen,
			addVerifyOpen: settingRow.addVerifyOpen,
			loginVerifyOpen: settingRow.loginVerifyOpen,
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

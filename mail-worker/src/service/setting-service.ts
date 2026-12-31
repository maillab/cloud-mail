import type { SettingDto, BackgroundDto, BlacklistDto } from '../entity/dto/setting';
import type { CachedSettingVo, RuntimeSettingVo, SettingVo, WebsiteConfigVo } from '../entity/vo/setting';
import type { ServiceContext } from '../hono/context';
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

// 系统设置。

const settingService = {

	// 从数据库刷新配置缓存。
	async refresh(c: ServiceContext): Promise<RuntimeSettingVo> {
		const [row, cached] = await Promise.all([
			orm(c).select().from(setting).get(),
			c.env.kv.get(KvConst.SETTING, { type: 'json' })
		]);
		const settingRow: CachedSettingVo = { ...row, resendTokens: JSON.parse(row.resendTokens), version: constant.SETTING_VERSION };
		settingRow.r2Domain = '';
		settingRow.admin = cached?.admin;
		await this.syncAdmin(c, settingRow);
		await c.env.kv.put(KvConst.SETTING, JSON.stringify(settingRow));
		return this.load(c, settingRow);
	},

	// 优先读取当前请求和 KV 中的配置。
	async query(c: ServiceContext): Promise<RuntimeSettingVo> {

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

	// 同步管理员配置。
	async syncAdmin(c: ServiceContext, setting: CachedSettingVo): Promise<boolean> {
		if (this.adminCacheMatches(c.env, setting)) return false;
		setting.admin = c.env.admin && c.env.password ? await userService.initAdmin(c) : undefined;
		return true;
	},

	// 判断管理员缓存是否有效。
	adminCacheMatches(env: ServiceContext["env"], cached: Pick<CachedSettingVo, 'admin'>): boolean {
		if (cached?.admin) return cached.admin === env.admin;
		return !env.admin || !env.password;
	},

	// 解析域名和运行时设置。
	load(c: ServiceContext, setting: CachedSettingVo): RuntimeSettingVo {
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

		domainList = domainList.map((item: string) => '@' + item);

		let projectLink = c.env.project_link;
		if (typeof projectLink === 'string' && projectLink === 'false') {
			projectLink = false
		} else if (projectLink === false) {
			projectLink = false
		} else {
			projectLink = true
		}

		setting.loginVerify ??= settingConst.loginVerify.CLOSE;
		setting.loginVerifyCount ??= 1;

		const runtime: RuntimeSettingVo = { ...setting, domainList, projectLink, emailPrefixFilter: setting.emailPrefixFilter.split(',').filter(Boolean) };
		runtime.autoRefresh = Number(setting.autoRefresh) === 1 ? 1 : 2; // 1 关闭，2 开启

		c.set?.('setting', runtime);
		return runtime;
	},

	// 返回脱敏后的后台配置。
	async get(c: ServiceContext): Promise<SettingVo> {

		const [settingRow, recordList] = await Promise.all([
			await this.query(c),
			verifyRecordService.selectListByIP(c)
		]);

		settingRow.secretKey = settingRow.secretKey ? `${settingRow.secretKey.slice(0, 6)}******` : null;

		Object.keys(settingRow.resendTokens).forEach(key => {
			settingRow.resendTokens[key] = `${settingRow.resendTokens[key].slice(0, 12)}******`;
		});

		settingRow.s3AccessKey = settingRow.s3AccessKey ? `${settingRow.s3AccessKey.slice(0, 12)}******` : null;
		settingRow.s3SecretKey = settingRow.s3SecretKey ? `${settingRow.s3SecretKey.slice(0, 12)}******` : null;
		settingRow.tgBotToken = settingRow.tgBotToken ? `${settingRow.tgBotToken.slice(0, 20)}******` : null;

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

		return {
			...settingRow, hasR2: !!c.env.r2, hasCfEmail: !!c.env.email,
			regVerifyOpen, addVerifyOpen, loginVerifyOpen,
			storageType: await r2Service.storageType(c)
		};
	},

	// 更新设置并刷新缓存。
	async set(c: ServiceContext, params: SettingDto): Promise<void> {
		const days = params.trashCleanDays;
		if (days !== undefined && (!Number.isSafeInteger(days) || days < 0 || days > 3650)) {
			throw new BizError(t('invalidTrashCleanDays'));
		}
		const settingData = await this.query(c);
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

		if (params.autoRefresh !== undefined) {
			params.autoRefresh = Number(params.autoRefresh) === 1 ? 1 : 2;
		}

		if (params.loginVerifyCount !== undefined && (!Number.isSafeInteger(params.loginVerifyCount) || params.loginVerifyCount < 1)) {
			params.loginVerifyCount = 1;
		}

		await orm(c).update(setting).set({ ...params, emailPrefixFilter: params.emailPrefixFilter, aiCodeFilter: params.aiCodeFilter, resendTokens: JSON.stringify(resendTokens) }).returning().get();
		await this.refresh(c);
	},

	// 移除登录背景。
	async deleteBackground(c: ServiceContext): Promise<void> {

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

	// 上传或设置登录背景。
	async setBackground(c: ServiceContext, params: BackgroundDto): Promise<string | null> {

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

	// 更新邮件黑名单。
	async setBlacklist(c: ServiceContext, params: BlacklistDto): Promise<SettingVo> {
		const { blackSubject, blackContent, blackFrom  } = params
		await orm(c).update(setting).set({ blackSubject, blackContent, blackFrom }).run();
		await this.refresh(c);
		return this.get(c);
	},

	// 提取公开站点配置。
	async websiteConfig(c: ServiceContext): Promise<WebsiteConfigVo> {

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

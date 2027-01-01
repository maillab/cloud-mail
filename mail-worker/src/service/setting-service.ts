import { current, db, env, kv } from '../hono/context';
import jwtUtils from '../utils/jwt-utils';
import type { SettingDto, BackgroundDto, BlacklistDto } from '../entity/dto/setting';
import type { CachedSettingVo, RuntimeSettingVo, SettingVo, WebsiteConfigVo } from '../entity/vo/setting';
import KvConst from '../const/kv-const';
import setting from '../entity/setting';
import {settingConst, verifyRecordType} from '../const/entity-const';
import fileUtils from '../utils/file-utils';
import r2Service from './r2-service';
import constant from '../const/constant';
import BizError from '../error/biz-error';
import {t} from '../i18n/i18n'
import verifyRecordService from './verify-record-service';
import domainUtils from '../utils/domain-uitls';
import userService from './user-service';
import { dbInit, DEFAULT_NOTICE } from '../init/init';

// 仅识别旧版初始化写入的完整默认文案，保留自定义公告中的 HTML。
const legacyNotice = 'This project is for learning and communication only. Illegal use is prohibited.<br>Please comply with local laws. The author assumes no legal liability.' +
	'<br><br>' +
	'本项目仅供学习交流，禁止用于违法业务。<br>请遵守当地法规，作者不承担任何法律责任。';

function isDefaultNotice(content: string) {
	return content === DEFAULT_NOTICE || content === legacyNotice;
}

// 系统设置。

const settingService = {

	// 从数据库刷新配置缓存。
	async refresh(): Promise<RuntimeSettingVo> {
		const [row, cached] = await Promise.all([
			db().select().from(setting).get(),
			kv().get<CachedSettingVo>(KvConst.SETTING, { type: 'json' })
		]);
		if (!row) {
			throw new BizError(t('notExist'));
		}
		const settingRow: CachedSettingVo = { ...row, resendTokens: JSON.parse(row.resendTokens), version: constant.SETTING_VERSION };
		settingRow.r2Domain = '';
		settingRow.admin = cached?.admin;
		await this.syncAdmin(settingRow);
		await kv().put(KvConst.SETTING, JSON.stringify(settingRow));
		return this.load(settingRow);
	},

	// 优先读取当前请求和 KV 中的配置。
	async query(): Promise<RuntimeSettingVo> {

		const cached = current().setting;
		if (cached?.version === constant.SETTING_VERSION && this.adminCacheMatches(cached)) {
			return cached;
		}

		const setting = await kv().get<CachedSettingVo>(KvConst.SETTING, { type: 'json' });

		if (setting?.version !== constant.SETTING_VERSION) {
			await dbInit.init();
			return this.refresh();
		}

		if (await this.syncAdmin(setting)) {
			await kv().put(KvConst.SETTING, JSON.stringify(setting));
		}

		return this.load(setting);
	},

	// 同步管理员配置。
	async syncAdmin(setting: CachedSettingVo): Promise<boolean> {
		if (this.adminCacheMatches(setting)) return false;
		setting.admin = env().admin && env().password ? await userService.initAdmin() : undefined;
		return true;
	},

	// 判断管理员缓存是否有效。
	adminCacheMatches(cached: Pick<CachedSettingVo, 'admin'>): boolean {
		if (cached?.admin) return cached.admin === env().admin;
		return !env().admin || !env().password;
	},

	// 解析域名和运行时设置。
	load(setting: CachedSettingVo): RuntimeSettingVo {
		let domainList = env().domain;

		if (typeof domainList === 'string') {
			try {
				domainList = JSON.parse(domainList)
			} catch (error) {
				throw new BizError(t('notJsonDomain'));
			}
		}

		if (!Array.isArray(domainList)) {
			throw new BizError(t('noDomainVariable'));
		}

		domainList = domainList.map((item: string) => '@' + item);

		let projectLink = env().project_link;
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
		runtime.autoRefresh = Number(setting.autoRefresh) === settingConst.autoRefresh.CLOSE
			? settingConst.autoRefresh.CLOSE : settingConst.autoRefresh.OPEN;

		current().setting = runtime;
		return runtime;
	},

	// 返回脱敏后的后台配置。
	async get(): Promise<SettingVo> {

		const [runtime, recordList] = await Promise.all([
			await this.query(),
			verifyRecordService.selectListByIP()
		]);

		// 脱敏只作用于响应，当前事件的其他服务仍需读取原始配置。
		const settingRow = { ...runtime, resendTokens: { ...runtime.resendTokens } };
		if (isDefaultNotice(settingRow.noticeContent)) {
			settingRow.noticeContent = t('defaultNotice');
		}
		settingRow.secretKey = settingRow.secretKey ? `${settingRow.secretKey.slice(0, 6)}******` : null;

		Object.keys(settingRow.resendTokens).forEach(key => {
			settingRow.resendTokens[key] = `${settingRow.resendTokens[key].slice(0, 12)}******`;
		});

		const s3AccessKey = settingRow.s3AccessKey ? `${settingRow.s3AccessKey.slice(0, 12)}******` : null;
		const s3SecretKey = settingRow.s3SecretKey ? `${settingRow.s3SecretKey.slice(0, 12)}******` : null;
		const tgBotToken = settingRow.tgBotToken ? `${settingRow.tgBotToken.slice(0, 20)}******` : null;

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
			...settingRow, s3AccessKey, s3SecretKey, tgBotToken, hasR2: !!env().r2, hasCfEmail: !!env().email,
			regVerifyOpen, addVerifyOpen, loginVerifyOpen,
			storageType: await r2Service.storageType()
		};
	},

	// 更新设置并刷新缓存。
	async set(params: SettingDto): Promise<void> {
		const days = params.trashCleanDays;
		if (days !== undefined && (!Number.isSafeInteger(days) || days < 0 || days > 3650)) {
			throw new BizError(t('invalidTrashCleanDays'));
		}
		const settingData = await this.query();
		// 只调整弹窗样式时，避免将管理员当前语言的译文写成自定义公告。
		if (isDefaultNotice(settingData.noticeContent) && params.noticeContent === t('defaultNotice')) {
			params.noticeContent = DEFAULT_NOTICE;
		}
		let resendTokens = { ...settingData.resendTokens, ...params.resendTokens };
		Object.keys(resendTokens).forEach(domain => {
			if (!resendTokens[domain]) delete resendTokens[domain];
		});

		if (params.webhookUrl !== undefined) {
			params.webhookUrl = domainUtils.toOssDomain(params.webhookUrl);
		}

		await db().update(setting).set({ ...params, resendTokens: JSON.stringify(resendTokens) }).returning().get();
		await this.refresh();
	},

	// 移除登录背景。
	async deleteBackground(): Promise<void> {

		const { background } = await this.query();
		if (!background) return

		if (background.startsWith('http')) {
			await db().update(setting).set({ background: '' }).run();
			await this.refresh()
			return;
		}

		if (background) {
			await r2Service.delete(background)
			await db().update(setting).set({ background: '' }).run();
			await this.refresh()
		}
	},

	// 上传或设置登录背景。
	async setBackground(params: BackgroundDto): Promise<string | null> {

		let { background } = params

		await this.deleteBackground();

		if (background && !background.startsWith('http')) {

			const file = fileUtils.base64ToFile(background)

			const arrayBuffer = await file.arrayBuffer();
			background = constant.BACKGROUND_PREFIX + await fileUtils.getBuffHash(arrayBuffer) + fileUtils.getExtFileName(file.name);

			await r2Service.putObj(background, arrayBuffer, {
				contentType: file.type,
				cacheControl: `public, max-age=31536000, immutable`,
				contentDisposition: `inline; filename="${file.name}"`
			});

		}

		await db().update(setting).set({ background }).run();
		await this.refresh();
		return background;
	},

	// 更新邮件黑名单。
	async setBlacklist(params: BlacklistDto): Promise<SettingVo> {
		const { blackSubject, blackContent, blackFrom  } = params
		await db().update(setting).set({ blackSubject, blackContent, blackFrom }).run();
		await this.refresh();
		return this.get();
	},

	// 提取公开站点配置。
	async websiteConfig(): Promise<WebsiteConfigVo> {

		const settingRow = await this.get();
		const token = await jwtUtils.getToken();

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
			domainList: settingRow.loginDomain === settingConst.loginDomain.HIDE && !token ? [] : settingRow.domainList,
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

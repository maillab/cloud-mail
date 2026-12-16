import analysisDao from '../dao/analysis-dao';
import orm from '../entity/orm';
import email from '../entity/email';
import { desc, count, eq, and, ne, isNotNull, gte } from 'drizzle-orm';
import { emailConst } from '../const/entity-const';
import kvConst from '../const/kv-const';
import dayjs from 'dayjs';
import { toUtc } from '../utils/date-uitil';

// Only active time zones need snapshots. Let unused ones expire without cron writes.
const ECHARTS_CACHE_TTL_SEC = 60 * 60;
const pendingByDb = new WeakMap();

function normalizeTimeZone(tz) {
	if (!tz || typeof tz !== 'string' || tz.length > 64) {
		return 'UTC';
	}
	try {
		return Intl.DateTimeFormat(undefined, { timeZone: tz }).resolvedOptions().timeZone;
	} catch {
		return 'UTC';
	}
}

const analysisService = {

	async echarts(c, params) {
		const timeZone = normalizeTimeZone(params?.timeZone);
		const cacheKey = this.echartsCacheKey({ timeZone });
		let pending = pendingByDb.get(c.env.db);
		if (!pending) {
			pending = new Map();
			pendingByDb.set(c.env.db, pending);
		}
		if (pending.has(cacheKey)) return pending.get(cacheKey);

		const task = this.readEcharts(c, timeZone, cacheKey).finally(() => pending.delete(cacheKey));
		pending.set(cacheKey, task);
		return task;
	},

	async readEcharts(c, timeZone, cacheKey) {
		if (!this.analysisCacheEnabled(c)) return this.queryEcharts(c, { timeZone });
		// Analytics are optional. A cache outage must not block the dashboard.
		try {
			const cache = await c.env.kv.get(cacheKey, { type: 'json' });
			if (cache) return cache;
		} catch {
			return this.queryEcharts(c, { timeZone });
		}

		const data = await this.queryEcharts(c, { timeZone });
		try {
			await c.env.kv.put(cacheKey, JSON.stringify(data), { expirationTtl: ECHARTS_CACHE_TTL_SEC });
		} catch {
			console.warn('Analytics cache write skipped');
		}
		return data;
	},

	async queryEcharts(c, params) {

		const timeZone = normalizeTimeZone(params?.timeZone);

		let utcDate = toUtc().startOf('day');
		let localDate = utcDate.tz(timeZone);

		utcDate = dayjs(utcDate.format('YYYY-MM-DD HH:mm:ss'));
		localDate = dayjs(localDate.format('YYYY-MM-DD HH:mm:ss'));

		//获取时差
		const diffHours = localDate.diff(utcDate, 'hour', true);
		const todayUtcStart = toUtc().startOf('day').format('YYYY-MM-DD HH:mm:ss');

		const [
			numberCount,
			nameRatio,
			receiveDayCountRaw,
			sendDayCountRaw,
			daySendCountRow
		] = await Promise.all([
			analysisDao.numberCount(c),

			orm(c)
				.select({ name: email.name, total: count() })
				.from(email)
				.where(and(eq(email.type, emailConst.type.RECEIVE), isNotNull(email.name), ne(email.name, 'noreply'), ne(email.name, '')))
				.groupBy(email.name)
				.orderBy(desc(count()))
				.limit(6),

			analysisDao.receiveDayCount(c, diffHours),
			analysisDao.sendDayCount(c, diffHours),

			orm(c)
				.select({ total: count() })
				.from(email)
				.where(and(eq(email.type, emailConst.type.SEND), gte(email.createTime, todayUtcStart)))
				.get(),
		]);

		const receiveDayCount = this.filterEmptyDay(receiveDayCountRaw, timeZone);
		const sendDayCount = this.filterEmptyDay(sendDayCountRaw, timeZone);

		return {
			numberCount,
			userDayCount: [],
			receiveRatio: {
				nameRatio
			},
			emailDayCount: {
				receiveDayCount,
				sendDayCount
			},
			daySendTotal: Number(daySendCountRow?.total || 0)
		};
	},

	filterEmptyDay(data, timeZone) {
		const today = toUtc().tz(timeZone).subtract(1, 'day');
		const previousDays = Array.from({ length: 15 }, (_, i) => {
			return today.subtract(i, 'day').format('YYYY-MM-DD');
		}).reverse();

		return previousDays.map(day => {
			const index = data.findIndex(item => item.date === day);
			const total = index > -1 ? data[index].total : 0;
			return { date: day, total };
		});
	},

	echartsCacheKey({ timeZone }) {
		return kvConst.ANALYSIS_ECHARTS + 'v2:' + encodeURIComponent(timeZone);
	},

	analysisCacheEnabled(c) {
		return c.env.analysis_cache === true || c.env.analysis_cache === 'true';
	}
};

export default analysisService;

import dayjs from 'dayjs'
import 'dayjs/locale/zh-cn'
import 'dayjs/locale/zh-tw'
import i18n from '@/i18n/index.js'
import {dayjsLocales} from '@/i18n/locale.js'
import utc from 'dayjs/plugin/utc'
import timezone from 'dayjs/plugin/timezone'
import {useSettingStore} from "@/store/setting.js";
const settingStore = useSettingStore();
dayjs.extend(utc)
dayjs.extend(timezone)
const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

export function fromNow(date) {
    const d = dayjs.utc(date).tz(timeZone).locale(dayjsLocales[settingStore.lang] || 'en');
    const now = dayjs();
    const diffSeconds = now.diff(d, 'second');
    const diffMinutes = now.diff(d, 'minute');
    const diffHours = now.diff(d, 'hour');
    const isToday = now.isSame(d, 'day');
    if (isToday) {
        if (diffSeconds < 60) return i18n.global.t('justNow');
        if (diffMinutes < 60) return i18n.global.t('minutesAgo', {count: diffMinutes});
        if (diffHours < 2) return i18n.global.t('oneHourAgo');
        return d.format(settingStore.lang === 'en' ? 'hh:mm A' : 'HH:mm');
    }
    if (settingStore.lang === 'en') {
        return d.year() === now.year() ? d.format('MMM D') : d.format('YYYY/MM/DD');
    }
    if (now.subtract(1, 'day').isSame(d, 'day')) {
        return `昨天 ${d.format('HH:mm')}`;
    }
    if (now.subtract(2, 'day').isSame(d, 'day')) {
        return `前天 ${d.format('HH:mm')}`;
    }
    return d.year() === now.year() ? d.format('M月D日') : d.format('YYYY/M/D');
}

export function formatDetailDate(time) {
    const d = dayjs.utc(time).tz(timeZone).locale(dayjsLocales[settingStore.lang] || 'en');
    const now = dayjs();

    const isSameYear = now.year() === d.year();

    if (settingStore.lang === 'en') {
        return isSameYear
            ? d.format('ddd, MMM D, h:mm A')
            : d.format('ddd, MMM D, YYYY, h:mm A');
    } else {
        return d.format('YYYY年M月D日 ddd AH:mm');
    }
}

export function tzDayjs(time) {
    return dayjs.utc(time).tz(timeZone).locale(dayjsLocales[settingStore.lang] || 'en')
}

export function toUtc(time) {
    return dayjs(time).utc()
}

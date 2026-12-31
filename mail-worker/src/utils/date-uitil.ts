import dayjs from 'dayjs'
import utc from 'dayjs/plugin/utc'
import timezone from 'dayjs/plugin/timezone'
dayjs.extend(utc)
dayjs.extend(timezone)

export function formatDetailDate(time: dayjs.ConfigType) {
	return dayjs(time).format('YYYY-MM-DD HH:mm:ss')
}

export function toUtc(time?: dayjs.ConfigType) {
	return dayjs.utc(time || dayjs())
}

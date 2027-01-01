import dayjs from "dayjs";
import "dayjs/locale/zh-cn";
import "dayjs/locale/zh-tw";
import i18n from "@/i18n/index";
import { dayjsLocales } from "@/i18n/locale";
import utc from "dayjs/plugin/utc";
import timezone from "dayjs/plugin/timezone";
import { useSettingStore } from "@/store/setting";
const settingStore = useSettingStore();
dayjs.extend(utc);
dayjs.extend(timezone);
const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

export function fromNow(date: string | Date) {
  const d = tzDayjs(date),
    now = dayjs();
  const diffSeconds = now.diff(d, "second"),
    diffMinutes = now.diff(d, "minute"),
    diffHours = now.diff(d, "hour");
  const isToday = now.isSame(d, "day");
  if (isToday) {
    if (diffSeconds < 60) return i18n.global.t("justNow");
    if (diffMinutes < 60) return i18n.global.t("minutesAgo", { count: diffMinutes });
    if (diffHours < 2) return i18n.global.t("oneHourAgo");
    return d.format(settingStore.lang === "en" ? "hh:mm A" : "HH:mm");
  }
  if (settingStore.lang === "en") {
    if (now.subtract(1, "day").isSame(d, "day")) return d.format("MMM D");
    return d.year() === now.year() ? d.format("MMM D") : d.format("YYYY/MM/DD");
  }
  if (now.subtract(1, "day").isSame(d, "day"))
    return `昨天 ${d.format("HH:mm")}`;
  if (now.subtract(2, "day").isSame(d, "day"))
    return `前天 ${d.format("HH:mm")}`;
  return d.year() === now.year() ? d.format("M月D日") : d.format("YYYY/M/D");
}

export function updateNow(date: string | Date) {
  return fromNow(date);
}
export function formatDetailDate(time: string | Date) {
  const d = tzDayjs(time),
    now = dayjs();
  return settingStore.lang === "en"
    ? now.year() === d.year()
      ? d.format("ddd, MMM D, h:mm A")
      : d.format("ddd, MMM D, YYYY, h:mm A")
    : d.format("YYYY年M月D日 ddd HH:mm");
}
export function tzDayjs(time: string | Date) {
  return dayjs.utc(time).tz(timeZone).locale(dayjsLocales[settingStore.lang]);
}
export function toUtc(time: string | Date) {
  return dayjs(time).utc();
}

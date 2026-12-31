import axios, { type AxiosError } from "axios";
import router from "@/router";
import i18n from "@/i18n/index";
import { useSettingStore } from "@/store/setting";
import type { HttpClient, RequestConfig } from "@/types/request";

const httpInstance = axios.create({ baseURL: import.meta.env.VITE_BASE_URL });

httpInstance.interceptors.request.use((config) => {
  const { lang } = useSettingStore();
  config.headers.Authorization = `${localStorage.getItem("token")}`;
  config.headers["accept-language"] = lang;
  return config;
});

function showError(message: string, type: "error" | "warning" = "error") {
  ElMessage({ message, type, plain: true, grouping: true, repeatNum: -4 });
}

function requestErrorMessage(error: AxiosError) {
  if (error.code === "ECONNABORTED" || error.code === "ETIMEDOUT") {
    return i18n.global.t("timeoutErrorMsg");
  }
  if (error.code === "ERR_NETWORK" || error.message?.includes("Network Error")) {
    return i18n.global.t("networkErrorMsg");
  }
  return i18n.global.t(error.response ? "serverBusyErrorMsg" : "reqFailErrorMsg");
}

httpInstance.interceptors.response.use(
  ({ data, config }) => {
    // Worker 也会用 HTTP 200 返回业务错误，只有业务成功时才能解包。
    if (data?.code === 200) return data.data;

    const failure: { code: number; message: string } =
      typeof data?.code === "number" && typeof data.message === "string"
        ? data
        : { code: 500, message: i18n.global.t("reqFailErrorMsg") };
    if (!(config as RequestConfig).noMsg) {
      const { code, message } = failure;
      showError(message, code === 403 ? "warning" : "error");
      if (code === 401) {
        localStorage.removeItem("token");
        void router.replace("/login");
      }
    }
    return Promise.reject(failure);
  },
  (error: AxiosError<{ message?: string }>) => {
    if (axios.isCancel(error)) return Promise.reject(error);
    if (error.status === 403) {
      if (error.config?.url === "/email/send") {
        return Promise.reject({
          code: 403,
          message:
            error.response?.data?.message || i18n.global.t("noSendPermission"),
        });
      }
      location.reload();
      return Promise.reject(error);
    }
    const config = error.config as RequestConfig | undefined;
    if (!config?.noMsg) {
      showError(requestErrorMessage(error));
    }
    return Promise.reject(error);
  },
);

export default httpInstance as unknown as HttpClient;

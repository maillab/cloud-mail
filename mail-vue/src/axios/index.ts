import axios from "axios";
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

httpInstance.interceptors.response.use(
  (response) => response.data.data,
  (error) => {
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
      ElMessage({
        message: i18n.global.t(
          error.message?.includes("Network Error")
            ? "networkErrorMsg"
            : "reqFailErrorMsg",
        ),
        type: "error",
        plain: true,
        grouping: true,
        repeatNum: -4,
      });
    }
    return Promise.reject(error);
  },
);

export default httpInstance as unknown as HttpClient;

import type {
  AxiosRequestConfig,
  CancelTokenSource,
  AxiosProgressEvent,
} from "axios";

export interface RequestConfig extends AxiosRequestConfig {
  noMsg?: boolean;
}

export interface HttpClient {
  get<T = any>(url: string, config?: RequestConfig): Promise<T>;
  delete<T = any>(url: string, config?: RequestConfig): Promise<T>;
  post<T = any>(
    url: string,
    data?: unknown,
    config?: RequestConfig,
  ): Promise<T>;
  put<T = any>(url: string, data?: unknown, config?: RequestConfig): Promise<T>;
  patch<T = any>(
    url: string,
    data?: unknown,
    config?: RequestConfig,
  ): Promise<T>;
}

export type { AxiosProgressEvent, CancelTokenSource };

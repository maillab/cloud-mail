import type {
  AxiosRequestConfig,
  CancelTokenSource,
  AxiosProgressEvent,
} from "axios";

export interface RequestConfig extends AxiosRequestConfig {
  noMsg?: boolean;
}

export interface HttpClient {
  get<T = unknown>(url: string, config?: RequestConfig): Promise<T>;
  delete<T = unknown>(url: string, config?: RequestConfig): Promise<T>;
  post<T = unknown>(
    url: string,
    data?: unknown,
    config?: RequestConfig,
  ): Promise<T>;
  put<T = unknown>(url: string, data?: unknown, config?: RequestConfig): Promise<T>;
  patch<T = unknown>(
    url: string,
    data?: unknown,
    config?: RequestConfig,
  ): Promise<T>;
}

export type { AxiosProgressEvent, CancelTokenSource };

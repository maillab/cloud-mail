/// <reference types="vite/client" />
interface ImportMetaEnv {
  readonly VITE_BASE_URL?: string;
  readonly VITE_STATIC_URL?: string;
  readonly VITE_OUT_DIR?: string;
  readonly VITE_PWA_NAME?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv & { DEV: boolean; BASE_URL: string };
}
declare const ElMessage: {
  (options: { message: string; type?: string; [key: string]: unknown }): void;
  error(message: string): void;
};
declare interface Window {
  turnstile?: {
    render(element: HTMLElement, options: Record<string, unknown>): string;
    reset(widgetId?: string): void;
    execute(widgetId?: string): void;
  };
}

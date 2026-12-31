/// <reference types="vite/client" />
import type { TinyMCE } from "./public/tinymce/tinymce";

declare global {
  interface ImportMetaEnv {
    readonly VITE_BASE_URL?: string;
    readonly VITE_STATIC_URL?: string;
    readonly VITE_OUT_DIR?: string;
    readonly VITE_PWA_NAME?: string;
  }

  interface ImportMeta {
    readonly env: ImportMetaEnv & { DEV: boolean; BASE_URL: string };
  }

  interface Window {
    tinymce?: TinyMCE;
    onTurnstileError?: (error: unknown) => void;
    onTurnstileSuccess?: (token: string) => void;
    turnstile?: {
      remove(widgetId: string): void;
      render(element: HTMLElement | string, options?: Record<string, unknown>): string;
      reset(widgetId?: string): void;
      execute(widgetId?: string): void;
    };
  }
}

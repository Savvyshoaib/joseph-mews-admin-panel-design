/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_CSP_CONNECT_SRC?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

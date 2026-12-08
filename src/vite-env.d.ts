/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** 統一登入大廳的網址，預設 https://game.yanchen.app */
  readonly VITE_LOBBY_ORIGIN?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

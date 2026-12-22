/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** The Apps Script web app address, ending in /exec. Optional in development (the local backend is used). */
  readonly VITE_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare module "@fontsource-variable/newsreader/opsz.css";
declare module "@fontsource-variable/newsreader/opsz-italic.css";
declare module "@fontsource-variable/public-sans";

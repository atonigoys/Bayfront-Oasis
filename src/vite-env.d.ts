/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** The Neon database URL for the branch, without credentials (https://ep-….aws.neon.tech/neondb). */
  readonly VITE_NEON_URL?: string;
  /** The "bayfront" Neon Function that stores files (https://<branch-id>-bayfront.compute.….aws.neon.tech). */
  readonly VITE_NEON_FUNCTION_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare module "@fontsource-variable/newsreader/opsz.css";
declare module "@fontsource-variable/newsreader/opsz-italic.css";
declare module "@fontsource-variable/public-sans";

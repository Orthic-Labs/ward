import type { Plugin } from "vite";
import type { HeadersConfig } from "./web-csp.mjs";

export function staticSitePlugin(options: {
  app: string;
  version: string;
  commit: string;
  inputs?: Record<string, unknown>;
  csp: string;
  headers: HeadersConfig;
}): Plugin;

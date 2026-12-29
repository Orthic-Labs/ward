import type { Plugin } from "vite";

export function syncWorkerBundlePlugin(options?: { dir?: string; workerKey?: string }): Plugin;

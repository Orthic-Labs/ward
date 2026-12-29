// Cloudflare Pages Advanced Mode entry bundling the same-origin setup relay Function.
// Compiled into `dist/_worker.js` during `vite build` and hashed into `build-manifest.json`.
import { onRequest } from "../functions/api/cf-setup/[[path]]";

export default {
  async fetch(
    request: Request,
    env: { ASSETS: { fetch: (req: Request) => Promise<Response> } },
  ): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/cf-setup/")) {
      return onRequest({ request });
    }
    return env.ASSETS.fetch(request);
  },
};

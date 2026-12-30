import type { Plugin } from "vite";

export interface ContentSecurityPolicies {
  meta: string;
  header: string;
  development: string;
}

export interface HeaderRule {
  path: string;
  detach?: readonly string[];
  headers: Record<string, string>;
}

export interface HeadersConfig {
  comment: string;
  rules: HeaderRule[];
}

export function strictStaticPolicy(options: {
  connect?: readonly string[];
  devConnect?: string;
  allowSelf?: readonly string[];
  trustedTypes?: readonly string[];
  comment: string;
}): { policies: ContentSecurityPolicies; headers: HeadersConfig };

export function cspPlugin(
  defaultPolicies: Pick<ContentSecurityPolicies, "meta" | "development">,
  routeOverrides?: Record<string, Pick<ContentSecurityPolicies, "meta" | "development">>,
): Plugin;

import type { ReactNode } from "react";
import { COPY } from "./copy";

/** Ward heraldic shield emblem matching web/src/favicon.svg. Pure SVG DOM (zero inline style, strict CSP safe). */
export function WardMark({ className = "rp-mark" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 200 200" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="ward-mark-bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#2C2C31" />
          <stop offset="100%" stopColor="#17171A" />
        </linearGradient>
      </defs>
      <path
        fill="url(#ward-mark-bg)"
        d="M100 0C148 0 172 0 186 14S200 52 200 100S200 172 186 186S148 200 100 200S28 200 14 186S0 148 0 100S0 28 14 14S52 0 100 0Z"
      />
      <path
        fill="#FDFDFB"
        d="M36 44L75 57V83L47 73L53 89L67 94V111L86 124V66L100 71L114 66V124L133 111V94L147 89L153 73L125 83V57L164 44V122Q164 130 157 135L117 162L100 150L83 162L43 135Q36 130 36 122Z"
      />
    </svg>
  );
}

export function IconLock({ className = "rp-ico" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="4" y="9" width="12" height="8.5" rx="2" />
      <path d="M6.75 9V6.25a3.25 3.25 0 0 1 6.5 0V9" />
    </svg>
  );
}

export function IconPlus({ className = "rp-ico" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" aria-hidden="true">
      <path d="M10 4.5v11M4.5 10h11" />
    </svg>
  );
}

export function IconDevices({ className = "rp-ico" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="2.5" y="4" width="10.5" height="8.5" rx="1.5" />
      <path d="M5.5 15.5h4.5" />
      <rect x="13" y="7.5" width="4.5" height="8" rx="1.2" />
    </svg>
  );
}

export function IconKey({ className = "rp-ico" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="7" cy="10" r="3.25" />
      <path d="M10.25 10H17.5M14.75 10v2.5M17.5 10v2" />
    </svg>
  );
}

export function IconChevron({ className = "rp-ico-sm" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 3.75L10.25 8 6 12.25" />
    </svg>
  );
}

export function IconShieldCheck({ className = "rp-ico-sm" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8 1.75L13 3.75v3.75c0 3.2-2.1 5.65-5 6.75-2.9-1.1-5-3.55-5-6.75V3.75L8 1.75Z" />
      <path d="M5.75 8.1l1.5 1.5 3-3.25" />
    </svg>
  );
}

/** Centered atmospheric stage + elevated card for onboarding, unlock, pairing, and recovery flows. */
export function AuthStage({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  return (
    <main className="rp-stage">
      <div className="rp-auth-wrap">
        <div className="rp-auth-brand">
          <WardMark className="rp-mark rp-mark-lg" />
          <div className="rp-auth-brand-text">
            <span className="rp-wordmark">{COPY.app}</span>
            <span className="rp-eyebrow">Web Vault</span>
          </div>
        </div>
        <div className="rp-auth-card">{children}</div>
        {footer ? <div className="rp-auth-footer">{footer}</div> : null}
      </div>
    </main>
  );
}

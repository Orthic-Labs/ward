import { CLOUDFLARE_SETUP_WIRED } from "./config";
import { O } from "./copy";

export type SignUpStep = "password" | "kit" | "cloudflare";

/** The steps this build's sign-up has, in order. Cloudflare runs before the Emergency Kit when wired so the kit includes the sign-in address. */
export const SIGN_UP_STEPS: readonly SignUpStep[] = CLOUDFLARE_SETUP_WIRED ? ["cloudflare", "password", "kit"] : ["password", "kit"];

/** Where a person is in sign-up. Presentation only: it holds no state and decides nothing. */
export default function Steps({ current }: { current: SignUpStep }) {
  const at = SIGN_UP_STEPS.indexOf(current);
  return (
    <ol className="rp-steps" aria-label={O.steps.label}>
      {SIGN_UP_STEPS.map((step, i) => (
        <li key={step} className="rp-step" data-state={i < at ? "done" : i === at ? "current" : "todo"} aria-current={i === at ? "step" : undefined}>
          <span className="rp-step-n" aria-hidden="true">{i + 1}</span>
          {O.steps[step]}
        </li>
      ))}
    </ol>
  );
}

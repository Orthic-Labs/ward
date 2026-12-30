import type { ReactNode } from "react";

const MARK = "M36 44L75 57V83L47 73L53 89L67 94V111L86 124V66L100 71L114 66V124L133 111V94L147 89L153 73L125 83V57L164 44V122Q164 130 157 135L117 162L100 150L83 162L43 135Q36 130 36 122Z";
const DEPTHS = [9, 12, 7, 10, 12, 8, 11, 9];

/** The ward line: flat when locked, one key tooth for each character typed. */
function linePath(teeth: number): string {
  let path = "M2 4";
  for (let i = 0; i < Math.min(teeth, 16); i++) {
    const x = 2 + i * 12;
    const y = DEPTHS[i % DEPTHS.length];
    path += `H${x + 3}L${x + 5} ${y}H${x + 9}L${x + 11} 4`;
  }
  return `${path}H198`;
}

/** The screens before the vault: the mark, one sentence, one thing to do (ward-mockups-iphone-sign-in.html). */
export default function Gate({ title, body, teeth = 0, children, others, testId }: {
  title: string; body?: ReactNode; teeth?: number; children: ReactNode; others?: ReactNode; testId: string;
}) {
  return (
    <div className="wd-gate" data-testid={testId}>
      <svg width="60" height="60" viewBox="0 0 200 200" aria-hidden="true"><rect width="200" height="200" rx="45" fill="#121316" stroke="var(--rk-line)" strokeWidth="4" /><path d={MARK} fill="#fff" /></svg>
      <h1>{title}</h1>
      <svg className="wd-line" viewBox="0 0 200 16" aria-hidden="true"><path d={linePath(teeth)} /></svg>
      {body ? <p className="wd-gate-body">{body}</p> : null}
      <div className="wd-gate-act">{children}</div>
      {others ? <div className="wd-gate-others">{others}</div> : null}
    </div>
  );
}

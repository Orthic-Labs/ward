// The generated wasm-bindgen package ("rp-wasm" aliases web/pkg/rp_wasm.js, see vite.config.ts and the README). Its surface
// is `WasmBindings` and `EnrollWasmBindings` in @rightkit/vault-web, which the workers bind it to. The page itself uses
// only the two rule objects below.
declare module "rp-wasm" {
  export default function init(): Promise<unknown>;
  export function sign_up_pending(checkpoint: string | undefined): boolean;
  export function sign_up_takes_over(checkpoint: string | undefined, hasRedirect: boolean, query: string, unlocked: boolean): boolean;
  export class LockGuard {
    event(event: string, nowMs: number): string | undefined;
    phase(): string;
    isUnlocked(): boolean;
    lockSeq(): number;
    sessionEvent(event: string): string;
  }
  export class SyncTimer {
    start(nowMs: number): void;
    stop(): void;
    local_change(nowMs: number): void;
    begin(nowMs: number): boolean;
    finished(outcome: string, retryAfterSeconds: number | undefined, nowMs: number): void;
    next_in(nowMs: number): number | undefined;
  }
}

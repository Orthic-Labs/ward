import { useState } from "react";
import { Button } from "@rightkit/react-shell/react";
import { DETAIL } from "../copy/detail";
import { copySecret } from "../lib/clipboard";
import { useTotp } from "@rightkit/vault-ui";
import { records } from "../lib/clients";
import { errorText, useVaultGuard } from "../lib/session";

const T = DETAIL;

function formatCode(code: string): string {
  if (code.length === 6) return `${code.slice(0, 3)} ${code.slice(3)}`;
  if (code.length === 8) return `${code.slice(0, 4)} ${code.slice(4)}`;
  return code;
}

/**
 * Live RFC 6238 TOTP row. The seed never leaves the engine: only the time-limited code and remaining validity seconds
 * cross the IPC boundary, and copying uses concealed clipboard. A refresh that fails clears the code, so an expired
 * code is never shown as current. A row whose first read fails is not shown at all.
 */
export default function TotpRow({ id }: { id: string }) {
  const guard = useVaultGuard();
  const { code: totp, loaded, secondsLeft: remaining, failed } = useTotp(records.totp, id, guard);
  const [note, setNote] = useState("");

  const copy = async () => {
    if (!totp) return;
    try {
      await copySecret(totp.code);
      setNote(T.copySecretNote);
    } catch (e) {
      setNote(errorText(e));
    }
  };

  if (loaded === "none") return null;

  return (
    <div className="rp-line flex items-center gap-3 px-4 py-3" data-testid="totp-row">
      <div className="min-w-0 flex-1">
        <div className="rp-muted text-xs">{T.totp}</div>
        <div className="flex items-center gap-2">
          <span className="rp-mono text-base font-medium" data-testid="totp-code">
            {totp ? formatCode(totp.code) : "··· ···"}
          </span>
          {totp ? (
            <span className="rp-tag" data-tone={remaining <= 5 ? "bad" : "idle"} data-testid="totp-remaining">
              {T.totpValidFor(remaining)}
            </span>
          ) : null}
        </div>
        {failed ? <div className="rp-muted text-xs" role="alert">{T.totpUnavailable}</div> : null}
        {note ? <div className="rp-muted text-xs" role="status">{note}</div> : null}
      </div>
      <Button variant="ghost" size="sm" data-testid="copy-totp" disabled={!totp} onClick={() => void copy()}>
        {T.copy}
      </Button>
    </div>
  );
}

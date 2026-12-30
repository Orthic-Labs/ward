import { useEffect, useState } from "react";
import { Button } from "@rightkit/react-shell/react";
import { useBrowsers } from "@rightkit/vault-ui";
import { browsersCopy as T } from "../copy/browsers";
import { browsers } from "../lib/clients";
import { settings } from "../lib/services";

/** Kept in the app's settings: the person has said not now. */
const CLOSED = "browserOfferClosed";

/** Over the items while no browser here is set up for the extension. `wait`: an empty vault has nothing to fill yet. */
export default function BrowserOffer({ wait, onSetUp }: { wait: boolean; onSetUp: () => void }) {
  const { list, connected } = useBrowsers(browsers);
  // Nothing is offered before the answer is known.
  const [closed, setClosed] = useState(true);
  useEffect(() => {
    settings.load().then((s) => setClosed(s.values[CLOSED] === true), () => undefined);
  }, []);
  if (wait || closed || connected || !list.some((b) => b.state === "absent" || b.state === "removed")) return null;
  return (
    <div className="rp-panel m-3 flex flex-wrap items-center gap-3 p-3" data-testid="browser-offer">
      <div className="min-w-0 flex-1">
        <div className="font-medium">{T.offerTitle}</div>
        <div className="rp-muted text-sm">{T.offerBody}</div>
      </div>
      <Button variant="primary" size="sm" data-testid="browser-offer-on" onClick={onSetUp}>{T.offerOn}</Button>
      <Button variant="ghost" size="sm" data-testid="browser-offer-later" onClick={() => { setClosed(true); void settings.patch({ [CLOSED]: true }).catch(() => undefined); }}>{T.offerLater}</Button>
    </div>
  );
}

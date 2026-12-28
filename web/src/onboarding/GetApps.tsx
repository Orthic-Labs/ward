import { LINKS } from "./config";
import { O } from "./copy";

const A = O.apps;

/** Where to get each app, and how a new device joins. Links only: it reads nothing from the vault. */
export default function GetApps() {
  const apps = [
    { name: A.mac, body: A.macBody, action: A.macAction, href: LINKS.releases, primary: true },
    { name: A.windows, body: A.windowsBody, action: A.windowsAction, href: LINKS.releases, primary: true },
    { name: A.iphone, body: A.iphoneBody, action: A.iphoneAction, href: LINKS.appStore, primary: false },
    { name: A.extension, body: A.extensionBody, action: A.extensionAction, href: LINKS.chromeExtension, primary: false },
  ];
  return (
    <section className="rp-page" data-testid="apps-page">
      <div className="rp-auth-head">
        <h1>{A.title}</h1>
        <p className="rp-muted">{A.body}</p>
      </div>
      <div className="rp-cards rp-cards-2">
        {apps.map((app) => (
          <div className="rp-card" key={app.name}>
            <h2>{app.name}</h2>
            <p className="rp-muted rp-grow">{app.body}</p>
            {app.href === "" ? (
              <span className="rp-tag rp-tag-quiet">{A.soon}</span>
            ) : (
              <a className="rp-btn" data-variant={app.primary ? "primary" : undefined} href={app.href} target="_blank" rel="noreferrer noopener">{app.action}</a>
            )}
          </div>
        ))}
      </div>
      <div className="rp-panel rp-stack-sm">
        <h2 className="rp-h3">{A.joinTitle}</h2>
        <p className="rp-muted">{A.joinBody}</p>
      </div>
      <p className="rp-faint rp-small">{A.android}</p>
    </section>
  );
}

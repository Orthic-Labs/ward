import { COPY } from "../ui/copy";
import { IconShieldCheck, WardMark } from "../ui/WardChrome";
import { CLOUDFLARE_SETUP_WIRED, LINKS } from "./config";
import { O } from "./copy";

const W = O.welcome;

/**
 * The front door for a browser with no vault: what Ward is, and the two ways in. It starts nothing itself; the two
 * buttons hand over to the create and the existing-vault flows.
 */
export default function Welcome({ onCreate, onHave }: { onCreate: () => void; onHave: () => void }) {
  const steps = [
    { title: W.step1Title, body: W.step1Body },
    { title: W.step2Title, body: W.step2Body },
    CLOUDFLARE_SETUP_WIRED ? { title: W.step3CloudTitle, body: W.step3CloudBody } : { title: W.step3Title, body: W.step3Body },
  ];
  return (
    <div className="rp-welcome" data-testid="enroll-choose">
      <header className="rp-welcome-bar">
        <div className="rp-bar-brand">
          <WardMark />
          <span>{COPY.app}</span>
        </div>
        <nav className="rp-welcome-links" aria-label={COPY.app}>
          <a className="rp-link" href={LINKS.source} rel="noreferrer noopener">{W.source}</a>
          <button className="rp-btn rp-btn-sm" data-testid="welcome-have-top" onClick={onHave}>{W.have}</button>
        </nav>
      </header>
      <main className="rp-welcome-main">
        <section className="rp-hero">
          <span className="rp-eyebrow">{W.badge}</span>
          <h1 className="rp-hero-title">{W.title}</h1>
          <p className="rp-hero-body">{W.body}</p>
          <div className="rp-hero-actions">
            <button className="rp-btn rp-btn-lg" data-variant="primary" data-testid="enroll-create" onClick={onCreate}>{W.create}</button>
            <button className="rp-btn rp-btn-lg" data-testid="enroll-have" onClick={onHave}>{W.have}</button>
          </div>
        </section>
        <section className="rp-cards" aria-label={W.stepsLabel}>
          {steps.map((s, i) => (
            <div className="rp-card" key={s.title}>
              <span className="rp-step-n" aria-hidden="true">{i + 1}</span>
              <h2>{s.title}</h2>
              <p className="rp-muted">{s.body}</p>
            </div>
          ))}
        </section>
      </main>
      <footer className="rp-welcome-foot">
        <span className="rp-welcome-note"><IconShieldCheck />{COPY.web.sessionNote}</span>
        <span>{W.licence}</span>
        <a className="rp-link" href={LINKS.security} rel="noreferrer noopener">{W.security}</a>
      </footer>
    </div>
  );
}

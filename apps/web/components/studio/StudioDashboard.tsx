import Link from "next/link";
import type { StudioResponse } from "@craftgali/shared/contracts";
import { CopyLink } from "./CopyLink";
import { Greeting } from "./Greeting";

/**
 * S3 — the studio dashboard. Every figure is counted from the seller's own
 * rows by the API; nothing here is stated. Panels for things the platform does
 * not measure yet (views, offers, photo scores, verification) are absent
 * rather than filled with someone else's numbers.
 */
export function StudioDashboard({
  name,
  handle,
  liveCount,
  slots,
  stats,
}: {
  name: string;
  handle: string;
  liveCount: number;
  /** Pieces this shop may have live at once. */
  slots: number;
  stats: StudioResponse["stats"];
}) {
  const waiting = stats.awaitingReply;

  return (
    <main className="cg-studio">
      <div className="cg-studio__head">
        <Greeting name={name.split(" ")[0]} tierLine={`Free plan · ${slots} pieces live at a time`} />
        <p className="cg-studio__link">
          Storefront: <strong>craftgali.com/@{handle}</strong> ·{" "}
          <CopyLink value={`https://craftgali.com/@${handle}`} />
        </p>
      </div>

      <div className="cg-studio__top">
        {waiting ? (
          <section className="cg-nudge">
            <h2 className="cg-eyebrow cg-nudge__label">Next best thing to do</h2>
            <p className="cg-nudge__lead">
              {waiting === 1 ? "1 buyer is waiting" : `${waiting} buyers are waiting`} on a reply.
            </p>
            <p className="cg-nudge__body">Their last message is the newest one in the conversation.</p>
            <Link href="/messages" className="cg-nudge__action">
              Open your messages
            </Link>
          </section>
        ) : null}

        <section className="cg-card">
          <header className="cg-card__head">
            <h2 className="cg-eyebrow">Pieces live</h2>
            <span className="cg-card__aside">Free plan</span>
          </header>

          <p className="cg-card__figure">
            <strong>{liveCount}</strong> live right now
          </p>

          {/* Slots are a shelf, not a quota — the bar shows how much of the
              shelf is spoken for right now, not how much has ever been used. */}
          <div className="cg-slots" role="img" aria-label={`${liveCount} of ${slots} slots filled`}>
            {Array.from({ length: slots }, (_, index) => (
              <span key={index} className={`cg-slot ${index < liveCount ? "cg-slot--on" : ""}`} />
            ))}
          </div>

          <p className="cg-card__note">
            Slots count pieces that are live at the same time, not pieces you&rsquo;ve ever uploaded.
            Mark one sold and the slot frees immediately.
          </p>
        </section>

        <section className="cg-card">
          <h2 className="cg-eyebrow">So far</h2>
          <dl className="cg-week">
            <Figure value={stats.saves} label="Saves" />
            <Figure value={stats.conversations} label="Conversations" />
            <Figure value={stats.sold} label="Sold" />
          </dl>
        </section>
      </div>
    </main>
  );
}

function Figure({ value, label }: { value: number; label: string }) {
  return (
    <div>
      <dt className="cg-week__figure">{value}</dt>
      <dd className="cg-week__label">{label}</dd>
    </div>
  );
}

import Link from "next/link";
import type { ArchivedEditionView } from "@craftgali/shared/contracts";
import { rupees } from "@/components/marketplace/PieceCard";
import { photoUrl } from "@/lib/media";
import { NewsletterSignup } from "./NewsletterSignup";

/** F-15: a past edition as a public page, with the signup form. */
export function ArchivedEdition({ edition: e }: { edition: ArchivedEditionView }) {
  return (
    <main className="cg-community">
      <p className="cg-eyebrow"><Link href="/newsletter/archive">Past editions</Link></p>
      <h1 className="cg-shelf__title">{e.subject}</h1>
      {e.intro ? <p className="cg-shelf__lede">{e.intro}</p> : null}
      {e.spotlight ? <p>Artist of the week: <Link href={`/artist/${e.spotlight.handle}`}>{e.spotlight.name}</Link></p> : null}
      <ul className="cg-post__pieces">
        {e.listings.map((l) => (
          <li key={l.id} className="cg-post__piece">
            {l.photoId ? <img src={photoUrl(l.photoId)} alt={`${l.title}, ${rupees(l.priceInr)}`} width={72} height={72} /> : null}
            {/* A sold or removed piece opens its artist's storefront, never an error. */}
            <Link href={l.status === "live" ? `/listing/${l.id}` : `/artist/${l.handle}`}>{l.title}</Link>
            <span>{rupees(l.priceInr)} · {l.neighbourhood} · {l.shopName}{l.status !== "live" ? " · sold" : ""}</span>
          </li>
        ))}
      </ul>
      <section>
        <h2 className="cg-section__title">Get next week&rsquo;s edition</h2>
        <NewsletterSignup source="archive" />
      </section>
    </main>
  );
}

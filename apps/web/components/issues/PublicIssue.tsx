import Link from "next/link";
import type { PublicIssueResponse } from "@craftgali/shared/contracts";
import { rupees } from "@/components/marketplace/PieceCard";
import { issuePhotoUrl, photoUrl } from "@/lib/media";
import { ArtistSubscribe } from "./ArtistSubscribe";

/** F-28: a past issue on the artist's portfolio, with a subscribe form. */
export function PublicIssue({ issue }: { issue: PublicIssueResponse["issue"] }) {
  return (
    <main className="cg-community">
      <p className="cg-eyebrow"><Link href={`/artist/${issue.handle}`}>{issue.shopName}</Link> · {new Date(issue.sentAt).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}</p>
      <h1 className="cg-shelf__title">{issue.subject}</h1>
      <div className="cg-post__body">{issue.body}</div>
      {issue.photoIds.length ? (
        <div className="cg-post__photos">{issue.photoIds.map((id) => <img key={id} src={issuePhotoUrl(id)} alt={`Photo from ${issue.shopName}`} />)}</div>
      ) : null}
      {issue.listings.length ? (
        <ul className="cg-post__pieces">
          {issue.listings.map((l) => (
            <li key={l.id} className="cg-post__piece">
              {l.photoId ? <img src={photoUrl(l.photoId)} alt="" width={56} height={56} /> : null}
              <Link href={l.status === "live" ? `/listing/${l.id}` : `/artist/${issue.handle}`}>{l.title}</Link>
              <span>{rupees(l.priceInr)}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <p><Link href={`/messages?to=${issue.handle}`} className="cg-btn cg-btn--outline">Message the artist</Link></p>
      <ArtistSubscribe handle={issue.handle} shopName={issue.shopName} source="archive" />
    </main>
  );
}

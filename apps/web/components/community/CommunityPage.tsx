import Link from "next/link";
import type { CommunityPost, CommunityView, PostListing } from "@craftgali/shared/contracts";
import { rupees } from "@/components/marketplace/PieceCard";
import { alertsAction, leaveAction, postToolAction } from "@/lib/actions/community";
import { postToIssueAction } from "@/lib/actions/issues";
import { communityPhotoUrl, photoUrl } from "@/lib/media";
import { ActionButton } from "./ActionButton";
import { ArtistSubscribe } from "@/components/issues/ArtistSubscribe";
import { CommentForm, Composer, JoinForm, ReportLink } from "./CommunityForms";

const when = (iso: string) =>
  new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });

function Pieces({ listings }: { listings: PostListing[] }) {
  if (!listings.length) return null;
  return (
    <ul className="cg-post__pieces">
      {listings.map((l) => (
        <li key={l.id} className="cg-post__piece">
          {l.photoId ? <img src={photoUrl(l.photoId)} alt="" width={56} height={56} /> : null}
          <Link href={`/listing/${l.id}`}>{l.title}</Link>
          <span>{rupees(l.priceInr)}</span>
          {l.buyNow ? <Link href={l.buyNow} className="cg-btn cg-btn--solid cg-btn--sm">Buy Now</Link> : <span className="cg-chip">{l.status}</span>}
        </li>
      ))}
    </ul>
  );
}

function Photos({ ids }: { ids: string[] }) {
  if (!ids.length) return null;
  return (
    <div className="cg-post__photos">
      {ids.map((id) => <img key={id} src={communityPhotoUrl(id)} alt="Photo from the artist" loading="lazy" />)}
    </div>
  );
}

/**
 * An artist's community (F-16 to F-21).
 *
 * `posts` is null for anyone who may not read them: a visitor sees the name,
 * description, rules, member count and the pinned post, and a way in.
 */
export function CommunityPage({
  community: c,
  posts,
  listings,
}: {
  community: CommunityView;
  posts: CommunityPost[] | null;
  listings: { id: string; title: string }[];
}) {
  const v = c.viewer;
  const back = `/community/${c.handle}`;
  const open = c.status === "active" && !c.readOnly;
  const canComment = open && (v?.artist || (v?.member && !v.muted));
  const tool = (post: string, t: string, label: string, extra: Record<string, string> = {}) => (
    <ActionButton action={postToolAction} fields={{ handle: c.handle, post, tool: t, ...extra }} label={label} />
  );

  return (
    <main className="cg-community">
      {c.coverId ? <img className="cg-community__cover" src={communityPhotoUrl(c.coverId)} alt="" /> : null}
      <header className="cg-community__head">
        <p className="cg-eyebrow"><Link href={`/artist/${c.handle}`}>{c.shopName}</Link> · {c.memberCount} {c.memberCount === 1 ? "member" : "members"}</p>
        <h1 className="cg-shelf__title">{c.name}</h1>
        <p className="cg-shelf__lede">{c.description}</p>
        <details className="cg-community__rules"><summary>House rules</summary><p>{c.rules}</p></details>
        {c.status === "paused" ? <p className="cg-notice">The artist has paused this community for now.</p> : null}
        {c.status === "closing" && c.closesAt ? <p className="cg-notice">This community is closing on {when(c.closesAt)}. The storefront stays open.</p> : null}
        {c.readOnly ? <p className="cg-notice">This community is read-only for now.</p> : null}

        {v?.artist ? (
          <Link href="/sell/community" className="cg-btn cg-btn--outline cg-btn--sm">Members and settings</Link>
        ) : v?.member ? (
          <div className="cg-community__me">
            <ActionButton action={alertsAction} fields={{ handle: c.handle, alerts: v.alerts ? "no" : "yes" }} label={v.alerts ? "Turn alerts off" : "Turn alerts on"} />
            <ActionButton action={leaveAction} fields={{ handle: c.handle }} label="Leave" />
          </div>
        ) : v?.banned ? (
          <p className="cg-notice">You can't take part in this community.</p>
        ) : c.status !== "closing" ? (
          <JoinForm handle={c.handle} />
        ) : null}
        {v && !v.artist ? <ReportLink kind="community" id={c.id} back={back} /> : null}
        {v?.artist ? null : <ArtistSubscribe handle={c.handle} shopName={c.shopName} source="community" />}
      </header>

      {v?.artist && open ? <Composer handle={c.handle} listings={listings} /> : null}
      {/* F-23: members start posts only when the artist allows it; no piece links. */}
      {!v?.artist && v?.member && !v.muted && c.memberPosts && open ? <Composer handle={c.handle} listings={[]} /> : null}

      {posts === null ? (
        c.pinned ? (
          <article className="cg-post cg-post--pinned">
            <p className="cg-post__meta">Pinned · {when(c.pinned.createdAt)}</p>
            <p className="cg-post__body">{c.pinned.body}</p>
            <Photos ids={c.pinned.photoIds} />
            <Pieces listings={c.pinned.listings} />
            <p className="cg-post__more">Join to see more posts and the conversation.</p>
          </article>
        ) : null
      ) : posts.length === 0 ? (
        <p className="cg-empty">No posts yet.</p>
      ) : (
        posts.map((p) => (
          <article key={p.id} id={`post-${p.id}`} className={`cg-post${p.pinned ? " cg-post--pinned" : ""}`}>
            <p className="cg-post__meta">{p.pinned ? "Pinned · " : ""}{p.byArtist ? "" : `${p.authorName} · `}{when(p.createdAt)}{p.editedAt ? " · edited" : ""}{p.locked ? " · comments locked" : ""}</p>
            {p.status === "held" ? (
              <p className="cg-notice">This seems to include a phone number or address, so only you can see it. Edit it out: deals happen in Craftgali chat.</p>
            ) : null}
            <p className="cg-post__body">{p.body}</p>
            <Photos ids={p.photoIds} />
            <Pieces listings={p.listings} />
            <div className="cg-post__tools">
              {canComment && p.status === "live"
                ? tool(p.id, "react", `${p.reacted ? "♥" : "♡"} ${p.reactionCount}`)
                : <span>♡ {p.reactionCount}</span>}
              {v?.artist ? (
                <>
                  {tool(p.id, p.pinned ? "unpin" : "pin", p.pinned ? "Unpin" : "Pin")}
                  {tool(p.id, p.locked ? "unlock" : "lock", p.locked ? "Unlock comments" : "Lock comments")}
                  {tool(p.id, "delete", "Delete post")}
                  {p.byArtist && p.status === "live" ? <ActionButton action={postToIssueAction} fields={{ post: p.id }} label="Send as newsletter" /> : null}
                </>
              ) : (
                <ReportLink kind="post" id={p.id} back={back} />
              )}
            </div>
            <ul className="cg-comments">
              {p.comments.map((k) => (
                <li key={k.id} className="cg-comment">
                  <strong>{k.authorName}{k.artist ? " · artist" : ""}</strong> {k.body}
                  {k.status === "held" ? <em className="cg-act__note"> Only you can see this until you remove the phone number or address.</em> : null}
                  <span className="cg-comment__tools">
                    {v?.artist || k.mine ? tool(p.id, "delete-comment", "Delete comment", { comment: k.id }) : <ReportLink kind="comment" id={k.id} back={back} />}
                  </span>
                </li>
              ))}
            </ul>
            {canComment && p.status === "live" && !p.locked ? <CommentForm handle={c.handle} post={p.id} /> : null}
          </article>
        ))
      )}
    </main>
  );
}

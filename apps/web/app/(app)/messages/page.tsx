import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import type { InboxResponse, OpenedThreadResponse } from "@craftgali/shared/contracts";
import { api, ApiError } from "@/lib/api";
import { requireUser } from "@/lib/guard";

export const metadata: Metadata = { title: "Messages" };
export const dynamic = "force-dynamic";

/**
 * The inbox — and the front door.
 *
 * Every "Message Anaya" and "Make an offer" link on the site lands here with
 * `?to=`, `?about=` or (a Pre-Loved piece) `?resale=`. The API resolves those to a thread (created if new)
 * and this page redirects into it. Over the limit, or a target that does not
 * exist, simply shows the inbox — as before.
 */
export default async function MessagesPage(
  props: {
    searchParams: Promise<{ to?: string; about?: string; offer?: string; resale?: string }>;
  }
) {
  const searchParams = await props.searchParams;
  await requireUser("/messages");

  const about = searchParams.about ?? searchParams.offer;
  if (about || searchParams.to || searchParams.resale) {
    try {
      const opened = await api<OpenedThreadResponse>("/threads", {
        method: "POST",
        /* `ref`: the newsletter delivery a click came from, if any (F-14). */
        body: { about, to: searchParams.to, resale: searchParams.resale, ref: (await cookies()).get("cg_ref")?.value },
      });
      redirect(`/messages/${opened.id}${searchParams.offer ? "?offer=1" : ""}`);
    } catch (error) {
      if (!(error instanceof ApiError) || error.status >= 500) throw error;
    }
  }

  const { threads } = await api<InboxResponse>("/me/inbox");

  return (
    <main className="cg-inbox">
      <header className="cg-inbox__head">
        <h1 className="cg-shelf__title">Messages</h1>
        <p className="cg-shelf__lede">
          Agree the price here, then meet. A conversation that moves to another number
          straight away is the shape most scams take.
        </p>
      </header>

      {threads.length ? (
        <ul className="cg-inbox__list">
          {threads.map((t) => (
            <li key={t.id}>
              <Link href={`/messages/${t.id}`} className={`cg-thread ${t.unread ? "cg-thread--unread" : ""}`}>
                <span className="cg-thread__who">
                  {t.withName}
                  {t.role === "seller" ? <span className="cg-thread__role">buyer</span> : null}
                </span>
                {t.subject ? <span className="cg-thread__subject">about {t.subject}</span> : null}
                <span className="cg-thread__last">{t.lastBody ?? "No messages yet"}</span>
                {t.unread ? <span className="cg-thread__badge">{t.unread}</span> : null}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <div className="cg-inbox__empty">
          <p>No conversations yet. Message an artist from any piece and the thread lands here.</p>
          <Link href="/discover" className="cg-btn cg-btn--solid">Find an artist</Link>
        </div>
      )}
    </main>
  );
}

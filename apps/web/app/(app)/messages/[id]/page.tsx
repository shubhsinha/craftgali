import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ThreadResponse } from "@craftgali/shared/contracts";
import { ThreadView } from "@/components/messages/ThreadView";
import { api, ApiError, publicApiOrigin } from "@/lib/api";
import { requireUser } from "@/lib/guard";

export const metadata: Metadata = { title: "Conversation" };
export const dynamic = "force-dynamic";

export default async function ThreadPage(
  props: {
    params: Promise<{ id: string }>;
    searchParams: Promise<{ offer?: string }>;
  }
) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  await requireUser(`/messages/${params.id}`);

  /* Opening the thread is reading it; the API marks it read on this call. */
  let data: ThreadResponse;
  try {
    data = await api<ThreadResponse>(`/threads/${encodeURIComponent(params.id)}`);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }
  const { thread, messages } = data;

  /* The chat socket lives on the API; the browser must be able to reach it. */
  const origin = publicApiOrigin();
  const socketUrl = origin ? `${origin.replace(/^http/, "ws")}/v1/ws` : null;

  return (
    <main className="cg-chat">
      <header className="cg-chat__head">
        <Link href="/messages" className="cg-chat__back">← Messages</Link>
        <div>
          <h1 className="cg-chat__who">
            {thread.withHandle ? (
              <Link href={`/artist/${thread.withHandle}`}>{thread.withName}</Link>
            ) : (
              thread.withName
            )}
          </h1>
          {thread.subject ? (
            <p className="cg-chat__subject">
              about{" "}
              {thread.resaleId ? (
                <Link href={`/pre-loved/${thread.resaleId}`}>{thread.subject}</Link>
              ) : thread.listingId ? (
                <Link href={`/listing/${thread.listingId}`}>{thread.subject}</Link>
              ) : (
                thread.subject
              )}
            </p>
          ) : null}
        </div>
      </header>

      <ThreadView
        thread={thread}
        initial={messages}
        socketUrl={socketUrl}
        offer={Boolean(searchParams.offer)}
      />
    </main>
  );
}

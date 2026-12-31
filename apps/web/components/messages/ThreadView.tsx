"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { chatTicketAction, sendMessageAction } from "@/lib/actions/messages";
import type { Message, ThreadView as Thread } from "@craftgali/shared/contracts";
import { looksLikeAdvancePayment } from "@craftgali/shared/messages";

/**
 * The conversation.
 *
 * Live over a WebSocket straight to the API (protocol: apps/api/src/routes/
 * socket.ts). Nothing polls: the tab sits idle until Postgres says a row
 * landed in this thread. The socket is opened with a one-minute ticket the
 * web server mints, and reopened with a fresh one, backing off, whenever it
 * drops. Sending goes over the socket when it is open and through a server
 * action when it is not; either way the sender's own message comes back as a
 * `message` frame and is reconciled against the optimistic copy so it never
 * shows twice.
 */
export function ThreadView({
  thread,
  initial,
  socketUrl,
  offer = false,
}: {
  thread: Thread;
  initial: Message[];
  /** The API's chat socket, or null when the browser cannot reach the API. */
  socketUrl: string | null;
  offer?: boolean;
}) {
  const [messages, setMessages] = useState<Message[]>(initial);
  const [draft, setDraft] = useState(offer ? "I'd like to make an offer of ₹" : "");
  const [error, setError] = useState<string | null>(null);
  const [live, setLive] = useState<"connecting" | "live" | "reconnecting" | "off">(socketUrl ? "connecting" : "off");
  const socket = useRef<WebSocket | null>(null);
  /* Drafts sent over the socket, by client id, so a refusal can be put back. */
  const inFlight = useRef(new Map<string, { tmpId: string; body: string }>());
  const [pending, start] = useTransition();
  const bottom = useRef<HTMLDivElement>(null);

  /* Append if unseen. The optimistic copy carries a temporary id; when the real
     row arrives with a matching body from us, it replaces it. */
  function absorb(incoming: Message) {
    setMessages((current) => {
      if (current.some((m) => m.id === incoming.id)) return current;
      const optimisticIndex = current.findIndex(
        (m) => m.id.startsWith("tmp-") && m.senderId === incoming.senderId && m.body === incoming.body,
      );
      if (optimisticIndex >= 0) {
        const next = current.slice();
        next[optimisticIndex] = incoming;
        return next;
      }
      return [...current, incoming];
    });
  }

  useEffect(() => {
    if (!socketUrl) return;
    let stopped = false;
    let delay = 1000;
    let retry: ReturnType<typeof setTimeout> | null = null;

    async function connect() {
      const ticket = await chatTicketAction().catch(() => null);
      if (stopped) return;
      if (!ticket) return schedule();

      const ws = new WebSocket(`${socketUrl}?ticket=${encodeURIComponent(ticket)}`);
      socket.current = ws;
      ws.onopen = () => {
        delay = 1000;
        ws.send(JSON.stringify({ type: "subscribe", threadId: thread.id }));
      };
      ws.onmessage = (event) => {
        const frame = JSON.parse(String(event.data));
        if (frame.type === "subscribed") setLive("live");
        else if (frame.type === "message" && frame.threadId === thread.id) {
          absorb(frame.message);
          if (frame.message.senderId !== thread.viewerId) ws.send(JSON.stringify({ type: "read", threadId: thread.id }));
        } else if (frame.type === "sent") inFlight.current.delete(frame.clientId);
        else if (frame.type === "error" && frame.clientId) refused(frame.clientId, frame.error);
      };
      ws.onclose = () => {
        if (socket.current === ws) socket.current = null;
        if (!stopped) schedule();
      };
    }

    function schedule() {
      setLive("reconnecting");
      retry = setTimeout(connect, delay);
      delay = Math.min(delay * 2, 30_000);
    }

    void connect();
    return () => {
      stopped = true;
      if (retry) clearTimeout(retry);
      socket.current?.close();
      socket.current = null;
    };
  }, [socketUrl, thread.id, thread.viewerId]);

  function refused(clientId: string, message: string) {
    const draft = inFlight.current.get(clientId);
    inFlight.current.delete(clientId);
    if (!draft) return;
    setMessages((m) => m.filter((x) => x.id !== draft.tmpId));
    setDraft(draft.body);
    setError(message);
  }

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [messages.length]);

  function send() {
    const body = draft.trim();
    if (!body || pending) return;

    const tmp: Message = {
      id: `tmp-${Date.now()}`,
      body,
      senderId: thread.viewerId,
      createdAt: new Date().toISOString(),
    };
    setMessages((m) => [...m, tmp]);
    setDraft("");
    setError(null);

    const ws = socket.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      inFlight.current.set(tmp.id, { tmpId: tmp.id, body });
      ws.send(JSON.stringify({ type: "send", threadId: thread.id, body, clientId: tmp.id }));
      return;
    }

    start(async () => {
      const result = await sendMessageAction(thread.id, body);
      if (result?.error) {
        setMessages((m) => m.filter((x) => x.id !== tmp.id));
        setDraft(body);
        setError(result.error);
      }
    });
  }

  return (
    <div className="cg-chat__body">
      <div className="cg-notice cg-chat__notice">
        <p className="cg-notice__title">Never pay in advance.</p>
        <p className="cg-notice__body">
          Agree a price here, meet at a Safe Exchange Zone, and pay on handover once
          you have seen the piece. CraftGali cannot recover money sent outside the app.
        </p>
      </div>

      <ol className="cg-chat__log" aria-live="polite">
        {messages.map((m) => {
          const mine = m.senderId === thread.viewerId;
          const risky = looksLikeAdvancePayment(m.body);
          return (
            <li key={m.id} className={`cg-msg ${mine ? "cg-msg--mine" : ""} ${m.id.startsWith("tmp-") ? "cg-msg--sending" : ""}`}>
              <p className="cg-msg__body">{m.body}</p>
              {risky ? (
                <p className="cg-msg__flag" role="note">
                  This mentions paying before the handover. Don&rsquo;t — pay when you have the piece in your hands.
                </p>
              ) : null}
              <time className="cg-msg__time" dateTime={m.createdAt}>
                {new Date(m.createdAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}
              </time>
            </li>
          );
        })}
        <div ref={bottom} />
      </ol>

      <form
        className="cg-chat__composer"
        onSubmit={(e) => { e.preventDefault(); send(); }}
      >
        <label className="cg-sr" htmlFor="cg-chat-draft">Message</label>
        <textarea
          id="cg-chat-draft"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
          rows={2}
          maxLength={2000}
          placeholder={`Message ${thread.withName}…`}
        />
        <button type="submit" className="cg-btn cg-btn--solid" disabled={pending || !draft.trim()}>
          Send
        </button>
      </form>

      <p className={`cg-chat__status cg-chat__status--${live}`}>
        {live === "live" ? "Live" : live === "connecting" ? "Connecting…" : live === "off" ? "Refresh for new messages" : "Reconnecting…"}
      </p>
      {error ? <p className="cg-form__error" role="alert">{error}</p> : null}
    </div>
  );
}


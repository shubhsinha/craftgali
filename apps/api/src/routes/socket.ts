import type { WSContext, WSEvents } from "hono/ws";
import { ApiError } from "../errors";
import { broker } from "../domain/broker";
import { markRead, messageById, threadFor } from "../domain/messages";
import { postMessage } from "./threads";

/**
 * Live chat over one WebSocket per signed-in browser.
 *
 * Client → server, one JSON object per frame:
 *   { type: "subscribe",   threadId }               start hearing a thread
 *   { type: "unsubscribe", threadId }
 *   { type: "send",        threadId, body, clientId } post a message
 *   { type: "read",        threadId }               mark it read
 * Server → client:
 *   { type: "subscribed" | "unsubscribed" | "read", threadId }
 *   { type: "sent", clientId, id }
 *   { type: "message", threadId, message }          a message landed
 *   { type: "error", error, threadId?, clientId? }
 *
 * Every action checks that the user is one of the thread's two participants.
 * Messages fan out through Postgres NOTIFY (domain/broker.ts), so a message
 * posted on any replica, over HTTP or over a socket, reaches every listener.
 */

const PING_MS = 25_000;
const MAX_SUBSCRIPTIONS = 50;

type Frame = { type?: unknown; threadId?: unknown; body?: unknown; clientId?: unknown };

export function chatSocket(userId: string): WSEvents {
  const subscriptions = new Map<string, () => void>();
  let ping: ReturnType<typeof setInterval> | null = null;
  let closed = false;

  const send = (ws: WSContext, frame: Record<string, unknown>) => {
    if (!closed) ws.send(JSON.stringify(frame));
  };

  async function handle(ws: WSContext, frame: Frame) {
    const threadId = typeof frame.threadId === "string" ? frame.threadId : "";
    const clientId = typeof frame.clientId === "string" ? frame.clientId.slice(0, 64) : undefined;

    try {
      switch (frame.type) {
        case "subscribe": {
          if (subscriptions.has(threadId)) return send(ws, { type: "subscribed", threadId });
          if (subscriptions.size >= MAX_SUBSCRIPTIONS) throw new ApiError(429, "Too many open conversations.");
          if (!(await threadFor(userId, threadId))) throw new ApiError(404, "That conversation isn't yours.");
          const off = await broker.subscribe(threadId, async (event) => {
            const message = await messageById(threadId, event.messageId);
            if (message) send(ws, { type: "message", threadId, message });
          });
          if (closed) return off();
          subscriptions.set(threadId, off);
          return send(ws, { type: "subscribed", threadId });
        }
        case "unsubscribe": {
          subscriptions.get(threadId)?.();
          subscriptions.delete(threadId);
          return send(ws, { type: "unsubscribed", threadId });
        }
        case "send": {
          const id = await postMessage(userId, threadId, typeof frame.body === "string" ? frame.body.trim() : "");
          return send(ws, { type: "sent", clientId, id, threadId });
        }
        case "read": {
          if (!(await threadFor(userId, threadId))) throw new ApiError(404, "That conversation isn't yours.");
          await markRead(userId, threadId);
          return send(ws, { type: "read", threadId });
        }
        default:
          throw new ApiError(400, "Unknown message type.");
      }
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Something went wrong on our side.";
      if (!(error instanceof ApiError)) console.error("chat socket:", error);
      send(ws, { type: "error", error: message, threadId: threadId || undefined, clientId });
    }
  }

  return {
    onOpen(_event, ws) {
      /* Proxies (Cloudflare among them) drop a connection silent for 100 s. */
      ping = setInterval(() => send(ws, { type: "ping" }), PING_MS);
    },
    onMessage(event, ws) {
      let frame: Frame;
      try {
        frame = JSON.parse(String(event.data));
      } catch {
        return send(ws, { type: "error", error: "Frames are JSON." });
      }
      void handle(ws, frame ?? {});
    },
    onClose() {
      closed = true;
      if (ping) clearInterval(ping);
      for (const off of subscriptions.values()) off();
      subscriptions.clear();
    },
  };
}

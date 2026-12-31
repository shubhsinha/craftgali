import type { AddressInfo } from "node:net";
import { serve } from "@hono/node-server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import WebSocket from "ws";
import { app, injectWebSocket } from "../src/app";
import { addListing, call, openShop, signUp } from "./helpers";

/* Live chat over a real socket, against a real server on a random port. */

let server: ReturnType<typeof serve>;
let base = "";

beforeAll(async () => {
  server = serve({ fetch: app.fetch, port: 0, hostname: "127.0.0.1" });
  injectWebSocket(server);
  await new Promise((ok) => server.once("listening", ok));
  base = `ws://127.0.0.1:${(server.address() as AddressInfo).port}/v1/ws`;
});
afterAll(() => new Promise<void>((ok) => server.close(() => ok())));

async function ticket(token: string) {
  const res = await call("/ws/ticket", { method: "POST", token });
  expect(res.status).toBe(200);
  return res.json.ticket as string;
}

type Frame = Record<string, any>;

/** Opens a socket and collects every frame; `next` waits for one that matches. */
function open(query: string, origin = "http://localhost:3000") {
  const ws = new WebSocket(`${base}?${query}`, { headers: { origin } });
  const frames: Frame[] = [];
  const waiters: { match: (f: Frame) => boolean; ok: (f: Frame) => void }[] = [];
  ws.on("message", (data) => {
    const frame = JSON.parse(String(data));
    frames.push(frame);
    for (const w of [...waiters]) if (w.match(frame)) { waiters.splice(waiters.indexOf(w), 1); w.ok(frame); }
  });
  const ready = new Promise<void>((ok, fail) => {
    ws.once("open", () => ok());
    ws.once("unexpected-response", (_req, res) => fail(new Error(`refused ${res.statusCode}`)));
    ws.once("error", fail);
  });
  return {
    ws,
    frames,
    ready,
    send: (frame: Frame) => ws.send(JSON.stringify(frame)),
    next: (match: (f: Frame) => boolean, ms = 3000) =>
      new Promise<Frame>((ok, fail) => {
        const found = frames.find(match);
        if (found) return ok(found);
        waiters.push({ match, ok });
        setTimeout(() => fail(new Error("no matching frame")), ms);
      }),
    close: () => ws.close(),
  };
}

async function threadSetup() {
  const artist = await openShop();
  const id = await addListing(artist.token);
  const buyer = await signUp("buyer");
  const thread = (await call("/threads", { method: "POST", token: buyer.token, body: { about: id } })).json.id as string;
  return { artist, buyer, thread };
}

describe("connecting", () => {
  it("refuses a socket without a valid ticket", async () => {
    await expect(open("ticket=nonsense").ready).rejects.toThrow(/refused 401/);
    await expect(open("").ready).rejects.toThrow(/refused 401/);
  });

  it("refuses a session token used as a ticket", async () => {
    const buyer = await signUp("buyer");
    await expect(open(`ticket=${buyer.token}`).ready).rejects.toThrow(/refused 401/);
  });

  it("refuses a page from another origin", async () => {
    const buyer = await signUp("buyer");
    await expect(open(`ticket=${await ticket(buyer.token)}`, "https://evil.example").ready).rejects.toThrow(/refused 403/);
  });

  it("refuses a ticket when signed out", async () => {
    expect((await call("/ws/ticket", { method: "POST" })).status).toBe(401);
  });
});

describe("live messages", () => {
  it("delivers a message sent over the socket to the other side at once", async () => {
    const { artist, buyer, thread } = await threadSetup();
    const seller = open(`ticket=${await ticket(artist.token)}`);
    const shopper = open(`ticket=${await ticket(buyer.token)}`);
    await Promise.all([seller.ready, shopper.ready]);

    seller.send({ type: "subscribe", threadId: thread });
    await seller.next((f) => f.type === "subscribed" && f.threadId === thread);
    shopper.send({ type: "subscribe", threadId: thread });
    await shopper.next((f) => f.type === "subscribed");

    shopper.send({ type: "send", threadId: thread, body: "Is it still available?", clientId: "c1" });
    const sent = await shopper.next((f) => f.type === "sent" && f.clientId === "c1");
    const got = await seller.next((f) => f.type === "message");
    expect(got.threadId).toBe(thread);
    expect(got.message).toMatchObject({ id: sent.id, body: "Is it still available?", senderId: buyer.id });

    seller.close();
    shopper.close();
  });

  it("pushes messages sent over plain HTTP too", async () => {
    const { artist, buyer, thread } = await threadSetup();
    const seller = open(`ticket=${await ticket(artist.token)}`);
    await seller.ready;
    seller.send({ type: "subscribe", threadId: thread });
    await seller.next((f) => f.type === "subscribed");

    await call(`/threads/${thread}/messages`, { method: "POST", token: buyer.token, body: { body: "Via HTTP" } });
    expect((await seller.next((f) => f.type === "message")).message.body).toBe("Via HTTP");
    seller.close();
  });

  it("marks a thread read over the socket", async () => {
    const { artist, buyer, thread } = await threadSetup();
    await call(`/threads/${thread}/messages`, { method: "POST", token: buyer.token, body: { body: "Hello" } });
    const seller = open(`ticket=${await ticket(artist.token)}`);
    await seller.ready;
    seller.send({ type: "read", threadId: thread });
    await seller.next((f) => f.type === "read" && f.threadId === thread);
    expect((await call("/me", { token: artist.token })).json.unread).toBe(0);
    seller.close();
  });
});

describe("privacy", () => {
  it("never lets an outsider subscribe to or post into a thread", async () => {
    const { buyer, thread } = await threadSetup();
    const stranger = await signUp("stranger");
    const spy = open(`ticket=${await ticket(stranger.token)}`);
    await spy.ready;

    spy.send({ type: "subscribe", threadId: thread });
    expect((await spy.next((f) => f.type === "error")).threadId).toBe(thread);
    spy.send({ type: "send", threadId: thread, body: "hi", clientId: "x" });
    expect((await spy.next((f) => f.type === "error" && f.clientId === "x")).error).toMatch(/isn't yours/);

    await call(`/threads/${thread}/messages`, { method: "POST", token: buyer.token, body: { body: "private" } });
    await new Promise((ok) => setTimeout(ok, 300));
    expect(spy.frames.some((f) => f.type === "message")).toBe(false);
    spy.close();
  });
});

describe("the old stream", () => {
  it("is gone", async () => {
    const { buyer, thread } = await threadSetup();
    expect((await call(`/threads/${thread}/stream`, { token: buyer.token })).status).toBe(404);
  });
});

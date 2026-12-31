import { Hono } from "hono";
import type { DoneResponse, EditionResponse, EditionsResponse, ReportResponse } from "@craftgali/shared/contracts";
import { env } from "../env";
import { notFound } from "../errors";
import { requireStaff, type Vars } from "../auth/middleware";
import { LIMITS, throttle } from "../ratelimit";
import {
  cancelEdition,
  click,
  confirm,
  draftEdition,
  editionReport,
  editionView,
  listEditions,
  mailEvent,
  patchEdition,
  preferences,
  scheduleEdition,
  sendTest,
  stopAll,
  archiveList,
  archivedEdition,
  subscribe,
  unsubscribe,
  updatePreferences,
} from "../domain/newsletter";
import { jsonBody, str, strings } from "./_input";
import { artistClick } from "../domain/issues";

/** Craftgali's weekly newsletter. Rules in domain/newsletter.ts. */
export const newsletter = new Hono<{ Variables: Vars }>();

const SENT = "Check your inbox for a confirmation link. Nothing is sent until you confirm.";

/* ----------------------------------------------------- readers (F-10, F-13) --- */

newsletter.post("/newsletter/subscribe", async (c) => {
  const ip = c.req.header("x-client-ip") ?? c.req.header("cf-connecting-ip") ?? "unknown";
  await throttle(`subscribe:ip:${ip}`, LIMITS.subscribe);
  const body = await jsonBody(c);
  await subscribe({
    email: str(body, "email"),
    pincode: str(body, "pincode"),
    interests: strings(body, "interests"),
    consent: body.consent,
    adult: body.adult,
    source: str(body, "source"),
  });
  return c.json<DoneResponse>({ done: SENT }, 202);
});

newsletter.post("/newsletter/confirm/:token", async (c) => {
  await confirm(c.req.param("token"));
  return c.json<DoneResponse>({ done: "Confirmed. Your first edition arrives with the next weekly send." });
});

newsletter.get("/newsletter/manage/:token", async (c) => c.json(await preferences(c.req.param("token"))));

newsletter.patch("/newsletter/manage/:token", async (c) => {
  const body = await jsonBody(c);
  await updatePreferences(c.req.param("token"), str(body, "pincode"), strings(body, "interests"));
  return c.json<DoneResponse>({ done: "Saved. The next edition follows these." });
});

newsletter.post("/newsletter/unsubscribe/:token", async (c) => {
  await unsubscribe(c.req.param("token"), c.req.query("e"));
  return c.json<DoneResponse>({ done: "Unsubscribed. You won't get the weekly email again." });
});

newsletter.post("/email/stop/:token", async (c) => {
  await stopAll(c.req.param("token"));
  return c.json<DoneResponse>({ done: "Done. Craftgali won't email this address again." });
});

newsletter.post("/newsletter/click", async (c) => {
  const body = await jsonBody(c);
  const token = str(body, "token");
  const target = str(body, "target");
  return c.json({ redirect: (await artistClick(token, target)) ?? (await click(token, target)) });
});

/* --------------------------------------------- mail provider events (F-14) --- */

newsletter.post("/webhooks/mail/:secret", async (c) => {
  if (!env.mailWebhookSecret || c.req.param("secret") !== env.mailWebhookSecret) throw notFound();
  const body = (await c.req.json().catch(() => ({}))) as { type?: string; data?: { email_id?: string } };
  await mailEvent(body.type ?? "", body.data?.email_id ?? "");
  return c.json({ ok: true });
});

/* --------------------------------------------------- editor console (F-12) --- */

newsletter.get("/staff/editions", async (c) => {
  requireStaff(c);
  return c.json<EditionsResponse>({ editions: await listEditions() });
});

newsletter.post("/staff/editions", async (c) => {
  requireStaff(c);
  const { id } = await draftEdition(str(await jsonBody(c), "city"));
  return c.json<EditionResponse>({ edition: await editionView(id) }, 201);
});

newsletter.get("/staff/editions/:id", async (c) => {
  requireStaff(c);
  return c.json<EditionResponse>({ edition: await editionView(c.req.param("id")) });
});

newsletter.patch("/staff/editions/:id", async (c) => {
  requireStaff(c);
  const body = await jsonBody(c);
  await patchEdition(c.req.param("id"), {
    intro: typeof body.intro === "string" ? body.intro : undefined,
    spotlight: typeof body.spotlight === "string" ? body.spotlight : undefined,
    remove: strings(body, "remove"),
    add: strings(body, "add"),
  });
  return c.json<EditionResponse>({ edition: await editionView(c.req.param("id")) });
});

newsletter.post("/staff/editions/:id/test", async (c) => {
  const user = requireStaff(c);
  await sendTest(c.req.param("id"), user.email);
  return c.json<DoneResponse>({ done: `Test sent to ${user.email}.` });
});

newsletter.post("/staff/editions/:id/schedule", async (c) => {
  const user = requireStaff(c);
  await scheduleEdition(c.req.param("id"), user.id, new Date(str(await jsonBody(c), "sendAt")));
  return c.json<EditionResponse>({ edition: await editionView(c.req.param("id")) });
});

newsletter.post("/staff/editions/:id/cancel", async (c) => {
  requireStaff(c);
  await cancelEdition(c.req.param("id"));
  return c.json<EditionResponse>({ edition: await editionView(c.req.param("id")) });
});

newsletter.get("/staff/editions/:id/report", async (c) => {
  requireStaff(c);
  return c.json<ReportResponse>({ report: await editionReport(c.req.param("id")) });
});

/* ------------------------------------------------------- F-15 archive --- */

newsletter.get("/newsletter/archive", async (c) => {
  return c.json({ editions: await archiveList(c.req.query("city") ?? null) });
});

newsletter.get("/newsletter/archive/:id", async (c) => {
  return c.json({ edition: await archivedEdition(c.req.param("id")) });
});

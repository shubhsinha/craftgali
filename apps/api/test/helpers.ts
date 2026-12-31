import { randomUUID } from "node:crypto";
import { app } from "../src/app";

/* Calls the app in-process. A fresh x-client-ip per call keeps per-IP limits
   (10 sign-ups an hour) from tripping across tests; outside production the
   header is trusted without the internal key. */
export async function call(
  path: string,
  { method = "GET", token, body, form }: { method?: string; token?: string; body?: unknown; form?: FormData } = {},
) {
  const headers: Record<string, string> = { "x-client-ip": randomUUID() };
  if (token) headers.authorization = `Bearer ${token}`;
  let payload: BodyInit | undefined;
  if (form) payload = form;
  else if (body !== undefined) {
    headers["content-type"] = "application/json";
    payload = JSON.stringify(body);
  }
  const res = await app.request(`/v1${path}`, { method, headers, body: payload });
  const text = await res.text();
  let json: any;
  try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, json, text };
}

export async function signUp(name = "user") {
  const email = `${name}-${randomUUID().slice(0, 8)}@example.test`;
  const res = await call("/auth/register", {
    method: "POST",
    body: { fullName: `${name} Tester`, email, password: "correct-horse-battery" },
  });
  if (res.status !== 201) throw new Error(`sign-up failed: ${res.status} ${res.text}`);
  return { email, token: res.json.token as string, id: res.json.user.id as string };
}

/** A seller with a storefront in Mumbai. */
export async function openShop(name = "artist") {
  const user = await signUp(name);
  const handle = `shop-${randomUUID().slice(0, 8)}`;
  const res = await call("/storefronts", {
    method: "POST",
    token: user.token,
    body: { name: `${name} Studio`, handle, city: "mumbai", neighbourhood: "Bandra West", categories: ["Art & Paintings"] },
  });
  if (res.status !== 201) throw new Error(`storefront failed: ${res.status} ${res.text}`);
  return { ...user, handle };
}

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

export async function addListing(token: string, { title = "Piece", price = "1500", stream = "art" } = {}) {
  const form = new FormData();
  form.set("title", title);
  form.set("medium", "Acrylic on canvas");
  form.set("dimensions", "30 x 40 cm");
  form.set("price", price);
  form.set("stream", stream);
  form.append("handover", "in-person");
  form.append("photos", new Blob([PNG], { type: "image/png" }), "p.png");
  const res = await call("/me/pieces", { method: "POST", token, form });
  if (res.status !== 201) throw new Error(`listing failed: ${res.status} ${res.text}`);
  return res.json.id as string;
}

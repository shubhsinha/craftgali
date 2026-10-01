import type { Context } from "hono";
import { cityBySlug, DEFAULT_CITY, DEFAULT_RADIUS, RADII } from "@craftgali/shared/cities";
import { bad } from "../errors";

/** A JSON object body, or a 400. Anything else is a client bug, not ours. */
export async function jsonBody(c: Context): Promise<Record<string, unknown>> {
  try {
    const body = await c.req.json();
    if (body && typeof body === "object" && !Array.isArray(body)) return body;
  } catch {
    /* fall through */
  }
  throw bad("Expected a JSON object.");
}

export function str(body: Record<string, unknown>, key: string) {
  const value = body[key];
  return typeof value === "string" ? value.trim() : "";
}

/** The raw string, untrimmed — passwords keep their spaces. */
export function raw(body: Record<string, unknown>, key: string) {
  const value = body[key];
  return typeof value === "string" ? value : "";
}

export function strings(body: Record<string, unknown>, key: string) {
  const value = body[key];
  if (Array.isArray(value)) return value.filter((v): v is string => typeof v === "string");
  return typeof value === "string" ? [value] : [];
}

/* multipart --------------------------------------------------------------- */

export type Multipart = Record<string, string | File | (string | File)[]>;

export function field(body: Multipart, key: string) {
  const value = body[key];
  const one = Array.isArray(value) ? value[0] : value;
  return typeof one === "string" ? one.trim() : "";
}

export function fields(body: Multipart, key: string) {
  const value = body[key];
  const all = Array.isArray(value) ? value : value === undefined ? [] : [value];
  return all.filter((v): v is string => typeof v === "string");
}

export function files(body: Multipart, key: string) {
  const value = body[key];
  const all = Array.isArray(value) ? value : value === undefined ? [] : [value];
  return all.filter((v): v is File => v instanceof File && v.size > 0);
}

/* place ------------------------------------------------------------------- */

/**
 * Where the buyer is, from the query string. The web app owns the cookie; the
 * API only ever sees a point and a radius. Missing or malformed falls back to
 * the default city centre — the same answer the web app gives a new visitor.
 */
export function placeFrom(c: Context) {
  const lat = Number(c.req.query("lat"));
  const lng = Number(c.req.query("lng"));
  const radius = Number(c.req.query("radiusKm"));
  const fallback = cityBySlug(DEFAULT_CITY)!;

  const point = Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
    ? { lat, lng }
    : { lat: fallback.lat, lng: fallback.lng };
  const radiusKm = (RADII as readonly number[]).includes(radius) ? radius : DEFAULT_RADIUS;

  return { point, radiusKm };
}

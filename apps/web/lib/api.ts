import "server-only";

import { cookies, headers } from "next/headers";
import type { ApiProblem } from "@craftgali/shared/contracts";
import { SESSION_COOKIE } from "@craftgali/shared/session";

/**
 * The web server's client for the API.
 *
 * Every page and every server action goes through here. The session cookie
 * the browser sent us becomes a bearer header on the way out — the API never
 * sees a cookie from this server, and never honours one on a write — and the
 * end user's address rides along so the API's rate limits count the person
 * and not this box.
 *
 * This server caches nothing: `no-store` on every call. The one cache is
 * Cloudflare's, in front of the API, and it only ever sees /v1/public — reads
 * whose answer cannot depend on who asked (`publicWhenAnonymous`). Nothing
 * that can carry one person's inbox is ever stored for another.
 */

const BASE = (process.env.API_URL ?? "http://localhost:3001").replace(/\/$/, "");

/** A non-2xx answer, carrying the exact body the API sent. */
export class ApiError extends Error {
  constructor(
    public status: number,
    public problem: ApiProblem,
  ) {
    super(problem.error);
  }
  get field() {
    return this.problem.field;
  }
  get code() {
    return this.problem.code;
  }
}

export async function sessionToken() {
  return (await cookies()).get(SESSION_COOKIE)?.value ?? null;
}

/**
 * The address the browser came from. On Cloudflare (Workers, or a proxied
 * origin) `cf-connecting-ip` is set by Cloudflare itself and cannot be
 * forged by the client; otherwise trust the reverse proxy in front of us.
 */
async function clientIp() {
  const head = await headers();
  const cf = head.get("cf-connecting-ip");
  if (cf) return cf.trim();
  const forwarded = head.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]!.trim();
  return head.get("x-real-ip")?.trim() || "";
}

interface Options {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** A plain object is sent as JSON; FormData is sent as multipart, as is. */
  body?: Record<string, unknown> | FormData;
  query?: Record<string, string | number | undefined | null>;
  /** Send the viewer's session. On by default; off for calls that must not
      depend on who is asking. */
  auth?: boolean;
  /** A catalogue read with an anonymous twin under /v1/public, which the edge
      caches. Taken only when there is no session to send; a signed-in viewer
      always reads /v1 and always gets their own answer. */
  publicWhenAnonymous?: boolean;
}

export async function api<T = unknown>(path: string, options: Options = {}): Promise<T> {
  const token = options.auth !== false ? await sessionToken() : null;
  const anonymous = options.publicWhenAnonymous && !token && (options.method ?? "GET") === "GET";

  const url = new URL(`${BASE}/v1${anonymous ? "/public" : ""}${path}`);
  for (const [key, value] of Object.entries(options.query ?? {})) {
    if (value !== undefined && value !== null && value !== "") url.searchParams.set(key, String(value));
  }

  const requestHeaders = new Headers({ accept: "application/json" });

  if (token) requestHeaders.set("authorization", `Bearer ${token}`);

  const ip = await clientIp();
  if (ip) requestHeaders.set("x-client-ip", ip);
  if (process.env.INTERNAL_API_KEY) requestHeaders.set("x-internal-key", process.env.INTERNAL_API_KEY);

  let body: BodyInit | undefined;
  if (options.body instanceof FormData) {
    body = options.body;
  } else if (options.body) {
    requestHeaders.set("content-type", "application/json");
    body = JSON.stringify(options.body);
  }

  const response = await fetch(url, {
    method: options.method ?? "GET",
    headers: requestHeaders,
    body,
    cache: "no-store",
  });

  if (response.status === 204 || response.status === 202) return undefined as T;

  const text = await response.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    /* a non-JSON body from a proxy in between; treated as a problem below */
  }

  if (!response.ok) {
    const problem: ApiProblem =
      parsed && typeof parsed === "object" && "error" in parsed
        ? (parsed as ApiProblem)
        : { error: response.status >= 500 ? "Something went wrong on our side. Try again." : "Request refused." };
    throw new ApiError(response.status, problem);
  }

  return parsed as T;
}

/**
 * The API's origin as the browser should reach it, for pictures and the
 * chat stream. Unset means the browser cannot reach the API directly, and
 * those go through this server's own proxy routes instead.
 */
export function publicApiOrigin() {
  return (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/$/, "");
}

/** The origin this server reaches the API at — for the proxy routes. */
export function internalApiOrigin() {
  return BASE;
}

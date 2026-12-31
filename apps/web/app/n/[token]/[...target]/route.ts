import { NextResponse } from "next/server";
import { internalApiOrigin } from "@/lib/api";

/**
 * A link from a newsletter edition. The API records the click and says where
 * to go — a sold or removed piece goes to its artist's storefront, never an
 * error. A 7-day cookie lets a Buy Now chat started afterwards be counted
 * against the edition (F-14); it holds only the delivery's random token.
 */
export async function GET(request: Request, props: { params: Promise<{ token: string; target: string[] }> }) {
  const { token, target } = await props.params;
  let redirect = "/";
  try {
    const res = await fetch(`${internalApiOrigin()}/v1/newsletter/click`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token, target: target.join("/") }),
      cache: "no-store",
    });
    if (res.ok) redirect = ((await res.json()) as { redirect: string }).redirect;
  } catch {
    /* The API being down must not strand a reader on an error page. */
  }
  const safe = redirect.startsWith("/") && !redirect.startsWith("//") ? redirect : "/";
  const response = NextResponse.redirect(new URL(safe, request.url), 302);
  response.cookies.set("cg_ref", token, { httpOnly: true, sameSite: "lax", maxAge: 7 * 86_400, path: "/" });
  return response;
}

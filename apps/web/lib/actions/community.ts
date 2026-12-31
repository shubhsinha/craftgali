"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@craftgali/shared/contracts";
import { api } from "@/lib/api";
import { requireUser } from "@/lib/guard";
import { formProblem, text } from "./_state";

/*
 * Communities (F-16 to F-21). Every rule lives in the API; these only carry
 * the form across and refresh the page it came from.
 */

type Body = Record<string, unknown> | FormData;

async function send(back: string, path: string, method: "POST" | "PUT" | "PATCH" | "DELETE", body?: Body, done = "Saved."): Promise<FormState> {
  await requireUser(back);
  try {
    const result = await api<{ done?: string; held?: boolean; notice?: string }>(path, { method, body });
    revalidatePath(back);
    return { done: result.notice ?? result.done ?? done };
  } catch (error) {
    return formProblem(error);
  }
}

const page = (form: FormData) => `/community/${text(form, "handle")}`;

export async function joinAction(_prev: FormState, form: FormData) {
  return send(page(form), `/communities/${encodeURIComponent(text(form, "handle"))}/join`, "POST", {
    adult: form.get("adult") === "yes",
    alerts: form.get("alerts") === "yes",
  });
}

export async function leaveAction(_prev: FormState, form: FormData) {
  return send(page(form), `/communities/${encodeURIComponent(text(form, "handle"))}/membership`, "DELETE");
}

export async function alertsAction(_prev: FormState, form: FormData) {
  return send(page(form), `/communities/${encodeURIComponent(text(form, "handle"))}/membership`, "PATCH", {
    alerts: form.get("alerts") === "yes",
  });
}

export async function postAction(_prev: FormState, form: FormData) {
  const handle = text(form, "handle");
  const body = new FormData();
  body.set("body", text(form, "body"));
  for (const f of form.getAll("photos")) if (f instanceof File && f.size > 0) body.append("photos", f);
  for (const id of form.getAll("listingIds")) body.append("listingIds", String(id));
  return send(`/community/${handle}`, `/communities/${encodeURIComponent(handle)}/posts`, "POST", body, "Posted.");
}

export async function editPostAction(_prev: FormState, form: FormData) {
  return send(page(form), `/posts/${encodeURIComponent(text(form, "post"))}`, "PATCH", { body: text(form, "body") }, "Updated.");
}

export async function commentAction(_prev: FormState, form: FormData) {
  return send(page(form), `/posts/${encodeURIComponent(text(form, "post"))}/comments`, "POST", { body: text(form, "comment") }, "Posted.");
}

/** Small one-button actions: react, pin, lock, delete. */
export async function postToolAction(_prev: FormState, form: FormData) {
  const post = encodeURIComponent(text(form, "post"));
  const back = page(form);
  switch (text(form, "tool")) {
    case "react": return send(back, `/posts/${post}/reaction`, "PUT");
    case "pin": return send(back, `/posts/${post}/pin`, "POST", { pinned: true });
    case "unpin": return send(back, `/posts/${post}/pin`, "POST", { pinned: false });
    case "lock": return send(back, `/posts/${post}/lock`, "POST", { locked: true });
    case "unlock": return send(back, `/posts/${post}/lock`, "POST", { locked: false });
    case "delete": return send(back, `/posts/${post}`, "DELETE");
    case "delete-comment": return send(back, `/comments/${encodeURIComponent(text(form, "comment"))}`, "DELETE");
    default: return { error: "Unknown action." };
  }
}

export async function reportAction(_prev: FormState, form: FormData) {
  return send(text(form, "back") || "/", "/reports", "POST", {
    kind: text(form, "kind"),
    id: text(form, "id"),
    reason: text(form, "reason"),
    category: text(form, "category") || "general",
  });
}

/* The artist's own community. */

export async function createCommunityAction(_prev: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser("/sell/community");
  const body = new FormData();
  for (const key of ["name", "description", "rules"]) body.set(key, text(form, key));
  const cover = form.get("cover");
  if (cover instanceof File && cover.size > 0) body.set("cover", cover);
  try {
    await api("/me/community", { method: "POST", body });
  } catch (error) {
    return formProblem(error);
  }
  redirect(`/community/${user.handle}`);
}

export async function communitySettingsAction(_prev: FormState, form: FormData) {
  const status = text(form, "status");
  return send("/sell/community", "/me/community", "PATCH", {
    name: text(form, "name"),
    description: text(form, "description"),
    rules: text(form, "rules"),
    ...(status ? { status } : { memberPosts: form.get("memberPosts") === "yes" }),
  });
}

export async function closeCommunityAction(_prev: FormState, _form: FormData) {
  return send("/sell/community", "/me/community/close", "POST");
}

export async function memberAction(_prev: FormState, form: FormData) {
  const flag = text(form, "flag");
  return send("/sell/community", `/me/community/members/${encodeURIComponent(text(form, "member"))}`, "PATCH", {
    [flag]: form.get("value") === "true",
  });
}

export async function verifyEmailAction(_prev: FormState, _form: FormData) {
  return send("/settings", "/me/verify-email", "POST");
}

export async function confirmEmailAction(_prev: FormState, form: FormData): Promise<FormState> {
  try {
    const r = await api<{ done: string }>(`/auth/verify-email/${encodeURIComponent(text(form, "token"))}`, { method: "POST", auth: false });
    return { done: r.done };
  } catch (error) {
    return formProblem(error);
  }
}

export async function readNotificationsAction(_prev: FormState, _form: FormData) {
  return send("/notifications", "/me/notifications/read", "POST");
}

/* Staff (F-20). */

export async function staffReportAction(_prev: FormState, form: FormData) {
  const id = encodeURIComponent(text(form, "report"));
  const target = encodeURIComponent(text(form, "target"));
  const reason = text(form, "reason");
  switch (text(form, "tool")) {
    case "acknowledge": return send("/staff/reports", `/staff/reports/${id}/acknowledge`, "POST");
    case "resolve": return send("/staff/reports", `/staff/reports/${id}/resolve`, "POST", { resolution: reason });
    case "remove-post": return send("/staff/reports", `/staff/posts/${target}/remove`, "POST", { reason });
    case "remove-comment": return send("/staff/reports", `/staff/comments/${target}/remove`, "POST", { reason });
    case "suspend": return send("/staff/reports", `/staff/users/${encodeURIComponent(text(form, "user"))}/suspend`, "POST", { reason });
    default: return { error: "Unknown action." };
  }
}

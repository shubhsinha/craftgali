"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@craftgali/shared/contracts";
import { api } from "@/lib/api";
import { requireUser } from "@/lib/guard";
import { formProblem, text } from "./_state";

/* Artist newsletters (F-24 to F-28, F-22). The API owns every rule. */

export async function artistSubscribeAction(_prev: FormState, form: FormData): Promise<FormState> {
  try {
    const r = await api<{ done: string }>(`/artists/${encodeURIComponent(text(form, "handle"))}/subscribe`, {
      method: "POST",
      auth: false,
      body: { email: text(form, "email"), consent: form.get("consent") === "yes", adult: form.get("adult") === "yes", source: text(form, "source") },
    });
    return { done: r.done };
  } catch (error) {
    return formProblem(error);
  }
}

async function token(path: string): Promise<FormState> {
  try {
    return { done: (await api<{ done: string }>(path, { method: "POST", auth: false })).done };
  } catch (error) {
    return formProblem(error);
  }
}

export async function artistConfirmAction(_prev: FormState, form: FormData) {
  return token(`/artist-newsletter/confirm/${encodeURIComponent(text(form, "token"))}`);
}

export async function artistUnsubscribeAction(_prev: FormState, form: FormData) {
  const i = text(form, "edition");
  return token(`/artist-newsletter/unsubscribe/${encodeURIComponent(text(form, "token"))}${i ? `?i=${encodeURIComponent(i)}` : ""}`);
}

/* The artist. */

export async function newIssueAction(_prev: FormState, form: FormData): Promise<FormState> {
  await requireUser("/sell/newsletter");
  const body = new FormData();
  body.set("subject", text(form, "subject"));
  body.set("body", text(form, "body"));
  for (const f of form.getAll("photos")) if (f instanceof File && f.size > 0) body.append("photos", f);
  for (const id of form.getAll("listingIds")) body.append("listingIds", String(id));
  let id: string;
  try {
    id = (await api<{ id: string }>("/me/issues", { method: "POST", body })).id;
  } catch (error) {
    return formProblem(error);
  }
  redirect(`/sell/newsletter/${id}`);
}

async function call(id: string, path: string, method: "POST" | "PATCH" | "DELETE", body?: Record<string, unknown>): Promise<FormState> {
  await requireUser(`/sell/newsletter/${id}`);
  try {
    const r = await api<{ done?: string; status?: string; held?: boolean }>(`/me/issues/${encodeURIComponent(id)}${path}`, { method, body });
    revalidatePath(`/sell/newsletter/${id}`);
    revalidatePath("/sell/newsletter");
    return { done: r.held ? "Saved, but it seems to include a phone number or address: edit it out before sending." : (r.done ?? "Saved.") };
  } catch (error) {
    return formProblem(error);
  }
}

export async function saveIssueAction(_prev: FormState, form: FormData) {
  return call(text(form, "id"), "", "PATCH", {
    subject: text(form, "subject"),
    body: text(form, "body"),
    listingIds: form.getAll("listingIds").map(String),
  });
}

export async function issueToolAction(_prev: FormState, form: FormData) {
  const id = text(form, "id");
  switch (text(form, "tool")) {
    case "test": return call(id, "/test", "POST");
    case "send": return call(id, "/send", "POST", {});
    case "schedule": {
      const local = text(form, "sendAt");
      return call(id, "/send", "POST", { sendAt: local ? new Date(`${local}:00+05:30`).toISOString() : "" });
    }
    case "cancel": return call(id, "/cancel", "POST");
    case "hide": return call(id, "", "PATCH", { hidden: true });
    case "show": return call(id, "", "PATCH", { hidden: false });
    default: return { error: "Unknown action." };
  }
}

export async function postToIssueAction(_prev: FormState, form: FormData): Promise<FormState> {
  await requireUser("/sell/newsletter");
  let id: string;
  try {
    id = (await api<{ id: string }>(`/posts/${encodeURIComponent(text(form, "post"))}/to-issue`, { method: "POST" })).id;
  } catch (error) {
    return formProblem(error);
  }
  redirect(`/sell/newsletter/${id}`);
}

/* Staff. */

export async function reviewIssueAction(_prev: FormState, form: FormData): Promise<FormState> {
  await requireUser("/staff/issues");
  const id = encodeURIComponent(text(form, "id"));
  try {
    const tool = text(form, "tool");
    const r = await api<{ done: string }>(`/staff/issues/${id}/${tool === "approve" ? "approve" : "reject"}`, {
      method: "POST",
      body: tool === "approve" ? {} : { reason: text(form, "reason") },
    });
    revalidatePath("/staff/issues");
    return { done: r.done };
  } catch (error) {
    return formProblem(error);
  }
}

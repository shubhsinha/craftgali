"use server";

import { revalidatePath } from "next/cache";
import type { DoneResponse, EditionResponse, FormState } from "@craftgali/shared/contracts";
import { api } from "@/lib/api";
import { requireUser } from "@/lib/guard";
import { formProblem, text } from "./_state";

/* Readers: no account needed (F-10, F-13). The API owns every rule. */

export async function subscribeAction(_prev: FormState, form: FormData): Promise<FormState> {
  try {
    const result = await api<DoneResponse>("/newsletter/subscribe", {
      method: "POST",
      auth: false,
      body: {
        email: text(form, "email"),
        pincode: text(form, "pincode"),
        interests: form.getAll("interests").map(String),
        consent: form.get("consent") === "yes",
        adult: form.get("adult") === "yes",
        source: text(form, "source"),
      },
    });
    return { done: result.done };
  } catch (error) {
    return formProblem(error);
  }
}

async function tokenCall(path: string, method: "POST" | "PATCH", body?: Record<string, unknown>): Promise<FormState> {
  try {
    const result = await api<DoneResponse>(path, { method, auth: false, body });
    return { done: result.done };
  } catch (error) {
    return formProblem(error);
  }
}

export async function confirmAction(_prev: FormState, form: FormData) {
  return tokenCall(`/newsletter/confirm/${encodeURIComponent(text(form, "token"))}`, "POST");
}

export async function preferencesAction(_prev: FormState, form: FormData) {
  return tokenCall(`/newsletter/manage/${encodeURIComponent(text(form, "token"))}`, "PATCH", {
    pincode: text(form, "pincode"),
    interests: form.getAll("interests").map(String),
  });
}

export async function unsubscribeAction(_prev: FormState, form: FormData) {
  const e = text(form, "edition");
  return tokenCall(`/newsletter/unsubscribe/${encodeURIComponent(text(form, "token"))}${e ? `?e=${encodeURIComponent(e)}` : ""}`, "POST");
}

export async function stopAllAction(_prev: FormState, form: FormData) {
  return tokenCall(`/email/stop/${encodeURIComponent(text(form, "token"))}`, "POST");
}

/* Editors (F-12). The API refuses anyone who isn't staff. */

async function staffCall(id: string, path: string, method: "POST" | "PATCH", body?: Record<string, unknown>): Promise<FormState> {
  await requireUser(`/staff/newsletter/${id}`);
  try {
    const result = await api<EditionResponse | DoneResponse>(`/staff/editions/${encodeURIComponent(id)}${path}`, { method, body });
    revalidatePath(`/staff/newsletter/${id}`);
    return { done: "done" in result ? result.done : "Saved." };
  } catch (error) {
    return formProblem(error);
  }
}

export async function editEditionAction(_prev: FormState, form: FormData) {
  const add = text(form, "add");
  const spotlight = text(form, "spotlight");
  return staffCall(text(form, "id"), "", "PATCH", {
    ...(form.has("intro") ? { intro: text(form, "intro") } : {}),
    ...(spotlight ? { spotlight } : {}),
    remove: form.getAll("remove").map(String),
    add: add ? add.split(/[\s,]+/).filter(Boolean) : [],
  });
}

export async function testEditionAction(_prev: FormState, form: FormData) {
  return staffCall(text(form, "id"), "/test", "POST");
}

export async function scheduleEditionAction(_prev: FormState, form: FormData) {
  /* datetime-local carries no zone; editors work in India time. */
  const local = text(form, "sendAt");
  const sendAt = local ? new Date(`${local}:00+05:30`).toISOString() : "";
  return staffCall(text(form, "id"), "/schedule", "POST", { sendAt });
}

export async function cancelEditionAction(_prev: FormState, form: FormData) {
  return staffCall(text(form, "id"), "/cancel", "POST");
}

export async function draftEditionAction(_prev: FormState, form: FormData): Promise<FormState> {
  await requireUser("/staff/newsletter");
  try {
    await api<EditionResponse>("/staff/editions", { method: "POST", body: { city: text(form, "city") } });
  } catch (error) {
    return formProblem(error);
  }
  revalidatePath("/staff/newsletter");
  return { done: "Drafted." };
}

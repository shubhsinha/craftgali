"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { AuthResponse, FormState } from "@craftgali/shared/contracts";
import { api, ApiError } from "@/lib/api";
import { currentUser, endSession, startSession } from "@/lib/auth";
import { formProblem, safeNext, text } from "./_state";

export type { FormState };

/**
 * Forms that touch the account. Each one hands the API the fields, stores
 * the token it minted, and sends the person where they were going. The rules
 * — what a valid email is, how many tries an address gets — live in the API,
 * and the sentence it answers with is the one the form shows.
 */

/* ------------------------------------------------------------- register --- */

export async function registerAction(_prev: FormState, form: FormData): Promise<FormState> {
  let session: AuthResponse;
  try {
    session = await api<AuthResponse>("/auth/register", {
      method: "POST",
      auth: false,
      body: {
        fullName: text(form, "fullName"),
        email: text(form, "email"),
        password: String(form.get("password") ?? ""),
        city: text(form, "city"),
      },
    });
  } catch (error) {
    return formProblem(error);
  }

  await startSession(session.token);
  redirect(safeNext(form, "/discover"));
}

/* --------------------------------------------------------------- sign in --- */

export async function signInAction(_prev: FormState, form: FormData): Promise<FormState> {
  let session: AuthResponse;
  try {
    session = await api<AuthResponse>("/auth/sign-in", {
      method: "POST",
      auth: false,
      body: { email: text(form, "email"), password: String(form.get("password") ?? "") },
    });
  } catch (error) {
    return formProblem(error);
  }

  await startSession(session.token);
  redirect(safeNext(form, "/discover"));
}

/* -------------------------------------------------------------- sign out --- */

/** Stateless tokens: signing out one device is forgetting the cookie. */
export async function signOutAction() {
  await endSession();
  revalidatePath("/", "layout");
  redirect("/");
}

/* ------------------------------------------------------- password reset --- */

export async function requestResetAction(_prev: FormState, form: FormData): Promise<FormState> {
  try {
    await api("/auth/password/forgot", { method: "POST", auth: false, body: { email: text(form, "email") } });
  } catch (error) {
    return formProblem(error);
  }
  /* The reply is the same whether or not the address has an account. */
  return { done: "If that email has an account, a reset link is on its way. It expires in an hour." };
}

export async function resetPasswordAction(_prev: FormState, form: FormData): Promise<FormState> {
  let session: AuthResponse;
  try {
    session = await api<AuthResponse>("/auth/password/reset", {
      method: "POST",
      auth: false,
      body: {
        token: text(form, "token"),
        password: String(form.get("password") ?? ""),
        confirm: String(form.get("confirm") ?? ""),
      },
    });
  } catch (error) {
    return formProblem(error);
  }

  await startSession(session.token);
  revalidatePath("/", "layout");
  redirect("/discover");
}

/* ------------------------------------------------------ change password --- */

export async function changePasswordAction(_prev: FormState, form: FormData): Promise<FormState> {
  if (!(await currentUser())) redirect("/sign-in?next=/settings");

  let session: AuthResponse;
  try {
    session = await api<AuthResponse>("/auth/password/change", {
      method: "POST",
      body: {
        current: String(form.get("current") ?? ""),
        password: String(form.get("password") ?? ""),
        confirm: String(form.get("confirm") ?? ""),
      },
    });
  } catch (error) {
    return formProblem(error);
  }

  /* Every other session was revoked; this tab keeps the fresh token. */
  await startSession(session.token);
  revalidatePath("/", "layout");
  return { done: "Password changed. Every other device has been signed out." };
}

/* --------------------------------------------------- sign out everywhere --- */

export async function signOutEverywhereAction() {
  if (!(await currentUser())) redirect("/sign-in");

  await api("/auth/sign-out-everywhere", { method: "POST" });
  await endSession();
  revalidatePath("/", "layout");
  redirect("/");
}

/* --------------------------------------------------------- open a studio --- */

export async function openStudioAction(_prev: FormState, form: FormData): Promise<FormState> {
  const user = await currentUser();
  if (!user) redirect("/sign-in?next=/become-seller");
  if (user.handle) redirect("/sell");

  try {
    await api("/storefronts", {
      method: "POST",
      body: {
        name: text(form, "name"),
        handle: text(form, "handle"),
        city: text(form, "city"),
        neighbourhood: text(form, "neighbourhood"),
        pincode: text(form, "pincode"),
        categories: form.getAll("categories").map(String).filter(Boolean),
      },
    });
  } catch (error) {
    /* Lost the race in another tab: the shop exists, go to it. */
    if (error instanceof ApiError && error.code === "already-seller") redirect("/sell");
    return formProblem(error);
  }

  revalidatePath("/", "layout");
  redirect("/sell");
}

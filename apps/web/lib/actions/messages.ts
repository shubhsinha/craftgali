"use server";

import { revalidatePath } from "next/cache";
import type { SentMessageResponse } from "@craftgali/shared/contracts";
import { api, ApiError } from "@/lib/api";
import { currentUser } from "@/lib/auth";

export type SendState = { error?: string; id?: string } | null;

/**
 * Sends a message. The API's trigger on `messages` does the rest — bumps the
 * thread and notifies every listening replica — so this returns the moment
 * the row is in, and the sender's own stream echoes it back.
 */
export async function sendMessageAction(threadId: string, body: string): Promise<SendState> {
  if (!(await currentUser())) return { error: "Sign in to send a message." };

  try {
    const sent = await api<SentMessageResponse>(`/threads/${encodeURIComponent(threadId)}/messages`, {
      method: "POST",
      body: { body },
    });
    revalidatePath("/messages");
    return { id: sent.id };
  } catch (error) {
    if (error instanceof ApiError && error.status < 500) return { error: error.message };
    throw error;
  }
}

export async function markReadAction(threadId: string) {
  if (!(await currentUser())) return;
  try {
    await api(`/threads/${encodeURIComponent(threadId)}/read`, { method: "POST" });
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
  }
  revalidatePath("/messages");
}

/** A one-minute ticket for the chat socket; null when signed out. */
export async function chatTicketAction(): Promise<string | null> {
  if (!(await currentUser())) return null;
  const { ticket } = await api<{ ticket: string }>("/ws/ticket", { method: "POST" });
  return ticket;
}

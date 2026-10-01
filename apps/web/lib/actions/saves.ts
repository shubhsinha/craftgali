"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { SaveToggleResponse } from "@craftgali/shared/contracts";
import { api, ApiError } from "@/lib/api";
import { currentUser } from "@/lib/auth";

/**
 * Toggling a save. Returns the new state rather than redirecting, so the
 * heart can flip in place. A signed-out visitor is sent to sign in and
 * brought back, because the list has to belong to somebody.
 */
export async function toggleSaveAction(listingId: string, next: string) {
  if (!(await currentUser())) redirect(`/sign-in?next=${encodeURIComponent(next)}`);

  try {
    const result = await api<SaveToggleResponse>(`/listings/${encodeURIComponent(listingId)}/save`, {
      method: "POST",
    });
    revalidatePath("/saved");
    return { saved: result.saved };
  } catch (error) {
    if (error instanceof ApiError && error.status === 429) return { saved: false, error: error.message };
    if (error instanceof ApiError && error.status < 500) return { saved: false };
    throw error;
  }
}

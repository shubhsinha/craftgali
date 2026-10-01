"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FollowToggleResponse } from "@craftgali/shared/contracts";
import { api, ApiError } from "@/lib/api";
import { currentUser } from "@/lib/auth";

/** Toggle. Returns the new state so the button flips in place. */
export async function toggleFollowAction(handle: string, next: string) {
  if (!(await currentUser())) redirect(`/sign-in?next=${encodeURIComponent(next)}`);

  try {
    const result = await api<FollowToggleResponse>(`/storefronts/${encodeURIComponent(handle)}/follow`, {
      method: "POST",
    });
    revalidatePath(`/artist/${handle}`);
    return { following: result.following };
  } catch (error) {
    if (error instanceof ApiError && error.status === 429) return { following: false, error: error.message };
    if (error instanceof ApiError && error.status < 500) return { following: false };
    throw error;
  }
}

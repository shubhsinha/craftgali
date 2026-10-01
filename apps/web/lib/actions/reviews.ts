"use server";

import { revalidatePath } from "next/cache";
import type { ListingState } from "@craftgali/shared/plans";
import { api } from "@/lib/api";
import { currentUser } from "@/lib/auth";
import { formProblem, text } from "./_state";

/**
 * Leaving or editing a review. Eligibility is decided in the API by a join —
 * the row is only written when the listing's recorded buyer is this user —
 * so nothing a form claims buys anything.
 */
export async function writeReviewAction(_prev: ListingState, form: FormData): Promise<ListingState> {
  if (!(await currentUser())) return { error: "Sign in to leave a review." };

  const listingId = text(form, "listingId");

  let result: { done: string; handle: string | null };
  try {
    result = await api(`/listings/${encodeURIComponent(listingId)}/review`, {
      method: "PUT",
      body: { stars: text(form, "stars"), body: text(form, "body") },
    });
  } catch (error) {
    return formProblem(error);
  }

  revalidatePath(`/listing/${listingId}`);
  revalidatePath("/saved");
  if (result.handle) revalidatePath(`/artist/${result.handle}`);
  return { done: result.done };
}

"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { CreatedListingResponse, DoneResponse, FormState } from "@craftgali/shared/contracts";
import type { ListingState } from "@craftgali/shared/plans";
import { api } from "@/lib/api";
import { requireSeller } from "@/lib/guard";
import { formProblem, text } from "./_state";

/* --------------------------------------------------------------- create --- */

/**
 * The form is handed to the API whole — photographs included — as the same
 * multipart body the browser sent. Nothing is decoded here; the API owns the
 * rules and the sentence it answers with lands beside the right field.
 */
export async function createListingAction(_prev: ListingState, form: FormData): Promise<ListingState> {
  const user = await requireSeller("/sell/pieces/new");

  let created: CreatedListingResponse;
  try {
    created = await api<CreatedListingResponse>("/me/pieces", { method: "POST", body: form });
  } catch (error) {
    return formProblem(error);
  }

  revalidatePath("/discover");
  revalidatePath(`/artist/${user.handle}`);
  revalidatePath("/sell/pieces");
  redirect(`/sell/pieces?added=${created.id}`);
}

/* ---------------------------------------------------------- status moves --- */

export async function setListingStatusAction(_prev: ListingState, formData: FormData): Promise<ListingState> {
  const user = await requireSeller("/sell/pieces");

  const id = text(formData, "id");
  const status = text(formData, "status");
  if (!["live", "sold", "archived"].includes(status)) return null;

  let result: DoneResponse;
  try {
    result = await api<DoneResponse>(`/me/pieces/${encodeURIComponent(id)}/status`, {
      method: "PATCH",
      body: {
        status,
        soldFor: text(formData, "soldFor"),
        buyerEmail: text(formData, "buyerEmail"),
      },
    });
  } catch (error) {
    return formProblem(error);
  }

  revalidatePath("/sell/pieces");
  revalidatePath("/discover");
  revalidatePath(`/artist/${user.handle}`);
  return { done: result.done };
}

/* --------------------------------------------------------- where you are --- */

export async function updateHandoverAction(_prev: ListingState, formData: FormData): Promise<ListingState> {
  const user = await requireSeller("/sell/storefront");

  let result: DoneResponse;
  try {
    result = await api<DoneResponse>("/me/storefront/handover", {
      method: "PATCH",
      body: {
        city: text(formData, "city"),
        neighbourhood: text(formData, "neighbourhood"),
        pincode: text(formData, "pincode"),
      },
    });
  } catch (error) {
    return formProblem(error);
  }

  /* Every surface that quotes a distance or a place has just gone stale. */
  revalidatePath("/sell/storefront");
  revalidatePath("/sell/pieces");
  revalidatePath("/sell");
  revalidatePath("/discover");
  revalidatePath(`/artist/${user.handle}`);
  return { done: result.done } satisfies FormState;
}

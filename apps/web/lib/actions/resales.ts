"use server";

import { revalidatePath } from "next/cache";
import type { DoneResponse, FormState } from "@craftgali/shared/contracts";
import { api } from "@/lib/api";
import { requireUser } from "@/lib/guard";
import { formProblem, text } from "./_state";

/** Pre-Loved: sell on a piece you bought here. The API owns every rule. */
export async function relistAction(_prev: FormState, form: FormData): Promise<FormState> {
  await requireUser("/purchases");
  try {
    await api<{ id: string }>("/me/resales", {
      method: "POST",
      body: {
        listingId: text(form, "listingId"),
        price: text(form, "price"),
        city: text(form, "city"),
        neighbourhood: text(form, "neighbourhood"),
        pincode: text(form, "pincode"),
        note: text(form, "note"),
      },
    });
  } catch (error) {
    return formProblem(error);
  }
  revalidatePath("/purchases");
  revalidatePath("/discover/pre-loved");
  return { done: "Listed in Pre-Loved." };
}

export async function setResaleStatusAction(_prev: FormState, form: FormData): Promise<FormState> {
  await requireUser("/purchases");
  let result: DoneResponse;
  try {
    result = await api<DoneResponse>(`/me/resales/${encodeURIComponent(text(form, "id"))}`, {
      method: "PATCH",
      body: { status: text(form, "status") },
    });
  } catch (error) {
    return formProblem(error);
  }
  revalidatePath("/purchases");
  revalidatePath("/discover/pre-loved");
  return { done: result.done };
}

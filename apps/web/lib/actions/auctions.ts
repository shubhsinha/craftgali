"use server";

import { revalidatePath } from "next/cache";
import type { DoneResponse, FormState } from "@craftgali/shared/contracts";
import { api } from "@/lib/api";
import { requireSeller, requireUser } from "@/lib/guard";
import { formProblem, text } from "./_state";

export async function placeBidAction(_prev: FormState, form: FormData): Promise<FormState> {
  const listingId = text(form, "listingId");
  await requireUser(`/listing/${listingId}`);
  try {
    await api<{ id: string }>(`/auctions/${encodeURIComponent(text(form, "auctionId"))}/bids`, {
      method: "POST",
      body: { amount: text(form, "amount") },
    });
  } catch (error) {
    return formProblem(error);
  }
  revalidatePath(`/listing/${listingId}`);
  revalidatePath("/discover/auctions");
  return { done: "Bid placed. You hold the top bid." };
}

export async function startAuctionAction(_prev: FormState, form: FormData): Promise<FormState> {
  await requireSeller("/sell/pieces");
  try {
    await api<{ id: string }>(`/me/pieces/${encodeURIComponent(text(form, "id"))}/auction`, {
      method: "POST",
      body: { startPrice: text(form, "startPrice"), days: text(form, "days") },
    });
  } catch (error) {
    return formProblem(error);
  }
  revalidatePath("/sell/pieces");
  revalidatePath("/discover/auctions");
  return { done: "Up for auction." };
}

export async function cancelAuctionAction(_prev: FormState, form: FormData): Promise<FormState> {
  await requireSeller("/sell/pieces");
  let result: DoneResponse;
  try {
    result = await api<DoneResponse>(`/me/auctions/${encodeURIComponent(text(form, "auctionId"))}`, { method: "DELETE" });
  } catch (error) {
    return formProblem(error);
  }
  revalidatePath("/sell/pieces");
  revalidatePath("/discover/auctions");
  return { done: result.done };
}

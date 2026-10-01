"use server";

import { revalidatePath } from "next/cache";
import type { DoneResponse } from "@craftgali/shared/contracts";
import type { ListingState } from "@craftgali/shared/plans";
import { HERITAGE_LAYERS } from "@craftgali/shared/skins";
import { api } from "@/lib/api";
import { requireSeller } from "@/lib/guard";
import { formProblem, text } from "./_state";

/* --------------------------------------------------------- words --- */

export async function updateShopDetailsAction(_prev: ListingState, form: FormData): Promise<ListingState> {
  const user = await requireSeller("/sell/storefront");

  let result: DoneResponse;
  try {
    result = await api<DoneResponse>("/me/storefront/details", {
      method: "PATCH",
      body: { tagline: text(form, "tagline"), bio: text(form, "bio") },
    });
  } catch (error) {
    return formProblem(error);
  }

  revalidatePath(`/artist/${user.handle}`);
  revalidatePath("/sell/storefront");
  return { done: result.done };
}

/* -------------------------------------------------------- pictures --- */

export async function uploadShopMediaAction(_prev: ListingState, form: FormData): Promise<ListingState> {
  const user = await requireSeller("/sell/storefront");

  let result: DoneResponse;
  try {
    result = await api<DoneResponse>("/me/storefront/media", { method: "PUT", body: form });
  } catch (error) {
    return formProblem(error);
  }

  revalidatePath(`/artist/${user.handle}`);
  revalidatePath("/sell/storefront");
  revalidatePath("/sell");
  return { done: result.done };
}

/* ----------------------------------------------------------- skin --- */

export async function publishSkinAction(_prev: ListingState, form: FormData): Promise<ListingState> {
  const user = await requireSeller("/sell/storefront");

  const heritage: Record<string, boolean> = {};
  for (const layer of HERITAGE_LAYERS) heritage[layer.id] = form.get(`heritage.${layer.id}`) === "on";

  let result: DoneResponse;
  try {
    result = await api<DoneResponse>("/me/storefront/skin", {
      method: "PUT",
      body: { hue: text(form, "hue"), mode: text(form, "mode"), heritage },
    });
  } catch (error) {
    return formProblem(error);
  }

  revalidatePath(`/artist/${user.handle}`);
  revalidatePath("/sell/storefront");
  return { done: result.done };
}

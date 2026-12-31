"use server";

import type { PincodeResponse } from "@craftgali/shared/contracts";
import { api, ApiError } from "@/lib/api";

/** Resolves a pincode for the city sheet. The point it returns goes into the place cookie. */
export async function lookupPincodeAction(code: string): Promise<PincodeResponse | { error: string }> {
  if (!/^[1-9][0-9]{5}$/.test(code)) return { error: "A pincode is six digits." };
  try {
    return await api<PincodeResponse>(`/places/pincode/${code}`, { publicWhenAnonymous: true, auth: false });
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return { error: "We don't know that pincode." };
    throw error;
  }
}

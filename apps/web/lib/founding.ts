import "server-only";
import type { StudiosResponse } from "@craftgali/shared/contracts";
import { FOUNDING } from "@craftgali/shared/ui-config";
import { api } from "@/lib/api";

/** Founding places left: the programme's cap less every storefront opened so far. */
export async function foundingRemaining() {
  const { total } = await api<StudiosResponse>("/storefronts", { publicWhenAnonymous: true, auth: false });
  return Math.max(0, FOUNDING.total - total);
}

import type { Metadata } from "next";
import type { StudioResponse } from "@craftgali/shared/contracts";
import { shelfFor } from "@craftgali/shared/sample-data";
import { StorefrontEditor } from "@/components/studio/StorefrontEditor";
import { api } from "@/lib/api";
import { requireSeller } from "@/lib/guard";

export const metadata: Metadata = { title: "Storefront" };

export default async function Page() {
  const user = await requireSeller("/sell/storefront");
  const { studio, live: ownLive, sold: ownSold, shop } = await api<StudioResponse>("/me/studio");

  /* The preview shows the seller's own work when there is any, and four
     placeholders when there is not — a hue is hard to judge against nothing. */
  const comp = shelfFor(user.handle);
  const live = [...ownLive, ...comp.live];
  const sold = [...ownSold, ...comp.sold];

  /* `shop` is the row as stored, not the resolved studio: a seeded comp studio
     carries the design's city, and the editor must edit what is actually
     written down. */
  return (
    <StorefrontEditor
      studio={studio}
      pieces={[...live, ...sold].slice(0, 4)}
      citySlug={shop.citySlug}
      neighbourhood={shop.neighbourhood}
      publishedSkin={{ hue: shop.skin, mode: shop.mode, heritage: shop.heritage }}
      tagline={shop.tagline}
      bio={shop.bio}
      coverId={shop.coverId}
      avatarId={shop.avatarId}
      /* Comes from the plan row once billing exists. Everyone is on free. */
      pro={false}
    />
  );
}

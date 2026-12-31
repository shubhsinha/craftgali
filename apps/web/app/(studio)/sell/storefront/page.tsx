import type { Metadata } from "next";
import type { StudioResponse } from "@craftgali/shared/contracts";
import { StorefrontEditor } from "@/components/studio/StorefrontEditor";
import { api } from "@/lib/api";
import { requireSeller } from "@/lib/guard";

export const metadata: Metadata = { title: "Storefront" };

export default async function Page() {
  const user = await requireSeller("/sell/storefront");
  const { studio, live, sold, shop } = await api<StudioResponse>("/me/studio");

  /* `shop` is the row as stored, not the resolved studio: a seeded comp studio
     carries the design's city, and the editor must edit what is actually
     written down. */
  return (
    <StorefrontEditor
      studio={studio}
      pieces={[...live, ...sold].slice(0, 4)}
      citySlug={shop.citySlug}
      neighbourhood={shop.neighbourhood}
      pincode={shop.pincode}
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

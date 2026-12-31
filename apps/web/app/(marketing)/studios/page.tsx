import type { Metadata } from "next";
import Link from "next/link";
import { mediaUrl, placeholder } from "@/lib/media";
import { SKINS } from "@craftgali/shared/skins";
import type { StudiosResponse } from "@craftgali/shared/contracts";
import { api } from "@/lib/api";

export const metadata: Metadata = {
  title: "Studios",
  description:
    "Every studio on CraftGali — the maker, the city, the craft, and the skin they chose for their shop.",
};

/* Ratings come from the reviews table, so this page is as live as they are —
   and it must not try to reach the database while the image is being built. */
export const dynamic = "force-dynamic";

/** The directory behind the landing page's storefront strip. */
export default async function StudiosPage() {
  /* One request: real shops, their counted figures and their ratings. */
  const { studios, ratings } = await api<StudiosResponse>("/storefronts", {
    publicWhenAnonymous: true,
    auth: false,
  });

  return (
    <main className="cg-doc cg-studios">
      <header>
        <p className="cg-eyebrow cg-eyebrow--accent">Studios</p>
        <h1 className="cg-doc__title">Every shop, skinned by the hand that runs it</h1>
        <p className="cg-lede cg-doc__lede">
          A storefront on CraftGali is the artist&rsquo;s own room, not a search result.
          Each one is painted in one of four hues, in light or dark, by the maker
          themselves — and it stays that way whichever hue you browse in.
        </p>
      </header>

      {studios.length ? null : <p className="cg-lede">No studios have opened yet.</p>}

      <ul className="cg-studios__list">
        {studios.map((studio) => {
          const rating = ratings[studio.handle];

          return (
            <li key={studio.handle}>
              {/* The row carries the shop's own hue, so its name-tick and skin
                  label preview the colourway the storefront is painted in. */}
              <Link
                href={`/artist/${studio.handle}`}
                className="cg-studiorow"
                data-hue={studio.skin}
              >
                <span
                  className="cg-studiorow__face"
                  style={{ backgroundImage: `url(${studio.avatarId ? mediaUrl(studio.avatarId) : placeholder(studio.seed, 120, 120)})` }}
                />

                <span className="cg-studiorow__body">
                  <span className="cg-studiorow__name">
                    {studio.name}
                    {studio.verifiedMaker ? (
                      <span className="cg-studiorow__tick" title="Verified Maker">
                        ✓
                      </span>
                    ) : null}
                  </span>
                  <span className="cg-studiorow__meta">
                    @{studio.handle} · {studio.city} · {studio.discipline}
                  </span>

                  <span className="cg-studiorow__counts">
                    <span>
                      {studio.stats.live} live · {studio.stats.sold} sold ·{" "}
                      {rating?.count ? `${rating.rating} ★ (${rating.count})` : "no reviews yet"}
                    </span>
                    <span className="cg-studiorow__skin">{SKINS[studio.skin].name}</span>
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </main>
  );
}

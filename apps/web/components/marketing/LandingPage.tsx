import Link from "next/link";
import {
  HeroMedallion,
  JaliCorners,
  RangoliDivider,
  ToranDivider,
} from "@/components/brand/Heritage";
import { PieceCard } from "@/components/marketplace/PieceCard";
import { NewsletterSignup } from "@/components/newsletter/NewsletterSignup";
import { SearchIcon } from "@/components/shell/icons";
import { CityPicker } from "@/components/shell/CityPicker";
import { FOUNDING } from "@craftgali/shared/ui-config";
import { SKINS } from "@craftgali/shared/skins";
import { mediaUrl, pieceImage, placeholder } from "@/lib/media";
import type { SpotlightResponse } from "@craftgali/shared/contracts";
import type { Piece, Stream, Studio } from "@craftgali/shared/types";
import type { Place } from "@/lib/place";

/**
 * P1 — the logged-out landing page.
 *
 * The order is the argument: what this is, where it is near you, what it costs
 * an artist to join, what is for sale, and only then who runs the place. The
 * medallion, the rangoli rule and the toran carry the craft reading so the
 * glass surfaces themselves can stay plain.
 */
export function LandingPage({
  stream = "art",
  place,
  pieces,
  studios,
  totalStudios,
  spotlight = null,
}: {
  stream?: Stream;
  place: Place;
  /** Live pieces near the visitor in this stream, from the feed. */
  pieces: Piece[];
  /** A few real shops for the strip. */
  studios: Studio[];
  /** Every active storefront. */
  totalStudios: number;
  /** F-09 this week's Local Artist in the visitor's city, if any shop qualifies. */
  spotlight?: SpotlightResponse["spotlight"];
}) {
  return (
    <main>
      <Hero place={place} claimed={totalStudios} />
      <Gallery stream={stream} pieces={pieces} />
      <ToranDivider />
      {spotlight ? <ArtistOfTheWeek spotlight={spotlight} /> : <Spotlight />}
      <Storefronts studios={studios} total={totalStudios} />
      <WeeklyEmail />
    </main>
  );
}

/* ---------------------------------------------------------------- hero --- */

function Hero({ place, claimed }: { place: Place; claimed: number }) {
  return (
    <section className="cg-hero">
      <HeroMedallion />

      <div className="cg-wrap cg-hero__copy">
        <p className="cg-hero__eyebrow">Passionate hands, Legendary art</p>
        <h1 className="cg-hero__title">
          Reaching Every Corner <em>of the World</em>
        </h1>
        <p className="cg-lede cg-hero__lede">
          Explore breathtaking canvases, sculptures, and decor curated directly from
          independent makers in your creative ecosystem.
        </p>

        <RangoliDivider />

        <form className="cg-hero__search" role="search" action="/discover">
          <CityPicker
            variant="hero"
            city={place.city}
            radiusKm={place.radiusKm}
            precise={place.precise}
            pincode={place.pincode}
          />
          <label className="cg-hero__keyword">
            <SearchIcon size={15} />
            <span className="cg-sr">Search</span>
            <input
              type="search"
              name="q"
              placeholder="Search artwork, studio, or medium…"
              autoComplete="off"
            />
          </label>
          <button type="submit" className="cg-btn cg-btn--solid">
            Explore near me
          </button>
        </form>

        <span className="cg-hero__slogan">Crafted Locally, Cherished Globally</span>

        <FoundingMeter claimed={claimed} />
      </div>
    </section>
  );
}

/* Claimed is every storefront opened so far; the cap and perks are the programme's. */
function FoundingMeter({ claimed }: { claimed: number }) {
  const remaining = Math.max(0, FOUNDING.total - claimed);
  const pct = Math.round((claimed / FOUNDING.total) * 100);

  return (
    <div className="cg-meter">
      <div className="cg-meter__head">
        <span className="cg-eyebrow">{FOUNDING.tier}</span>
        <span className="cg-meter__count">
          {claimed.toLocaleString("en-IN")} claimed
        </span>
      </div>

      <div
        className="cg-meter__track"
        role="meter"
        aria-valuemin={0}
        aria-valuemax={FOUNDING.total}
        aria-valuenow={claimed}
        aria-label={FOUNDING.tier}
      >
        <span className="cg-meter__fill" style={{ width: `${pct}%` }} />
        <span className="cg-meter__pip" style={{ left: `${pct}%` }} />
      </div>

      <p className="cg-meter__note">
        {remaining.toLocaleString("en-IN")} of{" "}
        {FOUNDING.total.toLocaleString("en-IN")} Tier-1 spots left — {FOUNDING.perks}
      </p>

      <div className="cg-meter__actions">
        <Link href="/become-seller" className="cg-btn cg-btn--solid cg-btn--sm">
          Claim a slot
        </Link>
        <Link href="/fees" className="cg-btn cg-btn--outline cg-btn--sm">
          See the fees
        </Link>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------- gallery --- */

const TABS = [
  { id: "art" as const, label: "Art & Paintings", href: "/?stream=art" },
  { id: "decor" as const, label: "Handmade Decor", href: "/?stream=decor" },
];

function Gallery({ stream, pieces }: { stream: Stream; pieces: Piece[] }) {
  /* A shop window, not the feed: never more than six pieces before /discover. */
  const shown = pieces.filter((piece) => !piece.soldForInr).slice(0, 6);

  return (
    <section className="cg-wrap">
      <nav className="cg-streams" aria-label="Categories">
        {TABS.map((tab) => (
          <Link
            key={tab.id}
            href={tab.href}
            className="cg-stream"
            aria-current={tab.id === stream ? "page" : undefined}
            scroll={false}
          >
            {tab.label}
          </Link>
        ))}
      </nav>

      <div className="cg-gallery">
        {shown.map((piece) => (
          <PieceCard key={piece.id} piece={piece} />
        ))}
      </div>
    </section>
  );
}

/* ----------------------------------------------------------- spotlight --- */

function Spotlight() {
  return (
    <div className="cg-wrap">
      <section className="cg-spotlight">
        <JaliCorners />

        <div>
          <h2 className="cg-spotlight__title">Raw Vision, Timeless Heritage</h2>
          <p className="cg-spotlight__body">
            Every piece tells a story born from heritage craftsmanship. Share your talent
            with neighbours nearby and admirers across the globe — and keep every rupee a
            buyer pays you.
          </p>
          <Link href="/become-seller" className="cg-btn cg-btn--solid">
            Share Your Art Globally
          </Link>
        </div>

      </section>
    </div>
  );
}

/* F-09: picked by the API once a week per city, never the same shop twice in 12 weeks. */
function ArtistOfTheWeek({ spotlight }: { spotlight: NonNullable<SpotlightResponse["spotlight"]> }) {
  const { studio, pieces } = spotlight;
  return (
    <div className="cg-wrap">
      <section className="cg-spotlight">
        <JaliCorners />
        <div>
          <p className="cg-eyebrow">Local Artist of the Week</p>
          <h2 className="cg-spotlight__title">{studio.name}</h2>
          <p className="cg-spotlight__body">
            {[studio.discipline, studio.neighbourhood ? `${studio.neighbourhood}, ${studio.city}` : studio.city]
              .filter(Boolean)
              .join(" · ")}
          </p>
          {pieces.length ? (
            <ul className="cg-spotlight__pieces">
              {pieces.map((piece) => (
                <li key={piece.id}>
                  <Link href={`/listing/${piece.id}`}>
                    <img src={pieceImage(piece, 240, 240)} alt="" loading="lazy" />
                    <span>{piece.title}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}
          <Link href={`/artist/${studio.handle}`} className="cg-btn cg-btn--solid">
            Visit {studio.shortName}&rsquo;s storefront
          </Link>
        </div>
      </section>
    </div>
  );
}

/* F-10: the weekly email, right on the landing page. */
function WeeklyEmail() {
  return (
    <section className="cg-wrap cg-weekly">
      <header className="cg-section__head">
        <h2 className="cg-section__title">New work near you, once a week</h2>
      </header>
      <NewsletterSignup source="landing" />
    </section>
  );
}

/* --------------------------------------------------------- storefronts --- */

function Storefronts({ studios, total }: { studios: Studio[]; total: number }) {
  if (!studios.length) return null;
  return (
    <section className="cg-wrap cg-storefronts">
      <header className="cg-section__head">
        <h2 className="cg-section__title">Ateliers, painted by their maker</h2>
        <Link href="/studios" className="cg-section__more">
          See all {total.toLocaleString("en-IN")} studios →
        </Link>
      </header>

      <div className="cg-storefronts__grid">
        {studios.map((studio) => (
          <Link
            key={studio.handle}
            href={`/artist/${studio.handle}`}
            className="cg-skincard"
            data-hue={studio.skin}
          >
            <div
              className="cg-skincard__img"
              style={{ backgroundImage: `url(${studio.coverId ? mediaUrl(studio.coverId) : placeholder(studio.seed, 400, 300)})` }}
            />
            <div className="cg-skincard__body">
              <span className="cg-skincard__name">{studio.name}</span>
              <span className="cg-skincard__meta">
                @{studio.handle} · {studio.city} · {studio.discipline}
              </span>
              <span className="cg-skincard__skin">{SKINS[studio.skin].name}</span>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}

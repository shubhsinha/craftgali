import type { DiscoverStream } from "./types";

/**
 * Interface configuration shared by the web app and the API: the discover
 * tabs and filters, the studio navigation and the founding-seller programme.
 * Data — pieces, studios, counts — always comes from the database.
 */

/** The founding-seller programme. Claimed and remaining are counted from storefronts. */
export const FOUNDING = {
  tier: "Founding Sellers · Tier 1 Diamond",
  total: 5000,
  perks: "25 free slots for 6 months, homepage feature, Diamond badge.",
};

/* ------------------------------------------------------------- discover --- */

/** The sidebar rails, in order. Counts come from the feed. */
export const DISCOVER_STREAMS: DiscoverStream[] = [
  {
    id: "everything",
    label: "Everything",
    heading: "Discover",
    href: "/discover",
    streams: ["art", "decor"],
  },
  {
    id: "featured",
    label: "Featured",
    heading: "Featured near you",
    href: "/discover/featured",
    streams: ["art", "decor"],
    tab: "featured",
  },
  {
    id: "art",
    label: "Art & Paintings",
    heading: "Art & Paintings",
    href: "/discover/art",
    streams: ["art"],
  },
  {
    id: "decor",
    label: "Handmade Decor",
    heading: "Handmade Decor",
    href: "/discover/decor",
    streams: ["decor"],
  },
  {
    id: "pre-loved",
    label: "Pre-Loved",
    heading: "Pre-Loved",
    href: "/discover/pre-loved",
    streams: ["art", "decor"],
    tab: "pre-loved",
  },
  {
    id: "auctions",
    label: "Auctions",
    heading: "Auctions",
    href: "/discover/auctions",
    streams: ["art", "decor"],
    tab: "auctions",
  },
];

/**
 * F-08 price tags. The API applies the cap (`/feed?maxPrice=`). "Affordable
 * Art" is art at or under AFFORDABLE_ART_INR — a starting figure for the owner
 * to confirm.
 */
export const AFFORDABLE_ART_INR = 3000;
export const PRICE_TAGS: { label: string; max: number; stream?: "art" }[] = [
  { label: "Under ₹500", max: 500 },
  { label: "Under ₹2,000", max: 2000 },
  { label: "Affordable Art", max: AFFORDABLE_ART_INR, stream: "art" },
];

/** Facets on the left rail. The pressed ones match the design's default state. */
export const MEDIUMS = [
  "Oil",
  "Acrylic",
  "Watercolour",
  "Ceramic",
  "Macramé",
  "Resin",
  "Woodwork",
];

export const HANDOVER_FILTERS = [
  { id: "in-person", label: "Meet in person", on: true },
  { id: "seller-courier", label: "Seller couriers", on: false },
  { id: "buyer-pickup", label: "Buyer arranges pickup", on: false },
];

export const SORTS = ["For you", "Newest", "Nearest", "Price"];

export const PRICE_BAND = { min: 800, max: 25000 };

/**
 * The studio's own nav. `href` is set only where the section actually exists;
 * the rest render as labels rather than links that go nowhere.
 */
export const STUDIO_NAV: { label: string; href?: string }[] = [
  { label: "Today", href: "/sell" },
  { label: "Pieces", href: "/sell/pieces" },
  { label: "Offers" },
  { label: "Storefront", href: "/sell/storefront" },
  { label: "Community", href: "/sell/community" },
  { label: "Newsletter", href: "/sell/newsletter" },
  { label: "Insights" },
  { label: "Plan & slots" },
  { label: "Verification" },
];


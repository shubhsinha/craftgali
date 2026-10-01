/**
 * The wire contract between the web app and the API.
 *
 * Every response body the API sends and the web app reads is named here, so a
 * change to one side cannot silently drift from the other: both import the
 * same shape and the type-checker on either side flags the mismatch.
 *
 * Only JSON-safe types belong here. A `Date` from Postgres crosses the wire as
 * an ISO string, so it is a `string` in these interfaces.
 */
import type { Piece, SkinId, SkinMode, Studio } from "./types";
import type { Heritage } from "./skins";

/* --------------------------------------------------------------- errors --- */

/**
 * The body of every non-2xx response.
 *
 * `field` names the form field the message belongs beside, when there is one.
 * `code` is a machine-readable reason for the few cases where the web app has
 * to branch — a seller who already owns a shop, say — rather than parse prose.
 */
export interface ApiProblem {
  error: string;
  field?: string;
  code?: string;
}

/** What every form-backed server action resolves to. Same shape as before. */
export type FormState = { error?: string; field?: string; done?: string } | null;

/* ----------------------------------------------------------------- auth --- */

export type Role = "buyer" | "seller";

export interface SessionUser {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  city: string | null;
  handle: string | null;
}

/** A freshly minted session: the token the web app stores in its cookie. */
export interface AuthResponse {
  token: string;
  user: SessionUser;
}

/** Who is asking, and the one number the shell needs beside them. */
export interface MeResponse {
  user: SessionUser;
  unread: number;
}

/** Operator facts the web app renders differently on, none of them secret. */
export interface MetaResponse {
  mailConfigured: boolean;
}

/* --------------------------------------------------------------- reviews --- */

export interface Review {
  id: string;
  stars: number;
  body: string | null;
  createdAt: string;
  /** The reviewer's first name only. */
  by: string;
  piece: string;
  listingId: string;
}

export interface ShopRating {
  /** Mean stars to one decimal, or null when nobody has reviewed yet. */
  rating: number | null;
  count: number;
}

export interface ReviewStanding {
  /** True when this viewer is the recorded buyer of this piece. */
  mayReview: boolean;
  own: { id: string; stars: number; body: string | null } | null;
}

/* -------------------------------------------------------------- messages --- */

export interface ThreadSummary {
  id: string;
  subject: string | null;
  withName: string;
  withHandle: string | null;
  role: "buyer" | "seller";
  lastBody: string | null;
  lastAt: string;
  unread: number;
}

export interface Message {
  id: string;
  body: string;
  senderId: string;
  createdAt: string;
}

export interface ThreadView {
  id: string;
  subject: string | null;
  listingId: string | null;
  role: "buyer" | "seller";
  withName: string;
  withHandle: string | null;
  viewerId: string;
}

export interface InboxResponse {
  threads: ThreadSummary[];
}

export interface ThreadResponse {
  thread: ThreadView;
  messages: Message[];
}

/* ----------------------------------------------------------------- pages --- */

/**
 * The buyer's position, as query parameters. The web app reads it from its
 * own cookie and passes it along; the API is stateless about where anyone is.
 */
export interface PlaceQuery {
  lat: number;
  lng: number;
  radiusKm?: number;
}

export interface FeedResponse {
  pieces: Piece[];
  hasMore: boolean;
  /** Ids among `pieces` the viewer has saved. Empty when signed out. */
  saved: string[];
}

export interface ListingPageResponse {
  piece: Piece;
  rating: ShopRating;
  reviews: Review[];
  standing?: ReviewStanding;
  saved: boolean;
  saveCount: number;
  /** False for a seeded comp piece, which has no row to save against. */
  savable: boolean;
}

export interface StorefrontPageResponse {
  studio: Studio & { id?: string };
  live: Piece[];
  sold: Piece[];
  rating: ShopRating;
  reviews: Review[];
  followers: number;
  following: boolean;
  viewerIsOwner: boolean;
}

export interface SavedPageResponse {
  pieces: Piece[];
  pending: { id: string; title: string; shop: string; handle: string }[];
}

/* ---------------------------------------------------------------- studio --- */

/** The seller's own row, exactly as stored — what the editor edits. */
export interface ShopRow {
  citySlug: string | null;
  neighbourhood: string;
  skin: SkinId;
  mode: SkinMode;
  heritage: Heritage;
  tagline: string;
  bio: string;
  coverId: string | null;
  avatarId: string | null;
}

export interface StudioResponse {
  studio: Studio & { id?: string };
  /** The seller's own real listings; the web app lays the comp shelf behind. */
  live: Piece[];
  sold: Piece[];
  liveCount: number;
  shop: ShopRow;
}

export interface OwnPiecesResponse {
  pieces: (Piece & { status: string })[];
  /** Save counts by listing id. Counts only, never who. */
  saves: Record<string, number>;
  shop: { citySlug: string | null; neighbourhood: string };
}

/** A mutation that succeeded and has a sentence to say about it. */
export interface DoneResponse {
  done: string;
}

export interface CreatedListingResponse {
  id: string;
}

export interface SaveToggleResponse {
  saved: boolean;
}

export interface FollowToggleResponse {
  following: boolean;
}

export interface OpenedThreadResponse {
  id: string;
}

export interface SentMessageResponse {
  id: string;
}

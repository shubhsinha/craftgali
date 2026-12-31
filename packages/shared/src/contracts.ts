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
import type { Piece, SkinId, SkinMode, Studio, TabCounts } from "./types";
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
  /** Craftgali staff: newsletter editors, reviewers, moderators. */
  staff?: boolean;
  /** Confirmed by the emailed link. Needed to open a community. */
  emailVerified?: boolean;
  /** Suspended by Craftgali: can read, can't post, comment or react. */
  suspended?: boolean;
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
  /** Unread community notifications (F-21). */
  alerts?: number;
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
  /** Set when the thread is about a Pre-Loved piece. */
  resaleId: string | null;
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
  /** Live pieces per tab within the radius, for the tab counts. */
  counts: TabCounts;
}

export interface ListingPageResponse {
  piece: Piece;
  rating: ShopRating;
  reviews: Review[];
  standing?: ReviewStanding;
  saved: boolean;
  saveCount: number;
  /** The maker, with counted figures. Null only if the shop closed meanwhile. */
  studio: (Studio & { id: string }) | null;
  /** The maker's other live pieces. */
  more: Piece[];
  /** The maker's community, if open (F-17). */
  community?: { name: string; memberCount: number } | null;
}

export interface PincodeResponse {
  pincode: string;
  lat: number;
  lng: number;
  area: string;
  district: string;
  citySlug: string;
}

export interface StudiosResponse {
  studios: (Studio & { id: string })[];
  /** Every active storefront, not just the ones listed. */
  total: number;
  ratings: Record<string, ShopRating>;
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
  /** The artist's community, if open. */
  community?: { name: string; memberCount: number } | null;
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
  /** The seller's own; never sent to buyers. */
  pincode: string | null;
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
  live: Piece[];
  sold: Piece[];
  liveCount: number;
  shop: ShopRow;
  /** Counts only: never who saved or who wrote. */
  stats: { saves: number; conversations: number; awaitingReply: number; sold: number };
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

/* ------------------------------------------------------------ Pre-Loved --- */

export interface ResaleSummary {
  id: string;
  status: "live" | "sold" | "withdrawn";
  priceInr: number;
}

/** A piece the viewer is recorded as having bought, and its resale if any. */
export interface Purchase {
  id: string;
  title: string;
  photoIds: string[];
  shopName: string;
  boughtAt: string;
  resale: ResaleSummary | null;
}

export interface PurchasesResponse {
  purchases: Purchase[];
}

export interface ResalePageResponse {
  piece: Piece;
  /** Who is selling it on. First name only; the pincode never leaves the API. */
  resale: { sellerName: string; neighbourhood: string; city: string; note: string | null };
  /** The artist who made it, credited. */
  studio: (Studio & { id: string }) | null;
}

/* ------------------------------------------------------------- auctions --- */

export interface AuctionView {
  id: string;
  listingId: string;
  status: "live" | "ended" | "cancelled";
  endsAt: string;
  startInr: number;
  stepInr: number;
  /** The top bid, or the start price before anyone bids. */
  currentInr: number;
  bids: number;
  /** The least the next bid may be. */
  minimumInr: number;
  /** The viewer holds the top bid. */
  leading: boolean;
  /** The auction has ended and the viewer won it. */
  won: boolean;
  /** The winner's chat with the shop — shown only to those two. */
  threadId: string | null;
}

export interface AuctionResponse {
  auction: AuctionView;
}

/* ------------------------------------------------------------ spotlight --- */

/** F-09 Local Artist of the Week. Null when no shop in the city qualifies. */
export interface SpotlightResponse {
  spotlight: {
    /** The Monday the week starts, YYYY-MM-DD. */
    weekOf: string;
    studio: Studio & { id: string };
    pieces: Piece[];
  } | null;
}

/* ----------------------------------------------------------- newsletter --- */

export interface EditionView {
  id: string;
  city: string;
  cityName: string;
  weekOf: string;
  status: "draft" | "scheduled" | "sending" | "sent" | "cancelled" | "skipped";
  intro: string;
  skipReason: string | null;
  sendAt: string | null;
  approvedAt: string | null;
  spotlight: { handle: string; name: string } | null;
  listings: {
    id: string;
    title: string;
    priceInr: number;
    stream: string;
    status: string;
    photoId: string | null;
    shopName: string;
    handle: string;
    neighbourhood: string;
  }[];
}

export interface EditionResponse {
  edition: EditionView;
}

export interface EditionsResponse {
  editions: { id: string; city: string; weekOf: string; status: string; pieces: number; sendAt: string | null }[];
}

/** F-14, per edition. Counts only. */
export interface EditionReport {
  deliveries: number;
  clicks: number;
  unsubscribes: number;
  complaints: number;
  chats: number;
}

export interface ReportResponse {
  report: EditionReport;
}

export interface NewsletterPreferences {
  emailHint: string;
  pincode: string;
  interests: string[];
  status: string;
}

/* ------------------------------------------------------ M4 communities --- */

export interface PostListing {
  id: string;
  title: string;
  priceInr: number;
  status: string;
  photoId: string | null;
  /** Where Buy Now goes, while the piece is live. */
  buyNow: string | null;
}

export interface CommunityComment {
  id: string;
  authorName: string;
  body: string;
  status: "live" | "held";
  createdAt: string;
  mine: boolean;
  artist: boolean;
}

export interface CommunityPost {
  id: string;
  body: string;
  authorName: string;
  /** Started by the artist; otherwise by a member (F-23). */
  byArtist: boolean;
  mine: boolean;
  status: "live" | "held";
  locked: boolean;
  pinned: boolean;
  createdAt: string;
  editedAt: string | null;
  photoIds: string[];
  listings: PostListing[];
  reactionCount: number;
  reacted: boolean;
  comments: CommunityComment[];
}

/** What anyone can see: no posts beyond the pinned one, no member names. */
export interface CommunityView {
  id: string;
  handle: string;
  shopName: string;
  name: string;
  description: string;
  rules: string;
  coverId: string | null;
  status: "active" | "paused" | "closing";
  closesAt: string | null;
  /** The artist is suspended: readable, nothing new. */
  readOnly: boolean;
  /** Members may start posts (F-23). */
  memberPosts: boolean;
  memberCount: number;
  pinned: { id: string; body: string; createdAt: string; photoIds: string[]; listings: PostListing[] } | null;
  viewer: { member: boolean; artist: boolean; alerts: boolean; muted: boolean; banned: boolean } | null;
}

export interface CommunityResponse {
  community: CommunityView;
}

export interface CommunitySummary {
  handle: string;
  name: string;
  description: string;
  coverId: string | null;
  memberCount: number;
}

export interface CommunityMember {
  id: string;
  name: string;
  joinedAt: string;
  muted: boolean;
  banned: boolean;
}

export interface NotificationsResponse {
  notifications: { id: string; kind: "post" | "reply" | "closing" | "quiet"; text: string; link: string; read: boolean; createdAt: string }[];
  unread: number;
}

export interface ReportsResponse {
  reports: {
    id: string;
    kind: "post" | "comment" | "member" | "community";
    /** general: 7 days · urgent: 36 h · intimate images: 2 h · court or government order: 3 h. */
    category: "general" | "urgent" | "intimate" | "legal";
    targetId: string;
    reason: string;
    status: "open" | "acknowledged";
    createdAt: string;
    acknowledgeBy: string;
    resolveBy: string;
    communityHandle: string | null;
    excerpt: string | null;
    /** Whose account a suspension would hit: the author, the member, or the artist. */
    targetUserId: string | null;
  }[];
}

/* ---------------------------------------------- M5 artist newsletters --- */

export interface IssueListing {
  id: string;
  title: string;
  priceInr: number;
  status: string;
  photoId: string | null;
}

export interface IssueView {
  id: string;
  subject: string;
  body: string;
  status: "draft" | "review" | "scheduled" | "sending" | "sent";
  sendAt: string | null;
  sentAt: string | null;
  hidden: boolean;
  /** Craftgali's note when a first issue was sent back. */
  reviewNote: string | null;
  /** Seems to contain a phone number or address: can't be sent until edited. */
  held: boolean;
  photoIds: string[];
  listings: IssueListing[];
  preview: { subject: string; text: string; html: string };
}

export interface IssueResponse {
  issue: IssueView;
}

export interface IssuesResponse {
  issues: { id: string; subject: string; status: IssueView["status"]; sendAt: string | null; sentAt: string | null; hidden: boolean; createdAt: string }[];
  /** Sending paused for a complaint review. */
  paused: boolean;
}

export interface IssueReport {
  deliveries: number;
  clicks: number;
  unsubscribes: number;
  complaints: number;
  chats: number;
}

export interface SubscriberStats {
  count: number;
  growth: { week: string; joined: number; left: number }[];
}

export interface PublicIssueResponse {
  issue: { id: string; subject: string; body: string; sentAt: string; photoIds: string[]; listings: IssueListing[]; shopName: string; handle: string };
}

/** F-15: a past Craftgali edition, as anyone may see it. */
export interface ArchivedEditionView {
  id: string;
  city: string;
  cityName: string;
  weekOf: string;
  subject: string;
  intro: string;
  spotlight: { handle: string; name: string } | null;
  listings: { id: string; title: string; priceInr: number; status: string; photoId: string | null; shopName: string; handle: string; neighbourhood: string }[];
}

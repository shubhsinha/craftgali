import type { Piece } from "@craftgali/shared/types";

/**
 * Where pictures come from.
 *
 * Uploaded photographs live behind the API. When the browser can reach the
 * API directly (NEXT_PUBLIC_API_URL is set) the <img> points straight at it
 * and this server never touches image bytes — the whole point of hosting the
 * two apart. When it cannot, the same paths exist on this server as thin
 * proxies, so nothing on a page changes either way.
 *
 * This file is imported by client components, so it may only read the
 * NEXT_PUBLIC_ variable, which Next inlines at build time.
 */
const PUBLIC_API = (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/$/, "");

function pictureBase() {
  return PUBLIC_API ? `${PUBLIC_API}/v1` : "/api";
}

/** Placeholder photography for the seeded comp pieces. */
export function placeholder(seed: number, w: number, h: number) {
  return `https://picsum.photos/seed/cg${seed}/${w}/${h}`;
}

/** An uploaded listing photo. */
export function photoUrl(id: string) {
  return `${pictureBase()}/photos/${id}`;
}

/** A photo in an artist's newsletter issue. */
export function issuePhotoUrl(id: string) {
  return `${pictureBase()}/issue-photos/${id}`;
}

/** A community cover or post photo. */
export function communityPhotoUrl(id: string) {
  return `${pictureBase()}/community-photos/${id}`;
}

/** A shop's uploaded cover or avatar. */
export function mediaUrl(id: string) {
  return `${pictureBase()}/media/${id}`;
}

/**
 * The picture to show for a piece, wherever it came from. A real listing has
 * uploads; a comp piece has a seed. `index` reaches into the strip for the
 * gallery's thumbnails and falls back to the first shot rather than nothing.
 */
export function pieceImage(piece: Piece, w: number, h: number, index = 0) {
  const photos = piece.photoIds ?? [];
  if (photos.length) return photoUrl(photos[Math.min(index, photos.length - 1)]);
  return placeholder(piece.seed, w, h);
}

/** How many pictures a piece actually has, for the thumbnail strip. */
export function pieceImageCount(piece: Piece) {
  return piece.photoIds?.length || 1 + (piece.detail?.gallery?.length ?? 0);
}

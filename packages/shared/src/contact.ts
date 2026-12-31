/**
 * Does this text seem to share a phone number or a street address?
 *
 * Communities hold such posts and comments until they are edited (PRD F-18):
 * deals belong in Craftgali chat, where Safe Exchange guidance applies. It is
 * a heuristic for Indian formats, tuned to miss prices, sizes and years.
 */
const PHONE = /(?:\+?91[\s-]*|\b0|\b)[6-9]\d{4}[\s-]?\d{5}\b/;
const PLACE_WORD = /\b(?:flat|house|h\.?\s?no|plot|apt|apartment|bldg|building|floor|wing|society|sector)\b\.?\s*(?:no\.?\s*)?[a-z]?\d/i;
const STREET = /\b\d+[a-z]?,?\s+(?:[a-z.]+\s+){0,3}(?:road|rd|street|marg|lane|chowk|nagar)\b/i;

export function looksLikeContact(text: string): boolean {
  return PHONE.test(text) || PLACE_WORD.test(text) || STREET.test(text);
}

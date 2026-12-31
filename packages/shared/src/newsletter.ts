/**
 * Craftgali's weekly newsletter (PRD F-10 to F-14). Shared so the signup form
 * shows exactly the words the API records as the consent given.
 */
export const NEWSLETTER_CONSENT_TEXT =
  "Yes, send me Craftgali's weekly email of new handmade pieces near my pincode. I can unsubscribe in one click.";
export const NEWSLETTER_ADULT_TEXT = "I am 18 or older.";

export type NewsletterInterest = "art" | "decor";
export const NEWSLETTER_INTERESTS: { id: NewsletterInterest; label: string }[] = [
  { id: "art", label: "Art & Paintings" },
  { id: "decor", label: "Handmade Decor" },
];

/** F-24: the exact words beside an artist's subscribe box (recorded with consent). */
export function artistConsentText(shopName: string) {
  return `Yes, send me ${shopName}'s newsletter, delivered by Craftgali. I can unsubscribe in one click.`;
}

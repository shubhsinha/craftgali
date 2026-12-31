"use client";

import { useActionState } from "react";
import type { FormState } from "@craftgali/shared/contracts";
import { artistConsentText, NEWSLETTER_ADULT_TEXT } from "@craftgali/shared/newsletter";
import { Feedback } from "@/components/newsletter/Feedback";
import { artistSubscribeAction } from "@/lib/actions/issues";

const EMPTY: FormState = null;

/**
 * F-24: subscribe to one artist, no account needed. The boxes start unticked;
 * the API records these exact words and where they were shown, and sends a
 * confirmation link before anything else.
 */
export function ArtistSubscribe({ handle, shopName, source }: { handle: string; shopName: string; source: string }) {
  const [state, action] = useActionState(artistSubscribeAction, EMPTY);
  if (state?.done) return <Feedback state={state} />;
  return (
    <form action={action} className="cg-newsletter cg-artist-sub">
      <input type="hidden" name="handle" value={handle} />
      <input type="hidden" name="source" value={source} />
      <label className="cg-field">
        <span className="cg-field__label">Get {shopName}&rsquo;s newsletter</span>
        <input name="email" type="email" required autoComplete="email" placeholder="you@example.com" aria-invalid={state?.field === "email" || undefined} />
      </label>
      <label className="cg-newsletter__tick"><input type="checkbox" name="consent" value="yes" required /> {artistConsentText(shopName)}</label>
      <label className="cg-newsletter__tick"><input type="checkbox" name="adult" value="yes" required /> {NEWSLETTER_ADULT_TEXT}</label>
      <p className="cg-field__hint">This is only this artist&rsquo;s newsletter: it doesn&rsquo;t add you to any other list.</p>
      <button type="submit" className="cg-btn cg-btn--outline">Subscribe</button>
      <Feedback state={state} />
    </form>
  );
}

"use client";

import { useActionState } from "react";
import type { FormState } from "@craftgali/shared/contracts";
import { NEWSLETTER_ADULT_TEXT, NEWSLETTER_CONSENT_TEXT, NEWSLETTER_INTERESTS } from "@craftgali/shared/newsletter";
import { SubmitButton } from "@/components/auth/SubmitButton";
import { subscribeAction } from "@/lib/actions/newsletter";
import { Feedback } from "./Feedback";

const EMPTY: FormState = null;

/**
 * F-10: the weekly email, no account needed. The consent and age boxes start
 * unticked, always; the API refuses a signup without both, records the exact
 * consent wording and where it was given, and sends nothing but a
 * confirmation link until the address is confirmed.
 */
export function NewsletterSignup({ source, email = "" }: { source: string; email?: string }) {
  const [state, action] = useActionState(subscribeAction, EMPTY);
  if (state?.done) return <Feedback state={state} />;
  return (
    <form action={action} className="cg-newsletter">
      <input type="hidden" name="source" value={source} />
      <label className="cg-field">
        <span className="cg-field__label">Email</span>
        <input name="email" type="email" required defaultValue={email} autoComplete="email" aria-invalid={state?.field === "email" || undefined} />
      </label>
      <label className="cg-field">
        <span className="cg-field__label">Pincode</span>
        <input name="pincode" inputMode="numeric" pattern="[1-9][0-9]{5}" maxLength={6} required aria-invalid={state?.field === "pincode" || undefined} />
      </label>
      <fieldset className="cg-newsletter__interests" aria-invalid={state?.field === "interests" || undefined}>
        <legend className="cg-field__label">I&rsquo;d like</legend>
        {NEWSLETTER_INTERESTS.map((i) => (
          <label key={i.id}>
            <input type="checkbox" name="interests" value={i.id} defaultChecked /> {i.label}
          </label>
        ))}
      </fieldset>
      <label className="cg-newsletter__tick">
        <input type="checkbox" name="consent" value="yes" required aria-invalid={state?.field === "consent" || undefined} /> {NEWSLETTER_CONSENT_TEXT}
      </label>
      <label className="cg-newsletter__tick">
        <input type="checkbox" name="adult" value="yes" required aria-invalid={state?.field === "adult" || undefined} /> {NEWSLETTER_ADULT_TEXT}
      </label>
      <SubmitButton busy="Sending…">Get the weekly email</SubmitButton>
      <Feedback state={state} />
    </form>
  );
}

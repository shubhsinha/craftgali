"use client";

import { useActionState } from "react";
import type { FormState, NewsletterPreferences } from "@craftgali/shared/contracts";
import { NEWSLETTER_INTERESTS } from "@craftgali/shared/newsletter";
import { SubmitButton } from "@/components/auth/SubmitButton";
import { preferencesAction, stopAllAction, unsubscribeAction } from "@/lib/actions/newsletter";
import { Feedback } from "./Feedback";
import { TokenButton } from "./TokenButton";

const EMPTY: FormState = null;

/** F-13: change area or interests, or leave, from the link in any edition. */
export function PreferencesForm({ token, prefs }: { token: string; prefs: NewsletterPreferences }) {
  const [state, action] = useActionState(preferencesAction, EMPTY);
  return (
    <div className="cg-newsletter">
      <p>Settings for {prefs.emailHint}{prefs.status === "unsubscribed" ? " (unsubscribed)" : ""}.</p>
      <form action={action} className="cg-newsletter">
        <input type="hidden" name="token" value={token} />
        <label className="cg-field">
          <span className="cg-field__label">Pincode</span>
          <input name="pincode" defaultValue={prefs.pincode} inputMode="numeric" pattern="[1-9][0-9]{5}" maxLength={6} required />
        </label>
        <fieldset className="cg-newsletter__interests">
          <legend className="cg-field__label">I&rsquo;d like</legend>
          {NEWSLETTER_INTERESTS.map((i) => (
            <label key={i.id}>
              <input type="checkbox" name="interests" value={i.id} defaultChecked={prefs.interests.includes(i.id)} /> {i.label}
            </label>
          ))}
        </fieldset>
        <SubmitButton busy="Saving…">Save</SubmitButton>
        <Feedback state={state} />
      </form>
      {prefs.status !== "unsubscribed" ? <TokenButton action={unsubscribeAction} token={token} label="Unsubscribe" tone="outline" /> : null}
      <TokenButton action={stopAllAction} token={token} label="Stop all Craftgali email" tone="outline" />
    </div>
  );
}

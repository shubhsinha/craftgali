"use client";

import { useActionState } from "react";
import type { FormState } from "@craftgali/shared/contracts";
import { SubmitButton } from "@/components/auth/SubmitButton";
import { Feedback } from "@/components/newsletter/Feedback";
import { newIssueAction } from "@/lib/actions/issues";

const EMPTY: FormState = null;

/** F-25: start an issue. Photos go in here; text and pieces can change later. */
export function NewIssueForm({ listings }: { listings: { id: string; title: string }[] }) {
  const [state, action] = useActionState(newIssueAction, EMPTY);
  return (
    <form action={action} className="cg-newsletter">
      <label className="cg-field"><span className="cg-field__label">Subject</span><input name="subject" maxLength={150} required /></label>
      <label className="cg-field"><span className="cg-field__label">Text</span><textarea name="body" rows={6} maxLength={10000} required /></label>
      <label className="cg-field"><span className="cg-field__label">Photos (up to 10)</span><input type="file" name="photos" multiple accept="image/jpeg,image/png,image/webp,image/avif" /></label>
      {listings.length ? (
        <fieldset className="cg-newsletter__interests">
          <legend className="cg-field__label">Link pieces</legend>
          {listings.map((l) => <label key={l.id}><input type="checkbox" name="listingIds" value={l.id} /> {l.title}</label>)}
        </fieldset>
      ) : null}
      <SubmitButton busy="Saving…">Save draft</SubmitButton>
      <Feedback state={state} />
    </form>
  );
}

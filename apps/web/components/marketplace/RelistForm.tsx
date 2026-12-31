"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/components/auth/SubmitButton";
import { relistAction, setResaleStatusAction } from "@/lib/actions/resales";
import { CITIES } from "@craftgali/shared/cities";
import type { FormState } from "@craftgali/shared/contracts";

const EMPTY: FormState = null;

/** Sell on a piece you bought: a price and where you hand over. */
export function RelistForm({ listingId }: { listingId: string }) {
  const [state, action] = useActionState(relistAction, EMPTY);
  return (
    <form action={action} className="cg-relist">
      <input type="hidden" name="listingId" value={listingId} />
      <label className="cg-field">
        <span className="cg-field__label">Price (₹)</span>
        <input name="price" inputMode="numeric" required aria-invalid={state?.field === "price" || undefined} />
      </label>
      <label className="cg-field">
        <span className="cg-field__label">City</span>
        <select name="city" defaultValue="" required aria-invalid={state?.field === "city" || undefined}>
          <option value="" disabled>Choose your city…</option>
          {[...CITIES].sort((a, b) => a.name.localeCompare(b.name)).map((c) => (
            <option key={c.slug} value={c.slug}>{c.name} · {c.state}</option>
          ))}
        </select>
      </label>
      <label className="cg-field">
        <span className="cg-field__label">Neighbourhood</span>
        <input name="neighbourhood" required maxLength={60} aria-invalid={state?.field === "neighbourhood" || undefined} />
      </label>
      <label className="cg-field">
        <span className="cg-field__label">Pincode <span className="cg-field__hint">optional · private</span></span>
        <input name="pincode" inputMode="numeric" pattern="[1-9][0-9]{5}" maxLength={6} aria-invalid={state?.field === "pincode" || undefined} />
      </label>
      <label className="cg-field">
        <span className="cg-field__label">Note <span className="cg-field__hint">optional</span></span>
        <textarea name="note" maxLength={500} rows={2} />
      </label>
      <SubmitButton busy="Listing…">List in Pre-Loved</SubmitButton>
      {state?.error ? <p className="cg-form__error" role="alert">{state.error}</p> : null}
      {state?.done ? <p className="cg-form__done" role="status">{state.done}</p> : null}
    </form>
  );
}

/** Take a live resale down, or mark it sold. */
export function ResaleStatusForm({ id }: { id: string }) {
  const [state, action] = useActionState(setResaleStatusAction, EMPTY);
  return (
    <form action={action} className="cg-relist__status">
      <input type="hidden" name="id" value={id} />
      <button type="submit" name="status" value="sold" className="cg-btn cg-btn--outline">Mark sold</button>
      <button type="submit" name="status" value="withdrawn" className="cg-btn cg-btn--ghost">Take down</button>
      {state?.error ? <p className="cg-form__error" role="alert">{state.error}</p> : null}
    </form>
  );
}

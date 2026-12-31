"use client";

import { useActionState } from "react";
import type { FormState } from "@craftgali/shared/contracts";
import { Feedback } from "./Feedback";

const EMPTY: FormState = null;

/** One button, one action, by the secret in an email link. */
export function TokenButton({
  action,
  token,
  edition,
  label,
  tone = "solid",
}: {
  action: (prev: FormState, form: FormData) => Promise<FormState>;
  token: string;
  edition?: string;
  label: string;
  tone?: "solid" | "outline";
}) {
  const [state, run] = useActionState(action, EMPTY);
  return (
    <form action={run} className="cg-newsletter__one">
      <input type="hidden" name="token" value={token} />
      {edition ? <input type="hidden" name="edition" value={edition} /> : null}
      {state?.done ? null : <button type="submit" className={`cg-btn cg-btn--${tone}`}>{label}</button>}
      <Feedback state={state} />
    </form>
  );
}

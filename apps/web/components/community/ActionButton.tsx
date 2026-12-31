"use client";

import { useActionState } from "react";
import type { FormState } from "@craftgali/shared/contracts";
import { Feedback } from "@/components/newsletter/Feedback";

const EMPTY: FormState = null;

/** One button that runs one server action with a few hidden fields. */
export function ActionButton({
  action,
  fields,
  label,
  tone = "link",
}: {
  action: (prev: FormState, form: FormData) => Promise<FormState>;
  fields: Record<string, string>;
  label: string;
  tone?: "link" | "outline" | "solid";
}) {
  const [state, run] = useActionState(action, EMPTY);
  return (
    <form action={run} className="cg-act">
      {Object.entries(fields).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <button type="submit" className={tone === "link" ? "cg-act__link" : `cg-btn cg-btn--${tone} cg-btn--sm`}>{label}</button>
      {state?.error ? <Feedback state={state} /> : null}
    </form>
  );
}

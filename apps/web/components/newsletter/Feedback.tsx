import type { FormState } from "@craftgali/shared/contracts";

/** The sentence under a form: the API's error, or what was done. */
export function Feedback({ state }: { state: FormState }) {
  if (state?.error) return <p className="cg-form__error" role="alert">{state.error}</p>;
  if (state?.done) return <p className="cg-form__done" role="status">{state.done}</p>;
  return null;
}

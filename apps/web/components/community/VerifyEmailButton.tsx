"use client";

import { useActionState } from "react";
import type { FormState } from "@craftgali/shared/contracts";
import { Feedback } from "@/components/newsletter/Feedback";
import { verifyEmailAction } from "@/lib/actions/community";

const EMPTY: FormState = null;

/** Sends the confirmation link. Needed before opening a community (F-16). */
export function VerifyEmailButton() {
  const [state, action] = useActionState(verifyEmailAction, EMPTY);
  return (
    <form action={action} className="cg-act">
      {state?.done ? null : <button type="submit" className="cg-act__link">Confirm this email</button>}
      <Feedback state={state} />
    </form>
  );
}

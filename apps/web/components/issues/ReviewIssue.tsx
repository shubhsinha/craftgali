"use client";

import { useActionState } from "react";
import type { FormState } from "@craftgali/shared/contracts";
import { Feedback } from "@/components/newsletter/Feedback";
import { reviewIssueAction } from "@/lib/actions/issues";

const EMPTY: FormState = null;

/** F-26: staff check an artist's first issue: approve, or send back with a note. */
export function ReviewIssue({ id }: { id: string }) {
  const [state, action] = useActionState(reviewIssueAction, EMPTY);
  return (
    <form action={action} className="cg-edition__actions">
      <input type="hidden" name="id" value={id} />
      <button name="tool" value="approve" className="cg-btn cg-btn--solid">Approve</button>
      <input name="reason" placeholder="What should the artist change?" aria-label="Note to the artist" maxLength={1000} />
      <button name="tool" value="reject" className="cg-btn cg-btn--outline">Send back</button>
      <Feedback state={state} />
    </form>
  );
}

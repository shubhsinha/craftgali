"use client";

import { useActionState } from "react";
import { CITIES } from "@craftgali/shared/cities";
import type { FormState } from "@craftgali/shared/contracts";
import { draftEditionAction } from "@/lib/actions/newsletter";
import { Feedback } from "./Feedback";

const EMPTY: FormState = null;

/** Draft this week's edition for a city now, without waiting for the weekly job. */
export function DraftEditionForm() {
  const [state, action] = useActionState(draftEditionAction, EMPTY);
  return (
    <form action={action} className="cg-edition__actions">
      <select name="city" defaultValue="pune" aria-label="City">
        {[...CITIES].sort((a, b) => a.name.localeCompare(b.name)).map((c) => (
          <option key={c.slug} value={c.slug}>{c.name}</option>
        ))}
      </select>
      <button type="submit" className="cg-btn cg-btn--outline">Draft this week&rsquo;s edition</button>
      <Feedback state={state} />
    </form>
  );
}

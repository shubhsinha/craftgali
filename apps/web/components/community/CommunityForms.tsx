"use client";

import { useActionState, useState } from "react";
import type { FormState } from "@craftgali/shared/contracts";
import { SubmitButton } from "@/components/auth/SubmitButton";
import { Feedback } from "@/components/newsletter/Feedback";
import { commentAction, joinAction, postAction, reportAction } from "@/lib/actions/community";

const EMPTY: FormState = null;

/** F-17: one tap to join, with the 18+ box never pre-ticked. */
/* A visitor sees the same form; the action sends them to sign in first. */
export function JoinForm({ handle }: { handle: string }) {
  const [state, action] = useActionState(joinAction, EMPTY);
  return (
    <form action={action} className="cg-join">
      <input type="hidden" name="handle" value={handle} />
      <label className="cg-newsletter__tick"><input type="checkbox" name="adult" value="yes" required /> I am 18 or older.</label>
      <label className="cg-newsletter__tick"><input type="checkbox" name="alerts" value="yes" /> Tell me about new posts and replies.</label>
      <SubmitButton busy="Joining…">Join</SubmitButton>
      <Feedback state={state} />
    </form>
  );
}

/** F-18: only the artist sees this. Text, up to 10 photos, and their own pieces. */
export function Composer({ handle, listings }: { handle: string; listings: { id: string; title: string }[] }) {
  const [state, action] = useActionState(postAction, EMPTY);
  return (
    <form action={action} className="cg-composer">
      <input type="hidden" name="handle" value={handle} />
      <label className="cg-field">
        <span className="cg-field__label">New post</span>
        <textarea name="body" rows={3} maxLength={5000} required placeholder="What's on the wheel this week?" />
      </label>
      <label className="cg-field">
        <span className="cg-field__label">Photos (up to 10)</span>
        <input type="file" name="photos" accept="image/jpeg,image/png,image/webp,image/avif" multiple />
      </label>
      {listings.length ? (
        <fieldset className="cg-newsletter__interests">
          <legend className="cg-field__label">Link pieces (they keep their Buy Now button)</legend>
          {listings.map((l) => (
            <label key={l.id}><input type="checkbox" name="listingIds" value={l.id} /> {l.title}</label>
          ))}
        </fieldset>
      ) : null}
      <SubmitButton busy="Posting…">Post</SubmitButton>
      <Feedback state={state} />
    </form>
  );
}

export function CommentForm({ handle, post }: { handle: string; post: string }) {
  const [state, action] = useActionState(commentAction, EMPTY);
  return (
    <form action={action} className="cg-comment-form">
      <input type="hidden" name="handle" value={handle} />
      <input type="hidden" name="post" value={post} />
      <input name="comment" maxLength={2000} required placeholder="Add a comment" aria-label="Comment" />
      <button type="submit" className="cg-btn cg-btn--outline cg-btn--sm">Send</button>
      <Feedback state={state} />
    </form>
  );
}

/** F-20: report a post, comment, member or the community. */
export function ReportLink({ kind, id, back }: { kind: string; id: string; back: string }) {
  const [open, setOpen] = useState(false);
  const [state, action] = useActionState(reportAction, EMPTY);
  if (state?.done) return <span className="cg-act__note">{state.done}</span>;
  if (!open) return <button type="button" className="cg-act__link" onClick={() => setOpen(true)}>Report</button>;
  return (
    <form action={action} className="cg-report">
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="back" value={back} />
      <select name="category" defaultValue="general" aria-label="Kind of problem">
        <option value="general">Something breaks the rules</option>
        <option value="urgent">Urgent: it needs to come down now</option>
        <option value="intimate">An intimate image of me</option>
        <option value="legal">A court or government order</option>
      </select>
      <input name="reason" required maxLength={1000} placeholder="What's wrong?" aria-label="Reason" />
      <button type="submit" className="cg-btn cg-btn--outline cg-btn--sm">Send report</button>
      <Feedback state={state} />
    </form>
  );
}

"use client";

import { useActionState } from "react";
import type { CommunityMember, CommunityView, FormState } from "@craftgali/shared/contracts";
import { SubmitButton } from "@/components/auth/SubmitButton";
import { Feedback } from "@/components/newsletter/Feedback";
import {
  closeCommunityAction,
  communitySettingsAction,
  createCommunityAction,
  memberAction,
} from "@/lib/actions/community";
import { ActionButton } from "./ActionButton";

const EMPTY: FormState = null;

/** F-16: open a community. The API checks the email and the live piece. */
export function CreateCommunityForm() {
  const [state, action] = useActionState(createCommunityAction, EMPTY);
  return (
    <form action={action} className="cg-newsletter">
      <label className="cg-field"><span className="cg-field__label">Name</span><input name="name" maxLength={80} required /></label>
      <label className="cg-field"><span className="cg-field__label">Description</span><textarea name="description" rows={3} maxLength={1000} required /></label>
      <label className="cg-field"><span className="cg-field__label">House rules</span><textarea name="rules" rows={4} maxLength={2000} required defaultValue={"Be kind.\nNo selling or phone numbers in comments: use Buy Now.\nNo hate, no spam."} /></label>
      <label className="cg-field"><span className="cg-field__label">Cover photo</span><input type="file" name="cover" accept="image/jpeg,image/png,image/webp,image/avif" /></label>
      <SubmitButton busy="Opening…">Open the community</SubmitButton>
      <Feedback state={state} />
    </form>
  );
}

/** F-16 and F-19: settings, pause, close, and the member list (artist only). */
export function CommunitySettings({ community: c, members }: { community: CommunityView; members: CommunityMember[] }) {
  const [state, action] = useActionState(communitySettingsAction, EMPTY);
  const [closeState, close] = useActionState(closeCommunityAction, EMPTY);
  return (
    <div className="cg-edition">
      <form action={action} className="cg-newsletter">
        <label className="cg-field"><span className="cg-field__label">Name</span><input name="name" defaultValue={c.name} maxLength={80} required /></label>
        <label className="cg-field"><span className="cg-field__label">Description</span><textarea name="description" defaultValue={c.description} rows={3} maxLength={1000} required /></label>
        <label className="cg-field"><span className="cg-field__label">House rules</span><textarea name="rules" defaultValue={c.rules} rows={4} maxLength={2000} required /></label>
        <label className="cg-newsletter__tick"><input type="checkbox" name="memberPosts" value="yes" defaultChecked={c.memberPosts} /> Let members start posts (you can still delete any post)</label>
        <SubmitButton busy="Saving…">Save</SubmitButton>
        <Feedback state={state} />
      </form>

      <div className="cg-edition__actions">
        {c.status === "active" ? (
          <form action={action}>
            <input type="hidden" name="name" value={c.name} /><input type="hidden" name="description" value={c.description} /><input type="hidden" name="rules" value={c.rules} />
            <input type="hidden" name="status" value="paused" />
            <button type="submit" className="cg-btn cg-btn--outline">Pause new posts and comments</button>
          </form>
        ) : (
          <form action={action}>
            <input type="hidden" name="name" value={c.name} /><input type="hidden" name="description" value={c.description} /><input type="hidden" name="rules" value={c.rules} />
            <input type="hidden" name="status" value="active" />
            <button type="submit" className="cg-btn cg-btn--outline">{c.status === "closing" ? "Keep it open" : "Resume"}</button>
          </form>
        )}
        {c.status !== "closing" ? (
          <form action={close}>
            <button type="submit" className="cg-btn cg-btn--outline">Close the community</button>
            <p className="cg-field__hint">Members get 14 days&rsquo; notice. Your storefront and pieces aren&rsquo;t affected.</p>
            <Feedback state={closeState} />
          </form>
        ) : null}
      </div>

      <section>
        <h2 className="cg-section__title">Members ({members.filter((m) => !m.banned).length})</h2>
        <ul className="cg-inbox__list">
          {members.map((m) => (
            <li key={m.id} className="cg-member">
              <span>{m.name}{m.muted ? " · muted" : ""}{m.banned ? " · banned" : ""}</span>
              <ActionButton action={memberAction} fields={{ member: m.id, flag: "muted", value: String(!m.muted) }} label={m.muted ? "Unmute" : "Mute"} />
              <ActionButton action={memberAction} fields={{ member: m.id, flag: "banned", value: String(!m.banned) }} label={m.banned ? "Unban" : "Ban"} />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

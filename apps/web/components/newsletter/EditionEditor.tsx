"use client";

import { useActionState } from "react";
import type { EditionReport, EditionView, FormState } from "@craftgali/shared/contracts";
import { rupees } from "@/components/marketplace/PieceCard";
import {
  cancelEditionAction,
  editEditionAction,
  scheduleEditionAction,
  testEditionAction,
} from "@/lib/actions/newsletter";
import { Feedback } from "./Feedback";

const EMPTY: FormState = null;

/**
 * F-12: review the draft, swap pieces and the spotlight, write the intro, send
 * a test, then approve with a send time — or cancel. Nothing sends until an
 * editor approves, and any edit after approval sends it back to draft.
 */
export function EditionEditor({ edition, report }: { edition: EditionView; report: EditionReport | null }) {
  const [editState, edit] = useActionState(editEditionAction, EMPTY);
  const [testState, test] = useActionState(testEditionAction, EMPTY);
  const [scheduleState, schedule] = useActionState(scheduleEditionAction, EMPTY);
  const [cancelState, cancel] = useActionState(cancelEditionAction, EMPTY);
  const editable = edition.status === "draft" || edition.status === "scheduled";

  return (
    <div className="cg-edition">
      <p className="cg-edition__status">
        {edition.cityName} · week of {edition.weekOf} · <strong>{edition.status}</strong>
        {edition.sendAt ? ` · sends ${new Date(edition.sendAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}` : ""}
      </p>
      {edition.skipReason ? <p className="cg-notice">{edition.skipReason}</p> : null}

      {report ? (
        <dl className="cg-edition__report">
          {([
            ["Deliveries", report.deliveries],
            ["Clicks", report.clicks],
            ["Unsubscribes", report.unsubscribes],
            ["Spam complaints", report.complaints],
            ["Buy Now chats", report.chats],
          ] as const).map(([label, n]) => (
            <div key={label}><dt>{label}</dt><dd>{n}</dd></div>
          ))}
        </dl>
      ) : null}

      <form action={edit} className="cg-edition__form">
        <input type="hidden" name="id" value={edition.id} />
        <label className="cg-field">
          <span className="cg-field__label">Intro</span>
          <textarea name="intro" defaultValue={edition.intro} rows={3} maxLength={2000} disabled={!editable} />
        </label>
        <label className="cg-field">
          <span className="cg-field__label">Spotlight (shop handle)</span>
          <input name="spotlight" defaultValue={edition.spotlight?.handle ?? ""} placeholder="nila-studio" disabled={!editable} />
          <span className="cg-field__hint">Now: {edition.spotlight?.name ?? "none"}. A shop can be the spotlight once every 12 weeks.</span>
        </label>

        <ol className="cg-edition__pieces">
          {edition.listings.map((l) => (
            <li key={l.id}>
              <span>{l.title} · {rupees(l.priceInr)} · {l.neighbourhood} · {l.shopName}{l.status !== "live" ? ` · ${l.status}` : ""}</span>
              {editable ? (
                <label className="cg-edition__remove">
                  <input type="checkbox" name="remove" value={l.id} /> Remove
                </label>
              ) : null}
            </li>
          ))}
        </ol>
        <label className="cg-field">
          <span className="cg-field__label">Add pieces (listing ids)</span>
          <input name="add" disabled={!editable} />
        </label>
        {editable ? <button type="submit" className="cg-btn cg-btn--outline">Save changes</button> : null}
        <Feedback state={editState} />
      </form>

      {editable ? (
        <div className="cg-edition__actions">
          <form action={test}>
            <input type="hidden" name="id" value={edition.id} />
            <button type="submit" className="cg-btn cg-btn--outline">Send me a test</button>
            <Feedback state={testState} />
          </form>
          {edition.status === "draft" ? (
            <form action={schedule}>
              <input type="hidden" name="id" value={edition.id} />
              <label className="cg-field">
                <span className="cg-field__label">Send at (India time)</span>
                <input type="datetime-local" name="sendAt" required />
              </label>
              <button type="submit" className="cg-btn cg-btn--solid">Approve and schedule</button>
              <Feedback state={scheduleState} />
            </form>
          ) : (
            <form action={cancel}>
              <input type="hidden" name="id" value={edition.id} />
              <button type="submit" className="cg-btn cg-btn--outline">Cancel sending</button>
              <Feedback state={cancelState} />
            </form>
          )}
        </div>
      ) : null}
    </div>
  );
}

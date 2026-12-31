"use client";

import { useActionState } from "react";
import type { FormState, IssueReport, IssueView } from "@craftgali/shared/contracts";
import { Feedback } from "@/components/newsletter/Feedback";
import { issueToolAction, saveIssueAction } from "@/lib/actions/issues";

const EMPTY: FormState = null;

/**
 * F-25 to F-27: one issue, from draft to results. Every issue uses the one
 * Craftgali template; the preview is that template, as a reader gets it.
 */
export function IssueEditor({
  issue,
  listings,
  report,
}: {
  issue: IssueView;
  listings: { id: string; title: string }[];
  report: IssueReport | null;
}) {
  const [saveState, save] = useActionState(saveIssueAction, EMPTY);
  const [toolState, tool] = useActionState(issueToolAction, EMPTY);
  const draft = issue.status === "draft";
  const linked = new Set(issue.listings.map((l) => l.id));
  const choices = [...issue.listings.filter((l) => !listings.some((x) => x.id === l.id)).map((l) => ({ id: l.id, title: l.title })), ...listings];

  return (
    <div className="cg-edition">
      <p className="cg-edition__status">
        <strong>{issue.status}</strong>
        {issue.sendAt && issue.status !== "sent" ? ` · ${new Date(issue.sendAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}` : ""}
        {issue.sentAt ? ` · sent ${new Date(issue.sentAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}` : ""}
      </p>
      {issue.reviewNote ? <p className="cg-notice">Craftgali: {issue.reviewNote}</p> : null}
      {issue.held && draft ? <p className="cg-notice">This seems to include a phone number or address. Edit it out before sending: readers reach you through Craftgali chat.</p> : null}
      {issue.status === "review" ? <p className="cg-notice">Your first issue is with Craftgali for a quick check. It goes out once approved.</p> : null}

      {report ? (
        <dl className="cg-edition__report">
          {([
            ["Deliveries", report.deliveries],
            ["Clicks", report.clicks],
            ["Unsubscribes", report.unsubscribes],
            ["Spam complaints", report.complaints],
            ["Buy Now chats", report.chats],
          ] as const).map(([label, n]) => <div key={label}><dt>{label}</dt><dd>{n}</dd></div>)}
        </dl>
      ) : null}

      {draft ? (
        <form action={save} className="cg-edition__form">
          <input type="hidden" name="id" value={issue.id} />
          <label className="cg-field"><span className="cg-field__label">Subject</span><input name="subject" defaultValue={issue.subject} maxLength={150} required /></label>
          <label className="cg-field"><span className="cg-field__label">Text</span><textarea name="body" defaultValue={issue.body} rows={8} maxLength={10000} required /></label>
          {choices.length ? (
            <fieldset className="cg-newsletter__interests">
              <legend className="cg-field__label">Link pieces (readers get a Buy Now link)</legend>
              {choices.map((l) => <label key={l.id}><input type="checkbox" name="listingIds" value={l.id} defaultChecked={linked.has(l.id)} /> {l.title}</label>)}
            </fieldset>
          ) : null}
          <button type="submit" className="cg-btn cg-btn--outline">Save draft</button>
          <Feedback state={saveState} />
        </form>
      ) : null}

      <section>
        <h2 className="cg-section__title">Preview</h2>
        <iframe className="cg-issue__preview" title="Preview" srcDoc={issue.preview.html} sandbox="" />
      </section>

      <form action={tool} className="cg-edition__actions">
        <input type="hidden" name="id" value={issue.id} />
        {draft ? (
          <>
            <button name="tool" value="test" className="cg-btn cg-btn--outline">Send me a test</button>
            <button name="tool" value="send" className="cg-btn cg-btn--solid">Send now</button>
            <label className="cg-field"><span className="cg-field__label">Or schedule (India time)</span><input type="datetime-local" name="sendAt" /></label>
            <button name="tool" value="schedule" className="cg-btn cg-btn--outline">Schedule</button>
          </>
        ) : issue.status === "review" || issue.status === "scheduled" ? (
          <button name="tool" value="cancel" className="cg-btn cg-btn--outline">Cancel and edit</button>
        ) : issue.status === "sent" ? (
          <button name="tool" value={issue.hidden ? "show" : "hide"} className="cg-btn cg-btn--outline">{issue.hidden ? "Show in your archive" : "Hide from your archive"}</button>
        ) : null}
        <Feedback state={toolState} />
      </form>
      <p className="cg-field__hint">One issue a week. Emails show your name &ldquo;via Craftgali&rdquo;, with a Message the artist link instead of your email address.</p>
    </div>
  );
}

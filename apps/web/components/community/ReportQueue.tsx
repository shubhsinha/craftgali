"use client";

import { useActionState } from "react";
import Link from "next/link";
import type { FormState, ReportsResponse } from "@craftgali/shared/contracts";
import { Feedback } from "@/components/newsletter/Feedback";
import { staffReportAction } from "@/lib/actions/community";

const EMPTY: FormState = null;
const CATEGORY = { general: "Rules", urgent: "Urgent (36 h)", intimate: "Intimate image (2 h)", legal: "Court or government order (3 h)" } as const;
const at = (iso: string) => new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

function Report({ r }: { r: ReportsResponse["reports"][number] }) {
  const [state, action] = useActionState(staffReportAction, EMPTY);
  const late = (iso: string) => new Date(iso).getTime() < Date.now();
  return (
    <li className="cg-report-item">
      <p><strong>{CATEGORY[r.category]}</strong> · {r.kind}{r.communityHandle ? <> in <Link href={`/community/${r.communityHandle}`}>{r.communityHandle}</Link></> : null} · {r.status}</p>
      <p>Reason: {r.reason}</p>
      {r.excerpt ? <blockquote>{r.excerpt}</blockquote> : null}
      <p className="cg-field__hint">
        {r.status === "open" ? <span className={late(r.acknowledgeBy) ? "cg-late" : ""}>Acknowledge by {at(r.acknowledgeBy)} · </span> : null}
        <span className={late(r.resolveBy) ? "cg-late" : ""}>Resolve by {at(r.resolveBy)}</span>
      </p>
      {/* Every action needs a reason: it is recorded with the action. */}
      <form action={action} className="cg-edition__actions">
        <input type="hidden" name="report" value={r.id} />
        <input type="hidden" name="target" value={r.targetId} />
        <input type="hidden" name="user" value={r.targetUserId ?? ""} />
        <input name="reason" placeholder="Reason / what was done" aria-label="Reason" maxLength={1000} />
        {r.status === "open" ? <button name="tool" value="acknowledge" className="cg-btn cg-btn--outline cg-btn--sm">Acknowledge</button> : null}
        {r.kind === "post" ? <button name="tool" value="remove-post" className="cg-btn cg-btn--outline cg-btn--sm">Remove post</button> : null}
        {r.kind === "comment" ? <button name="tool" value="remove-comment" className="cg-btn cg-btn--outline cg-btn--sm">Remove comment</button> : null}
        {r.targetUserId ? <button name="tool" value="suspend" className="cg-btn cg-btn--outline cg-btn--sm">Suspend account</button> : null}
        <button name="tool" value="resolve" className="cg-btn cg-btn--solid cg-btn--sm">Resolve</button>
      </form>
      <Feedback state={state} />
    </li>
  );
}

/** F-20: the moderation queue, soonest deadline first. */
export function ReportQueue({ data }: { data: ReportsResponse }) {
  if (!data.reports.length) return <p className="cg-empty">No open reports.</p>;
  return <ul className="cg-inbox__list">{data.reports.map((r) => <Report key={r.id} r={r} />)}</ul>;
}

import Link from "next/link";
import type { NotificationsResponse } from "@craftgali/shared/contracts";
import { readNotificationsAction } from "@/lib/actions/community";
import { ActionButton } from "./ActionButton";

/** F-21: in-app notifications, newest first. */
export function NotificationList({ data }: { data: NotificationsResponse }) {
  if (!data.notifications.length) return <p className="cg-empty">Nothing yet.</p>;
  return (
    <>
      {data.unread ? <ActionButton action={readNotificationsAction} fields={{}} label="Mark all read" tone="outline" /> : null}
      <ul className="cg-inbox__list">
        {data.notifications.map((n) => (
          <li key={n.id}>
            <Link href={n.link} className={`cg-thread${n.read ? "" : " cg-thread--unread"}`}>
              <span className="cg-thread__who">{n.text}</span>
              <span>{new Date(n.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

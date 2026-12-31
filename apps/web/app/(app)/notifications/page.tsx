import type { Metadata } from "next";
import type { NotificationsResponse } from "@craftgali/shared/contracts";
import { NotificationList } from "@/components/community/NotificationList";
import { api } from "@/lib/api";
import { requireUser } from "@/lib/guard";

export const metadata: Metadata = { title: "Alerts" };
export const dynamic = "force-dynamic";

export default async function Page() {
  await requireUser("/notifications");
  const data = await api<NotificationsResponse>("/me/notifications");
  return (
    <main className="cg-inbox">
      <h1 className="cg-shelf__title">Alerts</h1>
      <NotificationList data={data} />
    </main>
  );
}

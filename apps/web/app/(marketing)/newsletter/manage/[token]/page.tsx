import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { NewsletterPreferences } from "@craftgali/shared/contracts";
import { PreferencesForm } from "@/components/newsletter/PreferencesForm";
import { api, ApiError } from "@/lib/api";

export const metadata: Metadata = { title: "Your weekly email", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function Page(props: { params: Promise<{ token: string }> }) {
  const { token } = await props.params;
  let prefs: NewsletterPreferences;
  try {
    prefs = await api<NewsletterPreferences>(`/newsletter/manage/${encodeURIComponent(token)}`, { auth: false });
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }
  return (
    <main className="cg-inbox">
      <h1 className="cg-shelf__title">Your weekly email</h1>
      <PreferencesForm token={token} prefs={prefs} />
    </main>
  );
}

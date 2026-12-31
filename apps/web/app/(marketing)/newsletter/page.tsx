import type { Metadata } from "next";
import Link from "next/link";
import { NewsletterSignup } from "@/components/newsletter/NewsletterSignup";
import { currentUser } from "@/lib/auth";

export const metadata: Metadata = { title: "The weekly email" };

/* Existing accounts are invited here, never added automatically (PRD F-13 rules). */
export default async function NewsletterPage() {
  const user = await currentUser();
  return (
    <main className="cg-inbox">
      <header className="cg-inbox__head">
        <h1 className="cg-shelf__title">New handmade work near you, weekly</h1>
        <p className="cg-shelf__lede">
          One email a week: an artist to know, and new pieces within about 10 miles of your pincode.
          No account needed. Unsubscribe in one click.
        </p>
      </header>
      <NewsletterSignup source="newsletter-page" email={user?.email} />
      <p><Link href="/newsletter/archive">Read past editions →</Link></p>
    </main>
  );
}

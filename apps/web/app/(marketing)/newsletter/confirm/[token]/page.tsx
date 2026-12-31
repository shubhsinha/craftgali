import type { Metadata } from "next";
import { TokenButton } from "@/components/newsletter/TokenButton";
import { confirmAction } from "@/lib/actions/newsletter";

export const metadata: Metadata = { title: "Confirm your weekly email", robots: { index: false } };

/* A button, not an automatic action on load: mail scanners open links too. */
export default async function Page(props: { params: Promise<{ token: string }> }) {
  const { token } = await props.params;

  return (
    <main className="cg-inbox">
      <h1 className="cg-shelf__title">Confirm your weekly email</h1>
      <p className="cg-shelf__lede">One click and you're in. The first edition arrives with the next weekly send.</p>
      <TokenButton action={confirmAction} token={token} label="Confirm my subscription" />
    </main>
  );
}

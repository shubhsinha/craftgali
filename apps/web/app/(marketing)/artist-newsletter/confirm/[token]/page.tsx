import type { Metadata } from "next";
import { TokenButton } from "@/components/newsletter/TokenButton";
import { artistConfirmAction } from "@/lib/actions/issues";

export const metadata: Metadata = { title: "Confirm your subscription", robots: { index: false } };

/* A button, not an automatic action on load: mail scanners open links too. */
export default async function Page(props: { params: Promise<{ token: string }> }) {
  const { token } = await props.params;
  return (
    <main className="cg-inbox">
      <h1 className="cg-shelf__title">Confirm your subscription</h1>
      <p className="cg-shelf__lede">One click and you&rsquo;ll get this artist&rsquo;s newsletter. Nothing else.</p>
      <TokenButton action={artistConfirmAction} token={token} label="Confirm" />
    </main>
  );
}

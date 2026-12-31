import type { Metadata } from "next";
import { TokenButton } from "@/components/newsletter/TokenButton";
import { stopAllAction } from "@/lib/actions/newsletter";

export const metadata: Metadata = { title: "Stop all Craftgali email", robots: { index: false } };

/* A button, not an automatic action on load: mail scanners open links too. */
export default async function Page(props: { params: Promise<{ token: string }> }) {
  const { token } = await props.params;

  return (
    <main className="cg-inbox">
      <h1 className="cg-shelf__title">Stop all Craftgali email</h1>
      <p className="cg-shelf__lede">Craftgali will never email this address again: no weekly email, no artist newsletters.</p>
      <TokenButton action={stopAllAction} token={token} label="Stop all Craftgali email" />
    </main>
  );
}

import type { Metadata } from "next";
import { TokenButton } from "@/components/newsletter/TokenButton";
import { unsubscribeAction } from "@/lib/actions/newsletter";

export const metadata: Metadata = { title: "Unsubscribe", robots: { index: false } };

/* A button, not an automatic action on load: mail scanners open links too. */
export default async function Page(props: { params: Promise<{ token: string }>; searchParams: Promise<{ e?: string }> }) {
  const { token } = await props.params;
  const { e } = await props.searchParams;
  return (
    <main className="cg-inbox">
      <h1 className="cg-shelf__title">Unsubscribe</h1>
      <p className="cg-shelf__lede">Stop Craftgali's weekly email to this address. It takes effect at once.</p>
      <TokenButton action={unsubscribeAction} token={token} edition={e} label="Unsubscribe" />
    </main>
  );
}

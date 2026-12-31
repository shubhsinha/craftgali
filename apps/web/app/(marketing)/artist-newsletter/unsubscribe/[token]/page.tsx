import type { Metadata } from "next";
import { TokenButton } from "@/components/newsletter/TokenButton";
import { artistUnsubscribeAction, } from "@/lib/actions/issues";
import { stopAllAction } from "@/lib/actions/newsletter";

export const metadata: Metadata = { title: "Unsubscribe", robots: { index: false } };

export default async function Page(props: { params: Promise<{ token: string }>; searchParams: Promise<{ i?: string }> }) {
  const { token } = await props.params;
  const { i } = await props.searchParams;
  return (
    <main className="cg-inbox">
      <h1 className="cg-shelf__title">Unsubscribe</h1>
      <p className="cg-shelf__lede">Stop this artist&rsquo;s newsletter. Other lists aren&rsquo;t affected.</p>
      <TokenButton action={artistUnsubscribeAction} token={token} edition={i} label="Unsubscribe from this artist" />
      <TokenButton action={stopAllAction} token={token} label="Stop all Craftgali email" tone="outline" />
    </main>
  );
}

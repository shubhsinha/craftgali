import type { Metadata } from "next";
import { TokenButton } from "@/components/newsletter/TokenButton";
import { confirmEmailAction } from "@/lib/actions/community";

export const metadata: Metadata = { title: "Confirm your email", robots: { index: false } };

/* A button, not an automatic action on load: mail scanners open links too. */
export default async function Page(props: { params: Promise<{ token: string }> }) {
  const { token } = await props.params;
  return (
    <main className="cg-inbox">
      <h1 className="cg-shelf__title">Confirm your email</h1>
      <TokenButton action={confirmEmailAction} token={token} label="Confirm my email" />
    </main>
  );
}

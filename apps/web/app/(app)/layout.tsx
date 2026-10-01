import { AppHeader } from "@/components/shell/AppHeader";
import { AppTabBar } from "@/components/shell/AppTabBar";
import { session } from "@/lib/auth";

/**
 * The marketplace shell. Browsing is open — a visitor can read a listing and a
 * storefront without an account — so the guard sits on the private routes
 * themselves, not here.
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await session();

  return (
    <div className="cg-app">
      <AppHeader />
      {children}
      <AppTabBar studioHref={me?.user.handle ? "/sell" : "/become-seller"} unread={me?.unread ?? 0} />
    </div>
  );
}

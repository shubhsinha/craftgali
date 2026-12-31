import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { EditionView } from "@craftgali/shared/contracts";
import { NEWSLETTER_CONSENT_TEXT } from "@craftgali/shared/newsletter";
import { NewsletterSignup } from "@/components/newsletter/NewsletterSignup";
import { PreferencesForm } from "@/components/newsletter/PreferencesForm";
import { EditionEditor } from "@/components/newsletter/EditionEditor";

describe("F-10 signup form", () => {
  it("asks for email and pincode, with consent and 18+ boxes never pre-ticked", () => {
    const html = renderToStaticMarkup(<NewsletterSignup source="landing" />);
    expect(html).toContain('name="email"');
    expect(html).toContain('name="pincode"');
    expect(html).toContain(NEWSLETTER_CONSENT_TEXT.replace(/'/g, "&#x27;"));
    expect(html).toContain('name="consent"');
    expect(html).toContain('name="adult"');
    expect(html).not.toMatch(/name="consent"[^>]*checked/);
    expect(html).not.toMatch(/name="adult"[^>]*checked/);
    expect(html).toContain('name="source" value="landing"');
  });

  it("prefills a signed-in reader's email but still asks for consent", () => {
    const html = renderToStaticMarkup(<NewsletterSignup source="landing" email="asha@example.test" />);
    expect(html).toContain('value="asha@example.test"');
    expect(html).not.toMatch(/name="consent"[^>]*checked/);
  });
});

describe("F-13 preferences", () => {
  it("shows the area and interests, and one-click unsubscribe and stop-all", () => {
    const html = renderToStaticMarkup(
      <PreferencesForm token="tok" prefs={{ emailHint: "a•••@example.test", pincode: "411045", interests: ["art"], status: "active" }} />,
    );
    expect(html).toContain('value="411045"');
    expect(html).toMatch(/value="art"[^>]*checked|checked[^>]*value="art"/);
    expect(html).toContain("Unsubscribe");
    expect(html).toContain("Stop all Craftgali email");
  });
});

const edition: EditionView = {
  id: "e1",
  city: "pune",
  cityName: "Pune",
  weekOf: "2026-12-28",
  status: "draft",
  intro: "Hello Pune",
  skipReason: null,
  sendAt: null,
  approvedAt: null,
  spotlight: { handle: "nila", name: "Nila Studio" },
  listings: [
    { id: "l1", title: "Monsoon", priceInr: 4200, stream: "art", status: "live", photoId: null, shopName: "Nila Studio", handle: "nila", neighbourhood: "Baner" },
  ],
};

describe("F-12 editor console", () => {
  it("lets the editor write the intro, swap pieces and the spotlight, test, and approve", () => {
    const html = renderToStaticMarkup(<EditionEditor edition={edition} report={null} />);
    expect(html).toContain("Hello Pune");
    expect(html).toContain("Monsoon");
    expect(html).toContain("₹4,200");
    expect(html).toContain("Remove");
    expect(html).toContain('name="add"');
    expect(html).toContain('name="spotlight"');
    expect(html).toContain("Send me a test");
    expect(html).toContain("Approve and schedule");
    expect(html).not.toContain("Cancel sending");
  });

  it("offers cancel once scheduled, and shows the report once sent", () => {
    const scheduled = renderToStaticMarkup(<EditionEditor edition={{ ...edition, status: "scheduled", sendAt: "2026-12-31T04:30:00Z" }} report={null} />);
    expect(scheduled).toContain("Cancel sending");
    const sent = renderToStaticMarkup(
      <EditionEditor edition={{ ...edition, status: "sent" }} report={{ deliveries: 120, clicks: 14, unsubscribes: 2, complaints: 0, chats: 3 }} />,
    );
    for (const label of ["Deliveries", "Clicks", "Unsubscribes", "Spam complaints", "Buy Now chats"]) expect(sent).toContain(label);
    expect(sent).toContain(">120<");
    expect(sent).not.toContain("Approve and schedule");
  });
});

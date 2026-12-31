import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { IssueReport, IssueView, SubscriberStats } from "@craftgali/shared/contracts";
import { ArtistSubscribe } from "@/components/issues/ArtistSubscribe";
import { IssueEditor } from "@/components/issues/IssueEditor";
import { SubscriberPanel } from "@/components/issues/SubscriberPanel";
import { PublicIssue } from "@/components/issues/PublicIssue";
import { ArchivedEdition } from "@/components/newsletter/ArchivedEdition";

const issue: IssueView = {
  id: "i1",
  subject: "Indigo week",
  body: "New pieces from the vat.",
  status: "draft",
  sendAt: null,
  sentAt: null,
  hidden: false,
  reviewNote: null,
  held: false,
  photoIds: [],
  listings: [{ id: "l1", title: "Indigo study", priceInr: 2400, status: "live", photoId: null }],
  preview: { subject: "Indigo week", text: "…", html: "<p>Nila Studio via Craftgali</p>" },
};

describe("F-24 subscribe to an artist", () => {
  it("shows the artist's consent words, never pre-ticks consent or 18+, and records the source", () => {
    const html = renderToStaticMarkup(<ArtistSubscribe handle="nila" shopName="Nila Studio" source="listing" />);
    expect(html).toContain("Yes, send me Nila Studio&#x27;s newsletter");
    expect(html).toContain('name="email"');
    expect(html).toContain('value="listing"');
    expect(html).not.toMatch(/name="consent"[^>]*checked/);
    expect(html).not.toMatch(/name="adult"[^>]*checked/);
    expect(html).toMatch(/doesn.t add you to any other list|only this artist/i);
  });
});

describe("F-25 to F-27 the artist's editor", () => {
  const listings = [{ id: "l1", title: "Indigo study" }, { id: "l2", title: "Madder red" }];

  it("edits a draft: subject, text, linked pieces, preview, test, send or schedule", () => {
    const html = renderToStaticMarkup(<IssueEditor issue={issue} listings={listings} report={null} />);
    expect(html).toContain('name="subject"');
    expect(html).toContain("New pieces from the vat.");
    expect(html).toMatch(/value="l1"[^>]*checked|checked[^>]*value="l1"/);
    expect(html).toContain("Madder red");
    expect(html).toContain("srcDoc");
    expect(html).toContain("Send me a test");
    expect(html).toContain("Send now");
    expect(html).toContain('name="sendAt"');
  });

  it("warns about a held issue and shows a review note", () => {
    const html = renderToStaticMarkup(<IssueEditor issue={{ ...issue, held: true, reviewNote: "Remove the price list." }} listings={listings} report={null} />);
    expect(html).toMatch(/phone number or address/i);
    expect(html).toContain("Remove the price list.");
  });

  it("explains a first issue waiting for review, and offers cancel", () => {
    const html = renderToStaticMarkup(<IssueEditor issue={{ ...issue, status: "review" }} listings={listings} report={null} />);
    expect(html).toMatch(/Craftgali/);
    expect(html).toContain("Cancel");
    expect(html).not.toContain("Send now");
  });

  it("shows results for a sent issue, counts only, and lets the artist hide it", () => {
    const report: IssueReport = { deliveries: 120, clicks: 14, unsubscribes: 2, complaints: 0, chats: 3 };
    const html = renderToStaticMarkup(<IssueEditor issue={{ ...issue, status: "sent", sentAt: "2026-12-20T10:00:00Z" }} listings={listings} report={report} />);
    for (const s of ["Deliveries", "Clicks", "Unsubscribes", "Spam complaints", "Buy Now chats", ">120<", "Hide from your archive"]) expect(html).toContain(s);
    expect(html).not.toContain('name="subject"');
  });

  it("shows subscriber count and weekly growth", () => {
    const stats: SubscriberStats = { count: 41, growth: [{ week: "2026-12-21", joined: 5, left: 1 }, { week: "2026-12-28", joined: 7, left: 0 }] };
    const html = renderToStaticMarkup(<SubscriberPanel stats={stats} paused={false} />);
    expect(html).toContain("41");
    expect(html).toContain("+7");
    expect(renderToStaticMarkup(<SubscriberPanel stats={stats} paused />)).toMatch(/paused/i);
  });
});

describe("F-28 and F-15 public archives", () => {
  it("renders an artist's past issue with its pieces and a subscribe form", () => {
    const html = renderToStaticMarkup(
      <PublicIssue issue={{ id: "i1", subject: "Indigo week", body: "New pieces.", sentAt: "2026-12-20T10:00:00Z", photoIds: [], listings: issue.listings, shopName: "Nila Studio", handle: "nila" }} />,
    );
    expect(html).toContain("Indigo week");
    expect(html).toContain('href="/listing/l1"');
    expect(html).toContain('href="/messages?to=nila"');
    expect(html).toContain('name="consent"');
  });

  it("renders a past Craftgali edition with its pieces and the signup form", () => {
    const html = renderToStaticMarkup(
      <ArchivedEdition
        edition={{
          id: "e1", city: "pune", cityName: "Pune", weekOf: "2026-12-28", subject: "New near you in Pune · week of 2026-12-28",
          intro: "Hello", spotlight: { handle: "nila", name: "Nila Studio" },
          listings: [{ id: "l1", title: "Indigo study", priceInr: 2400, status: "sold", photoId: null, shopName: "Nila Studio", handle: "nila", neighbourhood: "Baner" }],
        }}
      />,
    );
    expect(html).toContain("New near you in Pune");
    expect(html).toContain("Baner");
    expect(html).toContain('href="/artist/nila"'); // sold → the storefront, never an error
    expect(html).toContain('name="pincode"');
  });
});

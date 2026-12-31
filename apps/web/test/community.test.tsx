import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { CommunityPost, CommunityView, NotificationsResponse, ReportsResponse } from "@craftgali/shared/contracts";
import { CommunityPage } from "@/components/community/CommunityPage";
import { CommunitySettings } from "@/components/community/CommunitySettings";
import { NotificationList } from "@/components/community/NotificationList";
import { ReportQueue } from "@/components/community/ReportQueue";

const view: CommunityView = {
  id: "c1",
  handle: "nila",
  shopName: "Nila Studio",
  name: "Clay Circle",
  description: "Work in progress from the wheel.",
  rules: "Be kind.",
  coverId: null,
  status: "active",
  closesAt: null,
  readOnly: false,
  memberPosts: false,
  memberCount: 12,
  pinned: { id: "p0", body: "Welcome, everyone", createdAt: "2026-12-01T10:00:00Z", photoIds: [], listings: [] },
  viewer: null,
};

const post: CommunityPost = {
  id: "p1",
  body: "New glaze test",
  authorName: "Nila Rao",
  byArtist: true,
  mine: false,
  status: "live",
  locked: false,
  pinned: false,
  createdAt: "2026-12-20T10:00:00Z",
  editedAt: null,
  photoIds: ["ph1"],
  listings: [{ id: "l1", title: "Blue bowl", priceInr: 1800, status: "live", photoId: null, buyNow: "/messages?about=l1" }],
  reactionCount: 3,
  reacted: false,
  comments: [{ id: "k1", authorName: "Asha Rao", body: "Lovely", status: "live", createdAt: "2026-12-20T11:00:00Z", mine: false, artist: false }],
};

const member = { member: true, artist: false, alerts: false, muted: false, banned: false };

describe("community page (F-16 to F-18, permission matrix)", () => {
  it("shows a visitor the name, description, rules, member count and pinned post, and a join form with 18+ unticked", () => {
    const html = renderToStaticMarkup(<CommunityPage community={view} posts={null} listings={[]} />);
    for (const s of ["Clay Circle", "Work in progress from the wheel.", "Be kind.", "12 members", "Welcome, everyone"]) expect(html).toContain(s);
    expect(html).toContain('name="adult"');
    expect(html).not.toMatch(/name="adult"[^>]*checked/);
    expect(html).toContain('name="alerts"');
    expect(html).not.toContain('name="body"');
  });

  it("shows members the posts, photos, linked pieces with Buy Now, comments and a comment box, but no composer", () => {
    const html = renderToStaticMarkup(<CommunityPage community={{ ...view, viewer: member }} posts={[post]} listings={[]} />);
    expect(html).toContain("New glaze test");
    expect(html).toContain("/api/community-photos/ph1");
    expect(html).toContain('href="/messages?about=l1"');
    expect(html).toContain("Buy Now");
    expect(html).toContain("Asha Rao");
    expect(html).toContain('name="comment"');
    expect(html).toContain("Leave");
    expect(html).not.toContain('name="body"');
    expect(html).toContain("Report");
  });

  it("gives the artist a composer with photos and pieces to link, and moderation controls", () => {
    const html = renderToStaticMarkup(
      <CommunityPage
        community={{ ...view, viewer: { ...member, member: false, artist: true } }}
        posts={[post]}
        listings={[{ id: "l1", title: "Blue bowl" }]}
      />,
    );
    expect(html).toContain('name="body"');
    expect(html).toMatch(/<input(?=[^>]*name="photos")(?=[^>]*multiple)[^>]*>/);
    expect(html).toContain('value="l1"');
    expect(html).toContain("Pin");
    expect(html).toContain("Lock comments");
    expect(html).toContain("Delete comment");
  });

  it("tells the author a held post is visible only to them", () => {
    const html = renderToStaticMarkup(
      <CommunityPage community={{ ...view, viewer: { ...member, member: false, artist: true } }} posts={[{ ...post, status: "held" }]} listings={[]} />,
    );
    expect(html).toMatch(/only you can see/i);
  });

  it("says when a community is paused, closing or read-only, and hides the comment box", () => {
    const paused = renderToStaticMarkup(<CommunityPage community={{ ...view, status: "paused", viewer: member }} posts={[post]} listings={[]} />);
    expect(paused).toMatch(/paused/i);
    expect(paused).not.toContain('name="comment"');
    const closing = renderToStaticMarkup(
      <CommunityPage community={{ ...view, status: "closing", closesAt: "2027-01-13T10:00:00Z", viewer: member }} posts={[post]} listings={[]} />,
    );
    expect(closing).toMatch(/closing/i);
    const ro = renderToStaticMarkup(<CommunityPage community={{ ...view, readOnly: true, viewer: member }} posts={[post]} listings={[]} />);
    expect(ro).toMatch(/read-only/i);
    expect(ro).not.toContain('name="comment"');
  });
});

describe("artist settings (F-16, F-19)", () => {
  it("lists members with mute and ban, and offers pause and a 14-day close", () => {
    const html = renderToStaticMarkup(
      <CommunitySettings
        community={{ ...view, viewer: { ...member, member: false, artist: true } }}
        members={[{ id: "u1", name: "Asha Rao", joinedAt: "2026-12-01T00:00:00Z", muted: false, banned: false }]}
      />,
    );
    for (const s of ["Asha Rao", "Mute", "Ban", "Pause", "Close the community", "14 days"]) expect(html).toContain(s);
  });
});

describe("notifications (F-21)", () => {
  it("lists notifications with links, unread first marked", () => {
    const data: NotificationsResponse = {
      unread: 1,
      notifications: [{ id: "n1", kind: "post", text: "New post in Clay Circle", link: "/community/nila#post-p1", read: false, createdAt: "2026-12-20T10:00:00Z" }],
    };
    const html = renderToStaticMarkup(<NotificationList data={data} />);
    expect(html).toContain("New post in Clay Circle");
    expect(html).toContain('href="/community/nila#post-p1"');
    expect(html).toContain("Mark all read");
  });
});

describe("report queue (F-20)", () => {
  it("shows each report with its deadlines and actions", () => {
    const data: ReportsResponse = {
      reports: [{
        id: "r1", kind: "post", category: "intimate", targetId: "p1", reason: "Asks for advance payment", status: "open",
        createdAt: "2026-12-20T10:00:00Z", acknowledgeBy: "2026-12-21T10:00:00Z", resolveBy: "2026-12-27T10:00:00Z",
        communityHandle: "nila", excerpt: "Pay me first", targetUserId: "u9",
      }],
    };
    const html = renderToStaticMarkup(<ReportQueue data={data} />);
    for (const s of ["Asks for advance payment", "Pay me first", "Acknowledge", "Resolve", "Remove post", "Suspend", "Intimate image"]) expect(html).toContain(s);
    expect(html).toMatch(/acknowledge by/i);
    expect(html).toMatch(/resolve by/i);
  });
});

describe("F-22 and F-23 on the community page", () => {
  it("offers the artist 'Send as newsletter' on their posts", () => {
    const html = renderToStaticMarkup(
      <CommunityPage community={{ ...view, viewer: { ...member, member: false, artist: true } }} posts={[{ ...post, mine: true }]} listings={[]} />,
    );
    expect(html).toContain("Send as newsletter");
  });

  it("gives members a composer only when member posts are on, without piece links, and names the author", () => {
    const off = renderToStaticMarkup(<CommunityPage community={{ ...view, viewer: member }} posts={[post]} listings={[]} />);
    expect(off).not.toContain('name="body"');
    const on = renderToStaticMarkup(
      <CommunityPage community={{ ...view, memberPosts: true, viewer: member }} posts={[{ ...post, byArtist: false, authorName: "Asha Rao" }]} listings={[]} />,
    );
    expect(on).toContain('name="body"');
    expect(on).not.toContain('name="listingIds"');
    expect(on).toContain("Asha Rao");
  });

  it("lets the artist turn member posts on in settings", () => {
    const html = renderToStaticMarkup(
      <CommunitySettings community={{ ...view, viewer: { ...member, member: false, artist: true } }} members={[]} />,
    );
    expect(html).toContain('name="memberPosts"');
    expect(html).not.toMatch(/name="memberPosts"[^>]*checked/);
  });
});

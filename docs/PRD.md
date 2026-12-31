# Craftgali PRD: newsletter and artist communities

29 Dec 2026 · @Ritik Sinha

## Summary

This release adds three things to the Craftgali marketplace: a local email newsletter that Craftgali sends to buyers, a newsletter each artist can send to their own subscribers, and a community each artist can open and run from their storefront.

MVP 1 helps a buyer find a nearby piece and start a chat. It gives that buyer no reason to come back, and gives the artist no way to reach them again. Craftgali’s newsletter brings buyers back with new work near them. An artist’s own newsletter and community let them keep the people who already like their work.

All three are free, in line with MVP 1’s free storefront. The nine MVP 1 features carry over unchanged.

![Diagram: Every new feature leads buyers to a Buy Now chat (how the newsletter and communities connect to MVP 1)](images/chart-67172e0e9241c581.png)

+ Listings and portfolio · MVP 1
+ Craftgali newsletter · New, weekly by area
+ Community and newsletter · New, run by each artist
+ Buy Now chat · MVP 1
+ Listings and portfolio → Craftgali newsletter: new pieces nearby
+ Listings and portfolio → Community and newsletter: pieces the artist links
+ Craftgali newsletter → Buy Now chat: reader picks a piece
+ Community and newsletter → Buy Now chat: follower picks a piece
+ Craftgali newsletter → Community and newsletter: readers follow an artist

## Goals and users

The release succeeds if more “Buy Now” chats start from a newsletter or a community, and if artists keep their communities active without help from Craftgali.

| User | What they need | What this release gives them |
| --- | --- | --- |
| Independent artist | A following they can reach again | Their own newsletter and community, linked from their public portfolio |
| Hobbyist or home creator | An audience without marketing skills | A newsletter template and community that take a few minutes to set up, and a chance to be featured in Craftgali’s newsletter |
| Neighborhood resident or budget decorator | To hear about nearby work without checking the site | A weekly email for their area |
| Art collector | Closer contact with artists they follow | Work-in-progress posts, new pieces and conversation with the artist |

**Out of scope for this release**

- Paid memberships, tips or paid newsletters, because MVP 1 has no online payments
- Custom newsletter designs, sending from an artist’s own domain, and imported email lists
- Live video, group voice calls and event ticketing
- Native mobile apps
- Communities not tied to a storefront, such as city or craft groups

## Scope and fit with MVP 1

Features F-10 to F-28 are new. F-01 to F-09 keep their MVP 1 definitions, priorities and phases, and the new work builds on them.

| MVP 1 feature | Priority and phase | How this release uses it |
| --- | --- | --- |
| F-01 Location-based browsing | P0, Phase 1 | Sets the area for each newsletter edition |
| F-02 Free storefront registration | P0, Phase 1 | An active storefront is required to open a community or start a newsletter |
| F-03 Fixed pricing model | P0, Phase 1 | Prices show on listings in emails and posts |
| F-04 Two discover tabs | P0, Phase 1 | Art & Paintings and Handmade Decor become newsletter interests |
| F-05 “Buy Now” chat trigger | P0, Phase 1 | Stays the only way to start a purchase |
| F-06 Secure in-app messaging | P0, Phase 1 | Private talk stays here, including messages from newsletter readers |
| F-07 Global branding portfolio | P0, Phase 1 | Shows the “Join community” and “Subscribe” buttons |
| F-08 “Affordable Art” and Under-X filters | P1, Phase 2 | Can supply an “Under ₹500” newsletter block once built |
| F-09 Artist Spotlight engine | P1, Phase 2 | Can supply the newsletter spotlight once built; an editor picks it until then |

## Craftgali newsletter

Craftgali sends one weekly email per area, with one featured artist and new pieces close to the reader. The system drafts each edition and a person approves it before it goes out.

| ID | Feature | Priority | Done when |
| --- | --- | --- | --- |
| F-10 | Signup and consent | P0 | A visitor can subscribe with an email address and postal code, without an account. The box is never pre-ticked. The address is confirmed by a link before the first edition. |
| F-11 | Local edition | P0 | Each edition holds one artist spotlight and 6 to 10 new listings in the reader’s area and interests. Each listing shows photo, price, neighborhood and a link to the piece. |
| F-12 | Editor console | P0 | An editor can review the draft, swap items, write the intro, send a test, and schedule or cancel. Nothing sends without approval. |
| F-13 | Preferences and unsubscribe | P0 | A reader can change area or interests, or unsubscribe in one click without signing in. The unsubscribe applies before the next send, and within 48 hours at most. |
| F-14 | Newsletter reporting | P0 | The team sees deliveries, clicks, unsubscribes, spam complaints and “Buy Now” chats for each edition. |
| F-15 | Web archive | P1 | Past editions have public pages with a signup form. |

**Rules**

- **Too few listings:** start at 10 miles. With fewer than 6 new listings, widen to 25 miles. If there are still fewer than 6, skip that area for the week.
- **Fair exposure:** an artist can be the spotlight once every 12 weeks and have at most 2 listings in an edition.
- **Sold or removed pieces:** the link opens the artist’s storefront, never an error page.
- **Existing accounts:** MVP 1 users are invited to subscribe. They are not added automatically.

## Artist newsletters

Each artist can also run a free newsletter of their own, separate from Craftgali’s weekly email. The artist writes it and Craftgali delivers it, using the same email system.

| ID | Feature | Priority | Done when |
| --- | --- | --- | --- |
| F-24 | Subscribe to an artist | P0 | A visitor can subscribe from the artist’s portfolio, a listing or the community, without an account. The address is confirmed by a link. Subscribing does not add them to Craftgali’s newsletter or the community. |
| F-25 | Newsletter editor | P0 | The artist can write a subject and text, add photos and linked listings, save a draft, preview, send a test, and send or schedule. All issues use one Craftgali template. |
| F-26 | Sending limits and checks | P0 | An artist can send one issue a week. Craftgali staff review each artist’s first issue. Sending pauses for review if spam complaints on an issue reach 0.3%. |
| F-27 | Subscribers and results | P0 | The artist sees subscriber count, growth, deliveries, clicks, unsubscribes and “Buy Now” chats for each issue, but not email addresses. |
| F-28 | Public archive | P1 | Past issues appear on the artist’s portfolio with a subscribe button. The artist can hide any issue. |

**Rules**

- **Who can start one:** an artist with a verified email and at least one live listing. A community is not required.
- **Sender name:** emails show the artist’s name “via Craftgali” and come from a Craftgali address. A “Message the artist” link opens in-app chat after sign-in, so the artist’s own address stays private.
- **Unsubscribe:** one click stops that artist’s newsletter only. A second link stops all Craftgali email.
- **No imported lists:** subscribers must sign up themselves, because Craftgali cannot check consent on an outside list.
- **Suspended storefront:** scheduled issues stop until the review ends.

## Artist communities

Each artist can open one free community, attached to their storefront and portfolio. The artist starts the posts and members reply. Substack’s chat uses [the same default](https://on.substack.com/p/chat-faq), and it keeps a small community easy to run.

| ID | Feature | Priority | Done when |
| --- | --- | --- | --- |
| F-16 | Create a community | P0 | An artist with a verified email and at least one live listing can open a community with a name, cover image, description and rules. They can pause or close it. |
| F-17 | Join and leave | P0 | A signed-in buyer can join from the portfolio or a listing in one tap, and leave the same way. Newsletter links open the join page. |
| F-18 | Posts and comments | P0 | The artist can post text, up to 10 photos and linked listings, and pin one post. Members can comment and react. A linked listing keeps its “Buy Now” button. |
| F-19 | Artist moderation tools | P0 | The artist can delete comments, lock a post, and mute or ban a member. A banned member cannot rejoin. |
| F-20 | Reports and Craftgali review | P0 | Anyone can report a post, comment, member or community. Craftgali staff can remove content, suspend accounts and record the reason. |
| F-21 | Notifications | P0 | Members get in-app alerts for new posts and replies, and can mute any community. |
| F-22 | Turn a post into a newsletter | P1 | The artist can turn a community post into a draft issue of their newsletter. It goes to newsletter subscribers only, and counts toward the weekly limit. |
| F-23 | Member-started posts | P1 | The artist can let members start posts. This is off by default. |

**Who can do what**

| Action | Visitor | Member | Artist | Craftgali staff |
| --- | --- | --- | --- | --- |
| See name, description, member count and pinned post | Yes | Yes | Yes | Yes |
| Read all posts and comments | No | Yes | Yes | Yes |
| Comment and react | No | Yes | Yes | No |
| Start a post | No | Only with F-23 on | Yes | No |
| See members’ display names | No | Only on comments | Yes | Yes |
| See members’ email addresses | No | No | No | Only for support |
| Remove content or members | No | Own content | Own community | Any community |

**Rules**

- **Closing:** members get 14 days’ notice, then the community is hidden. Listings and the portfolio are not affected.
- **Suspended storefront:** its community becomes read-only until the review ends.
- **Quiet community:** after 30 days with no artist post, the artist gets a reminder. After 90 days, Craftgali stops promoting it.

## Privacy, safety and compliance

The requirements below assume India is the launch market, because MVP 1 prices are in rupees. A lawyer should confirm the legal items before launch.

| Area | Requirement | Basis |
| --- | --- | --- |
| Addresses and phone numbers | Exact seller addresses never appear in emails or communities. Newsletter issues, posts and comments that seem to contain a phone number or home address are held, and the author is asked to edit them. | MVP 1 privacy rule |
| Consent | Craftgali’s newsletter, each artist’s newsletter and community alerts each have their own opt-in and opt-out. Craftgali records when and where consent was given. | India’s data protection rules require clear notices and a way to withdraw consent. Core duties start 18 months after November 14, 2025, so around mid-May 2027 ([India Briefing](https://www.india-briefing.com/news/dpdp-rules-2025-india-data-protection-law-compliance-40769.html)) |
| Age | Newsletter subscribers and community members confirm they are 18 or older. | The same rules require verifiable parental consent for anyone under 18 |
| Complaints | Reports are acknowledged within 24 hours and resolved within 7 days. Urgent removal complaints are resolved within 36 hours. | IT Rules as amended from February 20, 2026 ([Shardul Amarchand Mangaldas](https://www.amsshardul.com/wp-content/uploads/2026/02/Legislative-Update-IT-Rules-Amendment.pdf)) |
| Urgent takedowns | Someone is always on call. Intimate images come down within 2 hours of a complaint, and content under a court or government order within 3 hours. | Same amendment |
| Email delivery | SPF, DKIM and DMARC are set up before the first send. Marketing emails carry one-click unsubscribe. Spam complaints stay below 0.1% and never reach 0.3%. | Gmail’s rules for senders of about 5,000 or more messages a day ([Google](https://support.google.com/a/answer/14229414)) |

**Service levels**

- A community page loads in under 3 seconds on a 4G phone.
- Emails stay readable with images turned off.
- All new pages work with a keyboard and a screen reader.

## Success metrics

The main measure is the share of “Buy Now” chats that start from a newsletter or community link. The targets are starting proposals, not benchmarks. Reset them after the first 8 weeks of real data.

| Metric | How it is counted | Proposed target |
| --- | --- | --- |
| Chats from new channels | “Buy Now” chats started within 7 days of a newsletter or community click, as a share of all chats | 15% |
| Newsletter click rate | Readers who click at least one listing or artist, out of emails delivered; reported separately for Craftgali and artist newsletters | 5% |
| Newsletter unsubscribe rate | Unsubscribes per edition or issue, out of emails delivered | Under 0.5% |
| Artist newsletter adoption | Active storefronts that sent an issue in the last 60 days | 15% |
| Community adoption | Active storefronts that open a community | 25% |
| Community health | Communities with an artist post and a member comment in the last 30 days | 50% |
| Report handling | Reports resolved within the time limits above | 100% |

Clicks are used instead of opens because some mail apps load images automatically, which inflates open counts.

## Release plan

Craftgali’s newsletter ships first because it needs the least moderation and proves the email system that artist newsletters reuse. Dates depend on team size and MVP 1’s status, so each stage has a condition for moving on.

| Stage | What ships | Move on when |
| --- | --- | --- |
| 1. Craftgali newsletter pilot | F-10 to F-14, in one city | 4 editions sent, with spam complaints below 0.1% |
| 2. Community pilot | F-16 to F-21, with 10 to 20 invited artists | Half the pilot communities are healthy after 6 weeks, and every report was handled on time |
| 3. Artist newsletter pilot | F-24 to F-27, with the same artists | At least half the artists send 2 issues, with spam complaints below 0.1% overall |
| 4. Open to all artists | Communities and newsletters for every eligible storefront, plus F-15, F-22 and F-28 | Chats from new channels reach the target, or the team revises it |
| 5. Member-started posts | F-23 | Review after 8 weeks |

## Risks

| Risk | Response |
| --- | --- |
| Too few listings to fill a local edition | Start in one city, widen the radius, and skip weak weeks |
| Artists open communities or newsletters and then go quiet | Pilot with artists who already post regularly, offer prompts, and send reminders |
| One artist’s spam complaints hurt delivery for everyone | Review first issues, limit sending to once a week, pause at 0.3% complaints, and send artist mail from a separate subdomain |
| Buyers get too many emails | Separate opt-ins, and one link that stops all Craftgali email |
| Harassment or scams in comments | Artist tools, reports and staff review all ship before communities open |
| Deals move to phone or WhatsApp | Hold posts with phone numbers and keep “Buy Now” on every linked listing |
| Email lands in spam | Confirm every address, increase volume slowly, and stop sending to people who have not clicked in 6 months |

## Open questions

This draft uses the assumption in the right-hand column until each question is settled.

| Question | Assumption in this draft |
| --- | --- |
| Can artists export their subscribers’ email addresses? | No. Subscribers give their address to Craftgali. Artists may ask for this, since it lets them leave with their audience. |
| Which city and language come first? | One Indian city, in English |
| Who edits Craftgali’s newsletter, reviews first issues and handles reports? | One named person for each, with cover for urgent takedowns |
| Do communities and newsletters stay free at any size? | Yes, for artists and buyers, though email costs grow with subscriber numbers |

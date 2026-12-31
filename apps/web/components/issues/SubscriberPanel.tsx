import type { SubscriberStats } from "@craftgali/shared/contracts";

/** F-27: counts only. The artist never sees who subscribed. */
export function SubscriberPanel({ stats, paused }: { stats: SubscriberStats; paused: boolean }) {
  const max = Math.max(1, ...stats.growth.map((g) => g.joined));
  return (
    <section className="cg-subs">
      {paused ? <p className="cg-notice">Sending is paused while Craftgali reviews spam complaints on your last issue.</p> : null}
      <p className="cg-subs__count"><strong>{stats.count}</strong> {stats.count === 1 ? "subscriber" : "subscribers"}</p>
      <ol className="cg-subs__weeks" aria-label="New subscribers by week">
        {stats.growth.map((g) => (
          <li key={g.week} title={`Week of ${g.week}: ${g.joined} joined, ${g.left} left`}>
            <span className="cg-subs__bar" style={{ height: `${(g.joined / max) * 48}px` }} />
            <span className="cg-subs__n">+{g.joined}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

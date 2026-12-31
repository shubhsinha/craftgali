/** "2d 1h left", "3h 20m left", "12m left" or "Ended", from an ISO end time. */
export function timeLeft(endsAt: string, now = Date.now()) {
  const minutes = Math.floor((new Date(endsAt).getTime() - now) / 60_000);
  if (minutes <= 0) return "Ended";
  const d = Math.floor(minutes / 1440);
  const h = Math.floor((minutes % 1440) / 60);
  const m = minutes % 60;
  if (d) return `${d}d ${h}h left`;
  if (h) return `${h}h ${m}m left`;
  return `${m}m left`;
}

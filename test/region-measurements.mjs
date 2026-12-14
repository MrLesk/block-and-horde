// The same timing checks are used by the live driver and by saved
// benchmark reports. Keep all violations, even if an earlier check fails.
export function timingFailures(s, maxAckMs = 500) {
  const failures = [];
  if (!(s.tps[0] >= 29)) failures.push("slow area");
  if (!(s.controls[0] >= 27)) failures.push("a player submitted too few controls");
  if (!(s.replies[0] >= 8)) failures.push("a player missed most input confirmations");
  if (!(s.updates[0] >= 10)) failures.push("a player missed most camera updates");
  if (!(s.frameP95[1] <= 50)) failures.push("long frames on a rendered client");
  if (s.stalls !== 0) failures.push("backup window saturated");
  if (!(s.ackP95[2] <= maxAckMs)) failures.push("slow acknowledgements");
  return failures;
}

export function timingRecord(report, maxAckMs = 500) {
  const { kind, protocol, flags, summary } = report;
  return { kind, protocol, flags, summary, maxAckMs, failures: timingFailures(summary, maxAckMs) };
}

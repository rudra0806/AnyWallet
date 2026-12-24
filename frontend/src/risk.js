export function analyze(history, address) {
  const wallet = address.toLowerCase();
  const outgoing = tx => tx.from.toLowerCase() === wallet;
  const transfers = history.filter(tx => tx.isError === "0" && tx.to &&
    tx.to.toLowerCase() !== tx.from.toLowerCase() && BigInt(tx.value) > 0n);
  const sent = transfers.filter(outgoing).sort((a,b) => a.timeStamp - b.timeStamp);
  const flags = new Map();
  const reasons = [];
  let score = history.length ? 0 : null;

  // Each pattern contributes at most once per sample.
  function mark(rows, points, label, detail) {
    if (!rows.length) return;
    score += points;
    reasons.push(`+${points} · ${label} · ${detail}`);
    for (const { hash } of rows) flags.set(hash, [...(flags.get(hash) || []), label]);
  }

  const attempts = history.filter(outgoing);
  const failed = attempts.filter(tx => tx.isError === "1");
  if (failed.length >= 3 && failed.length * 3 >= attempts.length) {
    mark(failed, 20, "Repeated failures", `${failed.length} of ${attempts.length} outgoing attempts failed`);
  }

  const spikes = sent.filter((tx, i) => {
    if (i < 5) return false;
    const prior = sent.slice(Math.max(0, i - 20), i).map(t => BigInt(t.value))
      .sort((a,b) => a < b ? -1 : a > b ? 1 : 0);
    const mid = Math.floor(prior.length / 2);
    const twiceMedian = prior[mid] + prior[Math.floor((prior.length - 1) / 2)];
    return BigInt(tx.value) >= 5n * twiceMedian;
  });
  mark(spikes, 40, "Amount spike", "At least 10 times the median of the previous 5–20 outgoing transfers");

  const burst = new Set();
  let start = 0;
  sent.forEach((tx, i) => {
    while (tx.timeStamp - sent[start].timeStamp > 300) start++;
    const group = sent.slice(start, i + 1);
    if (new Set(group.map(t => t.to.toLowerCase())).size >= 5) {
      group.forEach(t => burst.add(t));
    }
  });
  mark([...burst], 40, "Rapid distribution", "Five or more distinct recipients within five minutes");
  // Observations provide context without changing the score.
  const observations = [];
  function observe(group, label, detail) {
    if (!group.size) return;
    observations.push({ label, detail, count: group.size });
    for (const { hash } of group) flags.set(hash, [...(flags.get(hash) || []), label]);
  }

  const repeats = new Set();
  const resumed = new Set();
  const faster = new Set();
  const recent = new Map();
  const day = 86400;
  const times = history.map(tx => Number(tx.timeStamp));
  const first = times.length ? Math.min(...times) : null;
  const last = times.length ? Math.max(...times) : null;
  const authors = attempts.slice().sort((a,b) => a.timeStamp - b.timeStamp);
  authors.forEach((tx, i) => {
    if (i && tx.timeStamp - authors[i - 1].timeStamp >= 30 * day) resumed.add(tx);
  });

  sent.forEach((tx, i) => {
    const key = tx.to.toLowerCase() + "/" + BigInt(tx.value);
    const group = recent.get(key) || [];
    group.push(tx);
    if (group.length > 3) group.shift();
    if (group.length === 3 && tx.timeStamp - group[0].timeStamp <= 60) {
      group.forEach(row => repeats.add(row));
    }
    recent.set(key, group);

    // Only compare complete windows inside the observed sample.
    const now = Number(tx.timeStamp);
    if (now - first < 8 * day) return;
    const prior = sent.slice(0, i + 1);
    const current = prior.filter(row => now - row.timeStamp < day);
    const baseline = prior.filter(row => now - row.timeStamp >= day &&
      now - row.timeStamp < 8 * day);
    if (baseline.length >= 7 && current.length >= 5 &&
        current.length * 7 >= 3 * baseline.length) {
      current.forEach(row => faster.add(row));
    }
  });
  observe(repeats, "Repeated transfers", "At least three equal amounts sent to one address within 60 seconds.");
  observe(resumed, "Activity resumed", "An outgoing attempt followed a gap of at least 30 days between outgoing attempts.");
  observe(faster, "Faster activity", "At least five sends in 24 hours and at least triple the preceding seven-day daily average, with seven or more baseline sends.");

  const peers = new Set(transfers.map(tx => (outgoing(tx) ? tx.to : tx.from).toLowerCase()));
  const coverage = { first, last, peers: peers.size, sends: sent.length };
  return { transfers, flags, reasons, score, observations, coverage };
}

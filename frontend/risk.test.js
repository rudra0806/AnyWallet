import test from "node:test";
import assert from "node:assert/strict";
import { analyze } from "./src/risk.js";
const rows = Array.from({length: 6}, (_, i) => ({
  hash: String(i), timeStamp: String(i * 60), from: "A", to: "b", value: "100", isError: "0"
}));
test("empty, routine and incoming activity", () => {
  assert.equal(analyze([], "a").score, null);
  assert.equal(analyze(rows, "a").score, 0);
  assert.equal(analyze(rows, "b").score, 0);
});
test("spike uses previous transfers in time order", () => {
  const history = [{...rows[5], value: "1000"}, ...rows.slice(0,5)];
  assert.equal(analyze(history, "a").score, 40);
  assert.equal(analyze(history, "b").score, 0);
});
test("overlapping bursts only count once", () => {
  const history = rows.map(t => ({...t, to: t.hash}));
  assert.equal(analyze(history, "a").score, 40);
  assert.equal(analyze(history, "a").flags.size, 6);
  assert.equal(analyze(history.map(t => ({...t, timeStamp: t.timeStamp * 10})), "a").score, 0);
});
test("failed attempts never count as transferred value", () => {
  const result = analyze(rows.map(t => ({...t, isError: "1"})), "a");
  assert.equal(result.score, 20);
  assert.equal(result.transfers.length, 0);
});

const day = 86400;
function sample(times) {
  return times.map((time, i) => ({...rows[0], hash: String(i), timeStamp: String(time)}));
}

test("repeats respect time, recipient, direction and success", () => {
  const history = sample([0, 30, 60, 61]);
  history[1].to = "B";
  const result = analyze(history.slice().reverse(), "a");
  assert.equal(result.observations[0].count, 4);
  assert.equal(result.coverage.peers, 1);
  assert.equal(result.score, 0);
  assert.equal(analyze(history, "b").flags.size, 0);
  for (const change of [{value:"101"}, {to:"c"}, {isError:"1"}]) {
    assert.equal(analyze([history[0], {...history[1], ...change}, history[2]], "a").flags.size, 0);
  }
  assert.equal(analyze(sample([0, 30, 61]), "a").flags.size, 0);
});

test("incoming activity does not interrupt a gap in outgoing attempts", () => {
  const history = sample([0, day, 30 * day]);
  Object.assign(history[1], {from:"b", to:"a"});
  assert.deepEqual([...analyze(history, "a").flags.keys()], ["2"]);
  assert.equal(analyze(sample([0, 30 * day - 1]), "a").flags.size, 0);
});

test("frequency requires complete windows and enough baseline sends", () => {
  const history = sample([0,1,2,3,4,5,6].map(n => n * day + (n === 0 ? 0 : 60))
    .concat([4,3,2,1,0].map(n => 8 * day - n * 120)));
  const boundary = analyze(history, "a");
  assert.equal(boundary.flags.size, 0);
  history.splice(1, 0, {...history[0], hash: "extra", timeStamp: "1"});
  const result = analyze(history, "a");
  assert.equal(result.observations[0].label, "Faster activity");
  assert.equal(result.flags.size, 5);
  assert.equal(analyze(history.slice(1), "a").flags.size, 0);
  assert.equal(analyze(history.filter((_, i) => i !== 3), "a").flags.size, 0);
});

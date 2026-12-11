import assert from "node:assert/strict";
import test from "node:test";
import { formatSleepDuration, sleepMinutes, sleepSummary } from "../js/sleep-duration.js";

test("sleep duration continues across midnight and includes hours and minutes", () => {
  const start = Date.parse("2026-12-11T23:25:00+05:30");
  const end = Date.parse("2026-12-12T07:00:59+05:30");
  assert.equal(formatSleepDuration(sleepMinutes(start, end)), "7 h 35 min");
});

test("sleep summary handles short sessions and the seven-hour threshold", () => {
  const start = 1_500_000;
  assert.match(sleepSummary(start, start + 1000), /less than 1 min/);
  assert.match(sleepSummary(start, start + 419 * 60_000), /6 h 59 min · below/);
  assert.match(sleepSummary(start, start + 420 * 60_000), /7 h · met/);
});

test("missing or reversed timestamps produce no sleep summary", () => {
  assert.equal(sleepSummary(undefined, 100), "");
  assert.equal(sleepSummary(101, 100), "");
});

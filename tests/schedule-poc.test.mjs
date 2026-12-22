import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker, { cronRecord } from "../workers/schedule-poc/worker.mjs";

const config = JSON.parse(readFileSync(new URL("../workers/schedule-poc/wrangler.jsonc", import.meta.url)));
assert.equal(config.name, "quantlens-schedule-poc");
assert.equal(config.workers_dev, false);
assert.equal(config.preview_urls, false);
assert.deepEqual(config.triggers.crons, ["*/5 * * * *"]);
assert.deepEqual(config.observability, { enabled: true, head_sampling_rate: 1 });
const scheduledTime = Date.parse("2026-12-22T00:30:00Z");
const controller = { cron: config.triggers.crons[0], scheduledTime };
const row = cronRecord(controller, scheduledTime + 1234);
assert.deepEqual(row, {
  event: "SCHEDULE_DIAGNOSTIC", source: "cloudflare", cron: "*/5 * * * *",
  scheduled_at_utc: "2026-12-22T00:30:00.000Z",
  started_at_utc: "2026-12-22T00:30:01.234Z",
  scheduled_at_taipei: "2026-12-22T08:30:00.000+08:00",
  started_at_taipei: "2026-12-22T08:30:01.234+08:00",
  delay_ms: 1234,
});
assert.equal(cronRecord(controller, scheduledTime).delay_ms, 0);
assert.equal(cronRecord(controller, scheduledTime - 100).delay_ms, -100);
assert.throws(() => cronRecord({ scheduledTime: undefined }, scheduledTime), TypeError);
let logged;
const original = console.log;
try {
  console.log = (record) => { logged = record; };
  worker.scheduled(controller);
} finally {
  console.log = original;
}
assert.equal(logged.event, "SCHEDULE_DIAGNOSTIC");
assert.equal(logged.scheduled_at_utc, row.scheduled_at_utc);
assert.ok(Number.isFinite(logged.delay_ms));
console.log("Cloudflare schedule POC tests passed");

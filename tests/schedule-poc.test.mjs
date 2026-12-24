import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cronRecord, dispatchWorkflow, runScheduled } from "../workers/schedule-poc/worker.mjs";

const config = JSON.parse(readFileSync(new URL("../workers/schedule-poc/wrangler.jsonc", import.meta.url)));
const receiver = readFileSync(
  new URL("../.github/workflows/preopen-cloudflare.yml", import.meta.url),
  "utf8",
);
assert.equal(config.name, "quantlens-schedule-poc");
assert.equal(config.workers_dev, false);
assert.equal(config.preview_urls, false);
assert.deepEqual(config.triggers.crons, ["30 0 * * 1-5", "45 9 24 12 *"]);
assert.deepEqual(config.observability, { enabled: true, head_sampling_rate: 1 });
assert.match(receiver, /workflow_dispatch:/);
assert.match(receiver, /cloudflare-preopen/);

const scheduledTime = Date.parse("2026-12-23T00:30:54Z");
const controller = { cron: config.triggers.crons[0], scheduledTime };
const row = cronRecord(controller, scheduledTime + 469);
assert.deepEqual(row, {
  event: "PREOPEN_SCHEDULE",
  source: "cloudflare",
  cron: "30 0 * * 1-5",
  nominal_at_utc: "2026-12-23T00:30:00.000Z",
  scheduled_at_utc: "2026-12-23T00:30:54.000Z",
  started_at_utc: "2026-12-23T00:30:54.469Z",
  nominal_at_taipei: "2026-12-23T08:30:00.000+08:00",
  scheduled_at_taipei: "2026-12-23T08:30:54.000+08:00",
  started_at_taipei: "2026-12-23T08:30:54.469+08:00",
  cron_offset_ms: 54000,
  handler_delay_ms: 469,
});
assert.throws(
  () => cronRecord({ cron: "*/5 * * * *", scheduledTime }, scheduledTime),
  /Unsupported pre-open cron/,
);
assert.throws(() => cronRecord({ scheduledTime: undefined }, scheduledTime), TypeError);

let request;
const successFetch = async (url, init) => {
  request = { url, init };
  return new Response(
    JSON.stringify({
      workflow_run_id: 123,
      html_url: "https://github.com/Aaron629/quantlens/actions/runs/123",
    }),
    { status: 200 },
  );
};
const result = await dispatchWorkflow({ GITHUB_ACTIONS_TOKEN: "test-token" }, successFetch);
assert.match(request.url, /preopen-cloudflare\.yml\/dispatches$/);
assert.equal(request.init.headers.Authorization, "Bearer test-token");
assert.deepEqual(JSON.parse(request.init.body), {
  ref: "main",
  inputs: { source: "cloudflare-preopen" },
});
assert.equal(result.workflow_run_id, 123);

const logs = [];
await runScheduled(controller, { GITHUB_ACTIONS_TOKEN: "test-token" }, {
  now: scheduledTime + 400,
  fetchImpl: successFetch,
  log: (record) => logs.push(record),
});
assert.deepEqual(
  logs.map((record) => record.event),
  ["PREOPEN_SCHEDULE", "GITHUB_WORKFLOW_DISPATCH"],
);
await assert.rejects(
  () => dispatchWorkflow({}, successFetch),
  /Missing GITHUB_ACTIONS_TOKEN/,
);
await assert.rejects(
  () => dispatchWorkflow(
    { GITHUB_ACTIONS_TOKEN: "test-token" },
    async () => new Response("denied", { status: 403 }),
  ),
  /HTTP 403/,
);
const testAt = Date.parse("2026-12-24T09:45:54Z");
const testController = { cron: config.triggers.crons[1], scheduledTime: testAt };
await runScheduled(testController, { GITHUB_ACTIONS_TOKEN: "test-token" }, {
  now: testAt + 400, fetchImpl: successFetch, log: () => {},
});
assert.equal(JSON.parse(request.init.body).inputs.source, "cloudflare-preopen-test");
const noDispatch = () => assert.fail("Expired test must not dispatch");
assert.equal(await runScheduled(testController, {}, {
  now: testAt + 1800000, fetchImpl: noDispatch, log: () => {},
}), null);
const nextYear = Date.parse("2027-12-24T09:45:54Z");
assert.equal(await runScheduled({ ...testController, scheduledTime: nextYear }, {}, {
  now: nextYear + 400, fetchImpl: noDispatch, log: () => {},
}), null);
console.log("Cloudflare pre-open scheduler tests passed");

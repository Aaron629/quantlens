const CRON_EXPRESSION = "30 0 * * 1-5";
const TEST_CRON = "45 9 24 12 *";
const TEST_DATE = "2026-12-24";
const TEST_SOURCE = "cloudflare-preopen-test";
const MINUTE_MS = 60 * 1000;
const DISPATCH_URL = "https://api.github.com/repos/Aaron629/quantlens/actions/workflows/preopen-cloudflare.yml/dispatches";

const taipei = (ms) => new Date(ms + 8 * 3600000).toISOString().replace("Z", "+08:00");

export function cronRecord(controller, now = Date.now()) {
  const scheduled = controller.scheduledTime;
  if (!Number.isFinite(scheduled) || !Number.isFinite(now)) {
    throw new TypeError("Invalid scheduled or execution timestamp");
  }
  if (controller.cron !== CRON_EXPRESSION && controller.cron !== TEST_CRON) {
    throw new TypeError(`Unsupported pre-open cron: ${controller.cron}`);
  }

  const nominal = Math.floor(scheduled / MINUTE_MS) * MINUTE_MS;
  const handlerDelay = now - scheduled;
  return {
    event: "PREOPEN_SCHEDULE",
    source: "cloudflare",
    cron: controller.cron,
    nominal_at_utc: new Date(nominal).toISOString(),
    scheduled_at_utc: new Date(scheduled).toISOString(),
    started_at_utc: new Date(now).toISOString(),
    nominal_at_taipei: taipei(nominal),
    scheduled_at_taipei: taipei(scheduled),
    started_at_taipei: taipei(now),
    cron_offset_ms: scheduled - nominal,
    handler_delay_ms: handlerDelay,
  };
}

export async function dispatchWorkflow(env, fetchImpl = fetch, source = "cloudflare-preopen") {
  if (!env?.GITHUB_ACTIONS_TOKEN) {
    throw new TypeError("Missing GITHUB_ACTIONS_TOKEN Worker secret");
  }

  const response = await fetchImpl(DISPATCH_URL, {
    method: "POST",
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${env.GITHUB_ACTIONS_TOKEN}`,
      "Content-Type": "application/json",
      "X-GitHub-Api-Version": "2026-03-10",
      "User-Agent": "quantlens-preopen-scheduler",
    },
    body: JSON.stringify({
      ref: "main",
      inputs: { source },
    }),
  });

  const text = await response.text();
  let payload = {};
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = {};
    }
  }
  if (!response.ok) {
    throw new Error(`GitHub workflow dispatch failed with HTTP ${response.status}`);
  }

  return {
    event: "GITHUB_WORKFLOW_DISPATCH",
    source: "cloudflare",
    workflow: "preopen-cloudflare.yml",
    dispatch_source: source,
    ref: "main",
    status: response.status,
    workflow_run_id: payload.workflow_run_id ?? null,
    html_url: payload.html_url ?? null,
  };
}

export async function runScheduled(controller, env, options = {}) {
  const now = options.now ?? Date.now();
  const fetchImpl = options.fetchImpl ?? fetch;
  const log = options.log ?? console.log;
  log(cronRecord(controller, now));
  const test = controller.cron === TEST_CRON;
  if (test && (new Date(controller.scheduledTime).toISOString().slice(0, 10) !== TEST_DATE ||
      now < Date.parse(TEST_DATE + "T09:45:00Z") || now >= Date.parse(TEST_DATE + "T10:15:00Z"))) {
    log({ event: "PREOPEN_TEST_SKIPPED", reason: "expired or outside test window" });
    return null;
  }
  const dispatched = await dispatchWorkflow(env, fetchImpl, test ? TEST_SOURCE : "cloudflare-preopen");
  log(dispatched);
  return dispatched;
}

export default {
  scheduled(controller, env) {
    return runScheduled(controller, env);
  },
};

const CRON_EXPRESSION = "*/5 * * * *";
const CRON_INTERVAL_MS = 5 * 60 * 1000;
const DISPATCH_URL = "https://api.github.com/repos/Aaron629/quantlens/actions/workflows/cloudflare-dispatch-test.yml/dispatches";

const taipei = (ms) => new Date(ms + 8 * 3600000).toISOString().replace("Z", "+08:00");

export function cronRecord(controller, now = Date.now()) {
  const scheduled = controller.scheduledTime;
  if (!Number.isFinite(scheduled) || !Number.isFinite(now)) {
    throw new TypeError("Invalid scheduled or execution timestamp");
  }
  if (controller.cron !== CRON_EXPRESSION) {
    throw new TypeError(`Unsupported diagnostic cron: ${controller.cron}`);
  }

  const nominal = Math.floor(scheduled / CRON_INTERVAL_MS) * CRON_INTERVAL_MS;
  const handlerDelay = now - scheduled;
  return {
    event: "SCHEDULE_DIAGNOSTIC",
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
    delay_ms: handlerDelay,
  };
}

export async function dispatchWorkflow(env, fetchImpl = fetch) {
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
      "User-Agent": "quantlens-schedule-poc",
    },
    body: JSON.stringify({
      ref: "main",
      inputs: { source: "cloudflare-schedule-poc" },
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
    workflow: "cloudflare-dispatch-test.yml",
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
  const dispatched = await dispatchWorkflow(env, fetchImpl);
  log(dispatched);
  return dispatched;
}

export default {
  scheduled(controller, env) {
    return runScheduled(controller, env);
  },
};

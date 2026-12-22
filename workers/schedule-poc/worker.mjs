// No network requests, credentials, or production notification logic.
export function cronRecord(controller, now = Date.now()) {
  const planned = controller.scheduledTime;
  if (!Number.isFinite(planned) || !Number.isFinite(now)) {
    throw new TypeError("Invalid scheduled or execution timestamp");
  }

  const taipei = (ms) => new Date(ms + 8 * 3600000).toISOString().replace("Z", "+08:00");
  return {
    event: "SCHEDULE_DIAGNOSTIC",
    source: "cloudflare",
    cron: controller.cron,
    scheduled_at_utc: new Date(planned).toISOString(),
    started_at_utc: new Date(now).toISOString(),
    scheduled_at_taipei: taipei(planned),
    started_at_taipei: taipei(now),
    delay_ms: now - planned,
  };
}

export default {
  scheduled(controller) {
    console.log(cronRecord(controller));
  },
};

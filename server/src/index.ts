import { config } from "./config.js";
import { createApp } from "./app.js";
import { processNotificationJobs } from "./modules/visits/notifications.js";
import { processEvidenceRetention } from "./modules/workspace/retention.js";
import { processScheduledReports } from "./modules/visits/scheduled-reports.js";
import { processBillingRetries } from "./modules/platform/billing-retries.js";
import { disconnectDatabase } from "./db.js";

const server = createApp().listen(config.port, config.host, () => {
  console.log(
    "FieldVisit API listening at http://" + config.host + ":" + config.port,
  );
});

function scheduleJob(name: string, task: () => Promise<unknown>, interval: number) {
  let running = false;
  const timer = setInterval(() => {
    if (running) return;
    running = true;
    void task()
      .catch((error) => console.error(`${name} failed`, error))
      .finally(() => { running = false; });
  }, interval);
  timer.unref();
  return timer;
}

const timers = [
  scheduleJob("Notification job processing", processNotificationJobs, 60_000),
  scheduleJob("Evidence retention processing", processEvidenceRetention, 60 * 60_000),
  scheduleJob("Scheduled report processing", processScheduledReports, 60_000),
  scheduleJob("Billing retry processing", processBillingRetries, 60 * 60_000),
];

let shuttingDown = false;
async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`Received ${signal}; shutting down FieldVisit API.`);
  timers.forEach(clearInterval);
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await disconnectDatabase();
}

process.once("SIGTERM", () => { void shutdown("SIGTERM"); });
process.once("SIGINT", () => { void shutdown("SIGINT"); });

import { config } from "../config.js";
import { connectMongo } from "../db/mongo.js";
import { runReminderJob } from "../modules/planning/application/reminderJob.js";
import { createReminderSender } from "../modules/planning/application/reminderScheduler.js";
import { resolveEmailConfig } from "../emailDelivery.js";

const emailConfig = resolveEmailConfig(config);
if (!emailConfig || !config.MONGODB_URI)
  throw new Error(
    "Email and MongoDB must be configured before running reminders.",
  );
const mongo = await connectMongo();
try {
  const result = await runReminderJob(
    mongo.db,
    createReminderSender(emailConfig, config.WEB_ORIGIN),
    new Date(),
    emailConfig.provider,
  );
  console.log(`Reminder job: ${result.sent} sent, ${result.failed} failed.`);
  if (result.failed) process.exitCode = 1;
} finally {
  await mongo.client.close();
}

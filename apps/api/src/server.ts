import { createApp } from "./app.js";
import { config } from "./config.js";
import { connectMongo } from "./db/mongo.js";
import { createAuth } from "./modules/identity/presentation/auth.js";
import { createMediaStore } from "./media.js";
import { runReminderJob } from "./modules/planning/application/reminderJob.js";
import { resolveEmailConfig } from "./emailDelivery.js";
import {
  createReminderSender,
  startReminderScheduler,
} from "./modules/planning/application/reminderScheduler.js";

const mongo = config.MONGODB_URI ? await connectMongo() : undefined;
let auth: ReturnType<typeof createAuth> | undefined;
if (mongo) {
  try {
    auth = createAuth(mongo.db);
  } catch (error) {
    await mongo.client.close();
    throw error;
  }
}
const app = await createApp({
  auth,
  db: mongo?.db,
  mediaStore: createMediaStore(),
});
let stopReminders: (() => Promise<void>) | undefined;
if (mongo)
  app.addHook("onClose", async () => {
    await stopReminders?.();
    await mongo.client.close();
  });

try {
  await app.listen({ host: config.API_HOST, port: config.API_PORT });
  const emailConfig =
    config.NODE_ENV === "test" ? undefined : resolveEmailConfig(config);
  if (mongo && emailConfig) {
    const send = createReminderSender(emailConfig, config.WEB_ORIGIN);
    stopReminders = startReminderScheduler(
      async () => {
        const result = await runReminderJob(
          mongo.db,
          send,
          new Date(),
          emailConfig.provider,
        );
        if (result.failed)
          app.log.warn(
            { failed: result.failed },
            "Some reminders could not be delivered",
          );
      },
      () => app.log.error("Reminder job failed"),
    );
  }
} catch (error) {
  app.log.error(error, "Failed to start API server");
  await app.close();
  process.exitCode = 1;
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, async () => {
    await app.close();
    process.exit(0);
  });
}

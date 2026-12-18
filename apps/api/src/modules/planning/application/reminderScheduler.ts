import type { ReminderSender } from "./reminderJob.js";
import { createEmailSender, type EmailConfig } from "../../../emailDelivery.js";

export function createReminderSender(
  config: EmailConfig,
  webOrigin: string,
): ReminderSender {
  const send = createEmailSender(config);
  return ({ email, due, idempotencyKey }) =>
    send({
      email,
      idempotencyKey,
      subject: "Đến giờ ôn tập cùng Oboe Journey",
      text: `Bạn có ${due} lượt ôn đến hạn. Mở Oboe Journey để tiếp tục học: ${webOrigin}`,
    });
}

export function startReminderScheduler(
  run: () => Promise<void>,
  onError: () => void,
  intervalMs = 300000,
): () => Promise<void> {
  let current: Promise<void> | undefined;
  let stopped = false;
  const tick = () => {
    if (stopped || current) return;
    current = Promise.resolve()
      .then(run)
      .catch(onError)
      .finally(() => {
        current = undefined;
      });
  };
  const timer = setInterval(tick, intervalMs);
  timer.unref();
  tick();
  return async () => {
    stopped = true;
    clearInterval(timer);
    await current;
  };
}

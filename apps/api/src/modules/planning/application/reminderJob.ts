import { reviewHistory } from "../../review/history.js";
import { createHash, randomUUID } from "node:crypto";
import { MongoServerError, ObjectId, type Db } from "mongodb";
import { dayKey } from "../../review/domain/studyPlan.js";
import type { EmailProvider } from "../../../emailDelivery.js";

export type ReminderSender = (input: {
  email: string;
  idempotencyKey: string;
  due: number;
}) => Promise<void>;
type Settings = {
  _id: string;
  days: number[];
  timezone: string;
  emailReminder?: boolean;
  reminderTime?: string;
  deckPreferences?: { deckId: string; enabled: boolean }[];
};
type ReminderJob = {
  _id: string;
  status: "sending" | "sent" | "failed" | "expired";
  token: string;
  leaseUntil: Date;
  updatedAt: Date;
  recipientHash: string;
  due: number;
  firstAttemptAt: Date;
  provider?: EmailProvider;
};

export function reminderDue(settings: Settings, now: Date): string | null {
  if (
    !settings.emailReminder ||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(settings.reminderTime ?? "")
  )
    return null;
  try {
    const localDay = dayKey(now, settings.timezone);
    const weekday = new Date(`${localDay}T12:00:00Z`).getUTCDay();
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: settings.timezone,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(now);
    const hour = parts.find((part) => part.type === "hour")?.value;
    const minute = parts.find((part) => part.type === "minute")?.value;
    return settings.days.includes(weekday) &&
      `${hour}:${minute}` >= settings.reminderTime!
      ? localDay
      : null;
  } catch {
    return null;
  }
}

export async function runReminderJob(
  db: Db,
  send: ReminderSender,
  now = new Date(),
  provider: EmailProvider = "resend",
): Promise<{ sent: number; failed: number }> {
  const jobs = db.collection<ReminderJob>("reminderJobs");
  const settings = db.collection<Settings>("studySettings");
  let sent = 0;
  let failed = 0;
  for await (const setting of settings.find({ emailReminder: true })) {
    const date = reminderDue(setting, now);
    if (!date) continue;
    const userIds = ObjectId.isValid(setting._id)
      ? [setting._id, new ObjectId(setting._id)]
      : [setting._id];
    const user = await db
      .collection<{
        _id: string | ObjectId;
        email?: string;
        emailVerified?: boolean;
      }>("user")
      .findOne({ _id: { $in: userIds }, emailVerified: true });
    if (!user?.email) continue;
    const disabled = (setting.deckPreferences ?? [])
      .filter((entry) => !entry.enabled)
      .map((entry) => entry.deckId);
    const archived = await db
      .collection<{
        _id: string;
        ownerId: string;
        archived: boolean;
        keepReviews: boolean;
      }>("decks")
      .find(
        { ownerId: setting._id, archived: true, keepReviews: false },
        { projection: { _id: 1 } },
      )
      .toArray();
    const due = await reviewHistory(db).countDue(setting._id, now, [
      ...disabled,
      ...archived.map((item) => item._id),
    ]);
    if (!due) continue;
    const id = createHash("sha256")
      .update(JSON.stringify([setting._id, date]))
      .digest("hex");
    const token = randomUUID();
    let claim: ReminderJob | null;
    try {
      claim = await jobs.findOneAndUpdate(
        {
          _id: id,
          $or: [
            { status: "failed" },
            { status: "sending", leaseUntil: { $lte: now } },
          ],
        },
        {
          $setOnInsert: {
            recipientHash: createHash("sha256")
              .update(user.email)
              .digest("hex"),
            due,
            firstAttemptAt: now,
            provider,
          },
          $set: {
            status: "sending",
            token,
            leaseUntil: new Date(now.getTime() + 300_000),
            updatedAt: now,
          },
        },
        { upsert: true, returnDocument: "after" },
      );
      if (!claim || claim.token !== token) continue;
    } catch (error) {
      if (error instanceof MongoServerError && error.code === 11000) continue;
      throw error;
    }
    try {
      if ((claim.provider ?? "resend") !== provider)
        throw new Error("Email provider changed during retry");
      const retryWindow =
        provider === "brevo" ? 10 * 60 * 1000 : 23 * 60 * 60 * 1000;
      if (now.getTime() - claim.firstAttemptAt.getTime() >= retryWindow) {
        await jobs.updateOne(
          { _id: id, token },
          { $set: { status: "expired", updatedAt: new Date() } },
        );
        failed++;
        continue;
      }
      if (
        claim.recipientHash !==
        createHash("sha256").update(user.email).digest("hex")
      )
        throw new Error("Email changed during retry");
      await send({
        email: user.email,
        idempotencyKey: `study-reminder/${id}`,
        due: claim.due,
      });
      await jobs.updateOne(
        { _id: id, token },
        { $set: { status: "sent", updatedAt: new Date() } },
      );
      sent++;
    } catch {
      await jobs.updateOne(
        { _id: id, token },
        { $set: { status: "failed", updatedAt: new Date() } },
      );
      failed++;
    }
  }
  return { sent, failed };
}

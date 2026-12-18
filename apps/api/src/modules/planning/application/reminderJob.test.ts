import { randomUUID } from "node:crypto";
import { MongoClient, ObjectId } from "mongodb";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { reminderDue, runReminderJob } from "./reminderJob.js";
import { setupProductCollections } from "../../../db/schema.js";

const setting = {
  _id: "user",
  emailReminder: true,
  reminderTime: "20:00",
  timezone: "Asia/Ho_Chi_Minh",
  days: [1],
};
describe("reminder scheduling", () => {
  it("uses the configured local day and time and handles daylight saving", () => {
    expect(reminderDue(setting, new Date("2026-01-05T12:59:00Z"))).toBeNull();
    expect(reminderDue(setting, new Date("2026-01-05T13:00:00Z"))).toBe(
      "2026-01-05",
    );
    expect(
      reminderDue(
        {
          ...setting,
          timezone: "America/New_York",
          days: [0],
          reminderTime: "03:00",
        },
        new Date("2026-03-08T07:00:00Z"),
      ),
    ).toBe("2026-03-08");
    expect(
      reminderDue({ ...setting, timezone: "invalid" }, new Date()),
    ).toBeNull();
  });
});
const uri = process.env.MVP_TEST_MONGODB_URI;
if (uri && !/^mongodb:\/\/(localhost|127\.0\.0\.1)(:27017)?\/?$/.test(uri))
  throw new Error("Tests require local MongoDB.");
describe.skipIf(!uri)("reminder delivery", () => {
  const name = `reminder_${randomUUID().replaceAll("-", "")}_test`;
  let client: MongoClient;
  beforeAll(async () => {
    client = new MongoClient(uri!);
    await client.connect();
  });
  afterAll(async () => {
    if (client) {
      await client.db(name).dropDatabase();
      await client.close();
    }
  });
  it("retries failures, sends once under concurrency, and ignores unverified addresses", async () => {
    const db = client.db(name);
    await setupProductCollections(db);
    const userId = new ObjectId();
    await db.collection("user").insertOne({
      _id: userId,
      email: "test@example.test",
      emailVerified: false,
    });
    await db
      .collection("studySettings")
      .insertOne({ ...setting, _id: userId.toHexString() } as never);
    await db.collection("reviewStates").insertOne({
      userId: userId.toHexString(),
      deckId: "deck",
      cardId: "card",
      direction: "meaning",
      updatedAt: new Date("2026-01-05T12:00:00Z"),
      dueAt: new Date("2026-01-05T12:00:00Z"),
    });
    const now = new Date("2026-01-05T13:00:00Z");
    const sender = vi.fn(async () => {});
    expect(await runReminderJob(db, sender, now)).toEqual({
      sent: 0,
      failed: 0,
    });
    await db
      .collection("user")
      .updateOne({ _id: userId }, { $set: { emailVerified: true } });
    expect(
      await runReminderJob(
        db,
        async () => {
          throw new Error("offline");
        },
        now,
      ),
    ).toEqual({ sent: 0, failed: 1 });
    await Promise.all([
      runReminderJob(db, sender, now),
      runReminderJob(db, sender, now),
    ]);
    expect(sender).toHaveBeenCalledTimes(1);
    expect(sender).toHaveBeenCalledWith(
      expect.objectContaining({
        email: "test@example.test",
        due: 1,
        idempotencyKey: expect.stringMatching(/^study-reminder\//),
      }),
    );
    await runReminderJob(db, sender, now);
    expect(sender).toHaveBeenCalledTimes(1);
  });
  it("does not retry an uncertain send after the Brevo window or across providers", async () => {
    const db = client.db(name);
    const userId = new ObjectId();
    await db.collection("user").insertOne({
      _id: userId,
      email: "second@example.test",
      emailVerified: true,
    });
    await db
      .collection("studySettings")
      .insertOne({ ...setting, _id: userId.toHexString() } as never);
    await db.collection("reviewStates").insertOne({
      userId: userId.toHexString(),
      deckId: "second-deck",
      cardId: "second-card",
      direction: "meaning",
      updatedAt: new Date("2026-01-05T12:00:00Z"),
      dueAt: new Date("2026-01-05T12:00:00Z"),
    });
    const now = new Date("2026-01-05T13:00:00Z");
    const fail = vi.fn(async () => {
      throw new Error("network uncertain");
    });
    await runReminderJob(db, fail, now, "brevo");
    expect(fail).toHaveBeenCalledTimes(1);
    const otherProvider = vi.fn(async () => {});
    await runReminderJob(
      db,
      otherProvider,
      new Date(now.getTime() + 60_000),
      "resend",
    );
    expect(otherProvider).not.toHaveBeenCalled();
    const later = vi.fn(async () => {});
    await runReminderJob(
      db,
      later,
      new Date(now.getTime() + 11 * 60_000),
      "brevo",
    );
    await runReminderJob(
      db,
      later,
      new Date(now.getTime() + 12 * 60_000),
      "brevo",
    );
    expect(later).not.toHaveBeenCalled();
    const expired = await db
      .collection("reminderJobs")
      .findOne({ status: "expired" });
    expect(expired).not.toBeNull();
  });
});

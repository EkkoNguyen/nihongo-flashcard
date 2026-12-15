import { afterEach, describe, expect, it, vi } from "vitest";
import { startReminderScheduler } from "./reminderScheduler.js";

afterEach(() => vi.useRealTimers());
describe("background reminder scheduler", () => {
  it("does not overlap runs and drains in-flight work on shutdown", async () => {
    vi.useFakeTimers();
    let release!: () => void;
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    const job = vi.fn(() => pending);
    const stop = startReminderScheduler(job, vi.fn(), 1000);
    await vi.advanceTimersByTimeAsync(3000);
    expect(job).toHaveBeenCalledTimes(1);
    let done = false;
    const stopping = stop().then(() => {
      done = true;
    });
    await Promise.resolve();
    expect(done).toBe(false);
    release();
    await stopping;
    await vi.advanceTimersByTimeAsync(3000);
    expect(job).toHaveBeenCalledTimes(1);
  });
  it("reports errors and continues later", async () => {
    vi.useFakeTimers();
    const job = vi
      .fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue(undefined);
    const report = vi.fn();
    const stop = startReminderScheduler(job, report, 1000);
    await vi.advanceTimersByTimeAsync(2000);
    expect(report).toHaveBeenCalledOnce();
    expect(job).toHaveBeenCalledTimes(3);
    await stop();
  });
});

import { expect, it, vi } from "vitest";
import { describeApi, useTestApp } from "./testing/useTestApp.js";

describeApi("API readiness", () => {
  const fixture = useTestApp();
  it("checks MongoDB without exposing connection details and recovers", async () => {
    const command = vi.spyOn(Object.getPrototypeOf(fixture.db), "command");
    try {
      command.mockRejectedValueOnce(new Error("private database error"));
      const failure = await fixture.app.inject("/ready");
      expect(failure.statusCode).toBe(503);
      expect(failure.json()).toEqual({ status: "unavailable" });
      const ready = await fixture.app.inject("/ready");
      expect(ready.statusCode).toBe(200);
      expect(ready.json()).toEqual({ status: "ready" });
      expect(ready.headers["cache-control"]).toBe("no-store");
    } finally {
      command.mockRestore();
    }
  });
});

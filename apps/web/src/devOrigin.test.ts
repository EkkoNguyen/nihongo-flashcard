import { describe, expect, it } from "vitest";
import { canonicalLocalUrl } from "./devOrigin.js";

describe("local development origin", () => {
  it("redirects only the equivalent loopback alias and preserves the path", () => {
    expect(
      canonicalLocalUrl(
        "127.0.0.1:5173",
        "/reset-password?token=example",
        "http://localhost:5173",
      ),
    ).toBe("http://localhost:5173/reset-password?token=example");
    expect(
      canonicalLocalUrl("localhost:5173", "/", "http://127.0.0.1:5173"),
    ).toBe("http://127.0.0.1:5173/");
    expect(
      canonicalLocalUrl(
        "localhost:5173",
        "/study",
        "http://192.168.100.102:5173",
      ),
    ).toBe("http://192.168.100.102:5173/study");
  });
  it("does not redirect other hosts, ports or paths", () => {
    expect(
      canonicalLocalUrl("example.test:5173", "/", "http://localhost:5173"),
    ).toBeUndefined();
    expect(
      canonicalLocalUrl("127.0.0.1:3000", "/", "http://localhost:5173"),
    ).toBeUndefined();
    expect(
      canonicalLocalUrl(
        "127.0.0.1:5173",
        "//evil.test",
        "http://localhost:5173",
      ),
    ).toBeUndefined();
    expect(
      canonicalLocalUrl("127.0.0.1:5173", "/", "https://localhost:5173"),
    ).toBeUndefined();
    expect(
      canonicalLocalUrl("localhost:5173", "/", "http://8.8.8.8:5173"),
    ).toBeUndefined();
    expect(
      canonicalLocalUrl(
        "192.168.100.103:5173",
        "/",
        "http://192.168.100.102:5173",
      ),
    ).toBeUndefined();
  });
});

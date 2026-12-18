import { afterEach, describe, expect, it, vi } from "vitest";
import { createRandomId } from "./randomId.js";

afterEach(() => vi.unstubAllGlobals());

describe("createRandomId", () => {
  it("creates an RFC 4122 v4 ID when randomUUID is unavailable", () => {
    vi.stubGlobal("crypto", {
      getRandomValues: (bytes: Uint8Array) => bytes.fill(255),
    });
    expect(createRandomId()).toBe("ffffffff-ffff-4fff-bfff-ffffffffffff");
  });
  it("fails instead of using weak randomness when secure randomness is unavailable", () => {
    vi.stubGlobal("crypto", {});
    expect(() => createRandomId()).toThrow("Secure randomness is unavailable");
  });
});

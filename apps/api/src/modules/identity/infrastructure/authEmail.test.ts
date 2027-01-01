import { describe, expect, it } from "vitest";
import { authEmail } from "./authEmail.js";

describe("account email templates", () => {
  it.each(["verify", "reset"] as const)(
    "renders %s with a safe link and a plain-text alternative",
    (kind) => {
      const url = 'https://example.test/action?token=abc&next="test"';
      const message = authEmail(kind, url);
      expect(message.text).toContain(url);
      expect(message.html).toContain(
        'href="https://example.test/action?token=abc&amp;next=&quot;test&quot;"',
      );
      expect(message.html).toContain(
        kind === "verify" ? "Xác minh email" : "Đặt lại mật khẩu",
      );
      expect(message.text).toContain("bỏ qua email này");
      expect(() => authEmail(kind, "javascript:alert(1)")).toThrow();
    },
  );
});

it("renders both activation proofs in the email", () => {
  const url = "https://example.test/activate#activate=sample";
  const message = authEmail("verify", url, "012340");
  for (const body of [message.text, message.html]) {
    expect(body).toContain("012340");
    expect(body).toContain(url);
    expect(body).toContain("10 phút");
    expect(body).toContain("24 giờ");
  }
});

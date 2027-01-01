import { activateAccount } from "./activation.js";
import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { captureUi } from "./ui-capture.js";

test("resume the same session on another device without replaying reviewed cards", async ({
  browser,
}, testInfo) => {
  const device = {
    viewport: testInfo.project.use.viewport,
    isMobile: testInfo.project.use.isMobile,
    hasTouch: testInfo.project.use.hasTouch,
  };
  const first = await browser.newContext({
    baseURL: "http://127.0.0.1:15173",
    ...device,
  });
  const second = await browser.newContext({
    baseURL: "http://127.0.0.1:15173",
    ...device,
  });
  try {
    const a = await first.newPage();
    const b = await second.newPage();
    const email = `resume-${randomUUID()}@example.test`;
    await a.goto("/");
    await a
      .getByRole("button", { name: "Đăng nhập", exact: true })
      .first()
      .click();
    await a.getByRole("button", { name: "Đăng ký", exact: true }).click();
    await a.getByLabel("Tên của bạn").fill("Người học");
    await a.getByLabel("Email").fill(email);
    await a.getByLabel("Mật khẩu", { exact: true }).fill("test-password-123");
    await a.getByLabel("Xác nhận mật khẩu").fill("test-password-123");
    await a.getByRole("button", { name: "Tạo tài khoản" }).click();
    await activateAccount(a);
    await a.getByRole("button", { name: "Tạo bộ thẻ" }).first().click();
    await a.getByLabel("Tên bộ thẻ").fill("Ôn hai thiết bị");
    await a.getByRole("button", { name: "Lưu bộ thẻ" }).click();
    await a.getByRole("button", { name: "Mở bộ thẻ" }).click();
    for (const [word, meaning] of [
      ["水", "nước"],
      ["猫", "mèo"],
    ]) {
      await a.getByRole("button", { name: "Thêm thẻ" }).first().click();
      await a.getByLabel("Từ tiếng Nhật").fill(word);
      await a.getByLabel("Nghĩa", { exact: true }).fill(meaning);
      await a.getByRole("button", { name: "Lưu thẻ" }).click();
      await expect(a.getByRole("dialog")).toBeHidden();
    }
    await a
      .getByRole("navigation")
      .getByRole("button", { name: "Học tập", exact: true })
      .click();
    await expect(
      a
        .getByRole("article")
        .filter({ hasText: "Ôn hai thiết bị" })
        .getByRole("button"),
    ).toHaveCount(4);
    await captureUi(a, testInfo, "owned-deck-modes");
    await a.getByRole("button", { name: "Từ mới", exact: true }).click();
    await a
      .getByRole("dialog")
      .getByRole("button", { name: "Bắt đầu" })
      .click();
    await expect(a.getByText("水", { exact: true })).toBeVisible();
    await a.getByRole("button", { name: "Thoát", exact: true }).click();
    await b.goto("/");
    await b
      .getByRole("button", { name: "Đăng nhập", exact: true })
      .first()
      .click();
    await b.getByLabel("Email").fill(email);
    await b.getByLabel("Mật khẩu", { exact: true }).fill("test-password-123");
    await b.getByRole("button", { name: "Đăng nhập", exact: true }).click();
    await b
      .getByRole("navigation")
      .getByRole("button", { name: "Thư viện", exact: true })
      .click();
    await b.getByRole("button", { name: "Mở bộ thẻ" }).click();
    await b.getByRole("button", { name: "Ôn tập" }).click();
    const resume = b.getByRole("button", { name: "Tiếp tục phiên học" });
    await expect(resume).toBeEnabled();
    await resume.evaluate((button) =>
      button.scrollIntoView({ block: "center" }),
    );
    await expect(resume).toBeInViewport({ ratio: 1 });
    await captureUi(b, testInfo, "resume-notice");
    b.once("dialog", (dialog) => dialog.dismiss());
    await b.getByRole("button", { name: /Nhớ từ/ }).click();
    await expect(
      b.getByRole("button", { name: "Tiếp tục phiên học" }),
    ).toBeVisible();
    await b.getByRole("button", { name: "Tiếp tục phiên học" }).click();
    await expect(b.getByText("水", { exact: true })).toBeVisible();
    await b.getByRole("button", { name: "Hiện đáp án" }).click();
    await expect(
      b.getByRole("button", { name: "Thoát", exact: true }),
    ).toBeVisible();
    await expect(b.getByRole("navigation")).toBeHidden();
    await captureUi(b, testInfo, "official-answer");
    await b.getByRole("button", { name: "Tốt", exact: true }).click();
    await expect(b.getByText("猫", { exact: true })).toBeVisible();
    await b.getByRole("button", { name: "Chọn chế độ khác" }).click();
    b.once("dialog", (dialog) => dialog.dismiss());
    await b.getByRole("button", { name: /Nhớ từ/ }).click();
    await b.getByRole("button", { name: "Tiếp tục phiên học" }).click();
    await expect(b.getByText("猫", { exact: true })).toBeVisible();
    let releaseSession!: () => void;
    let sessionRequested!: () => void;
    const waiting = new Promise<void>((resolve) => {
      sessionRequested = resolve;
    });
    const release = new Promise<void>((resolve) => {
      releaseSession = resolve;
    });
    // Strict Mode can run the loading effect twice. Hold every session read
    // until we have checked that the stale browser backup cannot be resumed.
    const sessionPath = "**/api/decks/*/session";
    await a.route(sessionPath, async (route) => {
      if (route.request().method() === "GET") {
        sessionRequested();
        await release;
      }
      await route.continue();
    });
    const resumeOnFirst = a.getByRole("button", { name: "Tiếp tục phiên học" });
    try {
      await a
        .getByRole("navigation")
        .getByRole("button", { name: "Thư viện", exact: true })
        .click();
      await a.getByRole("button", { name: "Mở bộ thẻ" }).click();
      await a.getByRole("button", { name: "Ôn tập" }).click();
      await waiting;
      await expect(resumeOnFirst).toBeDisabled();
    } finally {
      releaseSession();
    }
    await expect(resumeOnFirst).toBeEnabled();
    await resumeOnFirst.click();
    await expect(a.getByText("猫", { exact: true })).toBeVisible();
    await expect(a.getByText("水", { exact: true })).toBeHidden();
    await a.getByRole("button", { name: "Hiện đáp án" }).click();
    await a.getByRole("button", { name: "Tốt", exact: true }).click();
    await expect(a.getByRole("heading", { name: "Hoàn thành!" })).toBeVisible();
  } finally {
    await first.close();
    await second.close();
  }
});

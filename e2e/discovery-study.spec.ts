import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { captureUi } from "./ui-capture.js";

test("signed-in learners choose whether to save progress from a starter deck", async ({
  page,
}, testInfo) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: "Đăng nhập", exact: true })
    .first()
    .click();
  await page.getByRole("button", { name: "Đăng ký", exact: true }).click();
  await page.getByLabel("Tên của bạn").fill("Người học");
  await page.getByLabel("Email").fill(`study-${randomUUID()}@example.test`);
  await page.getByLabel("Mật khẩu", { exact: true }).fill("test-password-123");
  await page.getByLabel("Xác nhận mật khẩu").fill("test-password-123");
  await page.getByRole("button", { name: "Tạo tài khoản" }).click();
  await expect(
    page.getByRole("heading", { name: "Bộ thẻ của tôi" }),
  ).toBeVisible();
  await page
    .getByRole("navigation", { name: "Điều hướng chính" })
    .getByRole("button", { name: "Tổng quan" })
    .click();
  await page
    .getByRole("button", { name: /Học ngay/ })
    .first()
    .click();
  const dialog = page.getByRole("dialog", { name: "Lưu tiến độ học" });
  await expect(dialog).toBeVisible();
  await captureUi(page, testInfo, "study-copy-dialog");
  await dialog
    .getByRole("button", { name: "Học thử không lưu tiến độ" })
    .click();
  await expect(page.getByText(/Bạn đang học thử/)).toBeVisible();
  await page.getByRole("button", { name: "Quay lại bộ thẻ" }).click();
  await page
    .getByRole("button", { name: /Học ngay/ })
    .first()
    .click();
  await dialog.getByRole("button", { name: "Tạo bản sao và học" }).click();
  await page.getByRole("button", { name: /Nhớ nghĩa/ }).click();
  await page.getByRole("button", { name: "Hiện đáp án" }).click();
  await page.getByRole("button", { name: "Tốt", exact: true }).click();
  await page.getByRole("button", { name: "Thoát", exact: true }).click();
  await page
    .getByRole("navigation", { name: "Điều hướng chính" })
    .getByRole("button", { name: "Thống kê" })
    .click();
  await expect(page.getByText("Tổng lượt đã lưu").locator("..")).toContainText(
    "1",
  );
});

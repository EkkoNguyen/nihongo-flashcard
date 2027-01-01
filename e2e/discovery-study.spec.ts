import { activateAccount } from "./activation.js";
import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { captureUi } from "./ui-capture.js";

test("signed-in learners choose whether to save progress from a starter deck", async ({
  page,
}, testInfo) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: /Học ngay/ })
    .first()
    .click();
  await page.getByRole("button", { name: /Nhớ nghĩa/ }).click();
  await page.getByRole("button", { name: /Lật thẻ/ }).click();
  await page.getByRole("button", { name: "Thẻ tiếp theo" }).click();
  await expect(page.getByText("2 / 32", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Thoát", exact: true }).click();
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
  await activateAccount(page);
  await expect(
    page.getByRole("heading", { name: "Kế hoạch hôm nay" }),
  ).toBeVisible();
  await page
    .getByRole("navigation", { name: "Điều hướng chính" })
    .getByRole("button", { name: "Cộng đồng" })
    .click();
  await page
    .getByRole("button", { name: "Xem bộ thẻ Từ vựng cơ bản N5" })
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
  const guestResume = page.getByRole("button", { name: "Tiếp tục phiên học" });
  await expect(guestResume).toHaveCount(0);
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
  await page.getByRole("button", { name: "Cộng đồng", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Xem bộ thẻ Từ vựng cơ bản N5" }),
  ).toContainText("Đã lưu");
  await page.getByRole("button", { name: "Menu tài khoản" }).click();
  await page
    .getByRole("group", { name: "Tài khoản" })
    .getByRole("button", { name: "Đăng xuất", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Học tiếng Nhật theo cách của bạn" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: /Học ngay/ })
    .first()
    .click();
  await guestResume.click();
  await expect(
    page.getByRole("button", { name: /水 · Lật thẻ/ }),
  ).toBeVisible();
});

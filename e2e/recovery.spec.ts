import { expect, test } from "@playwright/test";
import { captureUi } from "./ui-capture.js";

test("password recovery presents separate request and reset states", async ({
  page,
}, testInfo) => {
  await page.route("**/api/password-reset-availability", (route) =>
    route.fulfill({ json: { available: true } }),
  );
  await page.route("**/api/auth/request-password-reset", (route) =>
    route.fulfill({ json: { status: true } }),
  );
  await page.route("**/api/auth/reset-password", (route) =>
    route.fulfill({ json: { status: true } }),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await page.getByRole("button", { name: "Quên mật khẩu?" }).click();
  await page.getByLabel("Email").fill("learner@example.test");
  await page.getByRole("button", { name: "Gửi liên kết" }).click();
  await expect(page.getByRole("status")).toContainText(
    "Nếu email này được đăng ký",
  );
  await captureUi(page, testInfo, "recovery-check-email", {
    fullPage: true,
  });
  await page.goto("/reset-password?token=example-test-token");
  await captureUi(page, testInfo, "recovery-reset", {
    fullPage: true,
  });
  await page
    .getByLabel("Mật khẩu mới", { exact: true })
    .fill("changed-password-456");
  await page.getByLabel("Xác nhận mật khẩu mới").fill("changed-password-456");
  await page.getByRole("button", { name: "Đặt lại mật khẩu" }).click();
  await expect(page.getByRole("status")).toContainText(
    "Mật khẩu đã được cập nhật",
  );
  await captureUi(page, testInfo, "recovery-success", {
    fullPage: true,
  });
  expect(new URL(page.url()).searchParams.has("token")).toBe(false);
});

test("invalid recovery links show a separate state and mismatched passwords remain editable", async ({
  page,
}, testInfo) => {
  await page.goto("/reset-password");
  await expect(
    page.getByText("Liên kết không hợp lệ hoặc đã hết hạn."),
  ).toBeVisible();
  await expect(page.getByLabel("Mật khẩu mới", { exact: true })).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Yêu cầu liên kết mới" }),
  ).toBeVisible();
  await captureUi(page, testInfo, "recovery-invalid", {
    fullPage: true,
  });
  await page.route("**/api/auth/reset-password", (route) =>
    route.fulfill({ status: 400, json: { message: "Invalid token" } }),
  );
  await page.goto("/reset-password?token=expired-test-token");
  await page
    .getByLabel("Mật khẩu mới", { exact: true })
    .fill("new-password-123");
  await page.getByLabel("Xác nhận mật khẩu mới").fill("different-password-123");
  await page.getByRole("button", { name: "Đặt lại mật khẩu" }).click();
  await expect(page.getByText("Mật khẩu xác nhận chưa khớp.")).toBeVisible();
  await expect(page.getByLabel("Mật khẩu mới", { exact: true })).toBeVisible();
  await page.getByLabel("Xác nhận mật khẩu mới").fill("new-password-123");
  await page.getByRole("button", { name: "Đặt lại mật khẩu" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Liên kết không hợp lệ hoặc đã hết hạn",
  );
  await expect(page.getByLabel("Mật khẩu mới", { exact: true })).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Yêu cầu liên kết mới" }),
  ).toBeVisible();
});

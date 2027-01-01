import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { activateAccount } from "./activation.js";
import { captureUi } from "./ui-capture.js";

const password = "test-password-123";
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
async function register(page: Page) {
  const email = "transfer-" + randomUUID() + "@example.test";
  await page.goto("/");
  await button(page, "Đăng nhập").first().click();
  await button(page, "Đăng ký").click();
  await page.getByLabel("Tên của bạn").fill("Minh Anh");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Mật khẩu", { exact: true }).fill(password);
  await page.getByLabel("Xác nhận mật khẩu").fill(password);
  await button(page, "Tạo tài khoản").click();
  return email;
}
async function signOut(page: Page) {
  await button(page, "Menu tài khoản").click();
  await button(page, "Đăng xuất").click();
  await expect(
    page.getByRole("heading", { name: "Học tiếng Nhật theo cách của bạn" }),
  ).toBeVisible();
}
async function compare(page: Page, email: string) {
  await button(page, "Liên kết email").click();
  await page.getByLabel("Email").fill(email);
  await button(page, "Đăng nhập bằng tài khoản đã có").click();
  await page.getByLabel("Mật khẩu", { exact: true }).fill(password);
  await button(page, "Đăng nhập").click();
  await expect(
    page.getByRole("heading", { name: "Tiến độ học của bạn" }),
  ).toBeVisible();
  await expect(page.getByRole("radio", { name: /Hợp nhất/ })).toBeVisible();
  await expect(button(page, "Xác nhận")).toBeDisabled();
}
async function prepare(page: Page) {
  const email = await register(page);
  await activateAccount(page);
  await signOut(page);
  await page
    .getByRole("button", { name: /Học ngay/ })
    .first()
    .click();
  await page.getByRole("button", { name: /Nhớ nghĩa/ }).click();
  await page.getByRole("button", { name: /Lật thẻ/ }).click();
  await button(page, "Thẻ tiếp theo").click();
  await expect(page.getByText("2 / 32", { exact: true })).toBeVisible();
  await page.reload();
  await compare(page, email);
  return email;
}
test("cancel preserves guest data and confirmed transfer resumes the next card", async ({
  page,
}, info) => {
  const email = await prepare(page);
  await button(page, "Hủy liên kết").click();
  await compare(page, email);
  await page.getByRole("radio", { name: /Hợp nhất/ }).check();
  await captureUi(page, info, "guest-comparison");
  await button(page, "Xác nhận").click();
  await button(page, "Tiếp tục phiên học").click();
  await expect(page.getByText("2 / 32", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: /水 · Lật thẻ/ }),
  ).toBeVisible();
});
test("keeping account data requires explicit confirmation to discard guest progress", async ({
  page,
}) => {
  await prepare(page);
  await page.getByRole("radio", { name: /Giữ nguyên tài khoản/ }).check();
  await button(page, "Xác nhận").click();
  await button(page, "Quay lại").click();
  await expect(button(page, "Xóa tiến độ khách")).toBeHidden();
  await button(page, "Xác nhận").click();
  await button(page, "Xóa tiến độ khách").click();
  await signOut(page);
  await page.reload();
  await expect(
    page.getByRole("button", { name: /Học ngay/ }).first(),
  ).toBeVisible();
  await expect(button(page, "Liên kết email")).toHaveCount(0);
});
test("failed activation delivery allows changing address without bypassing the original cooldown", async ({
  page,
}, info) => {
  await page.route(
    "**/api/auth/sign-up/email",
    (route) =>
      route.fulfill({
        status: 503,
        json: {
          error: "MAIL_UNAVAILABLE",
          retryAt: new Date(Date.now() + 60000).toISOString(),
        },
      }),
    { times: 1 },
  );
  const email = await register(page);
  await expect(page.getByRole("alert")).toContainText(
    "Chưa thể gửi email kích hoạt",
  );
  const wait = page.getByRole("button", { name: /Thử lại sau/ });
  await expect(wait).toBeDisabled();
  await captureUi(page, info, "activation-retry");
  const field = page.getByLabel("Email");
  await field.fill("other-" + email);
  await expect(page.getByRole("alert")).toBeHidden();
  await expect(button(page, "Tạo tài khoản")).toBeEnabled();
  await field.fill(email);
  await expect(wait).toBeDisabled();
  await field.fill("other-" + email);
  await button(page, "Tạo tài khoản").click();
  await activateAccount(page);
  await expect(button(page, "Menu tài khoản")).toBeVisible();
});
test("activation recovers after a cold start without sending another code", async ({
  page,
}) => {
  await register(page);
  await expect(page.getByLabel("Mã kích hoạt")).toBeVisible();
  let sends = 0;
  page.on("request", (req) => {
    if (
      req.url().endsWith("/sign-up/email") ||
      req.url().endsWith("/activation/resend")
    )
      sends++;
  });
  let ready = false;
  await page.route("**/api/activation/status", (route) =>
    ready
      ? route.continue()
      : route.fulfill({
          status: 502,
          contentType: "text/html",
          body: "Gateway unavailable",
        }),
  );
  await page.reload();
  await expect(page.getByRole("alert")).toContainText(
    "Máy chủ tạm thời chưa sẵn sàng",
  );
  ready = true;
  await button(page, "Thử kết nối lại").click();
  await expect(page.getByLabel("Mã kích hoạt")).toBeVisible();
  expect(sends).toBe(0);
});

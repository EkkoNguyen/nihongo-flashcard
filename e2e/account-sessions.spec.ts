import { activateAccount } from "./activation.js";
import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { captureUi } from "./ui-capture.js";

const menu = (page: Page) =>
  page.getByRole("button", { name: "Menu tài khoản" });

async function accountAction(page: Page, name: string) {
  await menu(page).click();
  await page
    .getByRole("group", { name: "Tài khoản" })
    .getByRole("button", { name, exact: true })
    .click();
}

async function openLogin(page: Page) {
  await page.goto("/");
  await page
    .getByRole("button", { name: "Đăng nhập", exact: true })
    .first()
    .click();
}

async function credentials(page: Page, email: string, password: string) {
  await page.getByRole("textbox", { name: "Email" }).fill(email);
  await page.getByLabel("Mật khẩu", { exact: true }).fill(password);
}

async function signIn(page: Page, email: string, password: string) {
  await credentials(page, email, password);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
}

async function register(page: Page, email: string, password: string) {
  await page.getByRole("button", { name: "Đăng ký", exact: true }).click();
  await page.getByLabel("Tên của bạn").fill("Người học");
  await credentials(page, email, password);
  await page.getByLabel("Xác nhận mật khẩu").fill(password);
  await page.getByRole("button", { name: "Tạo tài khoản" }).click();
  await activateAccount(page);
  await expect(menu(page)).toBeVisible();
}

test("a failed check preserves work, but a different account never inherits it", async ({
  page,
  context,
}) => {
  await openLogin(page);
  await register(page, `owner-${randomUUID()}@example.test`, randomUUID());
  await accountAction(page, "Hồ sơ và cài đặt");
  const draft = page.getByLabel("Tên hiển thị");
  await draft.fill("Bản nháp của chủ cũ");
  const sibling = await context.newPage();
  await sibling.goto("/");
  await expect(menu(sibling)).toBeVisible();
  await accountAction(sibling, "Đăng xuất");
  await expect(
    sibling.getByRole("heading", { name: "Học tiếng Nhật theo cách của bạn" }),
  ).toBeVisible();
  await context.setOffline(true);
  const offline = page.waitForEvent("requestfailed", (request) =>
    request.url().endsWith("/api/auth/get-session"),
  );
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await offline;
  await expect(draft).toHaveValue("Bản nháp của chủ cũ");
  await context.setOffline(false);
  await expect(
    page.getByRole("heading", { name: "Đăng nhập vào Oboe Journey" }),
  ).toBeVisible();
  await expect(draft).toBeHidden();
  const different = `next-${randomUUID()}@example.test`;
  await register(page, different, randomUUID());
  await accountAction(page, "Hồ sơ và cài đặt");
  await expect(page.getByLabel("Email")).toHaveValue(different);
  await expect(draft).toHaveValue("Người học");
});

for (const revoke of [true, false]) {
  test(`password change ${revoke ? "ends" : "keeps"} the other device session`, async ({
    browser,
    page,
    baseURL,
  }, testInfo) => {
    const email = `sessions-${randomUUID()}@example.test`;
    const current = randomUUID();
    const replacement = randomUUID();
    const { viewport, isMobile, hasTouch } = testInfo.project.use;
    const second = await browser.newContext({
      baseURL,
      viewport,
      isMobile,
      hasTouch,
    });
    try {
      const other = await second.newPage();
      await openLogin(page);
      await register(page, email, current);

      await openLogin(other);
      await signIn(other, email, current);
      await expect(menu(other)).toBeVisible();
      await accountAction(page, "Bảo mật");
      const signOut = page.getByRole("checkbox", {
        name: "Đăng xuất khỏi các thiết bị khác",
      });
      await expect(signOut).toBeChecked();
      if (!revoke) await signOut.uncheck();
      const oldField = page.getByLabel("Mật khẩu hiện tại");
      const newField = page.getByLabel("Mật khẩu mới", { exact: true });
      const confirmation = page.getByLabel("Xác nhận mật khẩu mới");
      const update = page.getByRole("button", { name: "Cập nhật mật khẩu" });
      await oldField.fill(current);
      await newField.fill(replacement);
      await confirmation.fill(current);
      await update.click();
      await expect(page.getByRole("alert")).toHaveText(
        "Mật khẩu xác nhận chưa khớp.",
      );
      await other.reload();
      await expect(menu(other)).toBeVisible();

      await accountAction(other, "Hồ sơ và cài đặt");
      const draft = other.getByLabel("Tên hiển thị");
      await draft.fill("Tên chưa lưu");
      if (!revoke) await other.clock.install();
      await confirmation.fill(replacement);
      await update.click();
      const feedback = page.getByRole("status");
      await expect(feedback).toHaveText("Đã cập nhật mật khẩu.");
      for (const input of [oldField, newField, confirmation])
        await expect(input).toHaveValue("");
      await feedback.scrollIntoViewIfNeeded();
      await captureUi(
        page,
        testInfo,
        revoke ? "password-revoke" : "password-keep",
      );

      if (!revoke) {
        await other.clock.fastForward(60_000);
        await expect(draft).toHaveValue("Tên chưa lưu");
        await other.reload();
        await expect(menu(other)).toBeVisible();
        await accountAction(other, "Hồ sơ và cài đặt");
        await draft.fill("Tên chưa lưu");
        await page
          .getByRole("button", {
            name: "Đăng xuất khỏi các thiết bị khác",
            exact: true,
          })
          .click();
        await expect(feedback).toHaveText(
          "Đã đăng xuất khỏi các thiết bị khác.",
        );
        await other.clock.fastForward(60_000);
      } else {
        // Headless Chromium keeps independent contexts focused simultaneously.
        await other.evaluate(() => window.dispatchEvent(new Event("focus")));
      }
      await expect(
        other.getByRole("heading", {
          name: "Đăng nhập vào Oboe Journey",
        }),
      ).toBeVisible();
      await expect(draft).toBeHidden();
      await expect(other.locator("input[readonly][type=email]")).toBeHidden();
      await expect(menu(other)).toHaveCount(0);
      if (revoke) await captureUi(other, testInfo, "session-ended");
      await page.reload();
      await expect(menu(page)).toBeVisible();

      if (!revoke) {
        await other.reload();
        await expect(
          other.getByRole("heading", {
            name: "Học tiếng Nhật theo cách của bạn",
          }),
        ).toBeVisible();
        await openLogin(other);
      }
      await signIn(other, email, current);
      await expect(other.getByRole("alert")).toBeVisible();
      await signIn(other, email, replacement);
      await expect(menu(other)).toBeVisible();
      if (revoke) await expect(draft).toHaveValue("Tên chưa lưu");
    } finally {
      await second.close();
    }
  });
}

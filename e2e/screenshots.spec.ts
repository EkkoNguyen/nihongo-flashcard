import { activateAccount } from "./activation.js";
import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { captureUi } from "./ui-capture.js";

test("capture main guest, authentication and workspace screens", async ({
  page,
}, testInfo) => {
  const capture = async (name: string) => {
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect
      .poll(() =>
        page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
      )
      .toBeLessThanOrEqual(1);
    await captureUi(page, testInfo, `${name}-viewport`);
    await captureUi(page, testInfo, name, {
      fullPage: true,
      style:
        ".workspace-header, .sidebar, .reference-top, .reference-sidebar { visibility: hidden !important; }",
    });
  };
  await page.goto("/");
  await capture("guest-home");
  for (const [button, name] of [
    ["Khám phá", "guest-discover"],
    ["Lịch học", "guest-schedule"],
    ["Thống kê", "guest-stats"],
    ["Tổng quan", "guest-home-return"],
  ]) {
    await page
      .getByRole("navigation", { name: "Điều hướng chính" })
      .getByRole("button", { name: button })
      .click();
    await capture(name);
  }
  await page
    .getByRole("button", { name: /Học ngay/ })
    .first()
    .click();
  await capture("mode-picker");
  for (const [mode, name] of [
    ["Nhớ nghĩa", "meaning"],
    ["Nhớ từ", "word"],
    ["Gõ đáp án", "typing"],
    ["Trắc nghiệm", "multiple"],
  ]) {
    await page.getByRole("button", { name: new RegExp(mode) }).click();
    await capture(`study-${name}`);
    page.once("dialog", (dialog) => void dialog.accept());
    await page.getByRole("button", { name: "Chọn chế độ khác" }).click();
  }
  await page.getByRole("button", { name: "Quay lại bộ thẻ" }).click();
  await page
    .getByRole("button", { name: "Đăng nhập", exact: true })
    .first()
    .click();
  await capture("login");
  await page.getByRole("button", { name: "Quên mật khẩu?" }).click();
  await capture("password-recovery");
  await page.getByRole("button", { name: "Quay lại đăng nhập" }).click();
  await page.getByRole("button", { name: "Đăng ký", exact: true }).click();
  await capture("register");
  await page.getByLabel("Tên của bạn").fill("Người học");
  await page.getByLabel("Email").fill(`screens-${randomUUID()}@example.test`);
  await page.getByLabel("Mật khẩu", { exact: true }).fill("test-password-123");
  await page.getByLabel("Xác nhận mật khẩu").fill("test-password-123");
  await page.getByRole("button", { name: "Tạo tài khoản" }).click();
  await activateAccount(page);
  await expect(
    page.getByRole("heading", { name: "Bộ thẻ của tôi" }),
  ).toBeVisible();
  const accountButton = page.getByRole("button", { name: "Menu tài khoản" });
  await expect(accountButton).toBeVisible();
  await accountButton.click();
  await expect(accountButton).toHaveAttribute("aria-expanded", "true");
  await expect(
    page.getByRole("heading", { name: "Bộ thẻ của tôi" }),
  ).toBeVisible();
  await expect(page.getByRole("group", { name: "Tài khoản" })).toBeVisible();
  const menuBox = await page
    .getByRole("group", { name: "Tài khoản" })
    .boundingBox();
  expect(menuBox).not.toBeNull();
  expect(menuBox!.x).toBeGreaterThanOrEqual(0);
  expect(menuBox!.x + menuBox!.width).toBeLessThanOrEqual(
    page.viewportSize()!.width,
  );
  await capture("account-menu");
  await page.keyboard.press("Escape");
  await expect(accountButton).toBeFocused();
  await expect(accountButton).toHaveAttribute("aria-expanded", "false");
  await accountButton.press("Enter");
  await page.keyboard.press("Tab");
  await expect(
    page
      .getByRole("group", { name: "Tài khoản" })
      .getByRole("button", { name: "Hồ sơ và cài đặt" }),
  ).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(accountButton).toBeFocused();
  await accountButton.click();
  await page.mouse.click(3, 200);
  await expect(page.getByRole("group", { name: "Tài khoản" })).toBeHidden();
  await accountButton.click();
  await page
    .getByRole("group", { name: "Tài khoản" })
    .getByRole("button", { name: "Lịch học và nhắc nhở" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Cài đặt lịch học" }),
  ).toBeVisible();
  await page
    .getByRole("navigation", { name: "Điều hướng chính" })
    .getByRole("button", { name: "Bộ thẻ của tôi" })
    .click();
  await expect(page.locator(".sidebar-footer")).toHaveCount(0);
  await capture("decks");
  for (const [button, title, name] of [
    ["Tổng quan", "Học tiếng Nhật theo cách của bạn", "signed-home"],
    ["Khám phá", "Khám phá bộ thẻ", "signed-discover"],
    ["Bộ thẻ của tôi", "Bộ thẻ của tôi", "decks-return"],
  ]) {
    await page
      .getByRole("navigation", { name: "Điều hướng chính" })
      .getByRole("button", { name: button, exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: title, exact: true }).first(),
    ).toBeVisible();
    await expect(page.locator(".workspace-header")).toHaveCount(1);
    await expect(page.locator(".reference-top")).toHaveCount(0);
    await capture(name);
  }
  for (const [button, name] of [
    ["Lịch học", "schedule"],
    ["Thống kê", "statistics"],
    ["Hồ sơ và cài đặt", "profile"],
    ["Bảo mật", "security"],
  ]) {
    if (name === "profile") {
      await page.getByRole("button", { name: "Menu tài khoản" }).click();
      await page
        .getByRole("group", { name: "Tài khoản" })
        .getByRole("button", { name: "Hồ sơ và cài đặt" })
        .click();
      await expect(
        page.getByRole("button", { name: "Đăng xuất" }),
      ).toBeVisible();
      const actions = page.locator(".security-actions");
      await actions.scrollIntoViewIfNeeded();
      const [settings, logout] = await Promise.all([
        actions
          .getByRole("button", { name: "Mở cài đặt bảo mật" })
          .boundingBox(),
        actions.getByRole("button", { name: "Đăng xuất" }).boundingBox(),
      ]);
      expect(settings).not.toBeNull();
      expect(logout).not.toBeNull();
      expect(
        Math.max(
          logout!.x - settings!.x - settings!.width,
          logout!.y - settings!.y - settings!.height,
        ),
      ).toBeGreaterThanOrEqual(8);
      await captureUi(page, testInfo, "profile-security-actions");
    } else if (name === "security" && testInfo.project.name === "mobile") {
      await page.getByRole("button", { name: "Menu tài khoản" }).click();
      await page
        .getByRole("group", { name: "Tài khoản" })
        .getByRole("button", { name: "Bảo mật" })
        .click();
    } else {
      await page
        .getByRole("navigation", { name: "Điều hướng chính" })
        .getByRole("button", { name: button, exact: true })
        .click();
    }
    const ready: Record<string, string> = {
      schedule: "Cài đặt lịch học",
      statistics: "Hoạt động học theo ngày",
      profile: "Thông tin cá nhân",
      security: "Đổi mật khẩu",
    };
    await expect(
      page.getByRole("heading", { name: ready[name], exact: true }),
    ).toBeVisible();
    await capture(name);
    if (name === "profile") {
      await expect(
        page.getByRole("complementary", { name: "Tóm tắt tài khoản" }),
      ).toBeVisible();
      await page.getByRole("button", { name: "Lịch học và nhắc nhở" }).click();
      await expect(
        page.getByRole("heading", { name: "Cài đặt lịch học", exact: true }),
      ).toBeVisible();
    } else if (name === "security") {
      await page
        .getByRole("button", { name: "Đăng xuất khỏi các thiết bị khác" })
        .scrollIntoViewIfNeeded();
      await captureUi(page, testInfo, "security-session-actions");
    }
  }
});

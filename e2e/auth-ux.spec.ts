import { activateAccount } from "./activation.js";
import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { captureUi } from "./ui-capture.js";

test("registration explains when the email already has an account", async ({
  page,
}) => {
  await page.route("**/api/auth/sign-up/email", (route) =>
    route.fulfill({
      status: 422,
      contentType: "application/json",
      body: JSON.stringify({ code: "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL" }),
    }),
  );
  await page.goto("/");
  await page
    .getByRole("button", { name: "Đăng nhập", exact: true })
    .first()
    .click();
  await page.getByRole("button", { name: "Đăng ký", exact: true }).click();
  await page.getByLabel("Tên của bạn").fill("Người học");
  await page.getByLabel("Email").fill("learner@example.test");
  await page.getByLabel("Mật khẩu", { exact: true }).fill("test-password-123");
  await page.getByLabel("Xác nhận mật khẩu").fill("test-password-123");
  await page.getByRole("button", { name: "Tạo tài khoản" }).click();
  await expect(page.getByRole("alert")).toHaveText(
    "Email này đã có tài khoản. Hãy đăng nhập hoặc đặt lại mật khẩu.",
  );
});

test("registration explains and resolves a password mismatch", async ({
  page,
}) => {
  await page.goto("http://localhost:15173/?source=registration-test");
  await expect(page).toHaveURL(
    "http://127.0.0.1:15173/?source=registration-test",
  );
  await page
    .getByRole("button", { name: "Đăng nhập", exact: true })
    .first()
    .click();
  await page.getByRole("button", { name: "Đăng ký", exact: true }).click();
  await page.getByLabel("Tên của bạn").fill("Người học");
  await page.getByLabel("Email").fill(`auth-ux-${randomUUID()}@example.test`);
  await page
    .getByLabel("Mật khẩu", { exact: true })
    .fill("testing-password-123");
  const confirmation = page.getByLabel("Xác nhận mật khẩu", { exact: true });
  await confirmation.fill("different-password-123");
  await page.getByRole("button", { name: "Tạo tài khoản" }).click();
  await expect(page.getByRole("alert")).toHaveText(
    "Mật khẩu xác nhận chưa khớp.",
  );
  await expect(confirmation).toHaveAttribute("aria-invalid", "true");
  await page.getByRole("button", { name: "Hiện mật khẩu xác nhận" }).click();
  await expect(confirmation).toHaveAttribute("type", "text");
  await confirmation.fill("testing-password-123");
  await expect(page.getByText("Mật khẩu xác nhận chưa khớp.")).toBeHidden();
  await expect(confirmation).not.toHaveAttribute("aria-invalid", "true");
  await page.getByRole("button", { name: "Tạo tài khoản" }).click();
  await activateAccount(page);
  await expect(
    page.getByRole("heading", { name: "Kế hoạch hôm nay" }),
  ).toBeVisible();
});

test("auth typography, header alignment and sticky navigation remain clear", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({
    width: testInfo.project.name === "mobile" ? 390 : 1280,
    height: 600,
  });
  await page.goto("/");
  await page
    .getByRole("button", { name: "Đăng nhập", exact: true })
    .first()
    .click();
  await page.evaluate(() => document.fonts.ready);
  const title = page.getByRole("heading", {
    name: "Đăng nhập vào Oboe Journey",
  });
  await expect(title).toHaveCSS("font-family", /Be Vietnam Pro/);
  const label = page.getByLabel("Email");
  await label.fill("learner@example.test");
  await expect(label).toHaveValue("learner@example.test");
  await label.clear();
  await expect(label).toHaveValue("");
  expect(
    await page.evaluate(() =>
      document.fonts.check('700 16px "Inter Variable"', "Tiếng Việt"),
    ),
  ).toBe(true);
  expect(
    await page.evaluate(() =>
      document.fonts.check('800 16px "Be Vietnam Pro"', "Tiếng Việt"),
    ),
  ).toBe(true);
  const contrast = await page.evaluate(() => {
    const luminance = (value: string) => {
      const channels = value
        .match(/\d+/g)!
        .slice(0, 3)
        .map(Number)
        .map((channel) => {
          const normalized = channel / 255;
          return normalized <= 0.04045
            ? normalized / 12.92
            : ((normalized + 0.055) / 1.055) ** 2.4;
        });
      return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
    };
    const background = luminance(
      getComputedStyle(document.querySelector(".auth-reference-form")!)
        .backgroundColor,
    );
    return [
      ".auth-reference-form .muted",
      ".auth-reference-form .form-stack label",
    ].map((selector) => {
      const foreground = luminance(
        getComputedStyle(document.querySelector(selector)!).color,
      );
      return (
        (Math.max(foreground, background) + 0.05) /
        (Math.min(foreground, background) + 0.05)
      );
    });
  });
  expect(contrast[0]).toBeGreaterThanOrEqual(4.5);
  expect(contrast[1]).toBeGreaterThanOrEqual(4.5);
  const metrics = await page.evaluate(() => {
    const header = document
      .querySelector(".reference-top")!
      .getBoundingClientRect();
    const nav = document
      .querySelector(".reference-sidebar")!
      .getBoundingClientRect();
    const artIcon = document
      .querySelector(".auth-reference-art img")!
      .getBoundingClientRect();
    const art = document
      .querySelector(".auth-reference-art")!
      .getBoundingClientRect();
    return {
      headerTop: header.top,
      headerBottom: header.bottom,
      navTop: nav.top,
      artCenterDifference: Math.abs(
        artIcon.left + artIcon.width / 2 - (art.left + art.width / 2),
      ),
    };
  });
  if (testInfo.project.name === "desktop") {
    expect(metrics.artCenterDifference).toBeLessThan(2);
    expect(Math.abs(metrics.headerBottom - metrics.navTop)).toBeLessThan(2);
  }
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  await expect
    .poll(async () =>
      page
        .locator(".reference-top")
        .evaluate((node) => Math.round(node.getBoundingClientRect().top)),
    )
    .toBe(0);
  await captureUi(page, testInfo, "auth-scroll");
});

test("development localhost alias redirects to the configured web origin", async ({
  request,
}) => {
  const response = await request.get(
    "http://localhost:15173/?source=local-test",
    { maxRedirects: 0, headers: { accept: "text/html" } },
  );
  expect(response.status()).toBe(302);
  expect(response.headers().location).toBe(
    "http://127.0.0.1:15173/?source=local-test",
  );
});

test("study choices clearly show the learner's selection", async ({
  page,
}, testInfo) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: /Học ngay/ })
    .first()
    .click();
  await page.getByRole("button", { name: /Trắc nghiệm/ }).click();
  const choice = page.locator(".choice").first();
  const radio = choice.getByRole("radio");
  await radio.check();
  await expect(radio).toBeChecked();
  await expect(choice).toHaveCSS("border-top-color", "rgb(21, 88, 214)");
  await expect(page.getByText("Chính xác!")).toBeHidden();
  await captureUi(page, testInfo, "study-choice");
});

test("authentication header remains usable on narrow screens", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/");
  await page
    .getByRole("button", { name: "Đăng nhập", exact: true })
    .first()
    .click();
  const layout = await page.evaluate(() => {
    const logo = document
      .querySelector(".reference-logo")!
      .getBoundingClientRect();
    const language = document
      .querySelector(".reference-top .language-picker")!
      .getBoundingClientRect();
    const action = document
      .querySelector(".reference-top .top-login")!
      .getBoundingClientRect();
    return {
      width: document.documentElement.scrollWidth,
      viewport: innerWidth,
      logoRight: logo.right,
      languageLeft: language.left,
      languageRight: language.right,
      actionLeft: action.left,
      actionRight: action.right,
    };
  });
  expect(layout.width).toBeLessThanOrEqual(layout.viewport);
  expect(layout.logoRight).toBeLessThanOrEqual(layout.languageLeft);
  expect(layout.languageRight).toBeLessThanOrEqual(layout.actionLeft);
  expect(layout.actionRight).toBeLessThanOrEqual(layout.viewport);
});

import { activateAccount } from "./activation.js";
import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

test("switch language for guest and signed-in journeys and retain it on reload", async ({
  page,
}) => {
  await page.goto("/");
  const header = page.locator(".reference-top");
  const logo = await header.locator(".reference-logo").boundingBox();
  const picker = await header.getByLabel("Ngôn ngữ giao diện").boundingBox();
  const login = await header
    .getByRole("button", { name: "Đăng nhập" })
    .boundingBox();
  expect(logo && picker && login).toBeTruthy();
  expect(logo!.x + logo!.width).toBeLessThanOrEqual(picker!.x);
  expect(picker!.x + picker!.width).toBeLessThanOrEqual(login!.x);
  expect(login!.x + login!.width).toBeLessThanOrEqual(
    page.viewportSize()!.width,
  );
  await page.getByLabel("Ngôn ngữ giao diện").selectOption("en");
  await expect(
    page.getByRole("heading", { name: "Learn Japanese your way" }),
  ).toBeVisible();
  await expect(page.getByText("Basic N5 vocabulary").first()).toBeVisible();
  await page
    .getByRole("button", { name: /Study now/ })
    .first()
    .click();
  await expect(
    page.getByRole("heading", { name: "Choose a study mode" }),
  ).toBeVisible();
  await page.getByRole("button", { name: /Recall meaning/ }).click();
  await page.getByRole("button", { name: "Show answer" }).click();
  await expect(page.getByText("school", { exact: true })).toBeVisible();
  page.once("dialog", (dialog) => void dialog.accept());
  await page.getByRole("button", { name: "Choose another mode" }).click();
  await page.getByRole("button", { name: "Back to deck" }).click();
  await page.getByRole("button", { name: "Save to library" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Sign in", exact: true })
    .click();
  await page.getByRole("button", { name: "Sign up", exact: true }).click();
  await page.getByLabel("Your name").fill("Learner");
  await page.getByLabel("Email").fill(`locale-${randomUUID()}@example.test`);
  await page
    .getByLabel("Password", { exact: true })
    .fill("testing-password-123");
  await page.getByLabel("Confirm password").fill("testing-password-123");
  await page.getByRole("button", { name: "Create account" }).click();
  await activateAccount(page);
  await expect(page.getByText("school", { exact: true }).first()).toBeVisible();
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: "Schedule", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Study settings" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Account menu" }).click();
  await page
    .getByRole("group", { name: "Account" })
    .getByRole("button", { name: "Profile and settings" })
    .click();
  await page
    .getByRole("main")
    .getByLabel("Interface language")
    .selectOption("vi");
  await expect(
    page.getByRole("heading", { name: "Thông tin cá nhân" }),
  ).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Menu tài khoản" }).click();
  await page
    .getByRole("group", { name: "Tài khoản" })
    .getByRole("button", { name: "Hồ sơ và cài đặt" })
    .click();
  await expect(
    page.getByRole("main").getByLabel("Ngôn ngữ giao diện"),
  ).toHaveValue("vi");
});

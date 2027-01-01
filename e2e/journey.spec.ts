import { activateAccount } from "./activation.js";
import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { captureUi } from "./ui-capture.js";

test("signed workspace retains scheduled sessions, private practice and archive choices", async ({
  page: a,
}, testInfo) => {
  const nav = a.getByRole("navigation", { name: "Điều hướng chính" });
  const go = async (name: string) =>
    nav.getByRole("button", { name, exact: true }).click();
  const button = (name: string) => a.getByRole("button", { name, exact: true });
  const dialog = a.getByRole("dialog");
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
  await expect(nav.getByRole("button")).toHaveText([
    "Hôm nay",
    "Học tập",
    "Thư viện",
    "Cộng đồng",
    "Lịch học",
    "Thống kê",
  ]);
  await expect(nav.locator('[aria-current="page"]')).toHaveText("Hôm nay");
  await expect(a.locator(".j-plan")).toBeVisible();
  await expect(a.locator(".j-banner")).toHaveCSS(
    "background-color",
    "rgb(21, 88, 214)",
  );
  const plan = (await a.locator(".j-plan").boundingBox())!;
  const goal = (await a.locator(".j-goal").boundingBox())!;
  if (testInfo.project.name === "mobile")
    expect(goal.y).toBeGreaterThanOrEqual(plan.y + plan.height);
  else expect(goal.x).toBeGreaterThanOrEqual(plan.x + plan.width);
  await expect(a.getByText("Học với tư cách khách")).toBeHidden();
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

  await go("Học tập");
  await expect(a.locator(".j-suggestion")).toBeVisible();
  await go("Lịch học");
  await button("Thêm buổi học").click();
  await button("T7").click();
  await button("CN").click();
  await button("Lưu lịch").click();
  await expect(dialog).toBeHidden();
  await a.reload();
  await expect(a.locator(".j-banner")).toContainText("20:00");
  await expect(a.locator(".j-plan")).toContainText("Ôn hai thiết bị");
  await captureUi(a, testInfo, "planned-home");
  await go("Học tập");
  await expect(a.locator(".j-suggestion")).toHaveCount(0);
  await button("Luyện tự do").click();
  await dialog.getByLabel("Chế độ").selectOption("multiple");
  await dialog.getByLabel("Chiều câu hỏi").selectOption("reverse");
  await button("Bắt đầu").click();
  await expect(a.getByRole("heading", { name: "nước" })).toBeVisible();
  for (const answer of ["猫", "猫", "水"]) {
    await a.getByRole("radio", { name: answer }).check();
    await button("Xác nhận").click();
    await button("Tiếp tục").click();
  }
  await expect(
    a.getByRole("heading", { name: "Đã hoàn thành luyện tập" }),
  ).toBeVisible();
  await expect(a.locator(".j-result").filter({ hasText: "水" })).toContainText(
    "Sai 1 lần",
  );
  await expect(a.getByText("2/2", { exact: true })).toBeHidden();
  await captureUi(a, testInfo, "retry-summary");
  await button("Hoàn tất").click();
  await go("Hôm nay");
  await button("Bắt đầu học").click();
  await expect(a.getByText("水", { exact: true })).toBeVisible();
  await button("Thoát").click();
  await a.reload();
  await expect(a.locator(".j-plan")).toContainText("Đang học");
  await expect(a.locator(".j-banner")).toContainText("Đang học");
  await expect(a.locator(".j-home")).toContainText("0 / 20");
  await go("Thư viện");
  await button("Tùy chọn Ôn hai thiết bị").click();
  await button("Ghim").click();
  await expect(dialog).toBeHidden();
  await button("Tùy chọn Ôn hai thiết bị").click();
  await expect(button("Bỏ ghim")).toBeVisible();
  await button("Lưu trữ").click();
  await dialog.getByLabel("Tiếp tục nhận lịch ôn").uncheck();
  await button("Xác nhận").click();
  await expect(dialog).toBeHidden();
  await a.reload();
  await expect(a.locator(".j-plan")).not.toContainText("Ôn hai thiết bị");
  await go("Thư viện");
  await button("Đã lưu trữ").click();
  await button("Tùy chọn Ôn hai thiết bị").click();
  await button("Khôi phục").click();
  await expect(dialog).toBeHidden();
  await go("Hôm nay");
  await button("Tiếp tục học").click();
  await expect(a.getByRole("button", { name: "水 · Lật thẻ" })).toBeVisible();
  const submissions: string[] = [];
  a.on("request", (req) => {
    if (req.method() === "POST" && req.url().endsWith("/reviews"))
      submissions.push(req.postDataJSON().rating);
  });
  await button("Hiện đáp án").click();
  await button("Học lại").click();
  await expect(button("猫 · Lật thẻ")).toBeVisible();
  await button("Hiện đáp án").click();
  await button("Khó").click();
  await expect(a.getByRole("heading", { name: "Củng cố" })).toBeVisible();
  for (const word of ["水", "猫"]) {
    await expect(
      a.getByRole("heading", { name: word, exact: true }),
    ).toBeVisible();
    await button("Hiện đáp án").click();
    await button("Đã nhớ").click();
  }
  await expect(a.getByRole("heading", { name: "Hoàn thành!" })).toBeVisible();
  expect(submissions).toEqual(["again", "hard"]);
});

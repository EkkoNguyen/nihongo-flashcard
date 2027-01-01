import { activateAccount } from "./activation.js";
import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { captureUi } from "./ui-capture.js";

test("preview mapped CSV rows and import valid cards", async ({
  page,
}, testInfo) => {
  await page.addInitScript(() => {
    Object.defineProperty(window.crypto, "randomUUID", {
      value: undefined,
      configurable: true,
    });
  });
  await page.goto("/");
  await page
    .getByRole("button", { name: "Đăng nhập", exact: true })
    .first()
    .click();
  await page.getByRole("button", { name: "Đăng ký", exact: true }).click();
  await page.getByLabel("Tên của bạn").fill("Người nhập thẻ");
  await page.getByLabel("Email").fill(`import-${randomUUID()}@example.test`);
  await page.getByLabel("Mật khẩu", { exact: true }).fill("test-password-123");
  await page.getByLabel("Xác nhận mật khẩu").fill("test-password-123");
  await page.getByRole("button", { name: "Tạo tài khoản" }).click();
  await activateAccount(page);
  await page.getByRole("button", { name: "Tạo bộ thẻ" }).first().click();
  await page.getByLabel("Tên bộ thẻ").fill("Nhập thử");
  await page.getByRole("button", { name: "Lưu bộ thẻ" }).click();
  await page.getByRole("button", { name: "Nhập file" }).click();
  await page.getByLabel("Chọn tệp CSV").setInputFiles({
    name: "mau.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("Từ tiếng Nhật,Nghĩa,Cách đọc\n水,nước,みず\n"),
  });
  await expect(page.getByLabel("Cột cách đọc (tùy chọn)")).toHaveValue("2");
  await page.getByLabel("Chọn tệp CSV").setInputFiles({
    name: "tu-vung.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      'nghia,nhat,doc\n"nước, đồ uống",水,みず\nkhông có từ,,\nmèo,猫,ねこ\n',
    ),
  });
  const japanese = page.getByLabel("Cột từ tiếng Nhật");
  await japanese.click();
  await page.keyboard.press("Escape");
  await expect(japanese).toBeVisible();
  await japanese.selectOption("1");
  await page.getByLabel("Cột nghĩa").selectOption("0");
  await expect(page.getByLabel("Cột cách đọc (tùy chọn)")).toHaveValue("2");
  await expect(page.getByText("2 dòng hợp lệ · 1 dòng lỗi")).toBeVisible();
  await captureUi(page, testInfo, "import-preview", {
    fullPage: true,
  });
  await expect(page.getByText(/Dòng thiếu từ hoặc nghĩa/)).toContainText("3");
  let interruptOnce = true;
  await page.route("**/api/decks/*/import", async (route) => {
    if (interruptOnce && route.request().method() === "POST") {
      interruptOnce = false;
      await route.fetch();
      await route.abort("connectionreset");
    } else await route.continue();
  });
  await page.getByRole("button", { name: "Nhập 2 thẻ" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Chưa xác nhận được kết quả",
  );
  await expect(page.getByRole("alert")).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button", { name: "Thử lại" })).toBeInViewport({
    ratio: 1,
  });
  await captureUi(page, testInfo, "import-error");
  await page.getByRole("button", { name: "Thử lại" }).click();
  await expect(page.getByRole("status")).toHaveText("Đã nhập 2 thẻ.");
  await page.getByRole("button", { name: "Đóng", exact: true }).click();
  await expect(page.getByText("nước, đồ uống")).toBeVisible();
  await expect(page.getByText("猫", { exact: true })).toBeVisible();
  await expect(page.getByText("猫", { exact: true })).toHaveCount(1);
});

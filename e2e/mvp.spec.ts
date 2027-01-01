import { activateAccount } from "./activation.js";
import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { captureUi } from "./ui-capture.js";

test("learner creates a deck and studies its cards", async ({
  page,
}, testInfo) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Đăng nhập" }).first().click();
  await page.getByRole("button", { name: "Đăng ký" }).click();
  await page.getByLabel("Tên của bạn").fill("Người học");
  await page.getByLabel("Email").fill(`learner-${randomUUID()}@example.test`);
  await page.getByLabel("Mật khẩu", { exact: true }).fill("test-password-123");
  await page.getByLabel("Xác nhận mật khẩu").fill("test-password-123");
  await page.getByRole("button", { name: "Tạo tài khoản" }).click();
  await activateAccount(page);
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Thư viện", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Bộ thẻ của tôi" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Tạo bộ thẻ" }).first().click();
  await page.getByLabel("Tên bộ thẻ").fill("Từ vựng N5");
  await page.getByLabel("Trình độ JLPT (không bắt buộc)").selectOption("N5");
  await page.getByRole("button", { name: "Lưu bộ thẻ" }).click();
  await captureUi(page, testInfo, "decks", {
    fullPage: true,
  });
  await page.getByRole("button", { name: "Mở bộ thẻ" }).click();
  await page.getByRole("button", { name: "Thêm thẻ" }).first().click();
  await page.getByLabel("Từ tiếng Nhật").fill("水");
  await page.getByLabel("Cách đọc").fill("みず");
  await page.getByLabel("Nghĩa", { exact: true }).fill("nước");
  await page.getByLabel("Ví dụ tiếng Nhật").fill("水を飲みます。");
  await page.getByLabel("Dịch nghĩa ví dụ").fill("Tôi uống nước.");
  await page.getByRole("button", { name: "Lưu thẻ" }).click();
  await page.getByRole("button", { name: "Sửa 水" }).click();
  await page.getByLabel("Nghĩa", { exact: true }).fill("nước uống");
  await page.getByRole("button", { name: "Lưu thẻ" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.getByText("nước uống")).toBeVisible();
  await page
    .getByRole("button", { name: "Thư viện", exact: true })
    .first()
    .click();
  await page.getByLabel("Tìm bộ thẻ của tôi").fill("không khớp");
  await expect(page.getByText("Không tìm thấy bộ thẻ phù hợp.")).toBeVisible();
  await page.getByLabel("Tìm bộ thẻ của tôi").fill("");
  await page
    .getByRole("combobox", { name: "Trình độ JLPT", exact: true })
    .selectOption("N5");
  await page
    .getByRole("combobox", { name: "Loại thẻ", exact: true })
    .selectOption("vocabulary");
  await expect(
    page.getByRole("article").filter({ hasText: "Từ vựng N5" }),
  ).toContainText("0/1");
  await page.getByRole("button", { name: "Mở bộ thẻ" }).click();
  await expect(page.getByText("nước uống", { exact: true })).toBeVisible();
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Thư viện", exact: true })
    .click();
  await page
    .getByRole("combobox", { name: "Trình độ JLPT", exact: true })
    .selectOption("");
  await page
    .getByRole("combobox", { name: "Loại thẻ", exact: true })
    .selectOption("");
  await page.getByRole("button", { name: "Tạo bộ thẻ" }).first().click();
  await page.getByLabel("Tên bộ thẻ").fill("Bộ thẻ khác");
  await page.getByRole("button", { name: "Lưu bộ thẻ" }).click();
  await page
    .getByRole("article")
    .filter({ hasText: "Bộ thẻ khác" })
    .getByRole("button", { name: "Mở bộ thẻ" })
    .click();
  await page.getByRole("button", { name: "Thêm thẻ" }).first().click();
  await page.getByLabel("Từ tiếng Nhật").fill("猫");
  await page.getByLabel("Nghĩa", { exact: true }).fill("mèo");
  await page.getByRole("button", { name: "Lưu thẻ" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await page.reload();
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Thư viện", exact: true })
    .click();
  await page
    .getByRole("article")
    .filter({ hasText: "Từ vựng N5" })
    .getByRole("button", { name: "Mở bộ thẻ" })
    .click();
  await expect(page.getByText("水")).toBeVisible();
  await page.getByRole("button", { name: "Ôn tập" }).click();
  await page.getByRole("button", { name: /Nhớ nghĩa/ }).click();
  await page.getByRole("button", { name: "Thoát", exact: true }).click();
  await page.reload();
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Thư viện", exact: true })
    .click();
  await page
    .getByRole("article")
    .filter({ hasText: "Từ vựng N5" })
    .getByRole("button", { name: "Mở bộ thẻ" })
    .click();
  await page.getByRole("button", { name: "Ôn tập" }).click();
  await page.getByRole("button", { name: "Tiếp tục phiên học" }).click();
  await expect(page.getByText("水", { exact: true })).toBeVisible();
  await expect(page.getByText("nước uống")).toBeHidden();
  await expect(page.getByText("水を飲みます。")).toBeHidden();
  await expect(page.getByText("Tôi uống nước.")).toBeHidden();
  const reveal = page.getByRole("button", { name: "Hiện đáp án" });
  await reveal.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("nước uống")).toBeVisible();
  await expect(page.getByText("水を飲みます。")).toBeVisible();
  await expect(page.getByText("Tôi uống nước.")).toBeVisible();
  await expect(page.getByText("mèo")).toBeHidden();
  await captureUi(page, testInfo, "study-revealed", {
    fullPage: true,
    animations: "disabled",
  });
  await page.route(
    "**/cards/*/reviews",
    async (route) => {
      await route.fetch();
      await route.abort("failed");
    },
    { times: 1 },
  );
  await page.getByRole("button", { name: "Tốt", exact: true }).click();
  await expect(
    page
      .getByText("Không thể lưu đánh giá. Hãy thử lại cùng mức đánh giá.")
      .first(),
  ).toBeVisible();
  await page.reload();
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Thư viện", exact: true })
    .click();
  await page
    .getByRole("article")
    .filter({ hasText: "Từ vựng N5" })
    .getByRole("button", { name: "Mở bộ thẻ" })
    .click();
  await page.getByRole("button", { name: "Ôn tập" }).click();
  await expect(
    page.getByText("Phiên trước không còn thẻ chưa hoàn tất.", {
      exact: false,
    }),
  ).toBeVisible();
  await page.getByRole("button", { name: /Nhớ nghĩa/ }).click();
  await expect(
    page.getByRole("heading", { name: "Chưa có lượt trong kế hoạch" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Quay lại bộ thẻ" }).click();
  await page.getByRole("button", { name: "Thống kê", exact: true }).click();
  await expect(page.getByText("Tổng lượt đã lưu").locator("..")).toContainText(
    "1",
  );
  await expect(page.getByText("Từ vựng N5").first()).toBeVisible();
  await page.getByLabel("Khoảng thời gian").selectOption("30");
  await expect(page.getByText("1 / 30")).toBeVisible();
  await page.getByLabel("Khoảng thời gian").selectOption("7");
  await captureUi(page, testInfo, "statistics", {
    fullPage: true,
    style: ".workspace-header, .sidebar { visibility: hidden !important; }",
  });
  await page.getByRole("button", { name: "Lịch học", exact: true }).click();
  await page.getByLabel("Mục tiêu mỗi ngày").fill("35");
  await page.getByText("Bộ thẻ và mức ưu tiên", { exact: true }).click();
  await page.getByLabel("Bộ thẻ khác", { exact: true }).uncheck();
  await page.getByLabel("Nhắc khi mở ứng dụng nếu có lượt đến hạn").check();
  await page.getByRole("button", { name: "Lưu cài đặt" }).click();
  await expect(page.getByRole("status")).toHaveText("Đã lưu cài đặt lịch học.");
  await page.reload();
  await page.getByRole("button", { name: "Lịch học", exact: true }).click();
  await expect(page.getByLabel("Mục tiêu mỗi ngày")).toHaveValue("35");
  await page.getByText("Bộ thẻ và mức ưu tiên", { exact: true }).click();
  await expect(
    page.getByLabel("Bộ thẻ khác", { exact: true }),
  ).not.toBeChecked();
  await expect(
    page.getByText("Không có lượt trong kế hoạch đề xuất.", { exact: false }),
  ).toBeVisible();
  await page.getByText("Bộ thẻ và mức ưu tiên", { exact: true }).click();
  await page.getByLabel("Ngày ôn tập").fill("2099-01-01");
  await expect(page.getByText("1 lượt", { exact: true })).toBeVisible();
  await captureUi(page, testInfo, "schedule", {
    fullPage: true,
    style: ".workspace-header, .sidebar { visibility: hidden !important; }",
  });
  await page.route("**/api/reviews", async (route) => {
    if (route.request().method() === "GET")
      await route.fulfill({
        json: [{ dueAt: "2000-01-01T00:00:00.000Z", events: [] }],
      });
    else await route.continue();
  });
  await page.getByRole("button", { name: "Xem bộ thẻ" }).click();
  await expect(
    page.getByText("Bạn có 1 lượt ôn đến hạn trong ngày học."),
  ).toBeVisible();
  await page.unroute("**/api/reviews");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Xóa 水" }).click();
  await expect(
    page.getByRole("heading", { name: "Chưa có thẻ nào" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Thư viện", exact: true })
    .first()
    .click();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Tùy chọn Từ vựng N5" }).click();
  await page.getByRole("button", { name: "Xóa bộ thẻ" }).click();
  await expect(
    page.getByRole("article").filter({ hasText: "Bộ thẻ khác" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Menu tài khoản" }).click();
  await page
    .getByRole("group", { name: "Tài khoản" })
    .getByRole("button", { name: "Hồ sơ và cài đặt" })
    .click();
  await page.getByLabel("Tên hiển thị").fill("Người học mới");
  await page.getByRole("button", { name: "Lưu thay đổi" }).click();
  await expect(page.getByRole("status")).toHaveText("Đã lưu hồ sơ.");
  await page.reload();
  await page.getByRole("button", { name: "Menu tài khoản" }).click();
  await page
    .getByRole("group", { name: "Tài khoản" })
    .getByRole("button", { name: "Hồ sơ và cài đặt" })
    .click();
  await expect(page.getByLabel("Tên hiển thị")).toHaveValue("Người học mới");
  await expect(page.getByLabel("Email")).toHaveAttribute("readonly", "");
  await page.getByRole("button", { name: "Mở cài đặt bảo mật" }).click();
  await page.getByLabel("Mật khẩu hiện tại").fill("test-password-123");
  await page
    .getByLabel("Mật khẩu mới", { exact: true })
    .fill("changed-password-456");
  await page.getByLabel("Xác nhận mật khẩu mới").fill("changed-password-456");
  await page.getByRole("button", { name: "Cập nhật mật khẩu" }).click();
  await expect(page.getByRole("status")).toContainText("Đã cập nhật mật khẩu");
  await page.getByRole("button", { name: "Menu tài khoản" }).click();
  await page
    .getByRole("group", { name: "Tài khoản" })
    .getByRole("button", { name: "Đăng xuất", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Học tiếng Nhật theo cách của bạn" }),
  ).toBeVisible();
});

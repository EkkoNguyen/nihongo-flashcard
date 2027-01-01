import { activateAccount } from "./activation.js";
import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { captureUi } from "./ui-capture.js";

test("publish, study as guest and save an independent community copy", async ({
  page,
}, testInfo) => {
  const title = `Bộ chia sẻ ${randomUUID()}`;
  const signup = async (email: string) => {
    await page.getByRole("button", { name: "Đăng ký", exact: true }).click();
    await page.getByLabel("Tên của bạn").fill("Người học");
    await page.getByLabel("Email").fill(email);
    await page
      .getByLabel("Mật khẩu", { exact: true })
      .fill("test-password-123");
    await page.getByLabel("Xác nhận mật khẩu").fill("test-password-123");
    await page.getByRole("button", { name: "Tạo tài khoản" }).click();
    await activateAccount(page);
  };
  await page.goto("/");
  await page
    .getByRole("button", { name: "Đăng nhập", exact: true })
    .first()
    .click();
  await signup(`publisher-${randomUUID()}@example.test`);
  await page.getByRole("button", { name: "Tạo bộ thẻ" }).first().click();
  await page.getByLabel("Tên bộ thẻ").fill(title);
  await page.getByLabel("Trình độ JLPT (không bắt buộc)").selectOption("N5");
  await page.getByRole("button", { name: "Lưu bộ thẻ" }).click();
  await page.getByRole("button", { name: "Mở bộ thẻ" }).click();
  await page.getByRole("button", { name: "Thêm thẻ" }).first().click();
  await page.getByLabel("Từ tiếng Nhật").fill("猫");
  await page.getByLabel("Nghĩa", { exact: true }).fill("mèo");
  await page.getByRole("button", { name: "Lưu thẻ" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await page.getByRole("button", { name: "Công khai bộ thẻ" }).click();
  const publishDialog = page.getByRole("dialog", { name: "Chia sẻ bộ thẻ" });
  await publishDialog
    .getByLabel("Hiển thị tên hồ sơ của tôi với tư cách tác giả")
    .check();
  await publishDialog.getByRole("button", { name: "Công khai bộ thẻ" }).click();
  await expect(
    page.getByRole("button", { name: "Ngừng công khai" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Menu tài khoản" }).click();
  await page
    .getByRole("group", { name: "Tài khoản" })
    .getByRole("button", { name: "Đăng xuất", exact: true })
    .click();
  await page
    .getByRole("navigation", { name: "Điều hướng chính" })
    .getByRole("button", { name: "Khám phá" })
    .click();
  const community = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Khám phá bộ thẻ" }) });
  await page.getByLabel("Tìm bộ thẻ").fill(title);
  await page
    .getByRole("combobox", { name: "Trình độ JLPT", exact: true })
    .selectOption("N4");
  await expect(
    community.getByText("Không tìm thấy bộ thẻ phù hợp."),
  ).toBeVisible();
  await page
    .getByRole("combobox", { name: "Trình độ JLPT", exact: true })
    .selectOption("N5");
  await page
    .getByRole("combobox", { name: "Loại thẻ", exact: true })
    .selectOption("vocabulary");
  await community.getByRole("button", { name: `Xem bộ thẻ ${title}` }).click();
  await expect(community.getByText("Tác giả: Người học").first()).toBeVisible();
  await expect(community.getByText("猫", { exact: true })).toBeVisible();
  await captureUi(page, testInfo, "community-deck", {
    fullPage: true,
  });
  await community.getByRole("button", { name: "Học ngay" }).click();
  await page.getByRole("button", { name: /Nhớ nghĩa/ }).click();
  await page.getByRole("button", { name: "Hiện đáp án" }).click();
  await expect(page.getByRole("heading", { name: "mèo" })).toBeVisible();
  await captureUi(page, testInfo, "flipped-card", {
    animations: "disabled",
  });
  await page.getByRole("button", { name: "Thoát", exact: true }).click();
  await community.getByRole("button", { name: "Lưu vào thư viện" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Đăng nhập", exact: true })
    .click();
  await signup(`downloader-${randomUUID()}@example.test`);
  await expect(
    page.getByRole("heading", { name: title }).first(),
  ).toBeVisible();
  await expect(page.getByText("猫", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Cộng đồng", exact: true }).click();
  await page.getByLabel("Tìm bộ thẻ").fill(title);
  const shared = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Khám phá bộ thẻ" }) });
  await shared.getByRole("button", { name: `Xem bộ thẻ ${title}` }).click();
  await shared.getByRole("button", { name: "Báo cáo bộ thẻ" }).click();
  await shared.getByLabel("Lý do báo cáo").selectOption("spam");
  await shared.getByLabel(/Chi tiết/).fill("Nội dung không phù hợp");
  await shared.getByRole("button", { name: "Gửi báo cáo" }).click();
  await expect(shared.getByRole("status")).toHaveText(
    "Đã gửi báo cáo để kiểm tra.",
  );
  await shared.getByRole("button", { name: "Học ngay" }).click();
  await page
    .getByRole("dialog", { name: "Lưu tiến độ học" })
    .getByRole("button", { name: "Tạo bản sao và học" })
    .click();
  await page.getByRole("button", { name: /Nhớ nghĩa/ }).click();
  await page.getByRole("button", { name: "Hiện đáp án" }).click();
  await page.getByRole("button", { name: "Tốt", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Hoàn thành!" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Quay lại bộ thẻ" }).click();
  await page
    .getByRole("navigation", { name: "Điều hướng chính" })
    .getByRole("button", { name: "Thống kê" })
    .click();
  await expect(page.getByText("Tổng lượt đã lưu").locator("..")).toContainText(
    "1",
  );
  await page.reload();
  await page.getByRole("button", { name: "Cộng đồng", exact: true }).click();
  const saved = page.getByRole("button", { name: `Xem bộ thẻ ${title}` });
  await expect(saved).toContainText("Đã lưu");
  await expect(
    page.locator(".community-deck-card").filter({ hasText: "Đã lưu" }),
  ).toHaveCount(1);
  await captureUi(page, testInfo, "saved-community-deck", { fullPage: true });
});

test("community preview lets a guest browse a longer deck before saving", async ({
  page,
}) => {
  await page.route(/\/api\/public-decks\?/, (route) =>
    route.fulfill({
      json: [
        {
          id: "preview-test",
          title: "Bộ thẻ mẫu",
          count: 15,
          jlptLevel: "N5",
          cardTypes: ["vocabulary"],
          author: null,
        },
      ],
    }),
  );
  await page.route(/\/api\/public-decks\/preview-test$/, (route) =>
    route.fulfill({
      json: {
        id: "preview-test",
        title: "Bộ thẻ mẫu",
        description: "",
        icon: "",
        author: null,
        cards: Array.from({ length: 15 }, (_, i) => ({
          id: `card-${i}`,
          japanese: `単語${i + 1}`,
          meaning: `Nghĩa ${i + 1}`,
        })),
      },
    }),
  );
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Điều hướng chính" })
    .getByRole("button", { name: "Khám phá" })
    .click();
  await page.getByRole("button", { name: "Xem bộ thẻ Bộ thẻ mẫu" }).click();
  await expect(page.getByText("単語12", { exact: true })).toBeVisible();
  await expect(page.getByText("単語13", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Xem thêm thẻ" }).click();
  await expect(page.getByText("単語15", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Lưu vào thư viện" }),
  ).toBeVisible();
});

test("discover combines and distinguishes system and community decks with the same ID", async ({
  page,
}, testInfo) => {
  await page.route(/\/api\/public-decks\?/, (route) =>
    route.fulfill({
      json: [
        {
          id: "n5",
          title: "Từ vựng cơ bản N5",
          count: 1,
          jlptLevel: "N5",
          cardTypes: ["vocabulary"],
          author: null,
        },
      ],
    }),
  );
  await page.route(/\/api\/public-decks\/n5$/, (route) =>
    route.fulfill({
      json: {
        id: "n5",
        title: "Từ vựng cơ bản N5",
        description: "",
        icon: "",
        author: null,
        cards: [{ japanese: "猫", reading: "ねこ", meaning: "mèo cộng đồng" }],
      },
    }),
  );
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Điều hướng chính" })
    .getByRole("button", { name: "Khám phá" })
    .click();
  await expect(
    page.getByRole("button", { name: "Xem bộ thẻ Từ vựng cơ bản N5" }),
  ).toHaveCount(2);
  await captureUi(page, testInfo, "unified-discovery", {
    fullPage: true,
  });
  const source = page.getByLabel("Nguồn bộ thẻ");
  await source.click();
  await expect(page.locator("select:open")).toHaveCount(1);
  await captureUi(page, testInfo, "discovery-source-menu");
  await page.keyboard.press("Escape");
  await expect(source).toHaveValue("all");
  await expect(page.locator("select:open")).toHaveCount(0);
  await source.click();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(source).toHaveValue("system");
  const deck = page.getByRole("button", {
    name: "Xem bộ thẻ Từ vựng cơ bản N5",
  });
  await expect(deck).toContainText("Oboe Journey");
  await deck.click({ position: { x: 12, y: 12 } });
  await expect(page.locator(".community-preview-card").first()).toContainText(
    "trường học",
  );
  await expect(
    page.getByRole("button", { name: "Báo cáo bộ thẻ" }),
  ).toHaveCount(0);
  await page.getByLabel("Ngôn ngữ giao diện").selectOption("en");
  await expect(page.locator(".community-preview-card").first()).toContainText(
    "school",
  );
  await page.getByLabel("Interface language").selectOption("vi");
  await page.getByRole("button", { name: "Quay lại khám phá" }).click();
  await page.getByLabel("Nguồn bộ thẻ").selectOption("community");
  await page
    .getByRole("button", { name: "Xem bộ thẻ Từ vựng cơ bản N5" })
    .click();
  await expect(page.locator(".community-preview-card").first()).toContainText(
    "mèo cộng đồng",
  );
  await expect(
    page.getByRole("button", { name: "Báo cáo bộ thẻ" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Quay lại khám phá" }).click();
  await page.getByLabel("Nguồn bộ thẻ").selectOption("system");
  await page
    .getByRole("button", { name: "Xem bộ thẻ Từ vựng cơ bản N5" })
    .click();
  await page.getByRole("button", { name: "Lưu vào thư viện" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Đăng nhập", exact: true })
    .click();
  await page.getByRole("button", { name: "Đăng ký", exact: true }).click();
  await page.getByLabel("Tên của bạn").fill("Người học");
  await page
    .getByLabel("Email")
    .fill(`system-copy-${randomUUID()}@example.test`);
  await page.getByLabel("Mật khẩu", { exact: true }).fill("test-password-123");
  await page.getByLabel("Xác nhận mật khẩu").fill("test-password-123");
  await page.getByRole("button", { name: "Tạo tài khoản" }).click();
  await activateAccount(page);
  await expect(page.getByText("学校", { exact: true })).toBeVisible();
  await expect(page.getByText("mèo cộng đồng", { exact: true })).toHaveCount(0);
});

import { expect, test } from "@playwright/test";
import { captureUi } from "./ui-capture.js";
import { randomUUID } from "node:crypto";

test("guest can start learning from the statistics prompt", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Điều hướng chính" })
    .getByRole("button", { name: "Thống kê" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Đăng nhập để lưu tiến độ" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Học ngay", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Chọn chế độ học" }),
  ).toBeVisible();
});

test("listening explains when Japanese audio is unavailable", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "speechSynthesis", {
      value: {
        getVoices: () => [],
        addEventListener: () => {},
        removeEventListener: () => {},
        cancel: () => {},
      },
      configurable: true,
    });
  });
  await page.goto("/");
  await page
    .getByRole("button", { name: /Học ngay/ })
    .first()
    .click();
  const listening = page.getByRole("button", { name: /Nghe Nghe cách đọc/ });
  await expect(listening).toBeDisabled();
  await expect(listening).toContainText("Cần audio hoặc giọng đọc tiếng Nhật");
  await expect(page.getByRole("button", { name: /Nhớ nghĩa/ })).toBeEnabled();
});

test("guests can browse and study without signing in", async ({
  page,
}, testInfo) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Học tiếng Nhật theo cách của bạn" }),
  ).toBeVisible();
  await captureUi(page, testInfo, "guest", {
    fullPage: true,
  });
  await page.getByRole("button", { name: "Lưu vào thư viện" }).click();
  await expect(
    page.getByRole("dialog", { name: "Lưu bộ thẻ vào thư viện" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Tiếp tục học không đăng nhập" })
    .click();
  await page
    .getByRole("button", { name: /Học ngay/ })
    .first()
    .click();
  const deckInfo = page.getByRole("complementary", {
    name: "Thông tin bộ thẻ",
  });
  await expect(
    deckInfo.getByRole("heading", { name: "Từ vựng cơ bản N5" }),
  ).toBeVisible();
  await expect(deckInfo.getByText(/^\d+ thẻ trong bộ$/)).toBeVisible();
  const pickerBox = await page
    .getByRole("heading", { name: "Chọn chế độ học" })
    .boundingBox();
  const infoBox = await deckInfo.boundingBox();
  expect(pickerBox && infoBox).toBeTruthy();
  if (testInfo.project.name === "desktop")
    expect(infoBox!.x).toBeGreaterThan(pickerBox!.x);
  else expect(infoBox!.y).toBeGreaterThan(pickerBox!.y);
  await page.getByRole("button", { name: /Nhớ nghĩa/ }).click();
  await expect(deckInfo).toHaveCount(0);
  await expect(
    page.getByRole("complementary", { name: "Chế độ học" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Chọn chế độ học" }),
  ).toHaveCount(0);
  await expect(page.getByText("Từ vựng cơ bản N5 · Nhớ nghĩa")).toBeVisible();
  await expect(page.getByText("trường học", { exact: true })).toBeHidden();
  await page.getByRole("button", { name: /Lật thẻ/ }).click();
  await expect(page.locator(".flip-card-inner")).toHaveClass(/is-flipped/);
  await expect(page.getByRole("button", { name: "Hiện đáp án" })).toBeHidden();
  await expect(page.getByRole("heading", { name: "trường học" })).toBeVisible();
  await page.getByRole("button", { name: "Thẻ tiếp theo" }).click();
  await expect(page.getByText(/^2 \/ \d+$/)).toBeVisible();
});

test("saving a base deck asks for sign in and creates a private copy", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Lưu vào thư viện" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Đăng nhập", exact: true })
    .click();
  await page.getByRole("button", { name: "Đăng ký" }).click();
  await page.getByLabel("Tên của bạn").fill("Người học");
  await page.getByLabel("Email").fill(`copy-${randomUUID()}@example.test`);
  await page.getByLabel("Mật khẩu", { exact: true }).fill("test-password-123");
  await page.getByLabel("Xác nhận mật khẩu").fill("test-password-123");
  await page.getByRole("button", { name: "Tạo tài khoản" }).click();
  await expect(
    page.getByRole("heading", { name: "Từ vựng cơ bản N5" }).first(),
  ).toBeVisible();
  await expect(page.getByText("学校")).toBeVisible();
});

test("guest can answer multiple choice and typing exercises", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: /Học ngay/ })
    .first()
    .click();
  await page.getByRole("button", { name: /Trắc nghiệm/ }).click();
  await page.getByLabel("trường học").check();
  await page.getByRole("button", { name: "Xác nhận" }).click();
  await expect(page.getByText("Chính xác!")).toBeVisible();
  page.once("dialog", (dialog) => void dialog.dismiss());
  await page.getByRole("button", { name: "Chọn chế độ khác" }).click();
  await expect(page.getByText("Chính xác!")).toBeVisible();
  page.once("dialog", (dialog) => void dialog.accept());
  await page.getByRole("button", { name: "Chọn chế độ khác" }).click();
  await page.getByRole("button", { name: /Gõ đáp án/ }).click();
  await page.getByLabel("Nhập từ hoặc cách đọc").fill("がっこう");
  await page.getByRole("button", { name: "Kiểm tra" }).click();
  await expect(page.getByText("Chính xác!")).toBeVisible();
});

test("opening the library as a guest does not silently copy a starter deck", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Điều hướng chính" })
    .getByRole("button", { name: "Bộ thẻ của tôi" })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Tạo tài khoản" })
    .click();
  await page.getByLabel("Tên của bạn").fill("Người học");
  await page.getByLabel("Email").fill(`library-${randomUUID()}@example.test`);
  await page.getByLabel("Mật khẩu", { exact: true }).fill("test-password-123");
  await page.getByLabel("Xác nhận mật khẩu").fill("test-password-123");
  await page.getByRole("button", { name: "Tạo tài khoản" }).click();
  await expect(
    page.getByRole("heading", { name: "Bộ thẻ của tôi" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Tạo bộ thẻ đầu tiên" }),
  ).toBeVisible();
});

test("listening mode is available with a Japanese voice", async ({
  page,
}, testInfo) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: {
        getVoices: () => [{ lang: "ja-JP", name: "Test voice" }],
        addEventListener: () => {},
        removeEventListener: () => {},
        cancel: () => {},
      },
    });
  });
  await page.goto("/");
  await page
    .getByRole("button", { name: /Học ngay/ })
    .first()
    .click();
  await page.getByRole("button", { name: /Nghe Nghe cách đọc/ }).click();
  await expect(
    page.getByRole("heading", { name: "Nghe và chọn nghĩa đúng" }),
  ).toBeVisible();
  await expect(page.getByText("学校", { exact: true })).toBeHidden();
  await captureUi(page, testInfo, "study-listening", {
    fullPage: true,
  });
});

test("guest kanji practice offers unselected reading choices", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("article")
    .filter({ hasText: "Kanji cơ bản" })
    .getByRole("button", { name: /Học ngay/ })
    .click();
  await page.getByRole("button", { name: /Luyện kanji/ }).click();
  const answer = page.getByLabel("やま", { exact: true });
  await expect(answer).not.toBeChecked();
  await answer.check();
  await page.getByRole("button", { name: "Kiểm tra" }).click();
  await expect(page.getByText("Chính xác!")).toBeVisible();
});

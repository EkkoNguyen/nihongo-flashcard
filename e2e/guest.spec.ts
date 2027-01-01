import { activateAccount } from "./activation.js";
import { expect, test, type Page } from "@playwright/test";
import { captureUi } from "./ui-capture.js";
import { randomUUID } from "node:crypto";

async function openGuestModes(page: Page) {
  await page
    .getByRole("button", { name: /Học ngay/ })
    .first()
    .click();
  await expect(
    page.getByRole("heading", { name: "Chọn chế độ học" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: /Nhớ nghĩa/ })).toBeEnabled();
}

async function startGuestRecall(page: Page) {
  await page.goto("/");
  await openGuestModes(page);
  await page.getByRole("button", { name: /Nhớ nghĩa/ }).click();
  await page.getByRole("button", { name: /Lật thẻ/ }).click();
}

test("guest resumes the same card after reload with the answer concealed", async ({
  page,
}, info) => {
  await startGuestRecall(page);
  await page.getByRole("button", { name: "Thẻ tiếp theo" }).click();
  await expect(page.getByText("2 / 32", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /水 · Lật thẻ/ }).click();
  await expect(
    page.getByRole("heading", { name: "nước", exact: true }),
  ).toBeVisible();
  await page.reload();
  await openGuestModes(page);
  const resume = page.getByRole("button", { name: "Tiếp tục phiên học" });
  await expect(resume).toBeVisible();
  await expect(resume).toBeInViewport({ ratio: 1 });
  await expect(
    page.getByRole("heading", { name: "Chọn chế độ học" }),
  ).toBeInViewport({ ratio: 1 });
  await captureUi(page, info, "guest-resume");
  page.once("dialog", (dialog) => void dialog.dismiss());
  await page.getByRole("button", { name: /Gõ đáp án/ }).click();
  await resume.click();
  await expect(page.getByText("2 / 32", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: /水 · Lật thẻ/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "nước", exact: true }),
  ).toBeHidden();
  await expect(page.locator(".flip-card-inner")).not.toHaveClass(/is-flipped/);
  await captureUi(page, info, "guest-resumed-card");
  await page.getByLabel("Ngôn ngữ giao diện").selectOption("en");
  await page.reload();
  await page
    .getByRole("button", { name: /Study now/ })
    .first()
    .click();
  await page.getByRole("button", { name: "Resume session" }).click();
  await page.getByRole("button", { name: /水 · Flip card/ }).click();
  await expect(
    page.getByRole("heading", { name: "water", exact: true }),
  ).toBeVisible();
});

test("guest advances only once across tabs and keeps starter decks separate", async ({
  page,
  context,
}) => {
  await startGuestRecall(page);
  const second = await context.newPage();
  await second.goto("/");
  await openGuestModes(second);
  await second.getByRole("button", { name: "Tiếp tục phiên học" }).click();
  await second.getByRole("button", { name: /Lật thẻ/ }).click();
  await page.getByRole("button", { name: "Thẻ tiếp theo" }).click();
  await expect(page.getByText("2 / 32", { exact: true })).toBeVisible();
  await second.getByRole("button", { name: "Thẻ tiếp theo" }).click();
  await expect(second.getByText(/tab khác/)).toBeVisible();
  await second.getByRole("button", { name: "Tiếp tục phiên học" }).click();
  await expect(
    second.getByRole("button", { name: /水 · Lật thẻ/ }),
  ).toBeVisible();
  await page.reload();
  await page
    .getByRole("article")
    .filter({ hasText: "Kanji cơ bản" })
    .getByRole("button", { name: /Học ngay/ })
    .click();
  await expect(page.getByRole("button", { name: /Luyện kanji/ })).toBeEnabled();
  await expect(
    page.getByRole("button", { name: "Tiếp tục phiên học" }),
  ).toHaveCount(0);
});

test("guest sees the last saved position when a write is interrupted", async ({
  page,
}) => {
  await startGuestRecall(page);
  const next = page.getByRole("button", { name: "Thẻ tiếp theo" });
  await next.click();
  await page.getByRole("button", { name: /水 · Lật thẻ/ }).click();
  await page.evaluate(() => {
    const original = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (
      ...args: Parameters<typeof original>
    ) {
      const request = original.apply(this, args);
      if (this.name === "progress") this.transaction.abort();
      return request;
    };
  });
  await next.click();
  await expect(page.getByText("3 / 32", { exact: true })).toBeVisible();
  await expect(page.getByRole("alert")).toContainText("2/32");
  await page.getByRole("button", { name: /Lật thẻ/ }).click();
  await next.click();
  await expect(page.getByText("4 / 32", { exact: true })).toBeVisible();
  await expect(page.getByRole("alert")).toContainText("2/32");
  await page.reload();
  await openGuestModes(page);
  await page.getByRole("button", { name: "Tiếp tục phiên học" }).click();
  await expect(
    page.getByRole("button", { name: /水 · Lật thẻ/ }),
  ).toBeVisible();
});

test("guest shares the same starter session across Home and Discover", async ({
  page,
}) => {
  await startGuestRecall(page);
  const next = page.getByRole("button", { name: "Thẻ tiếp theo" });
  await next.click();
  await expect(page.getByText("2 / 32", { exact: true })).toBeVisible();
  await page
    .getByRole("navigation", { name: "Điều hướng chính" })
    .getByRole("button", { name: "Khám phá" })
    .click();
  await page
    .getByRole("button", { name: "Xem bộ thẻ Từ vựng cơ bản N5" })
    .click();
  await page.getByRole("button", { name: "Học ngay", exact: true }).click();
  const resume = page.getByRole("button", { name: "Tiếp tục phiên học" });
  await expect(resume).toBeVisible();
  await resume.click();
  await page.getByRole("button", { name: /水 · Lật thẻ/ }).click();
  await next.click();
  await expect(page.getByText("3 / 32", { exact: true })).toBeVisible();
  await page.reload();
  await openGuestModes(page);
  await resume.click();
  await expect(
    page.getByRole("button", { name: /猫 · Lật thẻ/ }),
  ).toBeVisible();
});

test("guest can keep studying with a clear warning when storage is denied", async ({
  page,
}, info) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "indexedDB", {
      get() {
        throw new DOMException("blocked", "SecurityError");
      },
    });
  });
  await page.goto("/");
  await openGuestModes(page);
  await expect(page.getByRole("alert")).toContainText("không thể lưu");
  await expect(page.getByRole("alert")).toBeInViewport({ ratio: 1 });
  await captureUi(page, info, "guest-storage-warning");
  await page.getByRole("button", { name: /Nhớ nghĩa/ }).click();
  await page.getByRole("button", { name: /Lật thẻ/ }).click();
  await page.getByRole("button", { name: "Thẻ tiếp theo" }).click();
  await expect(page.getByText("2 / 32", { exact: true })).toBeVisible();
  await expect(page.getByRole("alert")).toContainText("không thể lưu");
});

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
  await expect(
    page.getByRole("heading", { name: "Từ vựng cơ bản N5" }),
  ).toBeVisible();
  await expect(page.getByText("Nhớ nghĩa", { exact: true })).toBeVisible();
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
  await activateAccount(page);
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
  await activateAccount(page);
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Thư viện", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Bộ thẻ của tôi" }),
  ).toBeVisible();
  await expect(page.getByText(/Tạo bộ thẻ đầu tiên/)).toBeVisible();
});

test("listening mode is available with a Japanese voice", async ({
  page,
}, testInfo) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "SpeechSynthesisUtterance", {
      configurable: true,
      value: class {},
    });
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: {
        speak: () => {
          document.documentElement.dataset.spoken = "yes";
        },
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
  await expect(page.locator("html")).toHaveAttribute("data-spoken", "yes");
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

async function beginLink(
  page: Page,
  info?: import("@playwright/test").TestInfo,
) {
  await startGuestRecall(page);
  await page.getByRole("button", { name: "Thẻ tiếp theo" }).click();
  await expect(page.getByText("2 / 32", { exact: true })).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Liên kết email" }).click();
  await expect(page.getByText("1 thẻ", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Mật khẩu", { exact: true })).toHaveCount(0);
  await expect(page.locator(".reference-sidebar")).toHaveCount(0);
  if (info) await captureUi(page, info, "guest-link-email");
  const email = "guest-" + randomUUID() + "@example.test";
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Tiếp tục", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Liên kết email mới" }),
  ).toBeVisible();
  await page.getByLabel("Tên của bạn").fill("Minh Anh");
  await page.getByLabel("Mật khẩu", { exact: true }).fill("test-password-123");
  await page.getByLabel("Xác nhận mật khẩu").fill("test-password-123");
  await page.getByRole("button", { name: "Gửi mã kích hoạt" }).click();
  await expect(
    page.getByRole("button", { name: /Gửi lại sau/ }),
  ).toBeDisabled();
  return email;
}

test("guest links by code after reload and resumes the exact card", async ({
  page,
  browser,
  baseURL,
}, info) => {
  const email = await beginLink(page, info);
  const dialog = page.getByRole("dialog", { name: "Kích hoạt tài khoản" });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await page.getByRole("button", { name: "Nhập mã kích hoạt" }).click();
  await expect(dialog).toBeVisible();
  await captureUi(page, info, "guest-activation");
  await page.getByText("Xem email mẫu").click();
  const code = await page.getByTestId("sample-code").innerText();
  const intent = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("oboe-journey.activation.v1")!),
  );
  expect(Object.keys(intent).sort()).toEqual(["id", "journeyId"]);
  let requests = 0;
  page.on("request", (request) => {
    if (request.url().endsWith("/api/auth/sign-up/email")) requests++;
  });
  await page.reload();
  await page.getByLabel("Mã kích hoạt").fill(code);
  await page.getByLabel("Đặt mật khẩu").fill("test-password-123");
  await page.getByLabel("Xác nhận mật khẩu").fill("test-password-123");
  await page.getByRole("button", { name: "Kích hoạt", exact: true }).click();
  await page
    .getByRole("button", { name: "Tiếp tục phiên học" })
    .click({ timeout: 8000 });
  expect(requests).toBe(0);
  await expect(page.getByText("2 / 32", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: /水 · Lật thẻ/ }),
  ).toBeVisible();
  await expect(page.locator(".flip-card-inner")).not.toHaveClass(/is-flipped/);
  const other = await browser.newPage({
    baseURL,
    viewport: info.project.use.viewport,
  });
  try {
    await other.goto("/");
    await other
      .getByRole("button", { name: "Đăng nhập", exact: true })
      .first()
      .click();
    await other.getByLabel("Email").fill(email);
    await other
      .getByLabel("Mật khẩu", { exact: true })
      .fill("test-password-123");
    await other.getByRole("button", { name: "Đăng nhập", exact: true }).click();
    await expect(
      other.getByRole("heading", { name: "Kế hoạch hôm nay" }),
    ).toBeVisible();
    await other
      .getByRole("button", { name: "Tiếp tục học", exact: true })
      .click();
    await expect(other.getByText("2 / 32", { exact: true })).toBeVisible();
    await expect(
      other.getByRole("button", { name: /水 · Lật thẻ/ }),
    ).toBeVisible();
    await expect(other.locator(".flip-card-inner")).not.toHaveClass(
      /is-flipped/,
    );
  } finally {
    await other.close();
  }
});
test("guest links using the email link with explicit confirmation", async ({
  page,
}) => {
  await beginLink(page);
  await page.getByText("Xem email mẫu").click();
  const href = await page
    .getByRole("link", { name: "Mở liên kết kích hoạt" })
    .getAttribute("href");
  const original = page;
  page = await original.context().newPage();
  await page.goto(href!);
  await page.getByLabel("Đặt mật khẩu").fill("test-password-123");
  await page.getByLabel("Xác nhận mật khẩu").fill("test-password-123");
  await expect(page).toHaveURL("/");
  await page.getByRole("button", { name: "Kích hoạt", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Tiếp tục phiên học" }),
  ).toBeVisible();
  await expect(
    original.getByRole("heading", { name: "Kế hoạch hôm nay" }),
  ).toBeVisible();
  await expect(
    original.getByRole("heading", { name: "Kích hoạt tài khoản" }),
  ).toBeHidden();
});
test("guest cancels activation without losing progress", async ({ page }) => {
  await beginLink(page);
  await page.getByRole("button", { name: "Đóng" }).click();
  await page.getByRole("button", { name: "Quay lại", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Liên kết email" }),
  ).toBeVisible();
  await page.reload();
  await openGuestModes(page);
  await page.getByRole("button", { name: "Tiếp tục phiên học" }).click();
  await expect(page.getByText("2 / 32", { exact: true })).toBeVisible();
});

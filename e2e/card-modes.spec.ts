import { activateAccount } from "./activation.js";
import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { captureUi } from "./ui-capture.js";

test("create and study kanji and grammar without revealing answers", async ({
  page,
}, testInfo) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Đăng nhập" }).first().click();
  await page.getByRole("button", { name: "Đăng ký" }).click();
  await page.getByLabel("Tên của bạn").fill("Người học");
  await page.getByLabel("Email").fill(`modes-${randomUUID()}@example.test`);
  await page.getByLabel("Mật khẩu", { exact: true }).fill("test-password-123");
  await page.getByLabel("Xác nhận mật khẩu").fill("test-password-123");
  await page.getByRole("button", { name: "Tạo tài khoản" }).click();
  await activateAccount(page);
  await page.getByRole("button", { name: "Tạo bộ thẻ" }).first().click();
  await page.getByLabel("Tên bộ thẻ").fill("Kanji và ngữ pháp");
  await page.getByRole("button", { name: "Lưu bộ thẻ" }).click();
  await page.getByRole("button", { name: "Mở bộ thẻ" }).click();
  await page.getByRole("button", { name: "Thêm thẻ" }).first().click();
  await page.getByLabel("Loại thẻ").selectOption("kanji");
  await page.getByLabel("Từ tiếng Nhật").fill("山");
  await page.getByLabel("Cách đọc").fill("やま");
  await page.getByLabel("Nghĩa", { exact: true }).fill("núi");
  await captureUi(page, testInfo, "card-editor", {
    fullPage: true,
  });
  await page.locator(".card-editor-backdrop").evaluate((container) => {
    container.scrollTop = container.scrollHeight;
  });
  await captureUi(page, testInfo, "card-editor-bottom", {
    fullPage: true,
  });
  await page.getByLabel(/Thẻ \(tags\)/).fill("thiên nhiên, kanji");
  await page.getByLabel(/Hình ảnh/).setInputFiles({
    name: "mountain.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+nm1sAAAAASUVORK5CYII=",
      "base64",
    ),
  });
  await page.getByRole("button", { name: "Lưu và thêm thẻ mới" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByLabel("Từ tiếng Nhật")).toHaveValue("");
  await page.getByLabel("Loại thẻ").selectOption("grammar");
  await page.getByLabel("Từ tiếng Nhật").fill("〜たい");
  await page.getByLabel("Nghĩa", { exact: true }).fill("muốn");
  await page.getByLabel(/Câu điền khuyết/).fill("水を{{飲みたい}}。");
  await page.getByLabel(/Ba phương án sai/).fill("食べたい\n行きたい\n見たい");
  await page.getByRole("button", { name: "Lưu thẻ" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await page.getByRole("button", { name: "Ôn tập" }).click();
  await page.getByRole("button", { name: /Luyện kanji/ }).click();
  await expect(page.getByText("やま", { exact: true })).toBeHidden();
  const pad = page.getByRole("img", { name: "Bảng luyện viết kanji" });
  await pad.scrollIntoViewIfNeeded();
  await expect(page.getByText(/0\/3 nét/)).toBeVisible();
  const empty = await pad.evaluate((canvas: HTMLCanvasElement) =>
    canvas.toDataURL(),
  );
  const bounds = (await pad.boundingBox())!;
  // A stroke in the wrong direction or position must not be accepted.
  await page.mouse.move(bounds.x + 30, bounds.y + 30);
  await page.mouse.down();
  await page.mouse.move(bounds.x + 100, bounds.y + 100, { steps: 4 });
  await page.mouse.up();
  await expect(page.getByText(/Nét 1 chưa đúng/)).toBeVisible();
  expect(
    await pad.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL()),
  ).toBe(empty);
  // 山 starts with a top-to-bottom stroke at the center of the writing box.
  await page.mouse.move(
    bounds.x + bounds.width * 0.48,
    bounds.y + bounds.height * 0.14,
  );
  await page.mouse.down();
  await page.mouse.move(
    bounds.x + bounds.width * 0.5,
    bounds.y + bounds.height * 0.74,
    { steps: 12 },
  );
  await page.mouse.up();
  await expect(page.getByText(/Đúng nét 1/)).toBeVisible();
  expect(
    (await pad.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())) !==
      empty,
  ).toBe(true);
  await page.getByRole("button", { name: "Xóa nét cuối" }).click();
  expect(
    (await pad.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())) ===
      empty,
  ).toBe(true);
  const sampleStrokes = await page.evaluate(async () => {
    const data = await (await fetch("/kanji-strokes/5c.json")).json();
    return (data["山"] as string[]).map((pathData) => {
      const path = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "path",
      );
      path.setAttribute("d", pathData);
      const length = path.getTotalLength();
      return Array.from({ length: 32 }, (_, index) => {
        const point = path.getPointAtLength((length * index) / 31);
        return { x: point.x / 109, y: point.y / 109 };
      });
    });
  });
  await pad.scrollIntoViewIfNeeded();
  await pad.evaluate((element) => element.scrollIntoView({ block: "center" }));
  const drawingBounds = (await pad.boundingBox())!;
  for (const stroke of sampleStrokes) {
    await page.mouse.move(
      drawingBounds.x + stroke[0].x * drawingBounds.width,
      drawingBounds.y + stroke[0].y * drawingBounds.height,
    );
    await page.mouse.down();
    for (const point of stroke.slice(1))
      await page.mouse.move(
        drawingBounds.x + point.x * drawingBounds.width,
        drawingBounds.y + point.y * drawingBounds.height,
      );
    await page.mouse.up();
  }
  await expect(
    page.getByText("Bạn đã viết đúng thứ tự các nét!"),
  ).toBeVisible();
  await page.getByRole("button", { name: "Làm lại" }).click();
  if (testInfo.project.name === "mobile") {
    await pad.tap({ position: { x: 40, y: 40 } });
    expect(
      (await pad.evaluate((canvas: HTMLCanvasElement) =>
        canvas.toDataURL(),
      )) === empty,
    ).toBe(true);
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await captureUi(page, testInfo, "study-kanji-viewport");
  await captureUi(page, testInfo, "study-kanji", {
    fullPage: true,
    style:
      "@media (max-width: 800px) { .workspace-header, .sidebar { visibility: hidden !important; } }",
  });
  await page.getByLabel("Cách đọc").fill("やま");
  await page.getByRole("button", { name: "Kiểm tra" }).click();
  await expect(page.getByText("Chính xác!")).toBeVisible();
  await expect(page.getByAltText("Minh họa cho thẻ")).toBeVisible();
  await expect(page.getByText("thiên nhiên · kanji")).toBeVisible();
  await page.getByRole("button", { name: "Tốt", exact: true }).click();
  await page.getByRole("button", { name: "Chọn chế độ khác" }).click();
  await page.getByRole("button", { name: /Luyện ngữ pháp/ }).click();
  await expect(page.getByText("水を＿＿＿。")).toBeVisible();
  await captureUi(page, testInfo, "study-grammar", {
    fullPage: true,
  });
  await expect(page.getByLabel("飲みたい", { exact: true })).not.toBeChecked();
  await page.getByLabel("飲みたい", { exact: true }).check();
  await page.getByRole("button", { name: "Kiểm tra" }).click();
  await expect(page.getByText("Chính xác!")).toBeVisible();
  await page.getByRole("button", { name: "Tốt", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Hoàn thành!" }),
  ).toBeVisible();
});

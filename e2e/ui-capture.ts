import type { Page, TestInfo } from "@playwright/test";

export async function captureUi(
  page: Page,
  testInfo: TestInfo,
  state: string,
  options: Omit<NonNullable<Parameters<Page["screenshot"]>[0]>, "path"> = {},
) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(
      Array.from(document.images)
        .filter((image) => image.loading !== "lazy" || image.complete)
        .map((image) => image.decode().catch(() => undefined)),
    );
  });
  const path = testInfo.outputPath(`${state}.png`);
  // A full-page capture taken after scrolling can place fixed nav over the
  // middle of the document. Viewport captures retain the actual navigation.
  const style = options.fullPage
    ? `.workspace-header, .sidebar, .reference-top, .reference-sidebar {
        visibility: hidden !important;
      } ${options.style ?? ""}`
    : options.style;
  await page.screenshot({ animations: "disabled", ...options, style, path });
  await testInfo.attach(`ui:${state}`, { path, contentType: "image/png" });
}

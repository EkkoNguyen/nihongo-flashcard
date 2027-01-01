import { type Page, expect } from "@playwright/test";
export async function activateAccount(page: Page) {
  await page.locator(".activation-preview summary").click();
  const code = await page.getByTestId("sample-code").innerText();
  await page.getByLabel(/^(Mã kích hoạt|Activation code)$/).fill(code);
  await page.getByRole("button", { name: /^(Kích hoạt|Activate)$/ }).click();
  await expect(page.locator(".activation")).toBeHidden();
}

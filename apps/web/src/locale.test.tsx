// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { LocaleProvider, useLocale } from "./locale.js";

function Example() {
  const { t } = useLocale();
  return <span>{t("Xin chào", "Hello")}</span>;
}

describe("locale foundation", () => {
  it("defaults to Vietnamese and restores English when selected", () => {
    const getItem = vi.fn().mockReturnValue(null);
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      value: { getItem },
    });
    expect(
      renderToStaticMarkup(
        <LocaleProvider>
          <Example />
        </LocaleProvider>,
      ),
    ).toContain("Xin chào");
    getItem.mockReturnValue("en");
    expect(
      renderToStaticMarkup(
        <LocaleProvider>
          <Example />
        </LocaleProvider>,
      ),
    ).toContain("Hello");
  });
});

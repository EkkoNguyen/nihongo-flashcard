import { useLocale, type Locale } from "./locale.js";

export function LanguagePicker() {
  const { locale, setLocale, t } = useLocale();
  return (
    <label className="language-picker">
      <span className="sr-only">
        {t("Ngôn ngữ giao diện", "Interface language")}
      </span>
      <select
        aria-label={t("Ngôn ngữ giao diện", "Interface language")}
        value={locale}
        onChange={(event) => setLocale(event.target.value as Locale)}
      >
        <option value="vi">Tiếng Việt</option>
        <option value="en">English</option>
      </select>
    </label>
  );
}

export function percentChange(
  current: number,
  previous: number,
  locale: "vi" | "en" = "vi",
): string {
  if (previous === 0)
    return current === 0
      ? locale === "en"
        ? "No activity in the previous period"
        : "Chưa có hoạt động kỳ trước"
      : locale === "en"
        ? "No data to compare"
        : "Chưa có dữ liệu để so sánh";
  const difference = Math.round(((current - previous) / previous) * 100);
  return `${difference > 0 ? "+" : ""}${difference}% ${locale === "en" ? "vs. previous period" : "so với kỳ trước"}`;
}

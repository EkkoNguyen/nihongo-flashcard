import { useEffect, useState, type ReactNode } from "react";
import { LanguagePicker } from "../../LanguagePicker.js";
import { useLocale } from "../../locale.js";
import { guestSnapshots } from "../study/guestProgressStore.js";
import "./activation.css";

export function LinkFrame({
  children,
  onGuest,
}: {
  children: ReactNode;
  onGuest: () => void;
}) {
  return (
    <div className="link-flow">
      <header>
        <button className="link-brand" onClick={onGuest}>
          <img src="/favicon.svg?v=oboe-d" alt="" />
          Oboe Journey
        </button>
        <LanguagePicker />
      </header>
      <main>
        <section>{children}</section>
      </main>
    </div>
  );
}

export function LinkSummary() {
  const { t } = useLocale();
  const [count, setCount] = useState<number | null>();
  useEffect(() => {
    let active = true;
    void guestSnapshots().then(
      (sessions) => {
        if (active)
          setCount(sessions.reduce((total, s) => total + s.cursor, 0));
      },
      () => {
        if (active) setCount(null);
      },
    );
    return () => {
      active = false;
    };
  }, []);
  return (
    <div className="link-summary" role="status">
      <div>
        {t("Đã học với tư cách khách", "Studied as a guest")}
        <strong>
          {count === undefined
            ? "…"
            : count === null
              ? t("Chưa đọc được tiến độ", "Progress unavailable")
              : t(`${count} thẻ`, `${count} ${count === 1 ? "card" : "cards"}`)}
        </strong>
      </div>
      <img alt="" src="/images/design/save-folder.webp" />
    </div>
  );
}

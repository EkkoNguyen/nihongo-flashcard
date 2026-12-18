import { useState } from "react";
import { useLocale } from "../locale.js";

export function useAction() {
  const { t } = useLocale();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : t("Đã xảy ra lỗi.", "An error occurred."),
      );
    } finally {
      setBusy(false);
    }
  };
  return { error, setError, busy, run };
}
export type ActionState = ReturnType<typeof useAction>;

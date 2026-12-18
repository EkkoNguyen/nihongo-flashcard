import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

export type Locale = "vi" | "en";
type LocaleContextValue = {
  locale: Locale;
  setLocale: (value: Locale) => void;
  t: (vi: string, en: string) => string;
};
const LocaleContext = createContext<LocaleContextValue>({
  locale: "vi",
  setLocale: () => {},
  t: (vi) => vi,
});
const storageKey = "kotoba-loop-locale";

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [locale, setLocale] = useState<Locale>(() => {
    try {
      return window.localStorage.getItem(storageKey) === "en" ? "en" : "vi";
    } catch {
      return "vi";
    }
  });
  useEffect(() => {
    document.documentElement.lang = locale;
    try {
      window.localStorage.setItem(storageKey, locale);
    } catch {
      /* Storage can be unavailable in private browsing. */
    }
  }, [locale]);
  const value = useMemo(
    () => ({
      locale,
      setLocale,
      t: (vi: string, en: string) => (locale === "en" ? en : vi),
    }),
    [locale],
  );
  return (
    <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>
  );
}

export function useLocale() {
  return useContext(LocaleContext);
}

import { useSyncExternalStore } from "react";

export type Lang = "vi" | "en";

const KEY = "tcgd_lang";
let current: Lang = readLang();
const listeners = new Set<() => void>();

function readLang(): Lang {
  try {
    return localStorage.getItem(KEY) === "en" ? "en" : "vi";
  } catch {
    return "vi";
  }
}

export function getLang(): Lang {
  return current;
}

export function setLang(next: Lang) {
  current = next;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    /* Máy không cho ghi thì chỉ đổi trong phiên này. */
  }
  listeners.forEach((listener) => listener());
}

export function useLang(): Lang {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getLang,
    () => "vi",
  );
}

export function tr(vi: string, en: string): string {
  return current === "en" ? en : vi;
}

export function scopeName(scope: "family" | "personal"): string {
  return scope === "family" ? tr("Gia đình", "Family") : tr("Cá nhân", "Personal");
}

export function reportScopeName(scope: "family" | "personal" | "all"): string {
  return scope === "all" ? tr("Tổng", "Combined") : scopeName(scope);
}

const CLOUD_EN: Record<string, string> = {
  "Chưa nối Supabase": "Supabase not connected",
  "Đang nối Supabase…": "Connecting to Supabase…",
  "Chưa đăng nhập": "Not signed in",
  "Đang đồng bộ": "Syncing",
  "Mất kết nối Supabase": "Supabase disconnected",
  "Đã kết nối Supabase": "Supabase connected",
};

export function trCloud(title: string): string {
  if (current !== "en") return title;
  return CLOUD_EN[title] ?? title;
}

import { tr } from "./i18n";

export interface NoticeInput {
  canWrite: boolean;
  inApp: boolean;
  ios: boolean;
  chrome: boolean;
  standalone: boolean;
  hasEntries: boolean;
}

/** Chrome, Safari và icon Màn hình chính trên iPhone là ba sổ riêng. */
export function storageNotice(input: NoticeInput): string | null {
  if (!input.canWrite) {
    return tr("Máy không cho lưu sổ. Hãy tắt tab Riêng tư. Chrome và icon Màn hình chính là hai sổ khác nhau.", "This device will not save the ledger. Turn off private browsing. Chrome and the Home Screen icon are two different books.");
  }
  if (input.inApp) {
    return tr("Đang mở trong ứng dụng khác. Sổ ở đây không phải sổ trong Chrome. Hãy Sao lưu file JSON rồi Khôi phục ở Chrome hoặc ở icon.", "Opened inside another app. This book is not the Chrome book. Back up the JSON file, then restore it in Chrome or from the icon.");
  }
  if (!input.ios) return null;
  if (input.chrome && !input.standalone) {
    return tr("Sổ này nằm trong Chrome. Icon Màn hình chính là sổ khác, mở icon sẽ trống. Hãy bấm Sao lưu ở đây, rồi mở icon và bấm Khôi phục.", "This book is in Chrome. The Home Screen icon is a different book and will look empty. Back up here, open the icon, then restore.");
  }
  if (input.standalone && !input.hasEntries) {
    return tr("Icon này là sổ riêng, không thấy sổ trong Chrome. Mở Chrome, bấm Sao lưu, rồi ở đây bấm Khôi phục.", "This icon has its own book and cannot see the Chrome book. Open Chrome, back up, then restore here.");
  }
  if (!input.standalone) {
    return tr("Safari và icon Màn hình chính là hai sổ khác nhau. Hãy Sao lưu file JSON nếu muốn đưa sổ sang icon.", "Safari and the Home Screen icon are two different books. Back up the JSON file if you want the same book on the icon.");
  }
  return null;
}

export function bookHasEntries(raw: string | null): boolean {
  if (!raw) return false;
  try {
    const data = JSON.parse(raw) as { transactions?: unknown };
    return Array.isArray(data.transactions) && data.transactions.length > 0;
  } catch {
    return false;
  }
}

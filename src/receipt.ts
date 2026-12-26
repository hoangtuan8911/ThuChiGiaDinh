import { formatAmountTyping, isIsoDate } from "./money";
import type { Account } from "./types";

/** Kết quả hàm đọc ảnh (Supabase Edge Function doc-anh) trả về. */
export interface ReceiptRead {
  amount: number;
  date: string;
  time: string;
  recipient: string;
  content: string;
  app: string;
  category: string;
  /** Người nhận là chủ sổ: ghi thành Chuyển thay vì Chi. */
  self: boolean;
}

/** Giá trị điền sẵn vào form. Ô rỗng = giữ nguyên ô đang có. */
export interface ReceiptFill {
  type: "x" | "p";
  amount: string;
  date: string;
  note: string;
  category: string;
  accountId: string;
}

/** Các tên gọi khác nhau của cùng một ứng dụng/ngân hàng. */
const ALIASES: string[][] = [
  ["VCB", "VIETCOMBANK"],
  ["MOMO"],
  ["TCB", "TECHCOMBANK"],
  ["MB", "MBBANK", "MB BANK"],
  ["CTG", "VIETINBANK"],
  ["STB", "SACOMBANK"],
  ["VPB", "VPBANK", "VP BANK"],
  ["TPB", "TPBANK", "TP BANK"],
  ["ZALOPAY", "ZALO PAY"],
  ["SHOPEEPAY", "SHOPEE PAY"],
  ["CAKE"], ["BIDV"], ["ACB"], ["AGRIBANK"], ["HDBANK"], ["VIB"], ["OCB"], ["SHB"], ["TIMO"], ["VIETTEL MONEY", "VIETTELPAY"],
];

export function fold(text: string): string {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
}

function hasWord(text: string, word: string): boolean {
  return ` ${text} `.includes(` ${word} `);
}

/** Tài khoản có tên khớp ứng dụng trong ảnh. Chỉ trả về khi khớp đúng một tài khoản. */
export function matchAccount(app: string, accounts: Account[]): string {
  const name = fold(app);
  if (!name) return "";
  const words = ALIASES.find((group) => group.some((word) => hasWord(name, word))) ?? [name];
  const hits = accounts.filter((account) => account.kind !== "sv" && words.some((word) => hasWord(fold(account.name), word)));
  return hits.length === 1 ? hits[0].id : "";
}

export function fillFromReceipt(read: ReceiptRead, accounts: Account[], categories: string[]): ReceiptFill {
  const amount = Math.round(Math.abs(Number(read.amount) || 0));
  return {
    type: read.self ? "p" : "x",
    amount: amount > 0 ? formatAmountTyping(String(amount)) : "",
    date: isIsoDate(read.date) ? read.date : "",
    note: [read.time, read.recipient, read.content].map((part) => (part ?? "").trim()).filter(Boolean).join(" · "),
    category: !read.self && categories.includes(read.category) ? read.category : "",
    accountId: matchAccount(read.app ?? "", accounts),
  };
}

/** Thu nhỏ ảnh còn cạnh dài 1600px, JPEG, để gửi nhanh và nhẹ. */
export async function shrinkImage(file: File): Promise<{ data: string; mime: string }> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
    return { data: dataUrl.slice(dataUrl.indexOf(",") + 1), mime: "image/jpeg" };
  } finally {
    URL.revokeObjectURL(url);
  }
}

import { formatAmountTyping, isIsoDate } from "./money";
import type { Account, Transaction } from "./types";

/** Kết quả hàm đọc ảnh (Supabase Edge Function doc-anh) trả về. */
export interface ReceiptRead {
  /** order = ảnh đơn hàng (Shopee, Lazada…); transfer = chuyển khoản, thanh toán khác. */
  kind?: "order" | "transfer";
  amount: number;
  date: string;
  time: string;
  recipient: string;
  content: string;
  /** Phương thức thanh toán ghi trong ảnh, ví dụ "Thẻ Tín dụng/Ghi nợ". */
  payment?: string;
  app: string;
  category: string;
  sub?: string;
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
  sub: string;
  accountId: string;
}

/** Danh mục chi kèm danh mục con, để gửi cho AI chọn và để kiểm tra kết quả. */
export interface CategoryChoice {
  name: string;
  subs: string[];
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

/**
 * Ảnh ghi trả bằng thẻ tín dụng: sổ có đúng một thẻ thì chọn thẻ đó.
 * Nhiều thẻ thì lấy thẻ của lần chi gần nhất cùng danh mục và danh mục con; chưa có lần nào thì để trống.
 */
export function matchCreditCard(payment: string, accounts: Account[], history: Transaction[] = [], category = "", sub = ""): string {
  if (!hasWord(fold(payment), "TIN DUNG") && !hasWord(fold(payment), "CREDIT")) return "";
  const cards = accounts.filter((account) => account.kind === "cr");
  if (cards.length === 1) return cards[0].id;
  if (!category) return "";
  const ids = new Set(cards.map((card) => card.id));
  const last = history
    .filter((tx) => tx.type === "x" && tx.category === category && (tx.sub ?? "") === sub && ids.has(tx.accountId))
    .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id)[0];
  return last?.accountId ?? "";
}

export function fillFromReceipt(read: ReceiptRead, accounts: Account[], categories: CategoryChoice[], history: Transaction[] = []): ReceiptFill {
  const amount = Math.round(Math.abs(Number(read.amount) || 0));
  const parent = read.self ? undefined : categories.find((item) => item.name === read.category);
  const parts = read.kind === "order" ? [read.content] : [read.time, read.recipient, read.content];
  const category = parent ? parent.name : "";
  const sub = parent && read.sub && parent.subs.includes(read.sub) ? read.sub : "";
  return {
    type: read.self ? "p" : "x",
    amount: amount > 0 ? formatAmountTyping(String(amount)) : "",
    date: isIsoDate(read.date) ? read.date : "",
    note: parts.map((part) => (part ?? "").trim()).filter(Boolean).join(" · "),
    category,
    sub,
    accountId: matchAccount(read.app ?? "", accounts) || matchCreditCard(read.payment ?? "", accounts, history, category, sub),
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

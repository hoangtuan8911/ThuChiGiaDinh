import { describe, expect, it } from "vitest";
import { fillFromReceipt, matchAccount, matchCreditCard, type ReceiptRead } from "./receipt";
import type { Account } from "./types";

const accounts: Account[] = [
  { id: "momo", name: "Ví MoMo", kind: "ew", opening: 0 },
  { id: "vcb", name: "Vietcombank", kind: "bank", opening: 0 },
  { id: "bidv", name: "BIDV", kind: "bank", opening: 0 },
  { id: "cash", name: "Tiền mặt", kind: "cash", opening: 0 },
  { id: "sv", name: "Tiết kiệm VCB", kind: "sv", opening: 0 },
];
const cats = [
  { name: "Ăn uống", subs: ["Cà phê"] },
  { name: "Giải trí", subs: [] },
  { name: "Mua sắm", subs: ["Shopee", "Lazada"] },
];
const card: Account = { id: "vib", name: "Tín dụng VIB", kind: "cr", opening: 0 };

function read(part: Partial<ReceiptRead>): ReceiptRead {
  return { amount: 0, date: "", time: "", recipient: "", content: "", app: "", category: "", self: false, ...part };
}

describe("matchAccount", () => {
  it("khớp theo tên ứng dụng và tên gọi khác", () => {
    expect(matchAccount("MoMo", accounts)).toBe("momo");
    expect(matchAccount("VCB Digibank", accounts)).toBe("vcb");
    expect(matchAccount("Vietcombank", accounts)).toBe("vcb");
  });
  it("không đoán khi không thấy hoặc không có tài khoản khớp", () => {
    expect(matchAccount("", accounts)).toBe("");
    expect(matchAccount("Cake", accounts)).toBe("");
  });
  it("không chọn khi khớp nhiều tài khoản", () => {
    expect(matchAccount("MoMo", [...accounts, { id: "m2", name: "MoMo vợ", kind: "ew", opening: 0 }])).toBe("");
  });
});

describe("matchCreditCard", () => {
  it("chỉ chọn khi ảnh ghi thẻ tín dụng và sổ có đúng 1 thẻ", () => {
    expect(matchCreditCard("Thẻ Tín dụng/Ghi nợ", [...accounts, card])).toBe("vib");
    expect(matchCreditCard("ShopeePay", [...accounts, card])).toBe("");
    expect(matchCreditCard("Thẻ Tín dụng/Ghi nợ", accounts)).toBe("");
    expect(matchCreditCard("Thẻ tín dụng", [...accounts, card, { ...card, id: "c2", name: "Tín dụng TCB" }])).toBe("");
  });
  it("nhiều thẻ: lấy thẻ của lần chi gần nhất cùng danh mục con", () => {
    const two = [...accounts, card, { ...card, id: "hsbc", name: "Tín dụng HSBC" }];
    const tx = (id: number, date: string, accountId: string, sub: string) => ({ id, type: "x" as const, date, amount: 1, category: "Mua sắm", sub, accountId, scope: "family" as const });
    const history = [tx(1, "2026-12-01", "hsbc", "Shopee"), tx(2, "2026-12-20", "vib", "Shopee"), tx(3, "2026-12-25", "hsbc", "Lazada"), tx(4, "2026-12-26", "momo", "Shopee")];
    expect(matchCreditCard("Thẻ Tín dụng/Ghi nợ", two, history, "Mua sắm", "Shopee")).toBe("vib");
    expect(matchCreditCard("Thẻ Tín dụng/Ghi nợ", two, history, "Mua sắm", "Tiki")).toBe("");
    expect(matchCreditCard("Thẻ Tín dụng/Ghi nợ", two, [], "Mua sắm", "Shopee")).toBe("");
  });
});

describe("fillFromReceipt", () => {
  it("MoMo thanh toán: điền Chi đủ ô", () => {
    const fill = fillFromReceipt(read({ amount: 168000, date: "2026-12-26", time: "08:15", recipient: "CTY TNHH VUI CHOI GIAI TRI FUNNY GARDEN", content: "115992 MG4LZ", app: "MoMo", category: "Giải trí" }), accounts, cats);
    expect(fill).toEqual({ type: "x", amount: "168.000", date: "2026-12-26", note: "08:15 · CTY TNHH VUI CHOI GIAI TRI FUNNY GARDEN · 115992 MG4LZ", category: "Giải trí", sub: "", accountId: "momo" });
  });
  it("chuyển cho chính mình thành Chuyển, không gợi ý danh mục", () => {
    const fill = fillFromReceipt(read({ amount: 45575376, date: "2026-12-25", time: "07:20", recipient: "LAI HOANG TUAN", app: "VCB Digibank", category: "Giải trí", self: true }), accounts, cats);
    expect(fill.type).toBe("p");
    expect(fill.amount).toBe("45.575.376");
    expect(fill.category).toBe("");
    expect(fill.accountId).toBe("vcb");
  });
  it("bỏ qua danh mục lạ, ngày sai và số tiền âm", () => {
    const fill = fillFromReceipt(read({ amount: -80000, date: "21/11/2026", category: "Học phí", recipient: "VNPT" }), accounts, cats);
    expect(fill.amount).toBe("80.000");
    expect(fill.date).toBe("");
    expect(fill.category).toBe("");
    expect(fill.accountId).toBe("");
    expect(fill.note).toBe("VNPT");
  });
  it("đơn hàng Shopee: ghi chú chỉ tên sản phẩm, có danh mục con, tự chọn thẻ tín dụng duy nhất", () => {
    const fill = fillFromReceipt(read({ kind: "order", amount: 80168, date: "2026-12-27", time: "09:31", recipient: "Noram - Hàng tiêu dùng Việt", content: "Bịch 50/100/300 Chiếc Chụp Tóc Nilon", payment: "Thẻ Tín dụng/Ghi nợ", app: "Shopee", category: "Mua sắm", sub: "Shopee" }), [...accounts, card], cats);
    expect(fill.note).toBe("Bịch 50/100/300 Chiếc Chụp Tóc Nilon");
    expect(fill.category).toBe("Mua sắm");
    expect(fill.sub).toBe("Shopee");
    expect(fill.accountId).toBe("vib");
    expect(fill.amount).toBe("80.168");
  });
  it("bỏ danh mục con không thuộc danh mục đã chọn", () => {
    expect(fillFromReceipt(read({ category: "Mua sắm", sub: "Cà phê" }), accounts, cats).sub).toBe("");
  });
});

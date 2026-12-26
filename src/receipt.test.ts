import { describe, expect, it } from "vitest";
import { fillFromReceipt, matchAccount, type ReceiptRead } from "./receipt";
import type { Account } from "./types";

const accounts: Account[] = [
  { id: "momo", name: "Ví MoMo", kind: "ew", opening: 0 },
  { id: "vcb", name: "Vietcombank", kind: "bank", opening: 0 },
  { id: "bidv", name: "BIDV", kind: "bank", opening: 0 },
  { id: "cash", name: "Tiền mặt", kind: "cash", opening: 0 },
  { id: "sv", name: "Tiết kiệm VCB", kind: "sv", opening: 0 },
];
const cats = ["Ăn uống", "Giải trí", "Chợ, siêu thị", "Giáo dục"];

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

describe("fillFromReceipt", () => {
  it("MoMo thanh toán: điền Chi đủ ô", () => {
    const fill = fillFromReceipt(read({ amount: 168000, date: "2026-12-26", time: "08:15", recipient: "CTY TNHH VUI CHOI GIAI TRI FUNNY GARDEN", content: "115992 MG4LZ", app: "MoMo", category: "Giải trí" }), accounts, cats);
    expect(fill).toEqual({ type: "x", amount: "168.000", date: "2026-12-26", note: "08:15 · CTY TNHH VUI CHOI GIAI TRI FUNNY GARDEN · 115992 MG4LZ", category: "Giải trí", accountId: "momo" });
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
});

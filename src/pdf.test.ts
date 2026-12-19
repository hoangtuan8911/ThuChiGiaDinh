import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { freshData } from "./defaults";
import { saveTransaction } from "./mutate";
import { buildDateReport, buildMonthReport, buildPdf, buildPlanPdf } from "./pdf";
import type { AppData } from "./types";

function add(data: AppData, type: "t" | "x" | "p", amount: string, date: string, category = "Ăn uống", note = ""): AppData {
  const saved = saveTransaction(data, {
    type,
    amountText: amount,
    date,
    category,
    sub: type === "x" ? "Cà phê" : "",
    accountId: "a1",
    toAccountId: type === "p" ? "a2" : "",
    note,
  });
  if (!saved.ok) throw new Error(saved.error);
  return saved.data;
}

describe("pdf", () => {
  it("gom thu chi theo ngày và không tính chuyển khoản vào tổng", async () => {
    let data = freshData();
    data = add(data, "t", "30000000", "2026-11-01", "Lương");
    data = add(data, "x", "50k", "2026-11-04", "Ăn uống", "sáng");
    data = add(data, "p", "3000000", "2026-11-04", "Chuyển khoản");
    data = add(data, "x", "1.5tr", "2026-11-15", "Nhà cửa");
    data = add(data, "t", "10tr", "2026-10-02", "Lương");
    data = add(data, "x", "2tr", "2026-10-08", "Ăn uống");

    const report = buildMonthReport(data, "2026-11");
    expect(report.heading).toBe("Thu Chi Gia Đình");
    expect(report.monthText).toBe("Tháng 11/2026");
    expect(report.income).toBe(30_000_000);
    expect(report.expense).toBe(1_550_000);
    expect(report.days.map((day) => day.date)).toEqual(["2026-11-01", "2026-11-04", "2026-11-15"]);

    const fourth = report.days[1];
    expect(fourth?.label).toBe("Thứ tư, 04/11/2026");
    expect(fourth?.incomeRows).toEqual([]);
    expect(fourth?.expenseRows[0]).toMatchObject({ title: "Ăn uống › Cà phê", amount: 50_000 });
    expect(fourth?.expenseRows[0]?.meta).toContain("sáng");
    expect(fourth?.transfers[0]?.title).toBe("Tài khoản chính sang Thẻ tín dụng");
    expect(fourth?.transfers[0]?.amount).toBe(3_000_000);
    expect(report.days[0]?.incomeRows[0]?.amount).toBe(30_000_000);
    expect(report.categories.find((row) => row.name === "Ăn uống")?.total).toBe(50_000);
    expect(report.span).toBe(1);
    expect(report.months.map((slice) => slice.month)).toEqual(["2026-11"]);
    expect(report.trend.map((point) => point.month)).toEqual([
      "2025-12", "2026-01", "2026-02", "2026-03", "2026-04", "2026-05",
      "2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11",
    ]);
    expect(report.trend[0]?.label).toBe("12/25");
    expect(report.trend[1]?.label).toBe("1/26");
    expect(report.trend.at(-1)).toMatchObject({ income: 30_000_000, expense: 1_550_000, current: true, label: "T11" });
    expect(report.trend.at(-2)).toMatchObject({ income: 10_000_000, expense: 2_000_000, current: false });
    expect(report.averageExpense).toBe((2_000_000 + 1_550_000) / 12);
    expect(report.accounts.length).toBeGreaterThan(0);

    const wider = buildMonthReport(data, "2026-11", "family", 3);
    expect(wider.spanText).toBe("3 tháng, đến tháng 11/2026");
    expect(wider.months.map((slice) => [slice.month, slice.income, slice.expense, slice.days.length])).toEqual([
      ["2026-09", 0, 0, 0],
      ["2026-10", 10_000_000, 2_000_000, 2],
      ["2026-11", 30_000_000, 1_550_000, 3],
    ]);
    expect(wider.income).toBe(40_000_000);
    expect(wider.expense).toBe(3_550_000);
    expect(wider.categories.find((row) => row.name === "Ăn uống")?.total).toBe(2_050_000);
    expect(buildMonthReport(data, "2026-11", "family", 9).months).toHaveLength(6);

    const font = readFileSync(new URL("./fonts/Roboto-Regular.ttf", import.meta.url)).toString("base64");
    for (const includeBalances of [false, true]) {
      const text = await (await buildPdf(data, "2026-11", font, { includeBalances, span: includeBalances ? 3 : 1 })).text();
      expect(text.startsWith("%PDF")).toBe(true);
      expect(text).toContain("Roboto");
      expect(text).not.toContain("/DCTDecode");
    }
    const expenseOnly = await (await buildPdf(data, "2026-11", font, { includeBalances: false, expenseOnly: true })).text();
    expect(expenseOnly.startsWith("%PDF")).toBe(true);
    expect(expenseOnly).toContain("Roboto");
  });

  it("xem Tổng gộp thu chi cả hai sổ", () => {
    let data = freshData();
    data = add(data, "t", "30000000", "2026-11-01", "Lương");
    data = add(data, "x", "50k", "2026-11-04", "Ăn uống", "sáng");
    const saved = saveTransaction(data, { type: "x", amountText: "40k", date: "2026-11-05", category: "Đi lại", sub: "", accountId: "a1", toAccountId: "", note: "", scope: "personal" });
    if (!saved.ok) throw new Error(saved.error);
    data = saved.data;

    const family = buildMonthReport(data, "2026-11", "family");
    expect(family.expense).toBe(50_000);
    const total = buildMonthReport(data, "2026-11", "all");
    expect(total.scopeText).toBe("Tổng");
    expect(total.expense).toBe(90_000);
    expect(total.categories.map((row) => row.name).sort()).toEqual(["Ăn uống", "Đi lại"]);
  });

  it("tháng gia đình lấy lương ngày 25 vào tháng sau", () => {
    let data = freshData();
    data = add(data, "t", "1000000", "2026-11-25", "Lương");
    data = add(data, "x", "20k", "2026-12-24", "Ăn uống");
    data = add(data, "x", "9k", "2026-12-25", "Ăn uống");
    const december = buildMonthReport(data, "2026-12", "family");
    expect(december.income).toBe(1_000_000);
    expect(december.expense).toBe(20_000);
    expect(december.days.map((day) => day.date)).toEqual(["2026-11-25", "2026-12-24"]);
    expect(buildMonthReport(data, "2026-11", "family").income).toBe(0);
  });

  it("pdf theo ngày không lấy khoản ngoài khoảng", () => {
    let data = freshData();
    data = add(data, "t", "1000000", "2026-11-25", "Lương");
    data = add(data, "x", "20k", "2026-12-02", "Ăn uống");
    data = add(data, "x", "9k", "2026-12-20", "Ăn uống");
    const report = buildDateReport(data, "2026-12-02", "2026-11-25", "family");
    expect(report?.spanText).toBe("25/11 – 02/12/2026");
    expect(report?.income).toBe(1_000_000);
    expect(report?.expense).toBe(20_000);
    expect(report?.days.map((day) => day.date)).toEqual(["2026-11-25", "2026-12-02"]);
    expect(report?.categories[0]).toMatchObject({ name: "Ăn uống", total: 20_000 });
    expect(buildDateReport(data, "sai", "2026-12-02")).toBeNull();
    expect(buildMonthReport(data, "2026-12", "family", 12, 12).months).toHaveLength(12);
  });

  it("pdf dòng tiền ghi khoản tới hạn", async () => {
    const data = freshData();
    data.planTables[0].income.family = 1_000_000;
    data.planTables[0].items.push({ id: 1, name: "Wifi", amount: 2_000_000, every: 1, start: "2026-12", scope: "family" });
    const font = readFileSync(new URL("./fonts/Roboto-Regular.ttf", import.meta.url)).toString("base64");
    const text = await (await buildPlanPdf({ table: data.planTables[0], scope: "family", from: "2026-12", years: 1, fontBase64: font })).text();
    expect(text.startsWith("%PDF")).toBe(true);
    expect(text).toContain("Roboto");
  });
});

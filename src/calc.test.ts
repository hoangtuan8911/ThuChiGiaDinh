import { describe, expect, it } from "vitest";
import { accountSnapshots, accountStatement, backupAgeDays, cashOutlook, categorySpend, daySeries, familySalaryAmount, groupByWeek, isBonusSalaryMonth, monthSeries, monthTotals, moveWithinDay, nextBuyDate, parseRepeat, planHits, planYearTotals, recentAmounts, reconcileMove, savingsInterest, scheduledSpend, screenOrder, searchExpenses, spanReport, splitSalaryTotal, statementLookback, statementPdfFilename, upcomingRepurchases, weekStart } from "./calc";
import { freshData } from "./defaults";
import { normalize } from "./migrate";
import { bumpAmount, editAmount, formatAmountTyping, ledgerMonthOf, monthRangeLabel, parseAmount, parseRate, shortVnd, viewingMonth } from "./money";
import { createPlanTable, deleteAccount, deletePlan, deletePlanTable, deleteTransaction, duplicatePlanTable, moveTransaction, openPlanTable, reconcileAccount, renameCategory, renamePlanTable, rollSavings, saveAccount, saveBudgets, saveFamilySalary, savePlan, saveSplitIncome, saveTransaction, setPlanIncome, settleSavings } from "./mutate";
import type { AppData, Transaction } from "./types";

function must<T extends { ok: true; data: AppData } | { ok: false; error: string }>(result: T): AppData {
  if (!result.ok) throw new Error(result.error);
  return result.data;
}

function tx(partial: Pick<Transaction, "id" | "type" | "date" | "amount" | "accountId"> & Partial<Transaction>): Transaction {
  return {
    category: partial.type === "p" ? "Chuyển khoản" : "Ăn uống",
    sub: "",
    note: "",
    scope: "family",
    ...partial,
  };
}

describe("parseAmount", () => {
  it("đọc các cách gõ trong đặc tả", () => {
    expect(parseAmount("50k")).toBe(50_000);
    expect(parseAmount("1.5tr")).toBe(1_500_000);
    expect(parseAmount("1,5tr")).toBe(1_500_000);
    expect(parseAmount("150.000")).toBe(150_000);
    expect(parseAmount("150,000")).toBe(150_000);
    expect(parseAmount("150000")).toBe(150_000);
    expect(parseAmount("abc")).toBeNull();
    expect(parseAmount("0")).toBe(0);
  });
});

describe("ô nhập số tiền", () => {
  it("tự thêm dấu chấm phần nghìn", () => {
    expect(formatAmountTyping("1")).toBe("1");
    expect(formatAmountTyping("1500")).toBe("1.500");
    expect(formatAmountTyping("1500000")).toBe("1.500.000");
    expect(formatAmountTyping("1.500.000")).toBe("1.500.000");
    expect(formatAmountTyping("150,000")).toBe("150.000");
    expect(formatAmountTyping("50k")).toBe("50.000");
    expect(formatAmountTyping("1,5tr")).toBe("1.500.000");
    expect(formatAmountTyping("1.5tr")).toBe("1.500.000");
    expect(formatAmountTyping("1,5")).toBe("1,5");
    expect(formatAmountTyping("1.")).toBe("1,");
    expect(formatAmountTyping("1.5")).toBe("1,5");
    expect(formatAmountTyping("1.500")).toBe("1.500");
    expect(formatAmountTyping("1,5t")).toBe("1,5t");
    expect(shortVnd(0)).toBe("0");
    expect(shortVnd(200_000)).toBe("200k");
    expect(shortVnd(2_000_000)).toBe("2tr");
    expect(shortVnd(2_200_000)).toBe("2,2tr");
    expect(shortVnd(1_250_000)).toBe("1,25tr");
    expect(shortVnd(12_000_000)).toBe("12tr");
    expect(shortVnd(1_500_000_000)).toBe("1,5tỷ");
  });

  it("xóa một số ở cuối không biến thành số lẻ", () => {
    expect(formatAmountTyping("1.50", "1.500")).toBe("150");
    expect(formatAmountTyping("15.00", "15.000")).toBe("1.500");
    expect(editAmount("1.500", "1.50", 4)).toEqual({ text: "150", cursor: 3 });
    expect(editAmount("1.500", "1.5000", 6)).toEqual({ text: "15.000", cursor: 6 });
    expect(editAmount("1.500.000", "1.500000", 5)).toEqual({ text: "150.000", cursor: 3 });
    expect(editAmount("50", "50,", 3)).toEqual({ text: "50,", cursor: 3 });
    expect(editAmount("1,5", "1,5tr", 5)).toEqual({ text: "1.500.000", cursor: 9 });
  });

  it("nút 000, nghìn và triệu nhân đúng", () => {
    expect(bumpAmount("", "000")).toBe("");
    expect(bumpAmount("", "k")).toBe("1.000");
    expect(bumpAmount("", "tr")).toBe("1.000.000");
    expect(bumpAmount("50", "000")).toBe("50.000");
    expect(bumpAmount("50", "k")).toBe("50.000");
    expect(bumpAmount("50.000", "k")).toBe("50.000.000");
    expect(bumpAmount("1,5", "tr")).toBe("1.500.000");
    expect(bumpAmount("1,5", "k")).toBe("1.500");
    expect(bumpAmount("50k", "tr")).toBe("50.000.000");
  });

  it("không lưu số đang gõ dở", () => {
    const data = freshData();
    const draft = saveTransaction(data, { type: "x", amountText: "1,5", date: "2026-11-01", category: "Ăn uống", sub: "", accountId: "a1", toAccountId: "", note: "" });
    expect(draft.ok).toBe(false);
    const saved = must(saveTransaction(data, { type: "x", amountText: "1.500.000", date: "2026-11-01", category: "Ăn uống", sub: "", accountId: "a1", toAccountId: "", note: "" }));
    expect(saved.transactions[0]?.amount).toBe(1_500_000);
  });
});

describe("số đã nhập", () => {
  it("ưu tiên số mới của đúng danh mục, không lấy sổ khác", () => {
    const rows = [
      tx({ id: 1, type: "x", date: "2026-11-01", amount: 20_000, accountId: "a1", category: "Ăn uống", sub: "Cà phê" }),
      tx({ id: 2, type: "x", date: "2026-11-03", amount: 35_000, accountId: "a1", category: "Ăn uống", sub: "Cà phê" }),
      tx({ id: 3, type: "x", date: "2026-11-02", amount: 35_000, accountId: "a1", category: "Ăn uống" }),
      tx({ id: 4, type: "x", date: "2026-11-04", amount: 500_000, accountId: "a1", category: "Nhà cửa" }),
      tx({ id: 5, type: "x", date: "2026-11-04", amount: 9_000, accountId: "a1", category: "Ăn uống", scope: "personal" }),
      tx({ id: 6, type: "t", date: "2026-11-04", amount: 1_000_000, accountId: "a1", category: "Lương" }),
    ];
    expect(recentAmounts(rows, { scope: "family", type: "x", category: "Ăn uống", sub: "Cà phê" })).toEqual([35_000, 20_000]);
    expect(recentAmounts(rows, { scope: "family", type: "x", category: "Ăn uống" })).toEqual([35_000, 20_000]);
    expect(recentAmounts(rows, { scope: "family", type: "x", category: "Xăng xe" })).toEqual([500_000, 35_000, 20_000]);
    expect(recentAmounts(rows, { scope: "personal", type: "x", category: "Ăn uống" })).toEqual([9_000]);
  });
});

describe("chia lương", () => {
  it("một tài khoản tăng đúng tổng, mỗi sổ chỉ tính phần của mình", () => {
    const saved = saveSplitIncome(freshData(), {
      familyAmount: "20tr",
      personalAmount: "10tr",
      familyCategory: "Lương",
      personalCategory: "Lương",
      accountId: "a1",
      date: "2026-11-05",
      note: "lương tháng 11",
    });
    const data = must(saved);
    const family = data.transactions.find((tx) => tx.scope === "family");
    const personal = data.transactions.find((tx) => tx.scope === "personal");
    expect(family).toMatchObject({ type: "t", amount: 20_000_000, category: "Lương", accountId: "a1", note: "lương tháng 11 · Gia đình" });
    expect(personal).toMatchObject({ type: "t", amount: 10_000_000, category: "Lương", accountId: "a1", note: "lương tháng 11 · Cá nhân" });
    expect(family?.id).not.toBe(personal?.id);
    expect(accountSnapshots(data).find((item) => item.account.id === "a1")?.available).toBe(30_000_000);
    expect(monthTotals(data.transactions.filter((tx) => tx.scope === "family"), "2026-11").income).toBe(20_000_000);
    expect(monthTotals(data.transactions.filter((tx) => tx.scope === "personal"), "2026-11").income).toBe(10_000_000);
    expect(saveSplitIncome(freshData(), {
      familyAmount: "1,5",
      personalAmount: "10tr",
      familyCategory: "Lương",
      personalCategory: "Lương",
      accountId: "a1",
      date: "2026-11-05",
      note: "",
    }).ok).toBe(false);
    const onlyFamily = saveSplitIncome(freshData(), {
      familyAmount: "20tr",
      personalAmount: "0",
      familyCategory: "Lương",
      personalCategory: "Lương",
      accountId: "a1",
      date: "2026-11-05",
      note: "",
    });
    expect(must(onlyFamily).transactions).toHaveLength(1);
    expect(must(onlyFamily).transactions[0]?.scope).toBe("family");
  });
});

describe("lương gia đình cố định", () => {
  it("tháng thưởng quý và tháng thường, rồi trừ tổng ra phần cá nhân", () => {
    expect(isBonusSalaryMonth("2026-03")).toBe(false);
    expect(isBonusSalaryMonth("2026-04")).toBe(true);
    const salary = { regular: 20_000_000, bonus: 25_000_000 };
    expect(familySalaryAmount(salary, "2026-03-10")).toBe(20_000_000);
    expect(familySalaryAmount(salary, "2026-04-10")).toBe(25_000_000);
    expect(familySalaryAmount({ regular: 0, bonus: 0 }, "2026-03-10")).toBeNull();
    expect(familySalaryAmount(salary, "2026-03-23")).toBe(25_000_000);
    expect(splitSalaryTotal(35_000_000, 20_000_000)).toEqual({ family: 20_000_000, personal: 15_000_000 });
    expect(splitSalaryTotal(35_000_000, 25_000_000)).toEqual({ family: 25_000_000, personal: 10_000_000 });
    expect(splitSalaryTotal(20_000_000, 20_000_000)).toEqual({ family: 20_000_000, personal: 0 });
    expect(splitSalaryTotal(18_000_000, 20_000_000)).toBeNull();
    const saved = must(saveFamilySalary(freshData(), "20tr", "25tr"));
    expect(saved.familySalary).toEqual({ regular: 20_000_000, bonus: 25_000_000 });
    expect(normalize(JSON.parse(JSON.stringify(saved)))?.familySalary).toEqual(saved.familySalary);
  });
});

describe("số dư và thẻ", () => {
  it("khớp ca chấp nhận mục 9", () => {
    let data = freshData();
    data = must(saveAccount(data, { id: "a1", name: "Tài khoản chính", kind: "bank", openingText: "10000000", limitText: "" }));
    data = must(saveAccount(data, { id: "a2", name: "Thẻ tín dụng", kind: "cr", openingText: "0", limitText: "50000000" }));
    const add = (type: "t" | "x" | "p", amount: string, accountId: string, toAccountId = "") => {
      data = must(
        saveTransaction(data, {
          type,
          amountText: amount,
          date: "2026-11-04",
          category: type === "x" ? "Ăn uống" : "Lương",
          sub: "",
          accountId,
          toAccountId,
          note: "",
        }),
      );
    };
    add("t", "30000000", "a1");
    add("x", "2000000", "a1");
    add("x", "5000000", "a2");
    add("p", "3000000", "a1", "a2");
    add("x", "1000000", "a1");

    const snaps = accountSnapshots(data);
    expect(snaps.find((item) => item.account.id === "a1")?.available).toBe(34_000_000);
    expect(snaps.find((item) => item.account.id === "a2")?.debt).toBe(2_000_000);
    expect(snaps.find((item) => item.account.id === "a2")?.available).toBe(48_000_000);
    const month = monthTotals(data.transactions, "2026-11");
    expect(month.income).toBe(30_000_000);
    expect(month.expense).toBe(8_000_000);
  });

  it("sao kê gộp hai sổ, có số dư chạy và bỏ chi dự kiến", () => {
    let data = freshData();
    data = must(saveAccount(data, { id: "a1", name: "Tài khoản chính", kind: "bank", openingText: "1000000", limitText: "" }));
    data = must(saveTransaction(data, {
      type: "t", amountText: "5tr", date: "2026-10-20", category: "Lương", sub: "", accountId: "a1", toAccountId: "", note: "tháng trước", scope: "family",
    }));
    data = must(saveSplitIncome(data, {
      familyAmount: "20tr", personalAmount: "10tr", familyCategory: "Lương", personalCategory: "Lương",
      accountId: "a1", date: "2026-11-05", note: "lương",
    }));
    data = must(saveTransaction(data, {
      type: "x", amountText: "2tr", date: "2026-11-10", category: "Ăn uống", sub: "", accountId: "a1", toAccountId: "", note: "chợ", scope: "personal",
    }));
    data = must(saveTransaction(data, {
      type: "x", amountText: "500k", date: "2026-11-20", category: "Ăn uống", sub: "", accountId: "a1", toAccountId: "", note: "sau này", scope: "family",
    }));
    const statement = accountStatement(data, "a1", "2026-11-01", "2026-11-24", "2026-11-15");
    expect(statement).not.toBeNull();
    expect(statement?.opening).toBe(6_000_000);
    expect(statement?.lines).toHaveLength(3);
    expect(statement?.lines.map((line) => line.scope)).toEqual(["personal", "personal", "family"]);
    expect(statement?.totalIn).toBe(30_000_000);
    expect(statement?.totalOut).toBe(2_000_000);
    expect(statement?.closing).toBe(34_000_000);
    expect(statement?.lines[0]?.balance).toBe(34_000_000);
    expect(statement?.lines.map((line) => line.date)).toEqual(["2026-11-10", "2026-11-05", "2026-11-05"]);
    expect(statement?.planned).toEqual([
      expect.objectContaining({ amount: 500_000, date: "2026-11-20" }),
    ]);
    expect(accountSnapshots(data, "2026-11-15").find((item) => item.account.id === "a1")?.available).toBe(34_000_000);
    expect(statementLookback("2026-12-05", "1w")).toEqual({ from: "2026-11-29", to: "2026-12-05" });
    expect(statementLookback("2026-12-05", "2w")).toEqual({ from: "2026-11-22", to: "2026-12-05" });
    expect(statementLookback("2026-12-05", "3w")).toEqual({ from: "2026-11-15", to: "2026-12-05" });
    expect(statementLookback("2026-12-05", "1m")).toEqual({ from: "2026-11-06", to: "2026-12-05" });
    expect(statementPdfFilename("Tài khoản chính", "2026-12-05")).toBe("Sao ke Tài khoản chính 2026-12-05.pdf");
    expect(statementPdfFilename('A/B:C*', "2026-12-05")).toBe("Sao ke A B C 2026-12-05.pdf");
  });

  it("so sánh thu chi theo tháng, bỏ chuyển khoản và giữ tháng trống", () => {
    const txs = [
      tx({ id: 1, type: "t", date: "2026-10-01", amount: 100, accountId: "a1" }),
      tx({ id: 2, type: "x", date: "2026-11-02", amount: 40, accountId: "a1" }),
      tx({ id: 3, type: "p", date: "2026-11-03", amount: 999, accountId: "a1", toAccountId: "a2" }),
      tx({ id: 4, type: "t", date: "2026-12-01", amount: 5, accountId: "a1" }),
    ];
    const { points, truncated } = monthSeries(txs, "2026-12", "2026-10");
    expect(truncated).toBe(false);
    expect(points.map((point) => point.month)).toEqual(["2026-10", "2026-11", "2026-12"]);
    expect(points[0]).toMatchObject({ income: 100, expense: 0, left: 100 });
    expect(points[1]).toMatchObject({ income: 0, expense: 40, left: -40 });
    expect(points[2]).toMatchObject({ income: 5, expense: 0, left: 5 });
    expect(monthSeries(txs, "không", "2026-11").points).toEqual([]);
  });

  it("xem một tháng theo từng ngày và bỏ chuyển khoản", () => {
    const txs = [
      tx({ id: 1, type: "t", date: "2026-11-01", amount: 100, accountId: "a1" }),
      tx({ id: 2, type: "x", date: "2026-11-01", amount: 40, accountId: "a1" }),
      tx({ id: 3, type: "p", date: "2026-11-01", amount: 999, accountId: "a1", toAccountId: "a2" }),
      tx({ id: 4, type: "x", date: "2026-11-15", amount: 5, accountId: "a1" }),
      tx({ id: 5, type: "x", date: "2026-12-01", amount: 7, accountId: "a1" }),
    ];
    const days = daySeries(txs, "2026-11");
    expect(days).toHaveLength(30);
    expect(days[0]).toMatchObject({ date: "2026-11-01", income: 100, expense: 40, left: 60 });
    expect(days[1]).toMatchObject({ date: "2026-11-02", income: 0, expense: 0 });
    expect(days[14]).toMatchObject({ date: "2026-11-15", expense: 5, income: 0 });
    expect(daySeries(txs, "2024-02")).toHaveLength(29);
    expect(daySeries(txs, "2026-02")).toHaveLength(28);
    expect(daySeries(txs, "không")).toEqual([]);
  });

  it("sổ gia đình tính từ ngày 25 tháng trước đến ngày 24", () => {
    const rows = [
      tx({ id: 1, type: "t", date: "2026-11-25", amount: 20_000_000, accountId: "a1" }),
      tx({ id: 2, type: "x", date: "2026-12-24", amount: 50_000, accountId: "a1" }),
      tx({ id: 3, type: "x", date: "2026-12-25", amount: 9_000, accountId: "a1" }),
      tx({ id: 4, type: "x", date: "2026-11-24", amount: 1_000, accountId: "a1" }),
      tx({ id: 5, type: "x", date: "2026-12-02", amount: 4_000, accountId: "a1", scope: "personal" }),
    ];
    expect(monthRangeLabel("2026-12")).toBe("25/11 – 24/12");
    expect(ledgerMonthOf("2026-12-02")).toBe("2026-12");
    expect(ledgerMonthOf("2026-12-25")).toBe("2027-01");
    expect(ledgerMonthOf("2026-01-24")).toBe("2026-01");
    expect(ledgerMonthOf("2025-12-25")).toBe("2026-01");
    expect(ledgerMonthOf("2026-11-23", "t")).toBe("2026-12");
    expect(ledgerMonthOf("2026-11-24", "t")).toBe("2026-12");
    expect(ledgerMonthOf("2026-11-22", "t")).toBe("2026-11");
    expect(ledgerMonthOf("2026-11-24", "x")).toBe("2026-11");
    expect(viewingMonth(new Date(2026, 11, 2))).toBe("2026-12");
    expect(viewingMonth(new Date(2026, 11, 24))).toBe("2026-12");
    expect(viewingMonth(new Date(2026, 11, 25))).toBe("2027-01");

    const december = monthTotals(rows, "2026-12", "family");
    expect(december.income).toBe(20_000_000);
    expect(december.expense).toBe(50_000);
    expect(monthTotals(rows, "2026-11", "family").expense).toBe(1_000);
    expect(monthTotals(rows, "2026-12", "personal").expense).toBe(4_000);
    expect(monthTotals(rows, "2027-01", "family")).toMatchObject({ income: 0, expense: 9_000 });
    expect(monthTotals(rows, "2026-12", "all")).toMatchObject({ income: 20_000_000, expense: 54_000 });

    const days = daySeries(rows, "2026-12", "family");
    expect(days[0]?.date).toBe("2026-11-23");
    expect(days.at(-1)?.date).toBe("2026-12-24");
    expect(days).toHaveLength(32);
    expect(days.find((day) => day.date === "2026-11-25")).toMatchObject({ income: 20_000_000, expense: 0 });
    expect(daySeries(rows, "2026-03", "family")).toHaveLength(30);
    expect(daySeries(rows, "2024-03", "family")).toHaveLength(31);

    const listed = screenOrder(rows, "2026-12", "family").map((item) => item.date);
    expect(listed).toEqual(["2026-12-24", "2026-11-25"]);
    expect(groupByWeek(rows, "2026-11", "2026-11-26", "family").currentStart).toBeNull();
    expect(groupByWeek(rows, "2026-12", "2026-12-02", "family").currentStart).toBe("2026-11-30");
  });

  it("lương về sớm ngày 23 hoặc 24 tính vào tháng mới, chi thì không", () => {
    const rows = [
      tx({ id: 1, type: "t", date: "2026-11-23", amount: 15_000_000, accountId: "a1" }),
      tx({ id: 2, type: "t", date: "2026-11-22", amount: 1_000, accountId: "a1" }),
      tx({ id: 3, type: "x", date: "2026-11-23", amount: 40_000, accountId: "a1" }),
      tx({ id: 4, type: "x", date: "2026-11-24", amount: 20_000, accountId: "a1" }),
      tx({ id: 5, type: "t", date: "2026-11-24", amount: 8_000_000, accountId: "a1", scope: "personal" }),
      tx({ id: 6, type: "x", date: "2026-11-30", amount: 5_000, accountId: "a1", scope: "personal" }),
    ];
    expect(monthTotals(rows, "2026-12", "family")).toMatchObject({ income: 15_000_000, expense: 0 });
    expect(monthTotals(rows, "2026-11", "family")).toMatchObject({ income: 1_000, expense: 60_000 });
    expect(monthTotals(rows, "2026-12", "personal")).toMatchObject({ income: 8_000_000, expense: 5_000 });
    expect(monthTotals(rows, "2026-11", "personal")).toMatchObject({ income: 0, expense: 0 });
    const listed = screenOrder(rows, "2026-12", "family").map((item) => item.id);
    expect(listed).toEqual([1]);
    expect(screenOrder(rows, "2026-11", "family").map((item) => item.id)).toEqual([4, 3, 2]);
  });

  it("báo cáo theo ngày cộng đúng khoảng, không theo tháng lương", () => {
    const rows = [
      tx({ id: 1, type: "t", date: "2026-11-25", amount: 100, accountId: "a1", category: "Lương" }),
      tx({ id: 2, type: "x", date: "2026-12-02", amount: 40, accountId: "a1", category: "Ăn uống", sub: "Cà phê" }),
      tx({ id: 3, type: "x", date: "2026-11-20", amount: 7, accountId: "a1" }),
      tx({ id: 4, type: "x", date: "2026-11-25", amount: 9, accountId: "a1", scope: "personal" }),
      tx({ id: 5, type: "p", date: "2026-12-02", amount: 999, accountId: "a1", toAccountId: "a2" }),
    ];
    const early = spanReport(rows, "2026-12-01", "2026-12-10", "family");
    expect(early).toMatchObject({ income: 0, expense: 40, from: "2026-12-01", to: "2026-12-10", dayCount: 10 });
    expect(early?.categories[0]).toMatchObject({ name: "Ăn uống", total: 40, percent: 100 });
    expect(early?.categories[0]?.subs).toEqual([{ name: "Cà phê", total: 40 }]);
    const swapped = spanReport(rows, "2026-12-02", "2026-11-25", "family");
    expect(swapped).toMatchObject({ from: "2026-11-25", to: "2026-12-02", income: 100, expense: 40 });
    expect(swapped?.days.map((day) => day.date)).toEqual(["2026-11-25", "2026-12-02"]);
    expect(spanReport(rows, "2026-11-25", "2026-11-25", "personal")?.expense).toBe(9);
    expect(spanReport(rows, "2026-11-25", "2026-12-02", "all")).toMatchObject({ income: 100, expense: 49 });
    expect(spanReport(rows, "nope", "2026-12-02")).toBeNull();
    const long = spanReport(rows, "2026-01-01", "2026-06-30", "family");
    expect(long?.byDay).toBe(false);
    expect(long?.chart.map((point) => point.label)).toEqual(["T1", "T2", "T3", "T4", "T5", "T6"]);
    expect(long?.chart.find((point) => point.key === "2026-12")).toBeUndefined();
    const short = spanReport(rows, "2026-12-01", "2026-12-03", "family");
    expect(short?.byDay).toBe(true);
    expect(short?.chart.map((point) => point.key)).toEqual(["2026-12-01", "2026-12-02", "2026-12-03"]);
    expect(short?.chart[1]).toMatchObject({ income: 0, expense: 40 });
  });

  it("khoảng dài hơn 4 năm chỉ lấy 48 tháng gần nhất", () => {
    const { points, truncated } = monthSeries([], "2020-01", "2026-12");
    expect(truncated).toBe(true);
    expect(points).toHaveLength(48);
    expect(points[0]?.month).toBe("2023-01");
    expect(points.at(-1)?.month).toBe("2026-12");
  });

  it("tô màu Chi/Thu, còn lại, ngân sách và khả dụng thẻ", () => {
    const warn = monthTotals(
      [tx({ id: 1, type: "t", date: "2026-11-01", amount: 10_000_000, accountId: "a1" }), tx({ id: 2, type: "x", date: "2026-11-02", amount: 9_500_000, accountId: "a1" })],
      "2026-11",
    );
    expect(warn.tone).toBe("warn");
    const bad = monthTotals(
      [tx({ id: 1, type: "t", date: "2026-11-01", amount: 10_000_000, accountId: "a1" }), tx({ id: 2, type: "x", date: "2026-11-02", amount: 10_500_000, accountId: "a1" })],
      "2026-11",
    );
    expect(bad.tone).toBe("bad");
    expect(bad.left).toBeLessThan(0);

    let data = freshData();
    data = must(saveBudgets(data, { "Ăn uống": "1000000" }));
    data = must(saveTransaction(data, { type: "x", amountText: "850000", date: "2026-11-01", category: "Ăn uống", sub: "", accountId: "a1", toAccountId: "", note: "" }));
    expect(categorySpend(data, "2026-11").find((row) => row.name === "Ăn uống")?.tag).toBe("Sát mức");
    data = must(saveTransaction(data, { type: "x", amountText: "350000", date: "2026-11-02", category: "Ăn uống", sub: "", accountId: "a1", toAccountId: "", note: "" }));
    expect(categorySpend(data, "2026-11").find((row) => row.name === "Ăn uống")?.tag).toBe("VƯỢT");

    let card = freshData();
    card = must(saveAccount(card, { id: "a2", name: "Thẻ tín dụng", kind: "cr", openingText: "0", limitText: "10000000" }));
    card = must(saveTransaction(card, { type: "x", amountText: "9000000", date: "2026-11-01", category: "Ăn uống", sub: "", accountId: "a2", toAccountId: "", note: "" }));
    expect(accountSnapshots(card).find((item) => item.account.id === "a2")?.tone).toBe("warn");
    card = must(saveTransaction(card, { type: "x", amountText: "2000000", date: "2026-11-02", category: "Ăn uống", sub: "", accountId: "a2", toAccountId: "", note: "" }));
    expect(accountSnapshots(card).find((item) => item.account.id === "a2")?.tone).toBe("bad");
  });
});

describe("sắp xếp trong ngày", () => {
  const day = [
    tx({ id: 1, type: "x", date: "2026-11-04", amount: 1, accountId: "a1", note: "A" }),
    tx({ id: 2, type: "x", date: "2026-11-04", amount: 1, accountId: "a1", note: "B" }),
    tx({ id: 3, type: "x", date: "2026-11-04", amount: 1, accountId: "a1", note: "C" }),
    tx({ id: 9, type: "x", date: "2026-11-03", amount: 1, accountId: "a1", note: "khác ngày" }),
  ];

  it("hiển thị C, B, A rồi đưa A lên một bậc thành C, A, B", () => {
    expect(screenOrder(day, "2026-11").map((item) => item.note)).toEqual(["C", "B", "A", "khác ngày"]);
    const moved = moveWithinDay(day, 1, -1);
    expect(screenOrder(moved, "2026-11").map((item) => item.note)).toEqual(["C", "A", "B", "khác ngày"]);
    expect(moveWithinDay(moved, 3, -1).map((item) => item.order)).toEqual(moved.map((item) => item.order));
    expect(moved.find((item) => item.note === "khác ngày")?.order).toBeUndefined();
  });
});

describe("gom theo tuần", () => {
  const rows = [
    tx({ id: 1, type: "x", date: "2026-11-08", amount: 20_000, accountId: "a1" }),
    tx({ id: 2, type: "t", date: "2026-11-02", amount: 100_000, accountId: "a1" }),
    tx({ id: 3, type: "x", date: "2026-11-01", amount: 50_000, accountId: "a1" }),
    tx({ id: 4, type: "p", date: "2026-11-08", amount: 5_000, accountId: "a1" }),
  ];

  it("tuần bắt đầu từ thứ Hai", () => {
    expect(weekStart("2026-11-08")).toBe("2026-11-02");
    expect(weekStart("2026-11-02")).toBe("2026-11-02");
    expect(weekStart("2026-11-01")).toBe("2026-10-26");
  });

  it("tuần này mở riêng, tuần trước chỉ còn tổng thu và chi", () => {
    const grouped = groupByWeek(rows, "2026-11", "2026-11-08");
    expect(grouped.currentStart).toBe("2026-11-02");
    expect(grouped.buckets.map((bucket) => bucket.start)).toEqual(["2026-11-02", "2026-10-26"]);
    expect(grouped.buckets[0]).toMatchObject({ income: 100_000, expense: 20_000 });
    expect(grouped.buckets[0].transactions.map((item) => item.id)).toEqual([4, 1, 2]);
    expect(grouped.buckets[1]).toMatchObject({ income: 0, expense: 50_000 });
  });

  it("tháng khác không có tuần hiện tại", () => {
    const grouped = groupByWeek(rows, "2026-11", "2026-10-15");
    expect(grouped.currentStart).toBeNull();
    expect(grouped.buckets).toHaveLength(2);
  });

  it("tuần này chưa có giao dịch vẫn có một dòng", () => {
    const grouped = groupByWeek([], "2026-11", "2026-11-08");
    expect(grouped.buckets).toEqual([{ start: "2026-11-02", end: "2026-11-08", income: 0, expense: 0, transactions: [] }]);
  });
});

describe("danh mục và tài khoản", () => {
  it("đổi tên danh mục kéo theo giao dịch và ngân sách", () => {
    let data = freshData();
    data = must(saveBudgets(data, { "Ăn uống": "1000000" }));
    data = must(saveTransaction(data, { type: "x", amountText: "10000", date: "2026-11-01", category: "Ăn uống", sub: "Cà phê", accountId: "a1", toAccountId: "", note: "" }));
    data = must(renameCategory(data, "expense", "Ăn uống", "Ăn nhậu"));
    expect(data.transactions[0]?.category).toBe("Ăn nhậu");
    expect(data.transactions[0]?.sub).toBe("Cà phê");
    expect(data.budgets.family["Ăn nhậu"]).toBe(1_000_000);
    expect(data.budgets.family["Ăn uống"]).toBeUndefined();
    expect(data.categories.family.expense.find((category) => category.name === "Ăn nhậu")?.subs).toEqual(["Ăn ngoài", "Cà phê"]);
  });

  it("hai tài khoản thêm liền nhau không trùng mã", () => {
    let data = freshData();
    data = must(saveAccount(data, { name: "Ví", kind: "ew", openingText: "0", limitText: "" }));
    data = must(saveAccount(data, { name: "Tiền mặt", kind: "cash", openingText: "0", limitText: "" }));
    const ids = data.accounts.map((account) => account.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("từ chối xóa tài khoản đã có giao dịch và chuyển vào chính nó", () => {
    let data = freshData();
    data = must(saveTransaction(data, { type: "x", amountText: "10000", date: "2026-11-01", category: "Ăn uống", sub: "", accountId: "a1", toAccountId: "", note: "" }));
    expect(deleteAccount(data, "a1").ok).toBe(false);
    const unused = must(saveAccount(data, { name: "Tiền mặt", kind: "cash", openingText: "0", limitText: "" }));
    const cash = unused.accounts.find((account) => account.name === "Tiền mặt");
    expect(cash && deleteAccount(unused, cash.id).ok).toBe(true);
    expect(saveTransaction(data, { type: "p", amountText: "1000", date: "2026-11-01", category: "", sub: "", accountId: "a1", toAccountId: "a1", note: "" }).ok).toBe(false);
  });
});

describe("di trú dữ liệu cũ", () => {
  it("đọc bản HTML rút gọn và khôi phục đúng số", () => {
    const restored = normalize({
      tx: [{ id: 1, t: "x", d: "2026-11-01", a: 1000, c: "Ăn uống", sc: "Cà phê", n: "cafe", src: "c" }],
      bud: [["Ăn uống", 500000]],
      cats: { thu: ["Lương"], chi: [{ n: "Ăn uống", s: ["Cà phê"], c: "#ff0000" }] },
      acc: { open: 10_000_000, debt: 2000, limit: 5_000_000 },
    });
    expect(restored?.accounts.find((account) => account.id === "a1")?.opening).toBe(10_000_000);
    expect(restored?.accounts.find((account) => account.id === "a2")).toMatchObject({ opening: 2000, limit: 5_000_000 });
    expect(restored?.transactions[0]).toMatchObject({ accountId: "a2", category: "Ăn uống", sub: "Cà phê", scope: "family" });
    expect(restored?.budgets.family["Ăn uống"]).toBe(500_000);
    expect(restored?.categories.personal.expense.some((category) => category.name === "Đi lại")).toBe(true);
    expect(JSON.parse(JSON.stringify(normalize(JSON.parse(JSON.stringify(restored)))))).toEqual(restored);
  });
});

describe("hai sổ", () => {
  it("chi cá nhân không vào tổng và danh mục của gia đình", () => {
    let data = freshData();
    data = must(saveTransaction(data, { type: "x", amountText: "100k", date: "2026-11-02", category: "Ăn uống", sub: "", accountId: "a1", toAccountId: "", note: "", scope: "family" }));
    data = must(saveTransaction(data, { type: "x", amountText: "40k", date: "2026-11-03", category: "Đi lại", sub: "Xăng", accountId: "a1", toAccountId: "", note: "", scope: "personal" }));
    const family = data.transactions.filter((item) => item.scope === "family");
    const personal = data.transactions.filter((item) => item.scope === "personal");
    expect(monthTotals(family, "2026-11").expense).toBe(100_000);
    expect(monthTotals(personal, "2026-11").expense).toBe(40_000);
    expect(categorySpend(data, "2026-11", "family").map((row) => row.name)).toEqual(["Ăn uống"]);
    expect(categorySpend(data, "2026-11", "personal").map((row) => row.name)).toEqual(["Đi lại"]);
  });

  it("xem Tổng cộng cả hai sổ và ngân sách cùng tên", () => {
    let data = freshData();
    data = must(saveBudgets(data, { "Ăn uống": "1000000" }, "family"));
    data = must(saveBudgets(data, { "Ăn uống": "500000" }, "personal"));
    data = must(saveTransaction(data, { type: "x", amountText: "100k", date: "2026-11-02", category: "Ăn uống", sub: "", accountId: "a1", toAccountId: "", note: "", scope: "family" }));
    data = must(saveTransaction(data, { type: "x", amountText: "40k", date: "2026-11-03", category: "Đi lại", sub: "Xăng", accountId: "a1", toAccountId: "", note: "", scope: "personal" }));
    const total = monthTotals(data.transactions, "2026-11");
    expect(total.expense).toBe(140_000);
    const spend = categorySpend(data, "2026-11", "all");
    expect(spend.map((row) => row.name).sort()).toEqual(["Ăn uống", "Đi lại"]);
    expect(spend.find((row) => row.name === "Ăn uống")?.budget).toBe(1_500_000);
    expect(spend.find((row) => row.name === "Đi lại")?.total).toBe(40_000);
  });

  it("chuyển khoản chi cũ sang cá nhân và mang theo danh mục", () => {
    let data = freshData();
    data = must(saveTransaction(data, { type: "x", amountText: "50k", date: "2026-11-04", category: "Nhà cửa", sub: "Điện", accountId: "a1", toAccountId: "", note: "điện", scope: "family" }));
    const id = data.transactions[0]?.id ?? 0;
    data = moveTransaction(data, id, "personal");
    expect(data.transactions[0]?.scope).toBe("personal");
    expect(data.categories.personal.expense.find((category) => category.name === "Nhà cửa")?.subs).toContain("Điện");
    expect(data.categories.family.expense.some((category) => category.name === "Nhà cửa")).toBe(true);
    expect(categorySpend(data, "2026-11", "personal").find((row) => row.name === "Nhà cửa")?.total).toBe(50_000);
    expect(categorySpend(data, "2026-11", "family").find((row) => row.name === "Nhà cửa")).toBeUndefined();
    data = moveTransaction(data, id, "family");
    expect(data.transactions[0]?.scope).toBe("family");
  });

  it("sổ cũ không có scope được đưa vào gia đình", () => {
    const restored = normalize({
      accounts: [{ id: "a1", name: "Tài khoản chính", kind: "bank", opening: 0 }],
      categories: { income: [{ name: "Lương", subs: [] }], expense: [{ name: "Nhà cửa", subs: ["Điện"] }] },
      budgets: { "Nhà cửa": 1000 },
      transactions: [{ id: 1, type: "x", date: "2026-11-01", amount: 10, category: "Nhà cửa", sub: "Điện", accountId: "a1" }],
    });
    expect(restored?.transactions[0]?.scope).toBe("family");
    expect(restored?.categories.family.expense[0]?.name).toBe("Nhà cửa");
    expect(restored?.budgets.family["Nhà cửa"]).toBe(1000);
    expect(restored?.budgets.personal).toEqual({});
    expect(restored?.categories.personal.income.some((category) => category.name === "Lương")).toBe(true);
  });
});

describe("sẽ mua lại", () => {
  it("vài tháng hoặc vài năm một lần", () => {
    const rows = [
      tx({ id: 1, type: "x", date: "2026-01-15", amount: 200_000, accountId: "a1", category: "Nhà cửa", sub: "Internet", note: "Wifi", repeat: { every: 3, unit: "month" }, scope: "family" }),
      tx({ id: 2, type: "x", date: "2024-03-01", amount: 1_200_000, accountId: "a1", category: "Sức khỏe", sub: "Bảo hiểm y tế", note: "", repeat: { every: 2, unit: "year" }, scope: "personal" }),
      tx({ id: 3, type: "x", date: "2026-11-01", amount: 50_000, accountId: "a1" }),
      tx({ id: 4, type: "t", date: "2026-11-01", amount: 9_000_000, accountId: "a1", category: "Lương" }),
    ];
    expect(nextBuyDate("2026-01-31", { every: 1, unit: "month" }, "2026-01-31")).toBe("2026-02-28");
    expect(nextBuyDate("2026-01-31", { every: 1, unit: "month" }, "2026-03-31")).toBe("2026-04-30");
    expect(nextBuyDate("2024-02-29", { every: 1, unit: "year" }, "2026-11-29")).toBe("2027-02-28");
    const upcoming = upcomingRepurchases(rows, "2026-11-29");
    expect(upcoming.map((item) => [item.title, item.nextDate, item.withinYear])).toEqual([
      ["Wifi · Nhà cửa › Internet", "2027-01-15", 200_000 * 4],
      ["Sức khỏe › Bảo hiểm y tế", "2028-03-01", 0],
    ]);
    expect(upcoming[0]?.scope).toBe("family");
    expect(upcoming[1]?.scope).toBe("personal");
  });

  it("ngày ở tương lai là lần mua đó", () => {
    const rows = [
      tx({ id: 1, type: "x", date: "2026-12-20", amount: 80_000, accountId: "a1", repeat: { every: 3, unit: "month" } }),
      tx({ id: 2, type: "x", date: "2026-11-29", amount: 90_000, accountId: "a1", repeat: { every: 2, unit: "year" } }),
    ];
    const upcoming = upcomingRepurchases(rows, "2026-11-29");
    expect(upcoming[0]).toMatchObject({ nextDate: "2026-12-20", withinYear: 80_000 * 4 });
    expect(upcoming[1]).toMatchObject({ nextDate: "2028-11-29", withinYear: 0 });
  });

  it("giới hạn 11 tháng và 5 năm, đọc cả bản cũ", () => {
    expect(parseRepeat("month")).toEqual({ every: 1, unit: "month" });
    expect(parseRepeat("year")).toEqual({ every: 1, unit: "year" });
    expect(parseRepeat({ every: 20, unit: "month" })).toEqual({ every: 11, unit: "month" });
    expect(parseRepeat({ every: 9, unit: "year" })).toEqual({ every: 5, unit: "year" });
    expect(parseRepeat({ every: 0, unit: "month" })).toBeUndefined();
    expect(parseRepeat("tuần")).toBeUndefined();
  });

  it("sửa khoản cũ để bật rồi tắt", () => {
    let data = freshData();
    data = must(saveTransaction(data, { type: "x", amountText: "200000", date: "2026-11-01", category: "Nhà cửa", sub: "Internet", accountId: "a1", toAccountId: "", note: "Wifi", scope: "family" }));
    const id = data.transactions[0]?.id ?? 0;
    data = must(saveTransaction(data, { id, type: "x", amountText: "200000", date: "2026-11-01", category: "Nhà cửa", sub: "Internet", accountId: "a1", toAccountId: "", note: "Wifi", scope: "family", repeat: { every: 2, unit: "year" } }));
    expect(data.transactions[0]?.repeat).toEqual({ every: 2, unit: "year" });
    data = must(saveTransaction(data, { id, type: "x", amountText: "200000", date: "2026-11-01", category: "Nhà cửa", sub: "Internet", accountId: "a1", toAccountId: "", note: "Wifi", scope: "family", repeat: { every: 9, unit: "year" } }));
    expect(data.transactions[0]?.repeat).toEqual({ every: 5, unit: "year" });
    data = must(saveTransaction(data, { id, type: "x", amountText: "200000", date: "2026-11-01", category: "Nhà cửa", sub: "Internet", accountId: "a1", toAccountId: "", note: "Wifi", scope: "family", repeat: null }));
    expect(data.transactions[0]?.repeat).toBeUndefined();
    const restored = normalize({
      ...data,
      transactions: [
        { ...data.transactions[0], repeat: "month" },
        { ...data.transactions[0], id: 9, repeat: { every: 4, unit: "month" } },
        { ...data.transactions[0], id: 10, repeat: "tuần" },
      ],
    });
    expect(restored?.transactions.find((item) => item.id === id)?.repeat).toEqual({ every: 1, unit: "month" });
    expect(restored?.transactions.find((item) => item.id === 9)?.repeat).toEqual({ every: 4, unit: "month" });
    expect(restored?.transactions.find((item) => item.id === 10)?.repeat).toBeUndefined();
  });
});

describe("tìm khoản đã chi", () => {
  it("đúng số tiền, chọn một sổ hoặc cả hai, bỏ qua khoản thu", () => {
    const rows = [
      tx({ id: 1, type: "x", date: "2026-11-01", amount: 50_000, accountId: "a1", scope: "family" }),
      tx({ id: 2, type: "x", date: "2026-11-04", amount: 50_000, accountId: "a1", scope: "personal" }),
      tx({ id: 3, type: "t", date: "2026-11-04", amount: 50_000, accountId: "a1", scope: "family", category: "Lương" }),
      tx({ id: 4, type: "x", date: "2026-10-01", amount: 20_000, accountId: "a1", scope: "family" }),
      tx({ id: 5, type: "x", date: "2026-11-02", amount: 50_000, accountId: "a1", scope: "family" }),
    ];
    expect(searchExpenses(rows, { amount: 50_000, scope: "all" }).map((item) => item.id)).toEqual([2, 5, 1]);
    expect(searchExpenses(rows, { amount: 50_000, scope: "family" }).map((item) => item.id)).toEqual([5, 1]);
    expect(searchExpenses(rows, { amount: 50_000, scope: "personal" }).map((item) => item.id)).toEqual([2]);
    expect(searchExpenses(rows, { amount: 20_000, scope: "personal" })).toEqual([]);
  });
});

describe("nhắc sao lưu", () => {
  it("đếm số ngày kể từ lần sao lưu gần nhất", () => {
    expect(backupAgeDays(undefined, "2026-11-04")).toBeNull();
    expect(backupAgeDays("2026-10-01", "2026-11-04")).toBe(34);
  });
});

describe("khoản sẽ chi", () => {
  const from = "2026-12";

  it("tính lần chi từ tháng bắt đầu, kể cả khi lần đầu đã qua", () => {
    const wifi = { id: 1, name: "Wifi", amount: 200_000, every: 1, start: from, scope: "family" as const };
    expect(planHits(wifi, from, 12)).toHaveLength(12);
    expect(planHits(wifi, from, 12)[0]).toBe("2026-12");
    expect(planHits(wifi, from, 12).at(-1)).toBe("2027-11");
    const insurance = { id: 2, name: "Bảo hiểm", amount: 1_200_000, every: 12, start: "2025-03", scope: "personal" as const };
    expect(planHits(insurance, from, 36)).toEqual(["2027-03", "2028-03", "2029-03"]);
    expect(planHits({ ...insurance, start: "2027-03", every: 60 }, from, 36)).toEqual(["2027-03"]);
  });

  it("thấy tháng chi nhiều và tháng chi vượt thu", () => {
    let data = freshData();
    data = must(savePlan(data, { name: "Wifi", amountText: "200000", everyText: "1", unit: "month", start: from, scope: "family" }));
    data = must(savePlan(data, { name: "Sửa nhà", amountText: "2000000", everyText: "1", unit: "year", start: "2027-01", scope: "family" }));
    data = must(setPlanIncome(data, "family", "1000000"));
    const flow = cashOutlook(data.planTables[0], "family", from, 12);
    expect(flow.find((row) => row.month === "2026-12")).toMatchObject({ expense: 200_000, over: false, heavy: false });
    expect(flow.find((row) => row.month === "2027-01")).toMatchObject({ expense: 2_200_000, over: true, heavy: true, names: ["Wifi", "Sửa nhà"] });
    const years = planYearTotals(data.planTables[0], "family", from);
    expect(years.map((item) => item.expense)).toEqual([200_000 * 12 + 2_000_000, 200_000 * 24 + 4_000_000, 200_000 * 36 + 6_000_000]);
    expect(years[0]?.left).toBe(1_000_000 * 12 - (200_000 * 12 + 2_000_000));
  });

  it("lưu nhiều bảng, sửa lại và không nhận chu kỳ quá 5 năm", () => {
    let data = freshData();
    data = must(savePlan(data, { name: "Wifi", amountText: "200000", everyText: "1", unit: "month", start: from, scope: "family" }));
    data = must(renamePlanTable(data, "Năm nay"));
    data = createPlanTable(data);
    expect(data.planTables.map((table) => table.name)).toEqual(["Năm nay", "Bảng 2"]);
    expect(data.activePlanId).toBe(2);
    data = must(savePlan(data, { name: "Xe", amountText: "5000000", everyText: "5", unit: "year", start: "2027-06", scope: "personal" }));
    expect(data.planTables[1]?.items[0]).toMatchObject({ every: 60, start: "2027-06" });
    data = duplicatePlanTable(data);
    expect(data.planTables).toHaveLength(3);
    expect(data.planTables[2]?.items).toHaveLength(1);
    data = openPlanTable(data, 1);
    expect(data.activePlanId).toBe(1);
    const wifi = data.planTables[0]?.items[0];
    data = must(savePlan(data, { id: wifi?.id, name: "Wifi nhà", amountText: "250000", everyText: "18", unit: "month", start: from, scope: "family" }));
    expect(data.planTables[0]?.items[0]).toMatchObject({ name: "Wifi nhà", every: 18 });
    data = deletePlan(data, wifi?.id ?? 0);
    expect(data.planTables[0]?.items).toHaveLength(0);
    expect(data.planTables[1]?.items).toHaveLength(1);
    data = openPlanTable(data, data.planTables[2]?.id ?? 0);
    data = must(deletePlanTable(data));
    expect(data.planTables).toHaveLength(2);
    expect(deletePlanTable({ ...data, planTables: data.planTables.slice(0, 1), activePlanId: data.planTables[0]?.id ?? 1 }).ok).toBe(false);
    expect(savePlan(data, { name: "Xe", amountText: "1000", everyText: "6", unit: "year", start: from, scope: "family" }).ok).toBe(false);
    expect(savePlan(data, { name: "Xe", amountText: "1000", everyText: "61", unit: "month", start: from, scope: "family" }).ok).toBe(false);
    expect(savePlan(data, { name: "", amountText: "1000", everyText: "1", unit: "month", start: from, scope: "family" }).ok).toBe(false);
  });

  it("sổ cũ một danh sách được gom thành một bảng", () => {
    const saved = freshData();
    const { planTables: _tables, activePlanId: _active, ...oldBook } = saved;
    const loaded = normalize({
      ...oldBook,
      plans: [
        { id: 1, name: "Học phí", amount: 500_000, every: 6, scope: "personal" },
        { id: 2, name: "", amount: 1, every: 1 },
        { id: 3, name: "Quá 5 năm", amount: 1, every: 61 },
      ],
    });
    expect(loaded?.planTables).toHaveLength(1);
    expect(loaded?.planTables[0]?.name).toBe("Bảng 1");
    expect(loaded?.planTables[0]?.items).toEqual([{ id: 1, name: "Học phí", amount: 500_000, every: 6, start: viewingMonth(), scope: "personal" }]);
    const kept = normalize({
      ...saved,
      activePlanId: 4,
      planTables: [{ id: 4, name: "Có xe", income: { family: 15_000_000, personal: 0 }, items: [{ id: 1, name: "Xe", amount: 5_000_000, every: 60, start: "2027-06", scope: "family" }] }],
    });
    expect(kept?.activePlanId).toBe(4);
    expect(kept?.planTables[0]?.items[0]?.every).toBe(60);
  });
});

describe("tiết kiệm", () => {
  function book() {
    let data = freshData();
    data = must(saveAccount(data, { name: "Sổ tiết kiệm", kind: "sv", openingText: "0", limitText: "" }));
    const id = data.accounts.find((account) => account.kind === "sv")?.id ?? "";
    return { data, id };
  }

  function send(data: AppData, id: string, extra?: Partial<{ months: number; rateText: string; interest: "compound" | "payout"; payoutAccountId: string; amountText: string; date: string }>) {
    return saveTransaction(data, {
      type: "p",
      amountText: extra?.amountText ?? "100000000",
      date: extra?.date ?? "2026-01-15",
      category: "",
      sub: "",
      accountId: "a1",
      toAccountId: id,
      note: "",
      scope: "family",
      savings: {
        months: extra?.months ?? 6,
        rateText: extra?.rateText ?? "6",
        interest: extra?.interest ?? "compound",
        payoutAccountId: extra?.payoutAccountId ?? "",
      },
    });
  }

  it("tính lãi bằng lãi suất năm chia 12, nhân kì hạn và số tiền", () => {
    expect(parseRate("5,5")).toBe(5.5);
    expect(parseRate("6%")).toBe(6);
    expect(savingsInterest(100_000_000, 6, 6)).toBe(3_000_000);
    expect(savingsInterest(100_000_000, 5.5, 12)).toBe(5_500_000);
  });

  it("chuyển vào tiết kiệm thì mở sổ, không rút bằng chuyển thường", () => {
    const { data, id } = book();
    const saved = must(send(data, id));
    expect(saved.deposits).toHaveLength(1);
    expect(saved.deposits[0]).toMatchObject({ accountId: id, principal: 100_000_000, months: 6, rate: 6, interest: "compound", start: "2026-01-15" });
    expect(accountSnapshots(saved).find((item) => item.account.id === id)?.available).toBe(100_000_000);
    expect(send(data, id, { months: 5 }).ok).toBe(false);
    expect(send(data, id, { rateText: "0" }).ok).toBe(false);
    expect(saveTransaction(saved, {
      type: "p", amountText: "1000000", date: "2026-02-01", category: "", sub: "", accountId: id, toAccountId: "a1", note: "",
    }).ok).toBe(false);
  });

  it("sau ngày đáo hạn thì cộng lãi vào gốc và gửi tiếp, đúng ngày thì chưa ghi", () => {
    const { data, id } = book();
    const saved = must(send(data, id));
    expect(rollSavings(saved, "2026-07-15")).toBe(saved);
    const once = rollSavings(saved, "2026-07-16");
    expect(once.deposits[0]).toMatchObject({ principal: 103_000_000, start: "2026-07-15" });
    expect(once.transactions.filter((tx) => tx.category === "Lãi tiết kiệm")).toEqual([
      expect.objectContaining({ type: "t", amount: 3_000_000, accountId: id, date: "2026-07-15" }),
    ]);
    const twice = rollSavings(saved, "2027-01-16");
    expect(twice.deposits[0]?.principal).toBe(106_090_000);
    expect(twice.transactions.filter((tx) => tx.category === "Lãi tiết kiệm").map((tx) => tx.amount)).toEqual([3_000_000, 3_090_000]);
    expect(rollSavings(twice, "2027-01-16")).toBe(twice);
  });

  it("lãi về tài khoản khác thì ghi thu ở đó, gốc không đổi", () => {
    const { data, id } = book();
    const saved = must(send(data, id, { interest: "payout", payoutAccountId: "a1" }));
    const rolled = rollSavings(saved, "2026-07-16");
    expect(rolled.deposits[0]?.principal).toBe(100_000_000);
    expect(rolled.transactions.find((tx) => tx.category === "Lãi tiết kiệm")).toMatchObject({ accountId: "a1", amount: 3_000_000 });
    expect(accountSnapshots(rolled).find((item) => item.account.id === "a1")?.available).toBe(-97_000_000);
  });

  it("tất toán sớm chuyển gốc và ghi đúng số lãi được nhập", () => {
    const { data, id } = book();
    const saved = must(send(data, id));
    const depositId = saved.deposits[0]?.id ?? 0;
    const settled = must(settleSavings(saved, { depositId, toAccountId: "a1", interestText: "100000", date: "2026-03-01", today: "2026-03-01" }));
    expect(settled.deposits[0]?.closed).toBe("2026-03-01");
    expect(accountSnapshots(settled).find((item) => item.account.id === id)?.available).toBe(0);
    expect(accountSnapshots(settled).find((item) => item.account.id === "a1")?.available).toBe(100_000);
    expect(rollSavings(settled, "2026-08-01")).toBe(settled);
    expect(settleSavings(saved, { depositId, toAccountId: id, interestText: "0", date: "2026-03-01", today: "2026-03-01" }).ok).toBe(false);
  });

  it("sửa và xóa được khi chưa đáo hạn", () => {
    const { data, id } = book();
    const saved = must(send(data, id));
    const transferId = saved.deposits[0]?.transferId ?? 0;
    const edited = must(saveTransaction(saved, {
      id: transferId, type: "p", amountText: "50000000", date: "2026-01-15", category: "", sub: "", accountId: "a1", toAccountId: id, note: "", scope: "family",
      savings: { months: 12, rateText: "5,5", interest: "compound", payoutAccountId: "" },
    }));
    expect(edited.deposits[0]).toMatchObject({ principal: 50_000_000, months: 12, rate: 5.5 });
    const removed = must(deleteTransaction(edited, transferId));
    expect(removed.deposits).toEqual([]);
    expect(removed.transactions.some((tx) => tx.id === transferId)).toBe(false);
  });

  it("mở lại sổ cũ vẫn giữ khoản tiết kiệm hợp lệ", () => {
    const { data, id } = book();
    const saved = must(send(data, id));
    expect(normalize(saved)?.deposits).toHaveLength(1);
    const broken = { ...saved, deposits: [{ ...saved.deposits[0], months: 5 }] };
    expect(normalize(broken)?.deposits).toEqual([]);
  });
});

describe("đối soát số dư", () => {
  it("ghi chi khi số thật thấp hơn, ghi thu khi số thật cao hơn", () => {
    let data = freshData();
    data = must(saveAccount(data, { id: "a1", name: "Tài khoản chính", kind: "bank", openingText: "10000000", limitText: "" }));
    data.categories.family.expense = data.categories.family.expense.filter((item) => item.name !== "Điều chỉnh số dư");
    const fix = { how: "category" as const, category: "Điều chỉnh số dư", otherAccountId: "" };
    const lower = must(reconcileAccount(data, { accountId: "a1", actualText: "8000000", date: "2026-12-03", scope: "family", today: "2026-12-03", ...fix }));
    expect(lower.transactions.at(-1)).toMatchObject({ type: "x", amount: 2_000_000, category: "Điều chỉnh số dư", note: "Đối soát số dư" });
    expect(lower.categories.family.expense.some((item) => item.name === "Điều chỉnh số dư")).toBe(true);
    expect(accountSnapshots(lower).find((item) => item.account.id === "a1")?.available).toBe(8_000_000);
    expect(reconcileAccount(lower, { accountId: "a1", actualText: "8000000", date: "2026-12-03", scope: "family", today: "2026-12-03", ...fix }).ok).toBe(false);
    const higher = must(reconcileAccount(data, { accountId: "a1", actualText: "12000000", date: "2026-12-03", scope: "family", today: "2026-12-03", ...fix, category: "Thu khác" }));
    expect(higher.transactions.at(-1)).toMatchObject({ type: "t", amount: 2_000_000, category: "Thu khác" });
    expect(accountSnapshots(higher).find((item) => item.account.id === "a1")?.available).toBe(12_000_000);
    expect(reconcileMove(10_000_000, 8_000_000, false)).toEqual({ type: "x", amount: 2_000_000 });
  });

  it("chuyển phần lệch sang tài khoản khác", () => {
    let data = freshData();
    data = must(saveAccount(data, { id: "a1", name: "Tài khoản chính", kind: "bank", openingText: "10000000", limitText: "" }));
    data = must(saveAccount(data, { name: "Ví", kind: "ew", openingText: "0", limitText: "" }));
    const wallet = data.accounts.find((account) => account.kind === "ew")?.id ?? "";
    const moved = must(reconcileAccount(data, {
      accountId: "a1", actualText: "8000000", date: "2026-12-03", scope: "family", today: "2026-12-03",
      how: "transfer", category: "", otherAccountId: wallet,
    }));
    expect(moved.transactions.at(-1)).toMatchObject({ type: "p", amount: 2_000_000, accountId: "a1", toAccountId: wallet });
    expect(accountSnapshots(moved).find((item) => item.account.id === "a1")?.available).toBe(8_000_000);
    expect(accountSnapshots(moved).find((item) => item.account.id === wallet)?.available).toBe(2_000_000);
  });

  it("thẻ có hạn mức thì đối chiếu khả dụng, chưa có hạn mức thì đối chiếu dư nợ", () => {
    let data = freshData();
    data = must(saveAccount(data, { id: "a2", name: "Thẻ tín dụng", kind: "cr", openingText: "0", limitText: "10000000" }));
    data = must(saveTransaction(data, { type: "x", amountText: "1000000", date: "2026-12-01", category: "Ăn uống", sub: "", accountId: "a2", toAccountId: "", note: "" }));
    const fix = { how: "category" as const, category: "Ăn uống", otherAccountId: "" };
    const spent = must(reconcileAccount(data, { accountId: "a2", actualText: "8000000", date: "2026-12-03", scope: "family", today: "2026-12-03", ...fix }));
    expect(spent.transactions.at(-1)).toMatchObject({ type: "x", amount: 1_000_000, accountId: "a2" });
    expect(accountSnapshots(spent).find((item) => item.account.id === "a2")?.available).toBe(8_000_000);
    const paid = must(reconcileAccount(data, {
      accountId: "a2", actualText: "9500000", date: "2026-12-03", scope: "family", today: "2026-12-03",
      how: "transfer", category: "", otherAccountId: "a1",
    }));
    expect(paid.transactions.at(-1)).toMatchObject({ type: "p", amount: 500_000, accountId: "a1", toAccountId: "a2" });
    expect(accountSnapshots(paid).find((item) => item.account.id === "a2")?.available).toBe(9_500_000);
    let bare = freshData();
    bare = must(saveTransaction(bare, { type: "x", amountText: "1000000", date: "2026-12-01", category: "Ăn uống", sub: "", accountId: "a2", toAccountId: "", note: "" }));
    const more = must(reconcileAccount(bare, { accountId: "a2", actualText: "1500000", date: "2026-12-03", scope: "personal", today: "2026-12-03", ...fix, category: "Điều chỉnh số dư" }));
    expect(more.transactions.at(-1)).toMatchObject({ type: "x", amount: 500_000, scope: "personal" });
    expect(accountSnapshots(more).find((item) => item.account.id === "a2")?.debt).toBe(1_500_000);
  });

  it("không đối soát tiết kiệm và không chọn ngày mai", () => {
    let data = freshData();
    data = must(saveAccount(data, { name: "Sổ", kind: "sv", openingText: "0", limitText: "" }));
    const id = data.accounts.find((account) => account.kind === "sv")?.id ?? "";
    const fix = { how: "category" as const, category: "Điều chỉnh số dư", otherAccountId: "" };
    expect(reconcileAccount(data, { accountId: id, actualText: "0", date: "2026-12-03", scope: "family", today: "2026-12-03", ...fix }).ok).toBe(false);
    expect(reconcileAccount(data, { accountId: "a1", actualText: "1", date: "2026-12-04", scope: "family", today: "2026-12-03", ...fix }).ok).toBe(false);
  });
});

describe("dự kiến chi trước", () => {
  const spend = {
    type: "x" as const,
    amountText: "200000",
    date: "2026-12-10",
    category: "Ăn uống",
    sub: "",
    accountId: "a1",
    toAccountId: "",
    note: "",
    scope: "family" as const,
  };

  it("chưa trừ tài khoản khi ngày chi còn ở phía trước, trừ khi đến ngày", () => {
    const saved = must(saveTransaction(freshData(), spend));
    expect(accountSnapshots(saved, "2026-12-03").find((item) => item.account.id === "a1")?.available).toBe(0);
    expect(accountSnapshots(saved, "2026-12-10").find((item) => item.account.id === "a1")?.available).toBe(-200_000);
    expect(monthTotals(saved.transactions, "2026-12", "family", "2026-12-03").expense).toBe(0);
    expect(monthTotals(saved.transactions, "2026-12", "family", "2026-12-10").expense).toBe(200_000);
    expect(scheduledSpend(saved.transactions, "2026-12", "2026-12-03", "family")).toBe(200_000);
    expect(scheduledSpend(saved.transactions, "2026-12", "2026-12-10", "family")).toBe(0);
    expect(categorySpend(saved, "2026-12", "family", "2026-12-03").find((row) => row.name === "Ăn uống")).toBeUndefined();
    const week = groupByWeek(saved.transactions, "2026-12", "2026-12-03", "family");
    const bucket = week.buckets.find((item) => item.transactions.some((tx) => tx.amount === 200_000));
    expect(bucket?.expense).toBe(0);
    expect(bucket?.transactions).toHaveLength(1);
    const card = must(saveTransaction(saved, { ...spend, accountId: "a2" }));
    expect(accountSnapshots(card, "2026-12-03").find((item) => item.account.id === "a2")?.debt).toBe(0);
    expect(accountSnapshots(card, "2026-12-10").find((item) => item.account.id === "a2")?.debt).toBe(200_000);
  });

  it("thu chọn ngày mai vẫn vào số dư ngay", () => {
    const saved = must(saveTransaction(freshData(), {
      type: "t",
      amountText: "500000",
      date: "2026-12-10",
      category: "Lương",
      sub: "",
      accountId: "a1",
      toAccountId: "",
      note: "",
      scope: "family",
    }));
    expect(accountSnapshots(saved, "2026-12-03").find((item) => item.account.id === "a1")?.available).toBe(500_000);
  });
});

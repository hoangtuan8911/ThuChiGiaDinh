import { emptyPlanTable, PALETTE } from "./defaults";
import { tr } from "./i18n";
import { addCalendarMonths, dateInLedgerMonth, formatDay, formatVnd, incomeBounds, isIsoDate, isMonthKey, ledgerMonthOf, monthBounds, shiftMonth } from "./money";
import type { Account, AppData, Category, FamilySalary, LedgerScope, PlanItem, PlanTable, Repeat, ReportScope, SavingsDeposit, Tone, Transaction, TxType } from "./types";

export interface AccountSnapshot {
  account: Account;
  /** Số dư tiền, hoặc hạn mức khả dụng nếu là thẻ. */
  available: number;
  /** Chỉ có với thẻ: dư nợ. */
  debt: number | null;
  tone: Tone;
  /** Dòng số chính. Thẻ chưa có hạn mức thì là câu chữ, không phải số. */
  primary: string;
  showWarning: boolean;
}

export interface MonthTotals {
  income: number;
  expense: number;
  left: number;
  tone: Tone;
  ratioText: string;
  ratioNote: string;
}

export interface CategorySpend {
  name: string;
  total: number;
  budget: number;
  tone: Tone;
  /** Phần trăm ngân sách nếu có, ngược lại phần trăm trên tổng chi. */
  percent: number;
  caption: string;
  tag: "" | "Sát mức" | "VƯỢT";
  subs: { name: string; total: number }[];
}

export function orderOf(tx: Transaction): number {
  return tx.order ?? tx.id;
}

/** Chi chọn ngày sau hôm nay: đã ghi sổ, chưa trừ tài khoản. Đến đúng ngày thì tính. */
export function isScheduledExpense(tx: Transaction, today: string): boolean {
  return tx.type === "x" && isIsoDate(today) && tx.date > today;
}

function booked(tx: Transaction, today?: string): boolean {
  return !today || !isScheduledExpense(tx, today);
}

export function netFlow(transactions: Transaction[], accountId: string, today?: string): number {
  let net = 0;
  for (const tx of transactions) {
    if (!booked(tx, today)) continue;
    if (tx.type === "t") {
      if (tx.accountId === accountId) net += tx.amount;
    } else if (tx.type === "x") {
      if (tx.accountId === accountId) net -= tx.amount;
    } else {
      if (tx.toAccountId === accountId) net += tx.amount;
      if (tx.accountId === accountId) net -= tx.amount;
    }
  }
  return net;
}

export function accountSnapshots(data: AppData, today?: string): AccountSnapshot[] {
  return data.accounts.map((account) => {
    const net = netFlow(data.transactions, account.id, today);
    if (account.kind === "cr") {
      const debt = account.opening - net;
      const limit = account.limit ?? 0;
      const available = limit - debt;
      if (!(limit > 0)) {
        return { account, available, debt, tone: "none", primary: "Chưa đặt hạn mức", showWarning: false };
      }
      const tone: Tone = available < 0 ? "bad" : available < limit * 0.2 ? "warn" : "ok";
      return { account, available, debt, tone, primary: "", showWarning: available < 0 };
    }
    const balance = account.opening + net;
    return {
      account,
      available: balance,
      debt: null,
      tone: balance < 0 ? "bad" : "ok",
      primary: "",
      showWarning: balance < 0,
    };
  });
}

export type StatementFigure = "balance" | "available" | "debt";

export interface StatementLine {
  id: number;
  date: string;
  title: string;
  scope: LedgerScope;
  type: TxType;
  inflow: number;
  outflow: number;
  balance: number;
}

export interface AccountStatement {
  account: Account;
  from: string;
  to: string;
  figure: StatementFigure;
  opening: number;
  closing: number;
  totalIn: number;
  totalOut: number;
  lines: StatementLine[];
  planned: { id: number; date: string; title: string; scope: LedgerScope; amount: number }[];
}

function statementFigureOf(account: Account): StatementFigure {
  if (account.kind !== "cr") return "balance";
  return account.limit && account.limit > 0 ? "available" : "debt";
}

/** Số đem đối chiếu sau khi đã cộng net vào tài khoản. */
export function accountFigure(account: Account, net: number): number {
  if (account.kind === "cr") {
    const debt = account.opening - net;
    if (!(account.limit && account.limit > 0)) return debt;
    return account.limit - debt;
  }
  return account.opening + net;
}

function touchesAccount(tx: Transaction, accountId: string): boolean {
  if (tx.type === "p") return tx.accountId === accountId || tx.toAccountId === accountId;
  return tx.accountId === accountId;
}

function statementTitle(data: AppData, tx: Transaction, accountId: string): string {
  if (tx.type === "p") {
    const from = data.accounts.find((account) => account.id === tx.accountId)?.name ?? "?";
    const to = data.accounts.find((account) => account.id === tx.toAccountId)?.name ?? "?";
    const move = tx.accountId === accountId
      ? tr(`Chuyển sang ${to}`, `Transfer to ${to}`)
      : tr(`Nhận từ ${from}`, `From ${from}`);
    return tx.note ? `${move} · ${tx.note}` : move;
  }
  const base = `${tx.category}${tx.sub ? ` › ${tx.sub}` : ""}`;
  return tx.note ? `${base} · ${tx.note}` : base;
}

function statementDelta(tx: Transaction, accountId: string): { inflow: number; outflow: number; net: number } {
  if (tx.type === "t") return { inflow: tx.amount, outflow: 0, net: tx.amount };
  if (tx.type === "x") return { inflow: 0, outflow: tx.amount, net: -tx.amount };
  if (tx.toAccountId === accountId && tx.accountId === accountId) return { inflow: 0, outflow: 0, net: 0 };
  if (tx.toAccountId === accountId) return { inflow: tx.amount, outflow: 0, net: tx.amount };
  return { inflow: 0, outflow: tx.amount, net: -tx.amount };
}

/** Sao kê kiểu ngân hàng cho một tài khoản, gộp cả hai sổ. */
export function accountStatement(
  data: AppData,
  accountId: string,
  from: string,
  to: string,
  today?: string,
): AccountStatement | null {
  if (!isIsoDate(from) || !isIsoDate(to) || from > to) return null;
  const account = data.accounts.find((item) => item.id === accountId);
  if (!account) return null;
  const day = today ?? "9999-12-31";
  const related = data.transactions
    .filter((tx) => touchesAccount(tx, accountId))
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date) || orderOf(a) - orderOf(b) || a.id - b.id);

  let net = 0;
  for (const tx of related) {
    if (tx.date >= from) break;
    if (!booked(tx, day)) continue;
    net += statementDelta(tx, accountId).net;
  }

  const figure = statementFigureOf(account);
  const opening = accountFigure(account, net);
  const lines: StatementLine[] = [];
  const planned: AccountStatement["planned"] = [];
  let totalIn = 0;
  let totalOut = 0;

  for (const tx of related) {
    if (tx.date < from || tx.date > to) continue;
    const title = statementTitle(data, tx, accountId);
    if (!booked(tx, day)) {
      planned.push({ id: tx.id, date: tx.date, title, scope: tx.scope, amount: tx.amount });
      continue;
    }
    const delta = statementDelta(tx, accountId);
    net += delta.net;
    totalIn += delta.inflow;
    totalOut += delta.outflow;
    lines.push({
      id: tx.id,
      date: tx.date,
      title,
      scope: tx.scope,
      type: tx.type,
      inflow: delta.inflow,
      outflow: delta.outflow,
      balance: accountFigure(account, net),
    });
  }

  // Hiển thị / PDF: mới → cũ; số dư trên mỗi dòng vẫn là số dư sau giao dịch đó.
  lines.reverse();
  planned.reverse();

  return {
    account,
    from,
    to,
    figure,
    opening,
    closing: accountFigure(account, net),
    totalIn,
    totalOut,
    lines,
    planned,
  };
}

export type StatementLookback = "1w" | "2w" | "3w" | "1m";

/** Khoảng sao kê lùi từ hôm nay: 1/2/3 tuần hoặc 1 tháng (30 ngày). */
export function statementLookback(today: string, preset: StatementLookback): { from: string; to: string } {
  const span = preset === "1w" ? 6 : preset === "2w" ? 13 : preset === "3w" ? 20 : 29;
  return { from: addDays(today, -span), to: today };
}

/** Tên file PDF: Sao ke <tài khoản> <yyyy-mm-dd>.pdf (ngày xuất). */
export function statementPdfFilename(accountName: string, exportDate: string): string {
  const safe = accountName.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim() || "tai khoan";
  return `Sao ke ${safe} ${exportDate}.pdf`;
}

/** Thẻ chưa có hạn mức thì đối chiếu theo dư nợ. Còn lại đối chiếu số dư, hoặc hạn mức khả dụng. */
export function comparesDebt(snapshot: AccountSnapshot): boolean {
  return snapshot.account.kind === "cr" && !(snapshot.account.limit && snapshot.account.limit > 0);
}

/** Số đem đối chiếu với app ngân hàng. */
export function checkFigure(snapshot: AccountSnapshot): number {
  return comparesDebt(snapshot) ? (snapshot.debt ?? 0) : snapshot.available;
}

/** Khoản cần ghi để số sổ bằng số thật. Số thật ít hơn thì là chi. Thẻ chưa có hạn mức thì dư nợ cao hơn là chi. */
export function reconcileMove(book: number, actual: number, byDebt: boolean): { type: "t" | "x"; amount: number } | null {
  const delta = actual - book;
  if (delta === 0) return null;
  const missingSpend = byDebt ? delta > 0 : delta < 0;
  return { type: missingSpend ? "x" : "t", amount: Math.abs(delta) };
}

export interface MonthPoint {
  month: string;
  income: number;
  expense: number;
  left: number;
}

export interface DayPoint {
  date: string;
  income: number;
  expense: number;
  left: number;
}

const MONTH_LIMIT = 48;

/** Các tháng từ `from` đến `to`, kể cả hai đầu. Đảo đầu cuối vẫn đọc được. Quá 4 năm thì giữ 48 tháng gần cuối. */
export function monthSpan(from: string, to: string): { months: string[]; truncated: boolean } {
  if (!isMonth(from) || !isMonth(to)) return { months: [], truncated: false };
  const start = from <= to ? from : to;
  const end = from <= to ? to : from;
  const months: string[] = [];
  let cursor = start;
  let guard = 0;
  while (cursor <= end && guard < 600) {
    months.push(cursor);
    cursor = shiftMonth(cursor, 1);
    guard += 1;
  }
  if (months.length <= MONTH_LIMIT) return { months, truncated: false };
  return { months: months.slice(months.length - MONTH_LIMIT), truncated: true };
}

export interface SpanPoint {
  key: string;
  label: string;
  income: number;
  expense: number;
}

export interface SpanCategory {
  name: string;
  total: number;
  percent: number;
  subs: { name: string; total: number }[];
}

export interface SpanReport {
  from: string;
  to: string;
  dayCount: number;
  income: number;
  expense: number;
  left: number;
  /** Biểu đồ từng ngày khi khoảng không quá 42 ngày. Dài hơn thì từng tháng lịch, chỉ tính ngày nằm trong khoảng. */
  byDay: boolean;
  chart: SpanPoint[];
  days: DayPoint[];
  categories: SpanCategory[];
}

const CHART_DAY_MAX = 42;

/** Cộng thu chi đúng từ ngày đến ngày. Không dùng tháng lương 25–24. Đảo hai đầu vẫn đọc được. */
export function spanReport(transactions: Transaction[], from: string, to: string, scope: ReportScope = "family", today?: string): SpanReport | null {
  const picked = txsInSpan(transactions, from, to, scope);
  if (!picked) return null;
  const start = from <= to ? from : to;
  const end = from <= to ? to : from;
  let income = 0;
  let expense = 0;
  const totals = new Map<string, number>();
  const subs = new Map<string, Map<string, number>>();
  const byDate = new Map<string, { income: number; expense: number }>();
  for (const tx of picked) {
    if (tx.type !== "t" && tx.type !== "x") continue;
    const bucket = byDate.get(tx.date) ?? { income: 0, expense: 0 };
    if (tx.type === "t") {
      income += tx.amount;
      bucket.income += tx.amount;
    } else if (booked(tx, today)) {
      expense += tx.amount;
      bucket.expense += tx.amount;
      totals.set(tx.category, (totals.get(tx.category) ?? 0) + tx.amount);
      if (tx.sub) {
        const group = subs.get(tx.category) ?? new Map<string, number>();
        group.set(tx.sub, (group.get(tx.sub) ?? 0) + tx.amount);
        subs.set(tx.category, group);
      }
    }
    byDate.set(tx.date, bucket);
  }
  const dayCount = inclusiveDays(start, end);
  const byDay = dayCount <= CHART_DAY_MAX;
  const chart = byDay
    ? eachDate(start, end).map((date) => {
        const bucket = byDate.get(date) ?? { income: 0, expense: 0 };
        return { key: date, label: formatDay(date), income: bucket.income, expense: bucket.expense };
      })
    : monthChart(start, end, byDate);
  const days = [...byDate.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, bucket]) => ({ date, income: bucket.income, expense: bucket.expense, left: bucket.income - bucket.expense }));
  const categories = [...totals.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "vi"))
    .map(([name, total]) => ({
      name,
      total,
      percent: expense > 0 ? (total / expense) * 100 : 0,
      subs: [...(subs.get(name)?.entries() ?? [])].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "vi")).map(([child, amount]) => ({ name: child, total: amount })),
    }));
  return { from: start, to: end, dayCount, income, expense, left: income - expense, byDay, chart, days, categories };
}

/** Giao dịch có ngày nằm trong khoảng, đúng sổ. `null` khi ngày không hợp lệ. */
export function txsInSpan(transactions: Transaction[], from: string, to: string, scope: ReportScope): Transaction[] | null {
  if (!isIsoDate(from) || !isIsoDate(to)) return null;
  const start = from <= to ? from : to;
  const end = from <= to ? to : from;
  return transactions.filter((tx) => tx.date >= start && tx.date <= end && (scope === "all" || tx.scope === scope));
}

function monthChart(start: string, end: string, byDate: Map<string, { income: number; expense: number }>): SpanPoint[] {
  const months = monthSpan(start.slice(0, 7), end.slice(0, 7)).months;
  const multi = new Set(months.map((month) => month.slice(0, 4))).size > 1;
  return months.map((month) => {
    let income = 0;
    let expense = 0;
    for (const [date, bucket] of byDate) {
      if (!date.startsWith(month)) continue;
      income += bucket.income;
      expense += bucket.expense;
    }
    const label = `T${Number(month.slice(5, 7))}`;
    return { key: month, label: multi ? `${label}/${month.slice(2, 4)}` : label, income, expense };
  });
}

function inclusiveDays(from: string, to: string): number {
  let count = 1;
  let cursor = from;
  while (cursor < to && count < 4000) {
    cursor = addDays(cursor, 1);
    count += 1;
  }
  return count;
}

export function monthSeries(transactions: Transaction[], from: string, to: string, scope?: ReportScope, today?: string): { points: MonthPoint[]; truncated: boolean } {
  const span = monthSpan(from, to);
  const points = span.months.map((month) => {
    const totals = monthTotals(transactions, month, scope, today);
    return { month, income: totals.income, expense: totals.expense, left: totals.left };
  });
  return { points, truncated: span.truncated };
}

/** Mỗi ngày trong tháng, kể cả ngày không có giao dịch. Chuyển khoản không tính. */
export function daySeries(transactions: Transaction[], month: string, scope?: ReportScope, today?: string): DayPoint[] {
  const dates = scope ? datesInMonth(month, scope) : calendarDates(month);
  if (dates.length === 0) return [];
  const income = new Map<string, number>();
  const expense = new Map<string, number>();
  for (const tx of transactions) {
    if (!matchesMonth(tx, month, scope)) continue;
    if (tx.type === "t") income.set(tx.date, (income.get(tx.date) ?? 0) + tx.amount);
    else if (tx.type === "x" && booked(tx, today)) expense.set(tx.date, (expense.get(tx.date) ?? 0) + tx.amount);
  }
  return dates.map((date) => {
    const inn = income.get(date) ?? 0;
    const out = expense.get(date) ?? 0;
    return { date, income: inn, expense: out, left: inn - out };
  });
}

function calendarDates(month: string): string[] {
  if (!isMonth(month)) return [];
  const [year, mon] = month.split("-").map(Number);
  const count = new Date(year, mon, 0).getDate();
  const dates: string[] = [];
  for (let day = 1; day <= count; day += 1) dates.push(`${month}-${String(day).padStart(2, "0")}`);
  return dates;
}

/** Từ ngày 23 tháng trước (thu sớm) đến ngày 24 tháng này (hết kỳ chi). */
function datesInMonth(month: string, _scope: ReportScope): string[] {
  const income = incomeBounds(month);
  const spend = monthBounds(month);
  if (!income || !spend) return [];
  return eachDate(income.start, spend.end);
}

function eachDate(start: string, end: string): string[] {
  const dates: string[] = [];
  let cursor = start;
  let guard = 0;
  while (cursor <= end && guard < 62) {
    dates.push(cursor);
    cursor = addDays(cursor, 1);
    guard += 1;
  }
  return dates;
}

function matchesMonth(tx: Transaction, month: string, scope?: ReportScope): boolean {
  if (!scope) return tx.date.startsWith(month);
  if (scope !== "all" && tx.scope !== scope) return false;
  return dateInLedgerMonth(tx.date, month, tx.type);
}

function isMonth(value: string): boolean {
  if (!/^\d{4}-\d{2}$/.test(value)) return false;
  const month = Number(value.slice(5, 7));
  return month >= 1 && month <= 12;
}

export function monthTotals(transactions: Transaction[], month: string, scope?: ReportScope, today?: string): MonthTotals {
  let income = 0;
  let expense = 0;
  for (const tx of transactions) {
    if (!matchesMonth(tx, month, scope)) continue;
    if (tx.type === "t") income += tx.amount;
    if (tx.type === "x" && booked(tx, today)) expense += tx.amount;
  }
  const left = income - expense;
  if (income <= 0 && expense > 0) {
    return { income, expense, left, tone: "bad", ratioText: "∞", ratioNote: " ⚠ Chi vượt thu" };
  }
  if (income <= 0) {
    return { income, expense, left, tone: "ok", ratioText: "0%", ratioNote: "" };
  }
  const ratio = (expense / income) * 100;
  if (ratio > 100) {
    return { income, expense, left, tone: "bad", ratioText: `${ratio.toFixed(0)}%`, ratioNote: " ⚠ Chi vượt thu" };
  }
  if (ratio >= 90) {
    return { income, expense, left, tone: "warn", ratioText: `${ratio.toFixed(0)}%`, ratioNote: " ⚠ Sát ngưỡng" };
  }
  return { income, expense, left, tone: "ok", ratioText: `${ratio.toFixed(0)}%`, ratioNote: "" };
}

/** Tổng các khoản chi đã ghi nhưng chưa trừ, trong tháng đang xem. */
export function scheduledSpend(transactions: Transaction[], month: string, today: string, scope?: ReportScope): number {
  let total = 0;
  for (const tx of transactions) {
    if (!isScheduledExpense(tx, today) || !matchesMonth(tx, month, scope)) continue;
    total += tx.amount;
  }
  return total;
}

export function categorySpend(data: AppData, month: string, scope: ReportScope = "family", today?: string): CategorySpend[] {
  const totals = new Map<string, number>();
  const subs = new Map<string, Map<string, number>>();
  let monthExpense = 0;
  for (const tx of data.transactions) {
    if (tx.type !== "x" || !booked(tx, today) || !dateInLedgerMonth(tx.date, month, "x")) continue;
    if (scope !== "all" && tx.scope !== scope) continue;
    monthExpense += tx.amount;
    totals.set(tx.category, (totals.get(tx.category) ?? 0) + tx.amount);
    if (tx.sub) {
      const group = subs.get(tx.category) ?? new Map<string, number>();
      group.set(tx.sub, (group.get(tx.sub) ?? 0) + tx.amount);
      subs.set(tx.category, group);
    }
  }
  const budgets = scope === "all" ? combinedBudgets(data) : data.budgets[scope];
  for (const [name, budget] of Object.entries(budgets)) {
    if (budget > 0 && !totals.has(name)) totals.set(name, 0);
  }
  return [...totals.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "vi"))
    .map(([name, total]) => {
      const budget = budgets[name] ?? 0;
      const percent = budget > 0 ? (total / budget) * 100 : monthExpense > 0 ? (total / monthExpense) * 100 : 0;
      const over = budget > 0 && total > budget;
      const near = budget > 0 && !over && percent >= 80;
      const children = [...(subs.get(name)?.entries() ?? [])].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "vi"));
      return {
        name,
        total,
        budget,
        tone: over ? "bad" : near ? "warn" : budget > 0 ? "ok" : "none",
        percent,
        caption:
          budget > 0
            ? `${tr("Ngân sách", "Budget")} ${formatVnd(budget)} · ${percent.toFixed(0)}%`
            : monthExpense > 0
              ? `${percent.toFixed(0)}% ${tr("tổng chi", "of spending")}`
              : "",
        tag: over ? "VƯỢT" : near ? "Sát mức" : "",
        subs: children.map(([child, amount]) => ({ name: child, total: amount })),
      };
    });
}

/** Xem Tổng: ngân sách của danh mục cùng tên ở hai sổ cộng lại. */
function combinedBudgets(data: AppData): Record<string, number> {
  const result: Record<string, number> = {};
  for (const scope of ["family", "personal"] as const) {
    for (const [name, budget] of Object.entries(data.budgets[scope])) {
      result[name] = (result[name] ?? 0) + budget;
    }
  }
  return result;
}

export function screenOrder(transactions: Transaction[], month?: string, scope?: LedgerScope): Transaction[] {
  return transactions
    .filter((tx) => (month ? matchesMonth(tx, month, scope) : true))
    .sort((a, b) => b.date.localeCompare(a.date) || orderOf(b) - orderOf(a));
}

/** Thứ Hai đầu tuần của một ngày yyyy-mm-dd. Tuần tính từ thứ Hai đến Chủ nhật. */
export function weekStart(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  const weekday = date.getDay();
  const delta = weekday === 0 ? -6 : 1 - weekday;
  date.setDate(date.getDate() + delta);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function addDays(iso: string, days: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(year, month - 1, day + days);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export interface WeekBucket {
  start: string;
  end: string;
  income: number;
  expense: number;
  transactions: Transaction[];
}

/** Gom giao dịch trong tháng theo tuần. Tuần đang chứa `today` được thêm vào dù chưa có giao dịch. */
export function groupByWeek(transactions: Transaction[], month: string, today: string, scope?: LedgerScope): { buckets: WeekBucket[]; currentStart: string | null } {
  const buckets = new Map<string, WeekBucket>();
  for (const tx of screenOrder(transactions, month, scope)) {
    const start = weekStart(tx.date);
    const bucket = buckets.get(start) ?? { start, end: addDays(start, 6), income: 0, expense: 0, transactions: [] };
    if (tx.type === "t") bucket.income += tx.amount;
    if (tx.type === "x" && booked(tx, today)) bucket.expense += tx.amount;
    bucket.transactions.push(tx);
    buckets.set(start, bucket);
  }
  const currentStart = (scope ? dateInLedgerMonth(today, month) : today.startsWith(month)) ? weekStart(today) : null;
  if (currentStart && !buckets.has(currentStart)) {
    buckets.set(currentStart, { start: currentStart, end: addDays(currentStart, 6), income: 0, expense: 0, transactions: [] });
  }
  return {
    buckets: [...buckets.values()].sort((a, b) => b.start.localeCompare(a.start)),
    currentStart,
  };
}

export function reportOrder(transactions: Transaction[], month: string): Transaction[] {
  return transactions
    .filter((tx) => tx.date.startsWith(month))
    .sort((a, b) => a.date.localeCompare(b.date) || orderOf(a) - orderOf(b));
}

/** ▲ = -1 (lên trên), ▼ = +1. Đứng ở mép nhóm thì giữ nguyên. Không đổi ngày khác. */
export function moveWithinDay(transactions: Transaction[], id: number, direction: -1 | 1): Transaction[] {
  const current = transactions.find((tx) => tx.id === id);
  if (!current) return transactions;
  const group = transactions.filter((tx) => tx.date === current.date && tx.scope === current.scope).sort((a, b) => orderOf(b) - orderOf(a));
  const index = group.findIndex((tx) => tx.id === id) + direction;
  if (index < 0 || index >= group.length) return transactions;
  const other = group[index];
  const currentOrder = orderOf(current);
  const otherOrder = orderOf(other);
  return transactions.map((tx) => {
    if (tx.id === current.id) return { ...tx, order: otherOrder };
    if (tx.id === other.id) return { ...tx, order: currentOrder };
    return tx;
  });
}

export function categoryColor(categories: Category[], name: string): string {
  const found = categories.find((category) => category.name === name);
  if (found?.color) return found.color;
  const sum = [...name].reduce((total, char) => total + char.charCodeAt(0), 0);
  return PALETTE[sum % PALETTE.length];
}

export function allCategories(data: AppData, scope: LedgerScope = "family"): Category[] {
  const books = data.categories[scope];
  return [...books.expense, ...books.income];
}

/**
 * Số đã nhập, mới nhất trước, không trùng.
 * Có danh mục thì lấy số của danh mục đó (ưu tiên đúng danh mục con). Chưa có thì lấy số cùng loại Thu/Chi/Chuyển.
 */
export function recentAmounts(
  transactions: Transaction[],
  query: { scope: LedgerScope; type: TxType; category?: string; sub?: string; limit?: number },
): number[] {
  const limit = query.limit ?? 6;
  const pool = transactions
    .filter((tx) => tx.scope === query.scope && tx.type === query.type && tx.amount > 0)
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id));
  const unique = (list: Transaction[]) => {
    const seen = new Set<number>();
    const out: number[] = [];
    for (const tx of list) {
      if (seen.has(tx.amount)) continue;
      seen.add(tx.amount);
      out.push(tx.amount);
      if (out.length >= limit) break;
    }
    return out;
  };
  if (query.type !== "p" && query.category) {
    const inCategory = pool.filter((tx) => tx.category === query.category);
    const narrowed = query.sub ? inCategory.filter((tx) => (tx.sub ?? "") === query.sub) : inCategory;
    const picked = unique(narrowed.length > 0 ? narrowed : inCategory);
    if (picked.length > 0) return picked;
  }
  return unique(pool);
}

export interface UpcomingBuy {
  id: number;
  scope: LedgerScope;
  title: string;
  repeat: Repeat;
  amount: number;
  nextDate: string;
  /** Tổng các lần mua trong 12 tháng sau hôm nay. */
  withinYear: number;
}

const REPEAT_MAX: Record<Repeat["unit"], number> = { month: 11, year: 5 };

/** Đọc chu kỳ. `"month"` / `"year"` cũ thành 1 lần. Vượt tối đa thì hạ xuống 11 tháng hoặc 5 năm. */
export function parseRepeat(value: unknown): Repeat | undefined {
  if (value === "month") return { every: 1, unit: "month" };
  if (value === "year") return { every: 1, unit: "year" };
  if (!value || typeof value !== "object") return undefined;
  const record = value as { every?: unknown; unit?: unknown };
  const unit = record.unit === "year" ? "year" : record.unit === "month" ? "month" : undefined;
  if (!unit) return undefined;
  const every = typeof record.every === "number" ? record.every : typeof record.every === "string" ? Number(record.every) : NaN;
  if (!Number.isInteger(every) || every < 1) return undefined;
  return { every: Math.min(every, REPEAT_MAX[unit]), unit };
}

export function repeatLabel(repeat: Repeat): string {
  const count = repeat.every;
  if (repeat.unit === "year") return tr(`${count} năm/lần`, count === 1 ? "Every year" : `Every ${count} years`);
  return tr(`${count} tháng/lần`, count === 1 ? "Every month" : `Every ${count} months`);
}

export function repeatMonths(repeat: Repeat): number {
  return repeat.unit === "year" ? repeat.every * 12 : repeat.every;
}

/** Ngày mua kế tiếp sau hôm nay. Ngày giao dịch ở tương lai thì chính là lần đó. */
export function nextBuyDate(anchor: string, repeat: Repeat, today: string): string {
  if (!isIsoDate(anchor) || !isIsoDate(today)) return anchor;
  if (anchor > today) return anchor;
  const unit = repeatMonths(repeat);
  const [ay, am] = anchor.split("-").map(Number);
  const [ty, tm] = today.split("-").map(Number);
  let step = Math.max(1, Math.floor(((ty - ay) * 12 + (tm - am)) / unit));
  for (let extra = 0; extra < 3; extra += 1) {
    const date = addIsoMonths(anchor, step * unit);
    if (date > today) return date;
    step += 1;
  }
  return addIsoMonths(anchor, step * unit);
}

/** Các khoản chi đã bật mua lại, gần nhất trước. */
export function upcomingRepurchases(transactions: Transaction[], today: string): UpcomingBuy[] {
  if (!isIsoDate(today)) return [];
  const end = addIsoMonths(today, 12);
  const items: UpcomingBuy[] = [];
  for (const tx of transactions) {
    const repeat = tx.type === "x" ? parseRepeat(tx.repeat) : undefined;
    if (!repeat || !isIsoDate(tx.date)) continue;
    const nextDate = nextBuyDate(tx.date, repeat, today);
    const unit = repeatMonths(repeat);
    let withinYear = 0;
    for (let step = 0; step < 600; step += 1) {
      const date = addIsoMonths(tx.date, step * unit);
      if (date > end) break;
      if (date > today) withinYear += tx.amount;
    }
    items.push({
      id: tx.id,
      scope: tx.scope,
      title: buyTitle(tx),
      repeat,
      amount: tx.amount,
      nextDate,
      withinYear,
    });
  }
  items.sort((a, b) => a.nextDate.localeCompare(b.nextDate) || a.title.localeCompare(b.title, "vi"));
  return items;
}

function buyTitle(tx: Transaction): string {
  const place = [tx.category, tx.sub].filter(Boolean).join(" › ");
  const note = tx.note?.trim() ?? "";
  if (note && place) return `${note} · ${place}`;
  return note || place || "Khoản chi";
}

function addIsoMonths(iso: string, months: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  const total = year * 12 + (month - 1) + months;
  const nextYear = Math.floor(total / 12);
  const nextMonth = total % 12;
  const lastDay = new Date(nextYear, nextMonth + 1, 0).getDate();
  const nextDay = Math.min(day, lastDay);
  return `${nextYear}-${String(nextMonth + 1).padStart(2, "0")}-${String(nextDay).padStart(2, "0")}`;
}

/** Khoản chi đúng số tiền, mới nhất trước. `all` lấy cả hai sổ. */
export function searchExpenses(transactions: Transaction[], query: { amount: number; scope: ReportScope }): Transaction[] {
  if (!(query.amount > 0)) return [];
  return transactions
    .filter((tx) => tx.type === "x" && tx.amount === query.amount && (query.scope === "all" || tx.scope === query.scope))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id));
}

/** 60 tháng = 5 năm. */
export const PLAN_EVERY_MAX = 60;

export function activePlanTable(data: AppData): PlanTable {
  return data.planTables.find((table) => table.id === data.activePlanId) ?? data.planTables[0] ?? emptyPlanTable();
}

export function planLabel(every: number): string {
  if (every === 1) return "Hằng tháng";
  if (every % 12 === 0) {
    const years = every / 12;
    return years === 1 ? "Mỗi năm" : `${years} năm/lần`;
  }
  return `${every} tháng/lần`;
}

/** Đổi số tháng hoặc số năm thành số tháng. Năm tối đa 5, tháng tối đa 60. */
export function monthsOfCycle(everyText: string, unit: "month" | "year"): number | null {
  if (!/^\d+$/.test(everyText.trim())) return null;
  const every = Number(everyText.trim());
  if (unit === "year") return every >= 1 && every <= 5 ? every * 12 : null;
  return every >= 1 && every <= PLAN_EVERY_MAX ? every : null;
}

function monthIndex(month: string): number {
  return Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1;
}

function monthFromIndex(index: number): string {
  const year = Math.floor(index / 12);
  const month = index % 12;
  return `${year}-${String(month + 1).padStart(2, "0")}`;
}

/** Các tháng lương có khoản này, từ `from` và kéo dài `count` tháng. */
export function planHits(item: PlanItem, from: string, count: number): string[] {
  if (!isMonthKey(item.start) || !isMonthKey(from) || item.every < 1 || count < 1) return [];
  const begin = monthIndex(from);
  const end = begin + count;
  let cursor = monthIndex(item.start);
  if (cursor < begin) {
    cursor += Math.ceil((begin - cursor) / item.every) * item.every;
  }
  const hits: string[] = [];
  while (cursor < end) {
    hits.push(monthFromIndex(cursor));
    cursor += item.every;
  }
  return hits;
}

export interface CashMonth {
  month: string;
  income: number;
  expense: number;
  left: number;
  names: string[];
  /** Chi cao hơn mức trung bình của khoảng đang xem. */
  heavy: boolean;
  /** Chi lớn hơn thu dự kiến. Chỉ bật khi đã nhập thu. */
  over: boolean;
}

function planItems(table: PlanTable, scope: ReportScope): PlanItem[] {
  return scope === "all" ? table.items : table.items.filter((item) => item.scope === scope);
}

function planIncome(table: PlanTable, scope: ReportScope): number {
  if (scope === "all") return table.income.family + table.income.personal;
  return table.income[scope];
}

/** Dòng tiền từng tháng. Thu là số dự kiến, lặp lại mỗi tháng. Chi là các khoản tới hạn. */
export function cashOutlook(table: PlanTable, scope: ReportScope, from: string, months: number): CashMonth[] {
  if (!isMonthKey(from)) return [];
  const count = Math.min(36, Math.max(1, Math.floor(months)));
  const items = planItems(table, scope);
  const income = planIncome(table, scope);
  const rows: CashMonth[] = [];
  for (let offset = 0; offset < count; offset += 1) {
    const month = shiftMonth(from, offset);
    const names: string[] = [];
    let expense = 0;
    for (const item of items) {
      if (planHits(item, month, 1).length === 0) continue;
      expense += item.amount;
      names.push(item.name);
    }
    rows.push({ month, income, expense, left: income - expense, names, heavy: false, over: false });
  }
  const average = rows.reduce((sum, row) => sum + row.expense, 0) / rows.length;
  for (const row of rows) {
    row.heavy = row.expense > average;
    row.over = income > 0 && row.expense > income;
  }
  return rows;
}

export function planYearTotals(table: PlanTable, scope: ReportScope, from: string): { year: 1 | 2 | 3; expense: number; income: number; left: number }[] {
  const flow = cashOutlook(table, scope, from, 36);
  return ([1, 2, 3] as const).map((year) => {
    const slice = flow.slice(0, year * 12);
    const expense = slice.reduce((sum, row) => sum + row.expense, 0);
    const income = slice.reduce((sum, row) => sum + row.income, 0);
    return { year, expense, income, left: income - expense };
  });
}

export const SAVINGS_TERMS = [3, 6, 9, 12, 24] as const;
export const SAVINGS_INCOME = "Lãi tiết kiệm";

/** Lãi đơn: gốc × (lãi suất năm / 12) × số tháng kì hạn. */
export function savingsInterest(principal: number, rate: number, months: number): number {
  return Math.round(principal * (rate / 100) / 12 * months);
}

export function savingsDue(deposit: SavingsDeposit): string {
  return addCalendarMonths(deposit.start, deposit.months);
}

export function formatRate(rate: number): string {
  return `${String(rate).replace(".", ",")}%/năm`;
}

/** Tháng sổ 1, 4, 7, 10, 12 nhận lương thưởng quý. */
export const BONUS_SALARY_MONTHS = [1, 4, 7, 10, 12] as const;

export function isBonusSalaryMonth(ledgerMonth: string): boolean {
  if (!isMonthKey(ledgerMonth)) return false;
  return (BONUS_SALARY_MONTHS as readonly number[]).includes(Number(ledgerMonth.slice(5, 7)));
}

/** Mức lương gia đình theo ngày thu. Null nếu chưa cài mức của tháng đó. */
export function familySalaryAmount(salary: FamilySalary | undefined, date: string): number | null {
  if (!salary || !isIsoDate(date)) return null;
  const month = ledgerMonthOf(date, "t");
  const amount = isBonusSalaryMonth(month) ? salary.bonus : salary.regular;
  return amount > 0 ? amount : null;
}

export function splitSalaryTotal(total: number, family: number): { family: number; personal: number } | null {
  if (!(total > 0) || !(family > 0) || total < family) return null;
  return { family, personal: total - family };
}

export function backupAgeDays(lastBackup: string | undefined, today: string): number | null {
  if (!lastBackup) return null;
  const start = Date.parse(`${lastBackup}T00:00:00`);
  const end = Date.parse(`${today}T00:00:00`);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  return Math.round((end - start) / 86_400_000);
}

import { jsPDF } from "jspdf";
import { reportScopeName, scopeName, tr } from "./i18n";
import { accountSnapshots, cashOutlook, categorySpend, isScheduledExpense, monthTotals, orderOf, planYearTotals, spanReport, txsInSpan, type AccountStatement, type CashMonth } from "./calc";
import { dateInLedgerMonth, formatDay, formatFullDay, formatVnd, monthLabel, monthRangeLabel, shiftMonth, shortVnd, todayISO } from "./money";
import type { AppData, PlanTable, ReportScope, Transaction } from "./types";

const WEEKDAYS = ["Chủ nhật", "Thứ hai", "Thứ ba", "Thứ tư", "Thứ năm", "Thứ sáu", "Thứ bảy"];
const WEEKDAYS_EN = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const INK = [27, 36, 51] as const;
const MUTED = [107, 118, 134] as const;
const LINE = [225, 230, 238] as const;
const GREEN = [22, 122, 58] as const;
const RED = [185, 28, 28] as const;
const BLUE = [29, 78, 216] as const;
const NAVY = [22, 42, 74] as const;
const THU_BG = [232, 247, 238] as const;
const CHI_BG = [253, 236, 236] as const;
const MOVE_BG = [235, 242, 255] as const;

export interface ReportEntry {
  title: string;
  meta: string;
  amount: number;
}

export interface ReportDay {
  date: string;
  label: string;
  income: number;
  expense: number;
  incomeRows: ReportEntry[];
  expenseRows: ReportEntry[];
  transfers: ReportEntry[];
}

export interface TrendPoint {
  month: string;
  label: string;
  income: number;
  expense: number;
  current: boolean;
}

export interface MonthSlice {
  month: string;
  monthText: string;
  income: number;
  expense: number;
  left: number;
  days: ReportDay[];
}

export interface MonthReport {
  heading: string;
  scopeText: string;
  scopeLine: string;
  monthText: string;
  /** 1 là tháng đang xem. Lớn hơn thì gồm các tháng liền trước, tối đa 6. */
  span: number;
  spanText: string;
  income: number;
  expense: number;
  left: number;
  ratioText: string;
  ratioBad: boolean;
  /** Chi trung bình một tháng trên biểu đồ 12 tháng. */
  averageExpense: number;
  accounts: { name: string; value: string; detail: string }[];
  categories: { name: string; total: number; caption: string }[];
  trend: TrendPoint[];
  months: MonthSlice[];
  days: ReportDay[];
}

export interface PdfOptions {
  includeBalances: boolean;
  scope?: ReportScope;
  /** Số tháng chi tiết, tính lùi từ tháng đang xem. Tối đa 6, trừ khi spanMax cao hơn. */
  span?: number;
  spanMax?: number;
  /** Cộng đúng hai ngày này, không theo tháng lương. */
  dates?: { from: string; to: string };
  /** Chi sau ngày này chưa tính vào tổng và số dư. */
  today?: string;
  lang?: "vi" | "en";
  /** Chỉ in chi, bỏ thu ở tổng hợp, biểu đồ và chi tiết ngày. */
  expenseOnly?: boolean;
}

const DETAIL_MAX = 6;
const TREND_MONTHS = 12;

export function buildMonthReport(data: AppData, month: string, scope: ReportScope = "family", span = 1, spanMax = DETAIL_MAX, today?: string): MonthReport {
  const count = clampSpan(span, spanMax);
  const scoped = scope === "all" ? data.transactions : data.transactions.filter((tx) => tx.scope === scope);
  const monthList = Array.from({ length: count }, (_, index) => shiftMonth(month, index - (count - 1)));
  const slices = monthList.map((pointMonth) => {
    const totals = monthTotals(scoped, pointMonth, scope, today);
    return {
      month: pointMonth,
      monthText: monthLabel(pointMonth),
      income: totals.income,
      expense: totals.expense,
      left: totals.left,
      days: daysIn(data, scoped, pointMonth, scope, today),
    };
  });
  const income = slices.reduce((sum, slice) => sum + slice.income, 0);
  const expense = slices.reduce((sum, slice) => sum + slice.expense, 0);
  const ratio = ratioOf(income, expense);
  const trend = Array.from({ length: TREND_MONTHS }, (_, index) => {
    const pointMonth = shiftMonth(month, index - (TREND_MONTHS - 1));
    const point = monthTotals(scoped, pointMonth, scope, today);
    return {
      month: pointMonth,
      label: trendLabel(pointMonth, index),
      income: point.income,
      expense: point.expense,
      current: pointMonth === month,
    };
  });
  return {
    heading: "Thu Chi Gia Đình",
    scopeText: reportScopeName(scope),
    scopeLine: scope === "all" ? tr("Tổng cả hai sổ", "Both ledgers") : tr(`Sổ ${reportScopeName(scope).toLowerCase()}`, `${reportScopeName(scope)} ledger`),
    monthText: count === 1 ? monthLabel(month) : `${monthLabel(monthList[0] ?? month)} – ${monthLabel(month)}`,
    span: count,
    spanText: count === 1 ? monthLabel(month) : tr(`${count} tháng, đến ${monthLabel(month).toLowerCase()}`, `${count} months through ${monthLabel(month)}`),
    income,
    expense,
    left: income - expense,
    ratioText: ratio.ratioText,
    ratioBad: ratio.ratioBad,
    averageExpense: trend.reduce((sum, point) => sum + point.expense, 0) / TREND_MONTHS,
    accounts: accountLines(data, today),
    categories: count === 1 ? monthCategories(data, month, scope, today) : mergedCategories(data, monthList, scope, today),
    trend,
    months: slices,
    days: slices.flatMap((slice) => slice.days),
  };
}

export function buildDateReport(data: AppData, from: string, to: string, scope: ReportScope = "family", today?: string): MonthReport | null {
  const span = spanReport(data.transactions, from, to, scope, today);
  const picked = txsInSpan(data.transactions, from, to, scope);
  if (!span || !picked) return null;
  const ratio = ratioOf(span.income, span.expense);
  const text = rangeText(span.from, span.to);
  const days = daysFrom(data, picked, today);
  return {
    heading: "Thu Chi Gia Đình",
    scopeText: reportScopeName(scope),
    scopeLine: scope === "all" ? tr("Tổng cả hai sổ", "Both ledgers") : tr(`Sổ ${reportScopeName(scope).toLowerCase()}`, `${reportScopeName(scope)} ledger`),
    monthText: text,
    span: 1,
    spanText: text,
    income: span.income,
    expense: span.expense,
    left: span.left,
    ratioText: ratio.ratioText,
    ratioBad: ratio.ratioBad,
    averageExpense: span.dayCount > 0 ? span.expense / span.dayCount : 0,
    accounts: accountLines(data, today),
    categories: span.categories.map((row) => ({ name: row.name, total: row.total, caption: tr(`${row.percent.toFixed(0)}% tổng chi`, `${row.percent.toFixed(0)}% of spending`) })),
    trend: [],
    months: [{ month: span.from.slice(0, 7), monthText: text, income: span.income, expense: span.expense, left: span.left, days }],
    days,
  };
}

function rangeText(from: string, to: string): string {
  if (from.slice(0, 4) === to.slice(0, 4)) return `${formatDay(from)} – ${formatFullDay(to)}`;
  return `${formatFullDay(from)} – ${formatFullDay(to)}`;
}

function accountLines(data: AppData, today?: string): MonthReport["accounts"] {
  return accountSnapshots(data, today).map((snapshot) => {
    const card = snapshot.account.kind === "cr";
    const detail = card
      ? tr(`Dư nợ ${formatVnd(snapshot.debt ?? 0)}${snapshot.account.limit ? ` / hạn mức ${formatVnd(snapshot.account.limit)}` : ""}`, `Owed ${formatVnd(snapshot.debt ?? 0)}${snapshot.account.limit ? ` / limit ${formatVnd(snapshot.account.limit)}` : ""}`)
      : kindLabel(snapshot.account.kind);
    return {
      name: card ? `${snapshot.account.name} · ${tr("khả dụng", "available")}` : snapshot.account.name,
      value: snapshot.primary || formatVnd(snapshot.available),
      detail,
    };
  });
}

export async function buildPdf(data: AppData, month: string, fontBase64: string, options: PdfOptions = { includeBalances: false }): Promise<Blob> {
  const en = options.lang === "en";
  const tx = (vi: string, english: string) => en ? english : vi;
  const scope = options.scope ?? "family";
  const dated = Boolean(options.dates);
  const report = options.dates
    ? buildDateReport(data, options.dates.from, options.dates.to, scope, options.today)
    : buildMonthReport(data, month, scope, options.span ?? 1, options.spanMax ?? DETAIL_MAX, options.today);
  if (!report) throw new Error("khoảng ngày không hợp lệ");
  const expenseOnly = options.expenseOnly === true;
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  doc.addFileToVFS("Roboto-Regular.ttf", fontBase64);
  doc.addFont("Roboto-Regular.ttf", "Roboto", "normal");
  doc.setFont("Roboto");

  const pageWidth = 210;
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  const bottom = 282;
  let y = 0;
  let page = 1;

  const useFont = (size: number) => {
    doc.setFont("Roboto", "normal");
    doc.setFontSize(size);
  };

  const clip = (text: string, width: number): string => {
    const lines = doc.splitTextToSize(text || "", width) as string[];
    if (lines.length <= 1) return lines[0] ?? "";
    const cut = lines[0].replace(/\s+$/, "");
    return cut.length > 1 ? `${cut.slice(0, -1)}…` : cut;
  };

  const paintFooter = () => {
    useFont(8);
    doc.setTextColor(...MUTED);
    doc.text("Thu Chi Gia Đình", margin, 290);
    doc.text(`${report.scopeText}  ·  ${report.spanText}  ·  Trang ${page}`, pageWidth - margin, 290, { align: "right" });
  };

  const nextPage = () => {
    paintFooter();
    doc.addPage();
    doc.setFont("Roboto", "normal");
    page += 1;
    y = 16;
    useFont(9);
    doc.setTextColor(...NAVY);
    doc.text(`${report.heading}  ·  ${report.scopeText}  ·  ${report.spanText}`, margin, y);
    doc.setDrawColor(...LINE);
    doc.setLineWidth(0.3);
    doc.line(margin, y + 2, margin + contentWidth, y + 2);
    y += 8;
  };

  const ensure = (height: number) => {
    if (y + height > bottom) nextPage();
  };

  const section = (title: string) => {
    ensure(12);
    y += 3;
    doc.setFillColor(...NAVY);
    doc.rect(margin, y, 2.2, 5.2, "F");
    useFont(12);
    doc.setTextColor(...INK);
    doc.text(title, margin + 5, y + 4.4);
    y += 8;
  };

  const paintTrend = (points: TrendPoint[]) => {
    const boxH = 72;
    ensure(boxH + 2);
    const top = y;
    doc.setFillColor(250, 251, 253);
    doc.setDrawColor(...LINE);
    doc.setLineWidth(0.3);
    doc.roundedRect(margin, top, contentWidth, boxH, 1.6, 1.6, "FD");
    useFont(8);
    let legendX = margin + 5;
    if (!expenseOnly) {
      doc.setFillColor(...GREEN);
      doc.rect(legendX, top + 4.2, 2.4, 2.4, "F");
      doc.setTextColor(...INK);
      doc.text(tx("Thu", "In"), legendX + 4, top + 6.3);
      legendX += 17;
    }
    doc.setFillColor(...RED);
    doc.rect(legendX, top + 4.2, 2.4, 2.4, "F");
    doc.text(tx("Chi", "Out"), legendX + 4, top + 6.3);
    legendX += 17;
    doc.setDrawColor(71, 85, 105);
    doc.setLineWidth(0.45);
    doc.setLineDashPattern([1.1, 0.8], 0);
    doc.line(legendX, top + 5.4, legendX + 8, top + 5.4);
    doc.setLineDashPattern([], 0);
    doc.setTextColor(...INK);
    doc.text(tx("Chi TB", "Avg"), legendX + 10, top + 6.3);
    legendX += 28;
    doc.setDrawColor(15, 118, 110);
    doc.setLineWidth(0.7);
    doc.line(legendX, top + 5.4, legendX + 8, top + 5.4);
    doc.setTextColor(...INK);
    doc.text(tx("Đường chi", "Trend"), legendX + 10, top + 6.3);

    const plotLeft = margin + 16;
    const plotRight = margin + contentWidth - 4;
    const plotTop = top + 12;
    const plotBottom = top + 48;
    const plotW = plotRight - plotLeft;
    const plotH = plotBottom - plotTop;
    const peak = Math.max(...points.map((point) => expenseOnly ? point.expense : Math.max(point.income, point.expense)), 0);
    const max = axisMax(peak);
    const slot = points.length > 0 ? plotW / points.length : plotW;
    const yAt = (value: number) => plotBottom - (value / max) * plotH;

    doc.setDrawColor(225, 230, 238);
    doc.setLineWidth(0.15);
    for (const tick of [0, 0.5, 1]) {
      const gy = plotBottom - tick * plotH;
      doc.line(plotLeft, gy, plotRight, gy);
      if (peak === 0 && tick !== 0) continue;
      useFont(7);
      doc.setTextColor(...MUTED);
      doc.text(tick === 0 ? "0" : compactVnd(max * tick), plotLeft - 1.6, gy + 0.8, { align: "right" });
    }

    const current = points.findIndex((point) => point.current);
    if (current >= 0) {
      doc.setFillColor(235, 242, 255);
      doc.rect(plotLeft + slot * current, plotTop, slot, plotH, "F");
      doc.setDrawColor(225, 230, 238);
      doc.setLineWidth(0.15);
      for (const tick of [0, 0.5, 1]) doc.line(plotLeft, plotBottom - tick * plotH, plotRight, plotBottom - tick * plotH);
    }

    if (peak > 0) {
      const barW = Math.min(expenseOnly ? 4.2 : 3.4, slot * (expenseOnly ? 0.45 : 0.28));
      points.forEach((point, index) => {
        const center = plotLeft + slot * index + slot / 2;
        if (expenseOnly) {
          paintBar(center - barW / 2, barW, point.expense, RED);
        } else {
          paintBar(center - barW - 0.35, barW, point.income, GREEN);
          paintBar(center + 0.35, barW, point.expense, RED);
        }
      });
      doc.setDrawColor(15, 118, 110);
      doc.setLineWidth(0.7);
      points.forEach((point, index) => {
        if (index === 0) return;
        const previous = points[index - 1];
        const x0 = plotLeft + slot * (index - 1) + slot / 2;
        const x1 = plotLeft + slot * index + slot / 2;
        doc.line(x0, yAt(previous.expense), x1, yAt(point.expense));
      });
      const average = points.reduce((sum, point) => sum + point.expense, 0) / points.length;
      if (average > 0) {
        const gy = yAt(average);
        doc.setDrawColor(71, 85, 105);
        doc.setLineWidth(0.45);
        doc.setLineDashPattern([1.3, 1], 0);
        doc.line(plotLeft, gy, plotRight, gy);
        doc.setLineDashPattern([], 0);
      }
    } else {
      useFont(8);
      doc.setTextColor(...MUTED);
      doc.text(
        expenseOnly
          ? tx("Chưa có chi trong 12 tháng này.", "No expense in these 12 months.")
          : tx("Chưa có thu chi trong 12 tháng này.", "No income or expense in these 12 months."),
        plotLeft,
        plotTop + plotH / 2,
      );
    }

    useFont(6.5);
    points.forEach((point, index) => {
      const labelColor = point.current ? NAVY : MUTED;
      doc.setTextColor(labelColor[0], labelColor[1], labelColor[2]);
      doc.text(point.label, plotLeft + slot * index + slot / 2, plotBottom + 4.2, { align: "center" });
    });
    useFont(7.5);
    doc.setTextColor(...MUTED);
    doc.text(tx("12 tháng, đến tháng này. Nét đứt là chi trung bình. Nét xanh là đường chi.", "12 months through this one. Dashed line is the average. Teal line is the expense trend."), margin + 4, top + boxH - 3.2);

    function paintBar(x: number, width: number, value: number, color: readonly [number, number, number]) {
      if (value <= 0) return;
      const height = Math.max(0.7, (value / max) * plotH);
      doc.setFillColor(color[0], color[1], color[2]);
      doc.rect(x, plotBottom - height, width, height, "F");
    }

    y = top + boxH + 3;
  };

  const paintPie = (rows: { name: string; total: number }[]) => {
    const colors: ReadonlyArray<readonly [number, number, number]> = [
      [31, 111, 235],
      [15, 118, 110],
      [217, 119, 6],
      [124, 58, 237],
      [220, 38, 38],
      [100, 116, 139],
    ];
    const head = rows.slice(0, 5);
    const rest = rows.slice(5).reduce((sum, row) => sum + row.total, 0);
    const parts = rest > 0 ? [...head, { name: tx("Khác", "Other"), total: rest }] : head;
    const sum = parts.reduce((total, part) => total + part.total, 0) || 1;
    const boxH = 52;
    ensure(boxH + 2);
    const top = y;
    const cx = margin + 26;
    const cy = top + 26;
    const radius = 18;
    let angle = -90;
    parts.forEach((part, index) => {
      const sweep = (part.total / sum) * 360;
      const color = colors[index % colors.length];
      const steps = Math.max(1, Math.ceil(sweep / 8));
      for (let step = 0; step < steps; step += 1) {
        const a0 = (angle + (sweep * step) / steps) * Math.PI / 180;
        const a1 = (angle + (sweep * (step + 1)) / steps) * Math.PI / 180;
        doc.setFillColor(color[0], color[1], color[2]);
        doc.triangle(
          cx,
          cy,
          cx + radius * Math.cos(a0),
          cy + radius * Math.sin(a0),
          cx + radius * Math.cos(a1),
          cy + radius * Math.sin(a1),
          "F",
        );
      }
      angle += sweep;
    });
    let rowY = top + 8;
    parts.forEach((part, index) => {
      const color = colors[index % colors.length];
      doc.setFillColor(color[0], color[1], color[2]);
      doc.rect(margin + 52, rowY - 2.4, 3.2, 3.2, "F");
      useFont(8);
      doc.setTextColor(...INK);
      doc.text(clip(`${part.name}  ${formatVnd(part.total)}  ${Math.round((part.total / sum) * 100)}%`, contentWidth - 58), margin + 58, rowY);
      rowY += 7;
    });
    return top + boxH;
  };

  doc.setFillColor(...NAVY);
  doc.rect(0, 0, pageWidth, 28, "F");
  doc.setFillColor(31, 111, 235);
  doc.rect(0, 28, pageWidth, 1.4, "F");
  useFont(16);
  doc.setTextColor(255, 255, 255);
  doc.text(report.heading.toUpperCase(), margin, 13);
  useFont(11);
  doc.text(`${report.scopeLine} · ${report.spanText}`, margin, 21);
  useFont(9);
  doc.text(tx(`Ngày xuất ${formatFullDay(todayISO())}`, `Exported ${formatFullDay(todayISO())}`), pageWidth - margin, 21, { align: "right" });
  y = 38;

  if (!dated) {
    ensure(6);
    useFont(9);
    doc.setTextColor(...MUTED);
    const note = report.span > 1
      ? tx("Mỗi tháng từ ngày 25 tháng trước đến ngày 24. Lương về ngày 23 hoặc 24 vẫn tính vào tháng đó.", "Each month runs from the 25th of the previous month through the 24th. Pay on the 23rd or 24th still counts in that month.")
      : tx(`Tháng này ${monthRangeLabel(month)}. Lương về ngày 23 hoặc 24 vẫn tính vào tháng này.`, `This month is ${monthRangeLabel(month)}. Pay on the 23rd or 24th still counts in this month.`);
    doc.text(note, margin, y);
    y += 6;
  }

  if (options.includeBalances) {
    section(tx("Số dư tài khoản", "Balances"));
    ensure(6);
    useFont(8);
    doc.setTextColor(...MUTED);
    doc.text(tx("Số dư là số chung của tài khoản, gồm cả hai sổ.", "Balances are shared by both ledgers."), margin, y + 3);
    y += 5;
    useFont(8);
    doc.setFillColor(244, 247, 251);
    doc.rect(margin, y, contentWidth, 6.5, "F");
    doc.setTextColor(...MUTED);
    doc.text(tx("Tài khoản", "Account"), margin + 2, y + 4.4);
    doc.text(tx("Số dư", "Balance"), margin + contentWidth - 2, y + 4.4, { align: "right" });
    y += 6.5;
    for (const account of report.accounts) {
      ensure(10);
      doc.setDrawColor(...LINE);
      doc.setLineWidth(0.2);
      doc.line(margin, y + 9.2, margin + contentWidth, y + 9.2);
      useFont(10);
      doc.setTextColor(...INK);
      doc.text(clip(account.name, contentWidth - 48), margin + 2, y + 4.2);
      doc.text(clip(account.value, 44), margin + contentWidth - 2, y + 4.2, { align: "right" });
      useFont(8);
      doc.setTextColor(...MUTED);
      doc.text(clip(account.detail, contentWidth - 6), margin + 2, y + 8);
      y += 9.4;
    }
  }

  section(expenseOnly ? tx("1. Tổng hợp chi", "1. Expense summary") : tx("1. Tổng hợp thu chi", "1. Income and expense"));
  if (report.span > 1) {
    ensure(6);
    useFont(9);
    doc.setTextColor(...MUTED);
    doc.text(tx(`Tổng ${report.spanText}.`, `Total ${report.spanText}.`), margin, y + 3);
    y += 6;
  }
  const cards: { label: string; value: string; rgb: readonly [number, number, number] }[] = expenseOnly
    ? [{ label: tx("Tổng chi", "Expense"), value: formatVnd(report.expense), rgb: RED }]
    : [
      { label: tx("Tổng thu", "Income"), value: formatVnd(report.income), rgb: GREEN },
      { label: tx("Tổng chi", "Expense"), value: formatVnd(report.expense), rgb: RED },
      { label: tx("Còn lại", "Left"), value: formatVnd(report.left), rgb: report.left < 0 ? RED : GREEN },
    ];
  const boxWidth = cards.length === 1 ? Math.min(contentWidth, 70) : (contentWidth - 6) / 3;
  ensure(24);
  cards.forEach((card, index) => {
    const x = margin + index * (boxWidth + 3);
    doc.setDrawColor(card.rgb[0], card.rgb[1], card.rgb[2]);
    doc.setLineWidth(0.4);
    doc.roundedRect(x, y, boxWidth, 18, 1.6, 1.6, "S");
    useFont(8);
    doc.setTextColor(card.rgb[0], card.rgb[1], card.rgb[2]);
    doc.text(card.label, x + 3, y + 6);
    useFont(12);
    doc.text(clip(card.value, boxWidth - 6), x + 3, y + 13);
  });
  y += 22;
  if (!expenseOnly) {
    useFont(9);
    const ratioColor = report.ratioBad ? RED : MUTED;
    doc.setTextColor(ratioColor[0], ratioColor[1], ratioColor[2]);
    doc.text(`${tx("Chi / Thu", "Expense / income")}  ${report.ratioText}`, margin, y);
    y += 6;
  }

  if (!dated) paintTrend(report.trend);
  const compared = dated ? "" : comparisonText(report, expenseOnly);
  if (compared) {
    useFont(9);
    const lines = doc.splitTextToSize(compared, contentWidth) as string[];
    ensure(lines.length * 4.4 + 2);
    doc.setTextColor(...INK);
    doc.text(lines, margin, y + 3);
    y += lines.length * 4.4 + 2;
  }

  ensure(8);
  useFont(10);
  doc.setTextColor(...NAVY);
  doc.text(tx("Chi theo danh mục", "Spending by category"), margin, y + 4);
  y += 6;
  if (report.categories.length > 0) y = paintPie(report.categories);
  if (report.categories.length === 0) {
    ensure(8);
    useFont(9);
    doc.setTextColor(...MUTED);
    doc.text(dated ? tx("Không có khoản chi trong khoảng này.", "No expenses in this range.") : report.span > 1 ? tx("Không có khoản chi trong các tháng này.", "No expenses in these months.") : tx("Không có khoản chi trong tháng này.", "No expenses this month."), margin, y + 4);
    y += 8;
  } else {
    useFont(8);
    doc.setFillColor(244, 247, 251);
    doc.rect(margin, y, contentWidth, 6.5, "F");
    doc.setTextColor(...MUTED);
    doc.text(tx("Danh mục", "Category"), margin + 2, y + 4.4);
    doc.text(tx("Số tiền", "Amount"), margin + contentWidth - 2, y + 4.4, { align: "right" });
    y += 6.5;
    for (const row of report.categories) {
      ensure(10);
      doc.setDrawColor(...LINE);
      doc.line(margin, y + 9.2, margin + contentWidth, y + 9.2);
      useFont(10);
      doc.setTextColor(...INK);
      doc.text(clip(row.name, contentWidth - 42), margin + 2, y + 4.2);
      doc.setTextColor(...RED);
      doc.text(formatVnd(row.total), margin + contentWidth - 2, y + 4.2, { align: "right" });
      useFont(8);
      doc.setTextColor(...MUTED);
      doc.text(clip(row.caption, contentWidth - 6), margin + 2, y + 8);
      y += 9.4;
    }
  }

  section(report.span > 1 ? tx("2. Chi tiết từng tháng", "2. Each month") : tx("2. Chi tiết từng ngày", "2. Each day"));
  ensure(6);
  useFont(8);
  doc.setTextColor(...MUTED);
  doc.text(
    expenseOnly
      ? (report.span > 1
        ? tx("Mỗi tháng có tổng chi, rồi đến từng ngày. Không in thu. Chuyển khoản không tính vào tổng.", "Each month shows expense, then the days. Income is left out. Transfers are not in the totals.")
        : tx("Chỉ liệt kê khoản chi. Chuyển khoản nằm riêng và không tính vào tổng.", "Only expenses are listed. Transfers sit apart and are not in the totals."))
      : (report.span > 1
        ? tx("Mỗi tháng có tổng thu, chi và còn lại, rồi đến từng ngày. Chuyển khoản không tính vào tổng.", "Each month shows income, expense and what is left, then the days. Transfers are not in the totals.")
        : tx("Thu ở cột trái, chi ở cột phải. Chuyển khoản nằm riêng và không tính vào tổng.", "Income is on the left, expense on the right. Transfers sit apart and are not in the totals.")),
    margin,
    y + 3,
  );
  y += 6;

  const half = (contentWidth - 4) / 2;
  const cellW = expenseOnly ? contentWidth : half;
  const paintDayHeader = (day: ReportDay, continued: boolean) => {
    ensure(8);
    doc.setFillColor(244, 247, 251);
    doc.rect(margin, y, contentWidth, 8, "F");
    doc.setFillColor(...NAVY);
    doc.rect(margin, y, 2, 8, "F");
    useFont(10);
    doc.setTextColor(...INK);
    doc.text(clip(`${day.label}${continued ? tx("  (tiếp)", "  (cont.)") : ""}`, contentWidth * 0.48), margin + 5, y + 5.2);
    useFont(8);
    const chi = tx(`Chi ${formatVnd(day.expense)}`, `Out ${formatVnd(day.expense)}`);
    doc.setTextColor(...RED);
    doc.text(chi, margin + contentWidth - 2, y + 5.2, { align: "right" });
    if (!expenseOnly) {
      const thu = tx(`Thu ${formatVnd(day.income)}`, `In ${formatVnd(day.income)}`);
      doc.setTextColor(...GREEN);
      doc.text(thu, margin + contentWidth - 4 - doc.getTextWidth(chi), y + 5.2, { align: "right" });
    }
    y += 10;
  };

  const paintCell = (x: number, entry: ReportEntry | undefined, empty: string, tone: "thu" | "chi", width = half) => {
    if (!entry && !empty) return;
    const bg = tone === "thu" ? THU_BG : CHI_BG;
    const color = tone === "thu" ? GREEN : RED;
    doc.setFillColor(bg[0], bg[1], bg[2]);
    doc.roundedRect(x, y, width, 12, 1.2, 1.2, "F");
    if (!entry) {
      useFont(8);
      doc.setTextColor(...MUTED);
      doc.text(empty, x + 3, y + 7);
      return;
    }
    useFont(9);
    doc.setTextColor(...INK);
    doc.text(clip(entry.title, width - 30), x + 3, y + 5);
    doc.setTextColor(color[0], color[1], color[2]);
    doc.text(formatVnd(entry.amount), x + width - 2, y + 5, { align: "right" });
    useFont(7.5);
    doc.setTextColor(...MUTED);
    doc.text(clip(entry.meta, width - 6), x + 3, y + 9.4);
  };

  const paintMonthBanner = (slice: MonthSlice) => {
    ensure(16);
    doc.setFillColor(...NAVY);
    doc.roundedRect(margin, y, contentWidth, 14, 1.4, 1.4, "F");
    useFont(11);
    doc.setTextColor(255, 255, 255);
    doc.text(slice.monthText, margin + 3, y + 5.6);
    useFont(8);
    doc.text(
      expenseOnly
        ? tx(`Chi ${formatVnd(slice.expense)}`, `Out ${formatVnd(slice.expense)}`)
        : tx(`Thu ${formatVnd(slice.income)}    Chi ${formatVnd(slice.expense)}    Còn ${formatVnd(slice.left)}`, `In ${formatVnd(slice.income)}    Out ${formatVnd(slice.expense)}    Left ${formatVnd(slice.left)}`),
      margin + 3,
      y + 11,
    );
    y += 17;
  };

  for (const slice of report.months) {
    if (report.span > 1) paintMonthBanner(slice);
    const days = expenseOnly
      ? slice.days.filter((day) => day.expenseRows.length > 0 || day.transfers.length > 0)
      : slice.days;
    if (days.length === 0) {
      ensure(8);
      useFont(9);
      doc.setTextColor(...MUTED);
      doc.text(
        expenseOnly
          ? (dated ? tx("Không có khoản chi trong khoảng này.", "No expenses in this range.") : tx("Không có khoản chi trong tháng này.", "No expenses this month."))
          : (dated ? tx("Không có giao dịch trong khoảng này.", "No entries in this range.") : tx("Không có giao dịch trong tháng này.", "No entries this month.")),
        margin,
        y + 4,
      );
      y += 8;
      continue;
    }
    for (const day of days) {
    const pairs = expenseOnly
      ? day.expenseRows.length
      : Math.max(day.incomeRows.length, day.expenseRows.length);
    if (y + 8 + (pairs > 0 ? 12 : 0) + (day.transfers.length > 0 ? 8 : 0) > bottom) nextPage();
    paintDayHeader(day, false);
    for (let index = 0; index < pairs; index += 1) {
      if (y + 13 > bottom) {
        nextPage();
        paintDayHeader(day, true);
      }
      if (expenseOnly) {
        paintCell(margin, day.expenseRows[index], "", "chi", cellW);
      } else {
        paintCell(margin, day.incomeRows[index], index === 0 && day.incomeRows.length === 0 ? tx("Không có khoản thu", "No income") : "", "thu");
        paintCell(margin + half + 4, day.expenseRows[index], index === 0 && day.expenseRows.length === 0 ? tx("Không có khoản chi", "No expense") : "", "chi");
      }
      y += 13.2;
    }
    for (const transfer of day.transfers) {
      if (y + 8 > bottom) {
        nextPage();
        paintDayHeader(day, true);
      }
      doc.setFillColor(...MOVE_BG);
      doc.roundedRect(margin, y, contentWidth, 7.2, 1.2, 1.2, "F");
      useFont(8);
      doc.setTextColor(...BLUE);
      doc.text(tx("Chuyển", "Move"), margin + 3, y + 4.6);
      doc.setTextColor(...INK);
      doc.text(clip(`${transfer.title}${transfer.meta ? `  ·  ${transfer.meta}` : ""}`, contentWidth - 46), margin + 20, y + 4.6);
      doc.setTextColor(...BLUE);
      doc.text(formatVnd(transfer.amount), margin + contentWidth - 2, y + 4.6, { align: "right" });
      y += 8.4;
    }
    y += 2;
    }
  }

  paintFooter();
  return doc.output("blob");
}

function entry(data: AppData, tx: Transaction): ReportEntry {
  if (tx.type === "p") {
    return {
      title: `${accountName(data, tx.accountId)} sang ${accountName(data, tx.toAccountId)}`,
      meta: tx.note ?? "",
      amount: tx.amount,
    };
  }
  return {
    title: `${tx.category}${tx.sub ? ` › ${tx.sub}` : ""}`,
    meta: `${accountName(data, tx.accountId)}${tx.note ? ` · ${tx.note}` : ""}`,
    amount: tx.amount,
  };
}

function accountName(data: AppData, id: string | undefined): string {
  return data.accounts.find((account) => account.id === id)?.name ?? "?";
}

function kindLabel(kind: string): string {
  if (kind === "bank") return tr("Ngân hàng", "Bank");
  if (kind === "ew") return tr("Ví điện tử", "E-wallet");
  if (kind === "cash") return tr("Tiền mặt", "Cash");
  return "";
}

function comparisonText(report: MonthReport, expenseOnly = false): string {
  const current = report.trend.at(-1);
  const previous = report.trend.at(-2);
  if (!current || !previous) return "";
  const down = changeWord(current.expense - previous.expense);
  if (expenseOnly) {
    return tr(
      `So với ${monthLabel(previous.month)}: chi ${down.vi}.`,
      `Against ${monthLabel(previous.month)}: expense ${down.en}.`,
    );
  }
  const up = changeWord(current.income - previous.income);
  return tr(
    `So với ${monthLabel(previous.month)}: thu ${up.vi}, chi ${down.vi}.`,
    `Against ${monthLabel(previous.month)}: income ${up.en}, expense ${down.en}.`,
  );
}

function changeWord(delta: number): { vi: string; en: string } {
  if (delta === 0) return { vi: "không đổi", en: "unchanged" };
  if (delta > 0) return { vi: `tăng ${formatVnd(delta)}`, en: `up ${formatVnd(delta)}` };
  return { vi: `giảm ${formatVnd(-delta)}`, en: `down ${formatVnd(-delta)}` };
}

function axisMax(value: number): number {
  if (value <= 0) return 1;
  const padded = value * 1.15;
  const pow = 10 ** Math.floor(Math.log10(padded));
  const n = padded / pow;
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10;
  return step * pow;
}

function compactVnd(value: number): string {
  const sign = value < 0 ? "-" : "";
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `${sign}${trimNum(abs / 1_000_000)}tr`;
  if (abs >= 1_000) return `${sign}${trimNum(abs / 1_000)}k`;
  return `${sign}${Math.round(abs)}`;
}

function trimNum(value: number): string {
  return (value >= 10 ? value.toFixed(0) : value.toFixed(1)).replace(/\.0$/, "");
}

function clampSpan(span: number, max = DETAIL_MAX): number {
  if (!Number.isInteger(span) || span < 1) return 1;
  const cap = Number.isInteger(max) && max >= 1 ? max : DETAIL_MAX;
  return Math.min(cap, span);
}

function daysFrom(data: AppData, transactions: Transaction[], today?: string): ReportDay[] {
  const days = new Map<string, Transaction[]>();
  for (const tx of transactions) {
    if (tx.type === "x" && today && isScheduledExpense(tx, today)) continue;
    const list = days.get(tx.date) ?? [];
    list.push(tx);
    days.set(tx.date, list);
  }
  return [...days.keys()].sort().map((date) => {
    const rows = (days.get(date) ?? []).sort((a, b) => orderOf(b) - orderOf(a));
    const incomeRows = rows.filter((tx) => tx.type === "t").map((tx) => entry(data, tx));
    const expenseRows = rows.filter((tx) => tx.type === "x").map((tx) => entry(data, tx));
    return {
      date,
      label: `${weekday(date)}, ${formatFullDay(date)}`,
      income: incomeRows.reduce((sum, row) => sum + row.amount, 0),
      expense: expenseRows.reduce((sum, row) => sum + row.amount, 0),
      incomeRows,
      expenseRows,
      transfers: rows.filter((tx) => tx.type === "p").map((tx) => entry(data, tx)),
    };
  });
}

function daysIn(data: AppData, transactions: Transaction[], month: string, _scope: ReportScope, today?: string): ReportDay[] {
  const days = new Map<string, Transaction[]>();
  for (const tx of transactions) {
    if (tx.type === "x" && today && isScheduledExpense(tx, today)) continue;
    if (!dateInLedgerMonth(tx.date, month, tx.type)) continue;
    const list = days.get(tx.date) ?? [];
    list.push(tx);
    days.set(tx.date, list);
  }
  return [...days.keys()].sort().map((date) => {
    const rows = (days.get(date) ?? []).sort((a, b) => orderOf(b) - orderOf(a));
    const incomeRows = rows.filter((tx) => tx.type === "t").map((tx) => entry(data, tx));
    const expenseRows = rows.filter((tx) => tx.type === "x").map((tx) => entry(data, tx));
    return {
      date,
      label: `${weekday(date)}, ${formatFullDay(date)}`,
      income: incomeRows.reduce((sum, row) => sum + row.amount, 0),
      expense: expenseRows.reduce((sum, row) => sum + row.amount, 0),
      incomeRows,
      expenseRows,
      transfers: rows.filter((tx) => tx.type === "p").map((tx) => entry(data, tx)),
    };
  });
}

function monthCategories(data: AppData, month: string, scope: ReportScope, today?: string): MonthReport["categories"] {
  return categorySpend(data, month, scope, today)
    .filter((row) => row.total > 0)
    .map((row) => ({ name: row.name, total: row.total, caption: row.tag ? `${row.caption} · ${row.tag}` : row.caption }));
}

function mergedCategories(data: AppData, months: string[], scope: ReportScope, today?: string): MonthReport["categories"] {
  const totals = new Map<string, number>();
  for (const month of months) {
    for (const row of categorySpend(data, month, scope, today)) {
      if (row.total <= 0) continue;
      totals.set(row.name, (totals.get(row.name) ?? 0) + row.total);
    }
  }
  return [...totals.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "vi"))
    .map(([name, total]) => ({ name, total, caption: tr("Gộp các tháng đã chọn", "Months combined") }));
}

function ratioOf(income: number, expense: number): { ratioText: string; ratioBad: boolean } {
  if (income <= 0 && expense > 0) return { ratioText: "∞", ratioBad: true };
  if (income <= 0) return { ratioText: "0%", ratioBad: false };
  const ratio = (expense / income) * 100;
  return { ratioText: `${ratio.toFixed(0)}%`, ratioBad: ratio >= 90 };
}

function trendLabel(month: string, index: number): string {
  const mon = Number(month.slice(5, 7));
  if (index === 0 || mon === 1) return `${mon}/${month.slice(2, 4)}`;
  return `T${mon}`;
}

function weekday(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  const index = new Date(year, month - 1, day).getDay();
  return tr(WEEKDAYS[index] ?? "", WEEKDAYS_EN[index] ?? "");
}

/** Báo cáo dòng tiền dự tính: biểu đồ cột từng tháng, đường nối, và các tháng nổi bật. */
export async function buildPlanPdf(input: { table: PlanTable; scope: ReportScope; from: string; years: 1 | 2 | 3; fontBase64: string }): Promise<Blob> {
  const flow = cashOutlook(input.table, input.scope, input.from, input.years * 12);
  const years = planYearTotals(input.table, input.scope, input.from);
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  doc.addFileToVFS("Roboto-Regular.ttf", input.fontBase64);
  doc.addFont("Roboto-Regular.ttf", "Roboto", "normal");
  doc.setFont("Roboto", "normal");
  const margin = 14;
  const width = 182;
  let y = 40;
  let page = 1;
  const scopeText = reportScopeName(input.scope);
  const until = flow.at(-1)?.month ?? input.from;

  const footer = () => {
    doc.setFontSize(8);
    doc.setTextColor(...MUTED);
    doc.text(tr("Thu Chi Gia Đình  ·  Dự tính, chưa ghi vào sổ", "Thu Chi Gia Đình  ·  A plan, not posted to the ledger"), margin, 290);
    doc.text(tr(`Trang ${page}`, `Page ${page}`), 196, 290, { align: "right" });
  };
  const next = () => {
    footer();
    doc.addPage();
    page += 1;
    y = 16;
    doc.setFont("Roboto", "normal");
  };
  const ensure = (height: number) => {
    if (y + height > 278) next();
  };

  doc.setFillColor(...NAVY);
  doc.rect(0, 0, 210, 30, "F");
  doc.setFillColor(31, 111, 235);
  doc.rect(0, 30, 210, 1.4, "F");
  doc.setFontSize(16);
  doc.setTextColor(255, 255, 255);
  doc.text(tr("DÒNG TIỀN DỰ TÍNH", "PLANNED CASH FLOW"), margin, 13);
  doc.setFontSize(11);
  doc.text(`${input.table.name}  ·  ${scopeText}`, margin, 20);
  doc.setFontSize(9);
  doc.setTextColor(226, 232, 240);
  doc.text(`${monthLabel(input.from)} – ${monthLabel(until)}`, margin, 26);
  doc.text(tr(`Ngày xuất ${formatFullDay(todayISO())}`, `Exported ${formatFullDay(todayISO())}`), 196, 26, { align: "right" });

  const cardW = (width - 6) / 3;
  years.forEach((year, index) => {
    const x = margin + index * (cardW + 3);
    const chosen = year.year === input.years;
    const edge: readonly [number, number, number] = chosen ? NAVY : LINE;
    const paper: readonly [number, number, number] = year.left < 0 ? CHI_BG : [255, 255, 255];
    const labelInk: readonly [number, number, number] = chosen ? NAVY : MUTED;
    const leftInk: readonly [number, number, number] = year.left < 0 ? RED : GREEN;
    doc.setDrawColor(edge[0], edge[1], edge[2]);
    doc.setLineWidth(chosen ? 0.7 : 0.3);
    doc.setFillColor(paper[0], paper[1], paper[2]);
    doc.roundedRect(x, y, cardW, 20, 1.6, 1.6, "FD");
    doc.setFontSize(8);
    doc.setTextColor(labelInk[0], labelInk[1], labelInk[2]);
    doc.text(chosen ? tr(`Chi ${year.year} năm · đang xem`, `${year.year} years · showing`) : tr(`Chi ${year.year} năm`, `${year.year} years`), x + 3, y + 6);
    doc.setFontSize(11);
    doc.setTextColor(...RED);
    doc.text(formatVnd(year.expense), x + 3, y + 12);
    doc.setFontSize(8);
    doc.setTextColor(leftInk[0], leftInk[1], leftInk[2]);
    doc.text(tr(`Còn ${formatVnd(year.left)}`, `Left ${formatVnd(year.left)}`), x + 3, y + 17);
  });
  y += 26;

  const blocks: CashMonth[][] = [];
  for (let index = 0; index < flow.length; index += 12) blocks.push(flow.slice(index, index + 12));
  if (blocks.length === 0) {
    doc.setFontSize(10);
    doc.setTextColor(...MUTED);
    doc.text(tr("Chưa có tháng để vẽ.", "No months to draw."), margin, y);
    y += 8;
  }
  blocks.forEach((rows, index) => {
    const first = rows[0];
    const last = rows[rows.length - 1];
    if (!first || !last) return;
    const boxH = 84;
    ensure(boxH + 2);
    y = paintPlanChart(doc, rows, tr(`Năm ${index + 1}  ·  ${shortMonth(first.month)} – ${shortMonth(last.month)}`, `Year ${index + 1}  ·  ${shortMonth(first.month)} – ${shortMonth(last.month)}`), margin, y, width, boxH);
  });

  const flagged = flow.filter((row) => row.over);
  const notable = (flagged.length > 0 ? flagged : flow.filter((row) => row.heavy))
    .slice()
    .sort((a, b) => b.expense - a.expense)
    .slice(0, 6);
  if (notable.length > 0) {
    ensure(16);
    doc.setFillColor(...NAVY);
    doc.rect(margin, y, 2.2, 5.2, "F");
    doc.setFontSize(12);
    doc.setTextColor(...INK);
    doc.text(flagged.length > 0 ? tr("Tháng chi vượt thu", "Months over income") : tr("Tháng chi nhiều", "Heavy months"), margin + 5, y + 4.4);
    y += 9;
    notable.forEach((row) => {
      const names = row.names.join(", ") || tr("Không ghi tên khoản", "No name");
      doc.setFontSize(8);
      const nameLines = doc.splitTextToSize(names, 108) as string[];
      const height = Math.max(8, nameLines.length * 3.6 + 3);
      ensure(height + 1);
      const wash: readonly [number, number, number] = row.over ? CHI_BG : [255, 244, 221];
      const mark: readonly [number, number, number] = row.over ? RED : [217, 119, 6];
      doc.setFillColor(wash[0], wash[1], wash[2]);
      doc.roundedRect(margin, y, width, height, 1.2, 1.2, "F");
      doc.setFillColor(mark[0], mark[1], mark[2]);
      doc.rect(margin, y, 1.6, height, "F");
      doc.setTextColor(...INK);
      doc.setFontSize(9);
      doc.text(monthLabel(row.month), margin + 5, y + 5);
      doc.setTextColor(...RED);
      doc.text(formatVnd(row.expense), margin + width - 4, y + 5, { align: "right" });
      doc.setFontSize(8);
      doc.setTextColor(...MUTED);
      doc.text(nameLines, margin + 5, y + 5 + 3.6);
      y += height + 1.5;
    });
  }

  footer();
  return doc.output("blob");
}

function shortMonth(month: string): string {
  const [year, mon] = month.split("-");
  return `T${Number(mon)}/${year}`;
}

function planChartMax(value: number): number {
  if (value <= 0) return 1;
  const padded = value * 1.08;
  const pow = 10 ** Math.floor(Math.log10(padded));
  const n = padded / pow;
  const step = n <= 1 ? 1 : n <= 1.2 ? 1.2 : n <= 1.5 ? 1.5 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 4 ? 4 : n <= 5 ? 5 : n <= 8 ? 8 : 10;
  return step * pow;
}

function paintPlanChart(doc: jsPDF, rows: CashMonth[], title: string, margin: number, top: number, width: number, boxH: number): number {
  const soft = [252, 165, 165] as const;
  const hot = [220, 38, 38] as const;
  doc.setFillColor(250, 251, 253);
  doc.setDrawColor(...LINE);
  doc.setLineWidth(0.3);
  doc.setLineDashPattern([], 0);
  doc.roundedRect(margin, top, width, boxH, 1.6, 1.6, "FD");
  doc.setFontSize(10);
  doc.setTextColor(...INK);
  doc.text(title, margin + 4, top + 6.5);

  const plotLeft = margin + 16;
  const plotRight = margin + width - 3;
  const plotTop = top + 12;
  const plotBottom = top + 56;
  const plotH = plotBottom - plotTop;
  const peak = Math.max(...rows.map((row) => row.expense), 0);
  const max = planChartMax(peak);
  const income = rows[0]?.income ?? 0;
  const showIncome = income > 0 && income <= max;
  const slot = (plotRight - plotLeft) / Math.max(1, rows.length);
  const yAt = (value: number) => plotBottom - (Math.max(0, value) / max) * plotH;
  const center = (index: number) => plotLeft + slot * index + slot / 2;

  doc.setDrawColor(...LINE);
  doc.setLineWidth(0.15);
  for (const tick of [0, 0.5, 1]) {
    const gy = plotBottom - tick * plotH;
    doc.line(plotLeft, gy, plotRight, gy);
    doc.setFontSize(7);
    doc.setTextColor(...MUTED);
    doc.text(tick === 0 ? "0" : shortVnd(max * tick), plotLeft - 1.4, gy + 0.8, { align: "right" });
  }

  const barW = Math.min(6.5, slot * 0.46);
  rows.forEach((row, index) => {
    if (row.expense <= 0) return;
    const color = row.over ? RED : row.heavy ? hot : soft;
    const height = Math.max(0.8, (row.expense / max) * plotH);
    doc.setFillColor(color[0], color[1], color[2]);
    doc.rect(center(index) - barW / 2, plotBottom - height, barW, height, "F");
  });

  if (showIncome) {
    doc.setDrawColor(...GREEN);
    doc.setLineWidth(0.45);
    doc.setLineDashPattern([1.2, 0.8], 0);
    doc.line(plotLeft, yAt(income), plotRight, yAt(income));
    doc.setLineDashPattern([], 0);
  }

  doc.setDrawColor(...INK);
  doc.setLineWidth(0.55);
  for (let index = 1; index < rows.length; index += 1) {
    doc.line(center(index - 1), yAt(rows[index - 1]?.expense ?? 0), center(index), yAt(rows[index]?.expense ?? 0));
  }
  rows.forEach((row, index) => {
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(...INK);
    doc.setLineWidth(0.35);
    doc.circle(center(index), yAt(row.expense), 0.7, "FD");
    const amountInk: readonly [number, number, number] = row.over ? RED : INK;
    doc.setFontSize(7);
    doc.setTextColor(amountInk[0], amountInk[1], amountInk[2]);
    doc.text(shortVnd(row.expense), center(index), plotBottom + 4.2, { align: "center" });
    doc.setTextColor(...MUTED);
    doc.text(`T${Number(row.month.slice(5))}`, center(index), plotBottom + 8, { align: "center" });
  });

  doc.setFillColor(...soft);
  doc.rect(margin + 4, top + boxH - 6.2, 2.4, 2.4, "F");
  doc.setFontSize(7.5);
  doc.setTextColor(...INK);
  doc.text(tr("Chi", "Expense"), margin + 8, top + boxH - 4.2);
  doc.setDrawColor(...INK);
  doc.setLineWidth(0.5);
  doc.line(margin + 18, top + boxH - 5, margin + 26, top + boxH - 5);
  doc.text(tr("Đường nối", "Line"), margin + 28, top + boxH - 4.2);
  if (showIncome) {
    doc.setDrawColor(...GREEN);
    doc.setLineDashPattern([1.1, 0.7], 0);
    doc.line(margin + 52, top + boxH - 5, margin + 60, top + boxH - 5);
    doc.setLineDashPattern([], 0);
    doc.setTextColor(...INK);
    doc.text(tr("Thu dự kiến", "Planned income"), margin + 62, top + boxH - 4.2);
  }
  return top + boxH + 4;
}

function figureLabel(figure: AccountStatement["figure"]): string {
  if (figure === "available") return tr("Khả dụng", "Available");
  if (figure === "debt") return tr("Dư nợ", "Owed");
  return tr("Số dư", "Balance");
}

/** Sao kê một tài khoản: đầu kỳ, từng dòng vào/ra, cuối kỳ. */
export async function buildAccountStatementPdf(input: {
  statement: AccountStatement;
  fontBase64: string;
}): Promise<Blob> {
  const { statement } = input;
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  doc.addFileToVFS("Roboto-Regular.ttf", input.fontBase64);
  doc.addFont("Roboto-Regular.ttf", "Roboto", "normal");
  doc.setFont("Roboto", "normal");
  const margin = 14;
  const width = 182;
  let y = 36;
  let page = 1;
  const label = figureLabel(statement.figure);

  const footer = () => {
    doc.setFontSize(8);
    doc.setTextColor(...MUTED);
    doc.text(tr("Thu Chi Gia Đình  ·  Sao kê tài khoản", "Thu Chi Gia Đình  ·  Account statement"), margin, 290);
    doc.text(tr(`Trang ${page}`, `Page ${page}`), 196, 290, { align: "right" });
  };
  const next = () => {
    footer();
    doc.addPage();
    page += 1;
    y = 16;
    doc.setFont("Roboto", "normal");
  };
  const ensure = (height: number) => {
    if (y + height > 278) next();
  };

  doc.setFillColor(...NAVY);
  doc.rect(0, 0, 210, 28, "F");
  doc.setFillColor(31, 111, 235);
  doc.rect(0, 28, 210, 1.4, "F");
  doc.setFontSize(16);
  doc.setTextColor(255, 255, 255);
  doc.text(tr("SAO KÊ TÀI KHOẢN", "ACCOUNT STATEMENT"), margin, 12);
  doc.setFontSize(11);
  doc.text(statement.account.name, margin, 20);
  doc.setFontSize(9);
  doc.setTextColor(226, 232, 240);
  doc.text(`${formatFullDay(statement.from)} – ${formatFullDay(statement.to)}`, margin, 26);
  doc.text(tr(`Ngày xuất ${formatFullDay(todayISO())}`, `Exported ${formatFullDay(todayISO())}`), 196, 26, { align: "right" });

  const cards = [
    { title: tr(`${label} đầu kỳ`, `Opening ${label.toLowerCase()}`), value: formatVnd(statement.opening), rgb: NAVY },
    { title: tr("Tổng vào", "Total in"), value: formatVnd(statement.totalIn), rgb: GREEN },
    { title: tr("Tổng ra", "Total out"), value: formatVnd(statement.totalOut), rgb: RED },
    { title: tr(`${label} cuối kỳ`, `Closing ${label.toLowerCase()}`), value: formatVnd(statement.closing), rgb: statement.closing < 0 ? RED : GREEN },
  ];
  const cardW = (width - 9) / 4;
  cards.forEach((card, index) => {
    const x = margin + index * (cardW + 3);
    doc.setFillColor(250, 251, 253);
    doc.setDrawColor(...LINE);
    doc.roundedRect(x, y, cardW, 16, 1.2, 1.2, "FD");
    doc.setFontSize(7.5);
    doc.setTextColor(...MUTED);
    doc.text(card.title, x + 2.5, y + 5);
    doc.setFontSize(9);
    doc.setTextColor(card.rgb[0], card.rgb[1], card.rgb[2]);
    doc.text(card.value, x + 2.5, y + 12);
  });
  y += 22;

  doc.setFontSize(8);
  doc.setTextColor(...MUTED);
  doc.text(tr("Gộp cả sổ Gia đình và Cá nhân. Chi dự kiến chưa trừ thì không vào số dư chạy.", "Family and Personal combined. Planned expenses are not in the running balance."), margin, y);
  y += 6;

  const cols = [margin, margin + 22, margin + 92, margin + 112, margin + 138, margin + width];
  const head = () => {
    ensure(8);
    doc.setFillColor(244, 247, 251);
    doc.rect(margin, y, width, 7, "F");
    doc.setFontSize(8);
    doc.setTextColor(...MUTED);
    doc.text(tr("Ngày", "Date"), cols[0] + 1, y + 4.6);
    doc.text(tr("Nội dung", "Detail"), cols[1] + 1, y + 4.6);
    doc.text(tr("Sổ", "Ledger"), cols[2] + 1, y + 4.6);
    doc.text(tr("Vào", "In"), cols[4] - 1, y + 4.6, { align: "right" });
    doc.text(tr("Ra", "Out"), cols[5] - 28, y + 4.6, { align: "right" });
    doc.text(label, cols[5] - 1, y + 4.6, { align: "right" });
    y += 7;
  };
  head();

  if (statement.lines.length === 0) {
    ensure(8);
    doc.setFontSize(9);
    doc.setTextColor(...MUTED);
    doc.text(tr("Không có giao dịch trong khoảng này.", "No entries in this range."), margin, y + 4);
    y += 8;
  }

  for (const line of statement.lines) {
    ensure(10);
    doc.setDrawColor(...LINE);
    doc.setLineWidth(0.2);
    doc.line(margin, y + 9, margin + width, y + 9);
    doc.setFontSize(8);
    doc.setTextColor(...INK);
    doc.text(formatDay(line.date), cols[0] + 1, y + 4);
    const detail = doc.splitTextToSize(line.title, cols[2] - cols[1] - 2) as string[];
    doc.text(detail[0] ?? "", cols[1] + 1, y + 4);
    doc.setTextColor(...MUTED);
    doc.text(scopeName(line.scope), cols[2] + 1, y + 4);
    doc.setTextColor(...GREEN);
    doc.text(line.inflow ? formatVnd(line.inflow) : "—", cols[4] - 1, y + 4, { align: "right" });
    doc.setTextColor(...RED);
    doc.text(line.outflow ? formatVnd(line.outflow) : "—", cols[5] - 28, y + 4, { align: "right" });
    doc.setTextColor(...INK);
    doc.text(formatVnd(line.balance), cols[5] - 1, y + 4, { align: "right" });
    y += 9.4;
  }

  if (statement.planned.length > 0) {
    ensure(12);
    doc.setFontSize(10);
    doc.setTextColor(...NAVY);
    doc.text(tr("Chi dự kiến (chưa trừ tài khoản)", "Planned expenses (not charged yet)"), margin, y + 4);
    y += 8;
    for (const row of statement.planned) {
      ensure(8);
      doc.setFontSize(8);
      doc.setTextColor(...INK);
      doc.text(`${formatDay(row.date)} · ${row.title} · ${scopeName(row.scope)}`, margin, y + 4);
      doc.setTextColor(...RED);
      doc.text(formatVnd(row.amount), margin + width, y + 4, { align: "right" });
      y += 7;
    }
  }

  footer();
  return doc.output("blob");
}

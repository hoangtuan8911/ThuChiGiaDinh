import { jsPDF } from "jspdf";
import { accountSnapshots, cashOutlook, categorySpend, monthTotals, orderOf, planYearTotals, spanReport, txsInSpan } from "./calc";
import { dateInLedgerMonth, formatDay, formatFullDay, formatVnd, monthLabel, monthRangeLabel, shiftMonth, todayISO } from "./money";
import { REPORT_SCOPE_LABEL, type AppData, type PlanTable, type ReportScope, type Transaction } from "./types";

const WEEKDAYS = ["Chủ nhật", "Thứ hai", "Thứ ba", "Thứ tư", "Thứ năm", "Thứ sáu", "Thứ bảy"];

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
}

const DETAIL_MAX = 6;
const TREND_MONTHS = 12;

export function buildMonthReport(data: AppData, month: string, scope: ReportScope = "family", span = 1, spanMax = DETAIL_MAX): MonthReport {
  const count = clampSpan(span, spanMax);
  const scoped = scope === "all" ? data.transactions : data.transactions.filter((tx) => tx.scope === scope);
  const monthList = Array.from({ length: count }, (_, index) => shiftMonth(month, index - (count - 1)));
  const slices = monthList.map((pointMonth) => {
    const totals = monthTotals(scoped, pointMonth, scope);
    return {
      month: pointMonth,
      monthText: monthLabel(pointMonth),
      income: totals.income,
      expense: totals.expense,
      left: totals.left,
      days: daysIn(data, scoped, pointMonth, scope),
    };
  });
  const income = slices.reduce((sum, slice) => sum + slice.income, 0);
  const expense = slices.reduce((sum, slice) => sum + slice.expense, 0);
  const ratio = ratioOf(income, expense);
  const trend = Array.from({ length: TREND_MONTHS }, (_, index) => {
    const pointMonth = shiftMonth(month, index - (TREND_MONTHS - 1));
    const point = monthTotals(scoped, pointMonth, scope);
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
    scopeText: REPORT_SCOPE_LABEL[scope],
    scopeLine: scope === "all" ? "Tổng cả hai sổ" : `Sổ ${REPORT_SCOPE_LABEL[scope].toLowerCase()}`,
    monthText: count === 1 ? monthLabel(month) : `${monthLabel(monthList[0] ?? month)} – ${monthLabel(month)}`,
    span: count,
    spanText: count === 1 ? monthLabel(month) : `${count} tháng, đến ${monthLabel(month).toLowerCase()}`,
    income,
    expense,
    left: income - expense,
    ratioText: ratio.ratioText,
    ratioBad: ratio.ratioBad,
    averageExpense: trend.reduce((sum, point) => sum + point.expense, 0) / TREND_MONTHS,
    accounts: accountLines(data),
    categories: count === 1 ? monthCategories(data, month, scope) : mergedCategories(data, monthList, scope),
    trend,
    months: slices,
    days: slices.flatMap((slice) => slice.days),
  };
}

export function buildDateReport(data: AppData, from: string, to: string, scope: ReportScope = "family"): MonthReport | null {
  const span = spanReport(data.transactions, from, to, scope);
  const picked = txsInSpan(data.transactions, from, to, scope);
  if (!span || !picked) return null;
  const ratio = ratioOf(span.income, span.expense);
  const text = rangeText(span.from, span.to);
  const days = daysFrom(data, picked);
  return {
    heading: "Thu Chi Gia Đình",
    scopeText: REPORT_SCOPE_LABEL[scope],
    scopeLine: scope === "all" ? "Tổng cả hai sổ" : `Sổ ${REPORT_SCOPE_LABEL[scope].toLowerCase()}`,
    monthText: text,
    span: 1,
    spanText: text,
    income: span.income,
    expense: span.expense,
    left: span.left,
    ratioText: ratio.ratioText,
    ratioBad: ratio.ratioBad,
    averageExpense: span.dayCount > 0 ? span.expense / span.dayCount : 0,
    accounts: accountLines(data),
    categories: span.categories.map((row) => ({ name: row.name, total: row.total, caption: `${row.percent.toFixed(0)}% tổng chi` })),
    trend: [],
    months: [{ month: span.from.slice(0, 7), monthText: text, income: span.income, expense: span.expense, left: span.left, days }],
    days,
  };
}

function rangeText(from: string, to: string): string {
  if (from.slice(0, 4) === to.slice(0, 4)) return `${formatDay(from)} – ${formatFullDay(to)}`;
  return `${formatFullDay(from)} – ${formatFullDay(to)}`;
}

function accountLines(data: AppData): MonthReport["accounts"] {
  return accountSnapshots(data).map((snapshot) => {
    const card = snapshot.account.kind === "cr";
    const detail = card
      ? `Dư nợ ${formatVnd(snapshot.debt ?? 0)}${snapshot.account.limit ? ` / hạn mức ${formatVnd(snapshot.account.limit)}` : ""}`
      : kindLabel(snapshot.account.kind);
    return {
      name: card ? `${snapshot.account.name} · khả dụng` : snapshot.account.name,
      value: snapshot.primary || formatVnd(snapshot.available),
      detail,
    };
  });
}

export async function buildPdf(data: AppData, month: string, fontBase64: string, options: PdfOptions = { includeBalances: false }): Promise<Blob> {
  const scope = options.scope ?? "family";
  const dated = Boolean(options.dates);
  const report = options.dates
    ? buildDateReport(data, options.dates.from, options.dates.to, scope)
    : buildMonthReport(data, month, scope, options.span ?? 1, options.spanMax ?? DETAIL_MAX);
  if (!report) throw new Error("khoảng ngày không hợp lệ");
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
    doc.setFillColor(...GREEN);
    doc.rect(margin + 5, top + 4.2, 2.4, 2.4, "F");
    doc.setTextColor(...INK);
    doc.text("Thu", margin + 9, top + 6.3);
    doc.setFillColor(...RED);
    doc.rect(margin + 22, top + 4.2, 2.4, 2.4, "F");
    doc.text("Chi", margin + 26, top + 6.3);
    doc.setDrawColor(71, 85, 105);
    doc.setLineWidth(0.45);
    doc.setLineDashPattern([1.1, 0.8], 0);
    doc.line(margin + 40, top + 5.4, margin + 48, top + 5.4);
    doc.setLineDashPattern([], 0);
    doc.setTextColor(...INK);
    doc.text("Chi TB", margin + 50, top + 6.3);

    const plotLeft = margin + 16;
    const plotRight = margin + contentWidth - 4;
    const plotTop = top + 12;
    const plotBottom = top + 48;
    const plotW = plotRight - plotLeft;
    const plotH = plotBottom - plotTop;
    const peak = Math.max(...points.map((point) => Math.max(point.income, point.expense)), 0);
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
      const barW = Math.min(3.4, slot * 0.28);
      points.forEach((point, index) => {
        const center = plotLeft + slot * index + slot / 2;
        paintBar(center - barW - 0.35, barW, point.income, GREEN);
        paintBar(center + 0.35, barW, point.expense, RED);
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
      doc.text("Chưa có thu chi trong 12 tháng này.", plotLeft, plotTop + plotH / 2);
    }

    useFont(6.5);
    points.forEach((point, index) => {
      const labelColor = point.current ? NAVY : MUTED;
      doc.setTextColor(labelColor[0], labelColor[1], labelColor[2]);
      doc.text(point.label, plotLeft + slot * index + slot / 2, plotBottom + 4.2, { align: "center" });
    });
    useFont(7.5);
    doc.setTextColor(...MUTED);
    doc.text("12 tháng, đến tháng này. Nét đứt là chi trung bình.", margin + 4, top + boxH - 3.2);

    function paintBar(x: number, width: number, value: number, color: readonly [number, number, number]) {
      if (value <= 0) return;
      const height = Math.max(0.7, (value / max) * plotH);
      doc.setFillColor(color[0], color[1], color[2]);
      doc.rect(x, plotBottom - height, width, height, "F");
    }

    y = top + boxH + 3;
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
  doc.text(`Ngày xuất ${formatFullDay(todayISO())}`, pageWidth - margin, 21, { align: "right" });
  y = 38;

  if (!dated) {
    ensure(6);
    useFont(9);
    doc.setTextColor(...MUTED);
    const note = report.span > 1
      ? "Mỗi tháng từ ngày 25 tháng trước đến ngày 24. Lương về ngày 23 hoặc 24 vẫn tính vào tháng đó."
      : `Tháng này ${monthRangeLabel(month)}. Lương về ngày 23 hoặc 24 vẫn tính vào tháng này.`;
    doc.text(note, margin, y);
    y += 6;
  }

  if (options.includeBalances) {
    section("Số dư tài khoản");
    ensure(6);
    useFont(8);
    doc.setTextColor(...MUTED);
    doc.text("Số dư là số chung của tài khoản, gồm cả hai sổ.", margin, y + 3);
    y += 5;
    useFont(8);
    doc.setFillColor(244, 247, 251);
    doc.rect(margin, y, contentWidth, 6.5, "F");
    doc.setTextColor(...MUTED);
    doc.text("Tài khoản", margin + 2, y + 4.4);
    doc.text("Số dư", margin + contentWidth - 2, y + 4.4, { align: "right" });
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

  section("1. Tổng hợp thu chi");
  if (report.span > 1) {
    ensure(6);
    useFont(9);
    doc.setTextColor(...MUTED);
    doc.text(`Tổng ${report.spanText}.`, margin, y + 3);
    y += 6;
  }
  const boxWidth = (contentWidth - 6) / 3;
  const cards: { label: string; value: string; rgb: readonly [number, number, number] }[] = [
    { label: "Tổng thu", value: formatVnd(report.income), rgb: GREEN },
    { label: "Tổng chi", value: formatVnd(report.expense), rgb: RED },
    { label: "Còn lại", value: formatVnd(report.left), rgb: report.left < 0 ? RED : GREEN },
  ];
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
  useFont(9);
  const ratioColor = report.ratioBad ? RED : MUTED;
  doc.setTextColor(ratioColor[0], ratioColor[1], ratioColor[2]);
  doc.text(`Chi / Thu  ${report.ratioText}`, margin, y);
  y += 6;

  if (!dated) paintTrend(report.trend);
  const compared = dated ? "" : comparisonText(report);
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
  doc.text("Chi theo danh mục", margin, y + 4);
  y += 6;
  if (report.categories.length === 0) {
    ensure(8);
    useFont(9);
    doc.setTextColor(...MUTED);
    doc.text(dated ? "Không có khoản chi trong khoảng này." : report.span > 1 ? "Không có khoản chi trong các tháng này." : "Không có khoản chi trong tháng này.", margin, y + 4);
    y += 8;
  } else {
    useFont(8);
    doc.setFillColor(244, 247, 251);
    doc.rect(margin, y, contentWidth, 6.5, "F");
    doc.setTextColor(...MUTED);
    doc.text("Danh mục", margin + 2, y + 4.4);
    doc.text("Số tiền", margin + contentWidth - 2, y + 4.4, { align: "right" });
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

  section(report.span > 1 ? "2. Chi tiết từng tháng" : "2. Chi tiết từng ngày");
  ensure(6);
  useFont(8);
  doc.setTextColor(...MUTED);
  doc.text(
    report.span > 1
      ? "Mỗi tháng có tổng thu, chi và còn lại, rồi đến từng ngày. Chuyển khoản không tính vào tổng."
      : "Thu ở cột trái, chi ở cột phải. Chuyển khoản nằm riêng và không tính vào tổng.",
    margin,
    y + 3,
  );
  y += 6;

  const half = (contentWidth - 4) / 2;
  const paintDayHeader = (day: ReportDay, continued: boolean) => {
    ensure(8);
    doc.setFillColor(244, 247, 251);
    doc.rect(margin, y, contentWidth, 8, "F");
    doc.setFillColor(...NAVY);
    doc.rect(margin, y, 2, 8, "F");
    useFont(10);
    doc.setTextColor(...INK);
    doc.text(clip(`${day.label}${continued ? "  (tiếp)" : ""}`, contentWidth * 0.48), margin + 5, y + 5.2);
    useFont(8);
    const chi = `Chi ${formatVnd(day.expense)}`;
    const thu = `Thu ${formatVnd(day.income)}`;
    doc.setTextColor(...RED);
    doc.text(chi, margin + contentWidth - 2, y + 5.2, { align: "right" });
    doc.setTextColor(...GREEN);
    doc.text(thu, margin + contentWidth - 4 - doc.getTextWidth(chi), y + 5.2, { align: "right" });
    y += 10;
  };

  const paintCell = (x: number, entry: ReportEntry | undefined, empty: string, tone: "thu" | "chi") => {
    if (!entry && !empty) return;
    const bg = tone === "thu" ? THU_BG : CHI_BG;
    const color = tone === "thu" ? GREEN : RED;
    doc.setFillColor(bg[0], bg[1], bg[2]);
    doc.roundedRect(x, y, half, 12, 1.2, 1.2, "F");
    if (!entry) {
      useFont(8);
      doc.setTextColor(...MUTED);
      doc.text(empty, x + 3, y + 7);
      return;
    }
    useFont(9);
    doc.setTextColor(...INK);
    doc.text(clip(entry.title, half - 30), x + 3, y + 5);
    doc.setTextColor(color[0], color[1], color[2]);
    doc.text(formatVnd(entry.amount), x + half - 2, y + 5, { align: "right" });
    useFont(7.5);
    doc.setTextColor(...MUTED);
    doc.text(clip(entry.meta, half - 6), x + 3, y + 9.4);
  };

  const paintMonthBanner = (slice: MonthSlice) => {
    ensure(16);
    doc.setFillColor(...NAVY);
    doc.roundedRect(margin, y, contentWidth, 14, 1.4, 1.4, "F");
    useFont(11);
    doc.setTextColor(255, 255, 255);
    doc.text(slice.monthText, margin + 3, y + 5.6);
    useFont(8);
    doc.text(`Thu ${formatVnd(slice.income)}    Chi ${formatVnd(slice.expense)}    Còn ${formatVnd(slice.left)}`, margin + 3, y + 11);
    y += 17;
  };

  for (const slice of report.months) {
    if (report.span > 1) paintMonthBanner(slice);
    if (slice.days.length === 0) {
      ensure(8);
      useFont(9);
      doc.setTextColor(...MUTED);
      doc.text(dated ? "Không có giao dịch trong khoảng này." : "Không có giao dịch trong tháng này.", margin, y + 4);
      y += 8;
      continue;
    }
    for (const day of slice.days) {
    const pairs = Math.max(day.incomeRows.length, day.expenseRows.length);
    if (y + 8 + (pairs > 0 ? 12 : 0) + (day.transfers.length > 0 ? 8 : 0) > bottom) nextPage();
    paintDayHeader(day, false);
    for (let index = 0; index < pairs; index += 1) {
      if (y + 13 > bottom) {
        nextPage();
        paintDayHeader(day, true);
      }
      paintCell(margin, day.incomeRows[index], index === 0 && day.incomeRows.length === 0 ? "Không có khoản thu" : "", "thu");
      paintCell(margin + half + 4, day.expenseRows[index], index === 0 && day.expenseRows.length === 0 ? "Không có khoản chi" : "", "chi");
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
      doc.text("Chuyển", margin + 3, y + 4.6);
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
  if (kind === "bank") return "Ngân hàng";
  if (kind === "ew") return "Ví điện tử";
  if (kind === "cash") return "Tiền mặt";
  return "";
}

function comparisonText(report: MonthReport): string {
  const current = report.trend.at(-1);
  const previous = report.trend.at(-2);
  if (!current || !previous) return "";
  return `So với ${monthLabel(previous.month)}: thu ${changeWord(current.income - previous.income)}, chi ${changeWord(current.expense - previous.expense)}.`;
}

function changeWord(delta: number): string {
  if (delta === 0) return "không đổi";
  if (delta > 0) return `tăng ${formatVnd(delta)}`;
  return `giảm ${formatVnd(-delta)}`;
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

function daysFrom(data: AppData, transactions: Transaction[]): ReportDay[] {
  const days = new Map<string, Transaction[]>();
  for (const tx of transactions) {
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

function daysIn(data: AppData, transactions: Transaction[], month: string, _scope: ReportScope): ReportDay[] {
  const days = new Map<string, Transaction[]>();
  for (const tx of transactions) {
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

function monthCategories(data: AppData, month: string, scope: ReportScope): MonthReport["categories"] {
  return categorySpend(data, month, scope)
    .filter((row) => row.total > 0)
    .map((row) => ({ name: row.name, total: row.total, caption: row.tag ? `${row.caption} · ${row.tag}` : row.caption }));
}

function mergedCategories(data: AppData, months: string[], scope: ReportScope): MonthReport["categories"] {
  const totals = new Map<string, number>();
  for (const month of months) {
    for (const row of categorySpend(data, month, scope)) {
      if (row.total <= 0) continue;
      totals.set(row.name, (totals.get(row.name) ?? 0) + row.total);
    }
  }
  return [...totals.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "vi"))
    .map(([name, total]) => ({ name, total, caption: "Gộp các tháng đã chọn" }));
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
  return WEEKDAYS[new Date(year, month - 1, day).getDay()] ?? "";
}

/** Báo cáo dòng tiền dự tính: tháng nào chi nhiều và tháng nào chi vượt thu. */
export async function buildPlanPdf(input: { table: PlanTable; scope: ReportScope; from: string; years: 1 | 2 | 3; fontBase64: string }): Promise<Blob> {
  const flow = cashOutlook(input.table, input.scope, input.from, input.years * 12);
  const years = planYearTotals(input.table, input.scope, input.from);
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  doc.addFileToVFS("Roboto-Regular.ttf", input.fontBase64);
  doc.addFont("Roboto-Regular.ttf", "Roboto", "normal");
  doc.setFont("Roboto", "normal");
  const margin = 14;
  const width = 182;
  let y = 16;
  let page = 1;
  const scopeText = REPORT_SCOPE_LABEL[input.scope];
  const until = flow.at(-1)?.month ?? input.from;

  const footer = () => {
    doc.setFontSize(8);
    doc.setTextColor(...MUTED);
    doc.text("Thu Chi Gia Đình  ·  Dự tính, chưa ghi vào sổ", margin, 290);
    doc.text(`Trang ${page}`, 196, 290, { align: "right" });
  };
  const next = () => {
    footer();
    doc.addPage();
    page += 1;
    y = 16;
    doc.setFont("Roboto", "normal");
  };
  const ensure = (height: number) => {
    if (y + height > 280) next();
  };

  doc.setFontSize(16);
  doc.setTextColor(...INK);
  doc.text("Dòng tiền dự tính", margin, y);
  y += 7;
  doc.setFontSize(11);
  doc.text(`${input.table.name}  ·  ${scopeText}`, margin, y);
  y += 6;
  doc.setFontSize(9);
  doc.setTextColor(...MUTED);
  const note = doc.splitTextToSize(`Từ ${monthLabel(input.from)} đến ${monthLabel(until)}. Mỗi tháng là từ ngày 25 tháng trước đến ngày 24. Thu là số dự kiến, lặp lại mỗi tháng. Chi là các khoản tới hạn. Chưa ghi vào sổ và chưa trừ số dư.`, width) as string[];
  doc.text(note, margin, y);
  y += note.length * 4 + 3;

  doc.setFontSize(10);
  doc.setTextColor(...INK);
  for (const year of years) {
    ensure(6);
    doc.text(`${year.year} năm: chi ${formatVnd(year.expense)}  ·  thu ${formatVnd(year.income)}  ·  còn ${formatVnd(year.left)}`, margin, y);
    y += 5;
  }
  y += 2;
  const heavy = flow.filter((row) => row.heavy).map((row) => monthLabel(row.month));
  const over = flow.filter((row) => row.over).map((row) => monthLabel(row.month));
  doc.setFontSize(9);
  const heavyText = doc.splitTextToSize(heavy.length ? `Tháng chi nhiều: ${heavy.join(", ")}.` : "Không có tháng nào chi hơn các tháng khác.", width) as string[];
  const overText = doc.splitTextToSize(over.length ? `Tháng chi vượt thu: ${over.join(", ")}.` : "Không có tháng nào chi vượt thu. Nhập thu dự kiến nếu chưa nhập.", width) as string[];
  ensure(heavyText.length * 4 + overText.length * 4 + 8);
  doc.setTextColor(...RED);
  doc.text(heavyText, margin, y);
  y += heavyText.length * 4 + 1;
  doc.text(overText, margin, y);
  y += overText.length * 4 + 4;

  const columns = [28, 36, 36, 38, 44];
  const head = ["Tháng", "Thu", "Chi", "Còn lại", "Khoản"];
  const paintHead = () => {
    ensure(8);
    doc.setFillColor(...NAVY);
    doc.rect(margin, y, width, 7, "F");
    doc.setFontSize(8);
    doc.setTextColor(255, 255, 255);
    let x = margin + 1.5;
    head.forEach((label, index) => {
      doc.text(label, x, y + 4.6);
      x += columns[index] ?? 0;
    });
    y += 7;
  };
  paintHead();
  flow.forEach((row, index) => {
    const names = row.names.join(", ") || "—";
    doc.setFontSize(8);
    const nameLines = doc.splitTextToSize(names, (columns[4] ?? 40) - 2) as string[];
    const height = Math.max(6, nameLines.length * 3.6 + 2);
    if (y + height > 280) {
      next();
      paintHead();
    }
    if (row.over) doc.setFillColor(...CHI_BG);
    else if (index % 2 === 0) doc.setFillColor(248, 250, 252);
    else doc.setFillColor(255, 255, 255);
    doc.rect(margin, y, width, height, "F");
    const ink = row.over ? RED : INK;
    doc.setTextColor(ink[0], ink[1], ink[2]);
    let x = margin + 1.5;
    const cells = [monthLabel(row.month).replace("Tháng ", "T"), formatVnd(row.income), formatVnd(row.expense), formatVnd(row.left)];
    cells.forEach((cell, cellIndex) => {
      doc.text(cell, x, y + 4.2);
      x += columns[cellIndex] ?? 0;
    });
    doc.text(nameLines, x, y + 4.2);
    y += height;
  });
  footer();
  return doc.output("blob");
}

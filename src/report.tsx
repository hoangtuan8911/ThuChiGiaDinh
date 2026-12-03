import { useState } from "react";
import { daySeries, isScheduledExpense, monthSeries, monthSpan, repeatLabel, spanReport, upcomingRepurchases, type MonthPoint } from "./calc";
import { reportScopeName, scopeName, tr, useLang } from "./i18n";
import { dateInLedgerMonth, formatDay, formatFullDay, formatVnd, monthBounds, monthLabel, monthRangeLabel, shiftMonth } from "./money";
import type { LedgerScope, ReportScope, Transaction } from "./types";

export type ReportExport =
  | { kind: "month"; scope: ReportScope; month: string }
  | { kind: "months"; scope: ReportScope; endMonth: string; span: number }
  | { kind: "dates"; scope: ReportScope; from: string; to: string };

type Mode = "month" | "range" | "dates";
type Preset = "3" | "6" | "12" | "year";

const PRESETS: Preset[] = ["3", "6", "12", "year"];

function presetLabel(id: Preset): string {
  if (id === "3") return tr("3 tháng", "3 months");
  if (id === "6") return tr("6 tháng", "6 months");
  if (id === "12") return tr("12 tháng", "12 months");
  return tr("Cả năm", "This year");
}

const PIE_COLORS = ["#1f6feb", "#0f766e", "#d97706", "#7c3aed", "#dc2626", "#64748b"];

export function ReportSheet({ transactions, endMonth, today, initialScope, onClose, onExport }: { transactions: Transaction[]; endMonth: string; today: string; initialScope: LedgerScope; onClose: () => void; onExport: (request: ReportExport) => void }) {
  const lang = useLang();
  const [mode, setMode] = useState<Mode>("month");
  const [scope, setScope] = useState<ReportScope>(initialScope);
  const [dayMonth, setDayMonth] = useState(endMonth);
  const initial = rangeFor("6", endMonth);
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const opening = openingDates(endMonth);
  const [dateFrom, setDateFrom] = useState(opening.from);
  const [dateTo, setDateTo] = useState(opening.to);
  const scoped = scope === "all" ? transactions : transactions.filter((tx) => tx.scope === scope);
  const dateReport = spanReport(scoped, dateFrom, dateTo, scope, today);
  const monthCount = monthSpan(from, to).months.length;

  function exportCurrent() {
    if (mode === "month") {
      onExport({ kind: "month", scope, month: dayMonth });
      return;
    }
    if (mode === "range") {
      if (monthCount === 0) return;
      onExport({ kind: "months", scope, endMonth: from > to ? from : to, span: Math.min(12, monthCount) });
      return;
    }
    if (!dateReport) return;
    onExport({ kind: "dates", scope, from: dateReport.from, to: dateReport.to });
  }

  return (
    <>
      <h3>📊 {lang === "en" ? "Report" : "Báo cáo"}</h3>
      <div className="seg three">
        <button type="button" className={scope === "family" ? "on p" : ""} onClick={() => setScope("family")}>{reportScopeName("family")}</button>
        <button type="button" className={scope === "personal" ? "on p" : ""} onClick={() => setScope("personal")}>{reportScopeName("personal")}</button>
        <button type="button" className={scope === "all" ? "on p" : ""} onClick={() => setScope("all")}>{reportScopeName("all")}</button>
      </div>
      <div className="seg three">
        <button type="button" className={mode === "month" ? "on p" : ""} onClick={() => setMode("month")}>{tr("Theo tháng", "By month")}</button>
        <button type="button" className={mode === "range" ? "on p" : ""} onClick={() => setMode("range")}>{tr("Theo khoảng", "By range")}</button>
        <button type="button" className={mode === "dates" ? "on p" : ""} onClick={() => setMode("dates")}>{tr("Theo ngày", "By date")}</button>
      </div>
      <small className="hint">
        {scope === "all" ? tr("Đang xem tổng cả hai sổ.", "Showing both ledgers combined.") : tr(`Đang xem sổ ${reportScopeName(scope).toLowerCase()}.`, `Showing the ${reportScopeName(scope).toLowerCase()} ledger.`)}
        {mode === "dates"
          ? tr(" Cộng đúng từ ngày đã chọn đến ngày đã chọn.", " Adds up exactly the dates you picked.")
          : tr(` Tháng ${monthRangeLabel(mode === "month" ? dayMonth : endMonth)}. Lương về ngày 23 hoặc 24 vẫn tính vào tháng này.`, ` Month ${monthRangeLabel(mode === "month" ? dayMonth : endMonth)}. Pay on the 23rd or 24th still counts in this month.`)}
        {tr(" Chuyển khoản không tính là thu hay chi. Cột xanh là thu, cột đỏ là chi.", " Transfers are not income or expense. Green bars are income, red bars are expense.")}
      </small>
      <BuyAgain transactions={scoped} today={today} showScope={scope === "all"} />
      {mode === "month" ? (
        <MonthDays transactions={scoped} month={dayMonth} today={today} scope={scope} onMonth={setDayMonth} />
      ) : mode === "range" ? (
        <MonthRange transactions={scoped} endMonth={endMonth} from={from} to={to} scope={scope} today={today} onFrom={setFrom} onTo={setTo} />
      ) : (
        <DateSpan report={dateReport} today={today} from={dateFrom} to={dateTo} onFrom={setDateFrom} onTo={setDateTo} />
      )}
      <div className="btns">
        <button type="button" className="b2" onClick={exportCurrent} disabled={mode === "dates" && !dateReport}>{tr("Xuất PDF", "Export PDF")}</button>
        <button type="button" className="b1" onClick={onClose}>{tr("Đóng", "Close")}</button>
      </div>
    </>
  );
}

function openingDates(month: string): { from: string; to: string } {
  const bounds = monthBounds(month);
  return bounds ? { from: bounds.start, to: bounds.end } : { from: `${month}-01`, to: `${month}-01` };
}

function MonthDays({ transactions, month, today, scope, onMonth }: { transactions: Transaction[]; month: string; today: string; scope: ReportScope; onMonth: (month: string) => void }) {
  const lang = useLang();
  const points = daySeries(transactions, month, scope, today);
  const active = points.filter((point) => point.income > 0 || point.expense > 0);
  const income = points.reduce((sum, point) => sum + point.income, 0);
  const expense = points.reduce((sum, point) => sum + point.expense, 0);
  const topIncome = peakPoint(points, "income");
  const topExpense = peakPoint(points, "expense");
  return (
    <>
      <div className="mn sheet">
        <button type="button" aria-label={tr("Tháng trước", "Previous month")} onClick={() => onMonth(shiftMonth(month, -1))}>◀</button>
        <b>{monthLabel(month)}</b>
        <button type="button" aria-label={tr("Tháng sau", "Next month")} onClick={() => onMonth(shiftMonth(month, 1))}>▶</button>
      </div>
      {points.length === 0 ? (
        <div className="empty">{tr("Chọn một tháng.", "Pick a month.")}</div>
      ) : (
        <>
          <ColumnChart
            width={40}
            items={points.map((point) => ({
              key: point.date,
              label: formatDay(point.date),
              income: point.income,
              expense: point.expense,
              current: point.date === today,
              narrow: true,
            }))}
          />
          <PieChart slices={monthExpenseSlices(transactions, month, today)} />
          <Totals income={income} expense={expense} averageLabel={lang === "en" ? "Average expense / day" : "Chi trung bình / ngày"} periods={points.length} />
          {(topExpense || topIncome) && (
            <div className="compare">
              {topExpense && <p>{tr("Chi nhiều nhất", "Highest expense")}: {formatFullDay(topExpense.date)} · {formatVnd(topExpense.expense)}</p>}
              {topIncome && <p>{tr("Thu nhiều nhất", "Highest income")}: {formatFullDay(topIncome.date)} · {formatVnd(topIncome.income)}</p>}
            </div>
          )}
          <div className="list gap">
            {active.length === 0 && <div className="empty">{tr("Chưa có thu chi trong tháng này.", "No income or expense this month.")}</div>}
            {active.map((point) => (
              <AmountRow key={point.date} title={formatFullDay(point.date)} left={point.left} income={point.income} expense={point.expense} />
            ))}
          </div>
        </>
      )}
    </>
  );
}

function MonthRange({ transactions, endMonth, from, to, scope, today, onFrom, onTo }: { transactions: Transaction[]; endMonth: string; from: string; to: string; scope: ReportScope; today: string; onFrom: (value: string) => void; onTo: (value: string) => void }) {
  const { points, truncated } = monthSeries(transactions, from, to, scope, today);
  const income = points.reduce((sum, point) => sum + point.income, 0);
  const expense = points.reduce((sum, point) => sum + point.expense, 0);
  const multiYear = new Set(points.map((point) => point.month.slice(0, 4))).size > 1;
  const topIncome = peakPoint(points, "income");
  const topExpense = peakPoint(points, "expense");
  const last = points.at(-1);
  const previous = points.at(-2);
  const compareText = last && previous && points.some((point) => point.income > 0 || point.expense > 0) ? compareExpense(last, previous) : "";
  return (
    <>
      <div className="presets">
        {PRESETS.map((preset) => {
          const range = rangeFor(preset, to || endMonth);
          const on = range.from === from && range.to === to;
          return (
            <button key={preset} type="button" className={on ? "on" : ""} onClick={() => { onFrom(range.from); onTo(range.to); }}>
              {presetLabel(preset)}
            </button>
          );
        })}
      </div>
      <div className="g2">
        <div>
          <label htmlFor="report-from">{tr("Từ tháng", "From month")}</label>
          <input id="report-from" type="month" value={from} onChange={(event) => onFrom(event.target.value)} />
        </div>
        <div>
          <label htmlFor="report-to">{tr("Đến tháng", "To month")}</label>
          <input id="report-to" type="month" value={to} onChange={(event) => onTo(event.target.value)} />
        </div>
      </div>
      {truncated && <small className="hint">{tr("Khoảng này dài hơn 4 năm. Biểu đồ vẽ 48 tháng gần nhất.", "This range is longer than 4 years. The chart shows the latest 48 months.")}</small>}
      {points.length === 0 ? (
        <div className="empty">{tr("Chọn đủ tháng bắt đầu và tháng kết thúc.", "Pick a start month and an end month.")}</div>
      ) : (
        <>
          <ColumnChart
            width={48}
            items={points.map((point) => ({
              key: point.month,
              label: axisLabel(point.month, multiYear),
              income: point.income,
              expense: point.expense,
              current: point.month === endMonth,
              narrow: false,
            }))}
          />
          <Totals income={income} expense={expense} averageLabel={tr("Chi trung bình / tháng", "Average expense / month")} periods={points.length} />
          {(topExpense || topIncome || compareText) && (
            <div className="compare">
              {topExpense && <p>{tr("Chi nhiều nhất", "Highest expense")}: {monthLabel(topExpense.month)} · {formatVnd(topExpense.expense)}</p>}
              {topIncome && <p>{tr("Thu nhiều nhất", "Highest income")}: {monthLabel(topIncome.month)} · {formatVnd(topIncome.income)}</p>}
              {compareText && <p>{compareText}</p>}
            </div>
          )}
          <div className="list gap">
            {points.map((point) => (
              <AmountRow key={point.month} title={monthLabel(point.month)} left={point.left} income={point.income} expense={point.expense} />
            ))}
          </div>
        </>
      )}
    </>
  );
}

function DateSpan({ report, today, from, to, onFrom, onTo }: { report: ReturnType<typeof spanReport>; today: string; from: string; to: string; onFrom: (value: string) => void; onTo: (value: string) => void }) {
  const lang = useLang();
  return (
    <>
      <div className="g2">
        <div>
          <label htmlFor="report-date-from">{tr("Từ ngày", "From date")}</label>
          <input id="report-date-from" type="date" value={from} onChange={(event) => onFrom(event.target.value)} />
        </div>
        <div>
          <label htmlFor="report-date-to">{tr("Đến ngày", "To date")}</label>
          <input id="report-date-to" type="date" value={to} onChange={(event) => onTo(event.target.value)} />
        </div>
      </div>
      {!report ? (
        <div className="empty">{tr("Chọn đủ ngày bắt đầu và ngày kết thúc.", "Pick a start date and an end date.")}</div>
      ) : (
        <>
          <small className="hint">{formatFullDay(report.from)} – {formatFullDay(report.to)} · {report.dayCount} {tr("ngày", "days")}</small>
          <ColumnChart
            width={report.byDay ? 40 : 48}
            items={report.chart.map((point) => ({
              key: point.key,
              label: point.label,
              income: point.income,
              expense: point.expense,
              current: point.key === today || point.key === today.slice(0, 7),
              narrow: report.byDay,
            }))}
          />
          <Totals income={report.income} expense={report.expense} averageLabel={tr("Chi trung bình / ngày", "Average expense / day")} periods={report.dayCount} />
          <PieChart slices={report.categories.map((row) => ({ name: row.name, total: row.total }))} />
          <h4>{lang === "en" ? "Spending by category" : "Chi theo danh mục"}</h4>
          {report.categories.length === 0 ? (
            <div className="empty">{tr("Chưa có khoản chi trong khoảng này.", "No expenses in this range.")}</div>
          ) : (
            <div className="list">
              {report.categories.map((row) => (
                <div key={row.name} className="cat">
                  <div className="h">
                    <b>{row.name}</b>
                    <span className="amt x">−{formatVnd(row.total)}</span>
                  </div>
                  <small>{row.percent.toFixed(0)}% {tr("tổng chi", "of spending")}</small>
                  {row.subs.map((child) => (
                    <div key={child.name} className="sc"><span>↳ {child.name}</span><span>{formatVnd(child.total)}</span></div>
                  ))}
                </div>
              ))}
            </div>
          )}
          <div className="list gap">
            {report.days.length === 0 && <div className="empty">{tr("Chưa có thu chi trong khoảng này.", "No income or expense in this range.")}</div>}
            {report.days.map((point) => (
              <AmountRow key={point.date} title={formatFullDay(point.date)} left={point.left} income={point.income} expense={point.expense} />
            ))}
          </div>
        </>
      )}
    </>
  );
}

function BuyAgain({ transactions, today, showScope }: { transactions: Transaction[]; today: string; showScope: boolean }) {
  const items = upcomingRepurchases(transactions, today);
  const total = items.reduce((sum, item) => sum + item.withinYear, 0);
  return (
    <div className="buy-again">
      <h4>{tr("Cần mua lại", "Buy again")}</h4>
      <small className="hint">{tr("Khoản chi đã bật Sẽ mua lại. Ước tính 12 tháng tới, chưa ghi vào sổ và chưa trừ số dư.", "Expenses marked Buy again. A 12-month estimate, not posted and not taken from the balance.")}</small>
      {items.length === 0 ? (
        <div className="empty">{tr("Chưa có. Sửa một khoản chi rồi bật Sẽ mua lại.", "None yet. Edit an expense and turn on Buy again.")}</div>
      ) : (
        <>
          <div className="list gap">
            {items.map((item) => (
              <div key={item.id} className="row">
                <div className="l">
                  <b>{item.title}</b>
                  <small>
                    {repeatLabel(item.repeat)}
                    {tr(" · Lần tới ", " · Next ")}
                    {formatFullDay(item.nextDate)}
                    {showScope ? ` · ${scopeName(item.scope)}` : ""}
                    {item.withinYear === 0 ? tr(" · Sau 12 tháng tới", " · After the next 12 months") : item.withinYear > item.amount ? ` · 12 ${tr("tháng", "months")} ${formatVnd(item.withinYear)}` : ""}
                  </small>
                </div>
                <span className="amt x">−{formatVnd(item.amount)}</span>
              </div>
            ))}
          </div>
          <p className="buy-total">{tr("Ước tính 12 tháng tới", "Estimate for the next 12 months")}: {formatVnd(total)}</p>
        </>
      )}
    </div>
  );
}

function ColumnChart({ items, width }: { items: { key: string; label: string; income: number; expense: number; current: boolean; narrow: boolean }[]; width: number }) {
  const lang = useLang();
  const peak = Math.max(1, ...items.map((item) => Math.max(item.income, item.expense)));
  const plotW = items.length * width;
  const line = items.map((item, index) => {
    const x = index * width + width / 2;
    const y = 150 - (item.expense / peak) * 150;
    return `${x},${y}`;
  }).join(" ");
  return (
    <>
      <div className="legend">
        <span><i className="thu" /> {lang === "en" ? "Income" : "Thu"}</span>
        <span><i className="chi" /> {lang === "en" ? "Expense" : "Chi"}</span>
        <span><i className="line trend" /> {lang === "en" ? "Expense trend" : "Đường chi"}</span>
      </div>
      <div className="chart-scroll">
        <div className="chart-plot" style={{ minWidth: plotW }}>
          <svg className="chart-line" width={plotW} height="150" viewBox={`0 0 ${plotW} 150`} aria-hidden="true">
            <polyline points={line} />
            {items.map((item, index) => (
              <circle key={item.key} cx={index * width + width / 2} cy={150 - (item.expense / peak) * 150} r="2.5" />
            ))}
          </svg>
          {items.map((item) => (
            <div key={item.key} className={item.current ? "chart-col now" : "chart-col"} style={{ flexBasis: width, minWidth: width }}>
              <div className="chart-bars" aria-hidden="true">
                <i className="thu" style={{ height: barHeight(item.income, peak), width: item.narrow ? 8 : 12 }} />
                <i className="chi" style={{ height: barHeight(item.expense, peak), width: item.narrow ? 8 : 12 }} />
              </div>
              <small>{item.label}</small>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

function monthExpenseSlices(transactions: Transaction[], month: string, today: string): { name: string; total: number }[] {
  const totals = new Map<string, number>();
  for (const tx of transactions) {
    if (tx.type !== "x" || isScheduledExpense(tx, today) || !dateInLedgerMonth(tx.date, month, "x")) continue;
    totals.set(tx.category, (totals.get(tx.category) ?? 0) + tx.amount);
  }
  return [...totals.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "vi")).map(([name, total]) => ({ name, total }));
}

function PieChart({ slices }: { slices: { name: string; total: number }[] }) {
  const lang = useLang();
  const head = slices.slice(0, 5);
  const rest = slices.slice(5).reduce((sum, row) => sum + row.total, 0);
  const parts = rest > 0 ? [...head, { name: lang === "en" ? "Other" : "Khác", total: rest }] : head;
  const sum = parts.reduce((total, part) => total + part.total, 0);
  if (sum <= 0) return null;
  const radius = 16;
  const circ = 2 * Math.PI * radius;
  let cursor = 0;
  return (
    <div className="pie">
      <svg viewBox="0 0 42 42" width="128" height="128" role="img" aria-label={lang === "en" ? "Expense mix" : "Cơ cấu chi"}>
        {parts.map((part, index) => {
          const dash = (part.total / sum) * circ;
          const ring = (
            <circle
              key={part.name}
              cx="21"
              cy="21"
              r={radius}
              fill="none"
              stroke={PIE_COLORS[index % PIE_COLORS.length]}
              strokeWidth="8"
              strokeDasharray={`${dash} ${circ - dash}`}
              strokeDashoffset={-cursor}
              transform="rotate(-90 21 21)"
            />
          );
          cursor += dash;
          return ring;
        })}
      </svg>
      <div className="pie-legend">
        <b>{lang === "en" ? "Expense mix" : "Cơ cấu chi"}</b>
        {parts.map((part, index) => (
          <span key={part.name}>
            <i style={{ background: PIE_COLORS[index % PIE_COLORS.length] }} />
            <span>{part.name}</span>
            <b>{formatVnd(part.total)}</b>
          </span>
        ))}
      </div>
    </div>
  );
}

function Totals({ income, expense, averageLabel, periods }: { income: number; expense: number; averageLabel: string; periods: number }) {
  const left = income - expense;
  const count = periods || 1;
  return (
    <div className="grid gap">
      <div className="c thu"><small>{tr("Tổng thu", "Income")}</small><div className="v">{formatVnd(income)}</div></div>
      <div className="c chi"><small>{tr("Tổng chi", "Expense")}</small><div className="v">{formatVnd(expense)}</div></div>
      <div className={`c ${left < 0 ? "bad" : "ok"}`}><small>{tr("Còn lại", "Left")}</small><div className="v">{left < 0 ? "⚠ " : ""}{formatVnd(left)}</div></div>
      <div className="c"><small>{averageLabel}</small><div className="v">{formatVnd(expense / count)}</div></div>
    </div>
  );
}

function AmountRow({ title, left, income, expense }: { title: string; left: number; income: number; expense: number }) {
  return (
    <div className="row">
      <div className="l">
        <b>{title}</b>
        <small>{tr("Còn", "Left")} {left < 0 ? "⚠ " : ""}{formatVnd(left)}</small>
      </div>
      <span className="report-amts">
        <span className="amt t">+{formatVnd(income)}</span>
        <span className="amt x">−{formatVnd(expense)}</span>
      </span>
    </div>
  );
}

function rangeFor(preset: Preset, end: string): { from: string; to: string } {
  if (!/^\d{4}-\d{2}$/.test(end)) return { from: end, to: end };
  if (preset === "year") return { from: `${end.slice(0, 4)}-01`, to: end };
  const back = preset === "3" ? 2 : preset === "6" ? 5 : 11;
  return { from: shiftMonth(end, -back), to: end };
}

function axisLabel(month: string, multiYear: boolean): string {
  const [year, mon] = month.split("-");
  const label = `T${Number(mon)}`;
  return multiYear ? `${label}/${year.slice(2)}` : label;
}

function barHeight(value: number, peak: number): string {
  if (value <= 0) return "0";
  return `max(4px, ${(value / peak) * 100}%)`;
}

function peakPoint<T extends { income: number; expense: number }>(points: T[], key: "income" | "expense"): T | null {
  let best: T | null = null;
  for (const point of points) {
    if (point[key] <= 0) continue;
    if (!best || point[key] > best[key]) best = point;
  }
  return best;
}

function compareExpense(last: MonthPoint, previous: MonthPoint): string {
  const delta = last.expense - previous.expense;
  const current = monthLabel(last.month);
  const prior = monthLabel(previous.month);
  if (delta === 0) return tr(`${current} chi bằng ${prior}.`, `${current} spent the same as ${prior}.`);
  const direction = delta > 0 ? tr("nhiều hơn", "more than") : tr("ít hơn", "less than");
  return tr(`${current} chi ${direction} ${prior} ${formatVnd(Math.abs(delta))}.`, `${current} spent ${formatVnd(Math.abs(delta))} ${direction} ${prior}.`);
}

import { parseRepeat, PLAN_EVERY_MAX, SAVINGS_TERMS } from "./calc";
import { emptyPlanTable, freshData } from "./defaults";
import { isIsoDate, isMonthKey, viewingMonth } from "./money";
import type { Account, AccountKind, AppData, Books, Category, FamilySalary, LedgerScope, PlanItem, PlanTable, SavingsDeposit, Transaction, TxType } from "./types";

const KINDS = new Set<AccountKind>(["bank", "ew", "cash", "cr", "sv"]);
const TYPES = new Set<TxType>(["t", "x", "p"]);

/** Đọc sổ mới hoặc bản HTML cũ (`tx`, `accs`, `cats`, `bud`). Trả null nếu không phải sổ. */
export function normalize(input: unknown): AppData | null {
  if (!input || typeof input !== "object") return null;
  const record = input as Record<string, unknown>;
  if (Array.isArray(record.accounts) && record.categories && typeof record.categories === "object") {
    return fromCurrent(record);
  }
  if (Array.isArray(record.tx) || Array.isArray(record.accs) || record.cats) return fromLegacy(record);
  return null;
}

function fromCurrent(record: Record<string, unknown>): AppData {
  const data = freshData();
  const categories = record.categories;
  if (isScopedBooks(categories)) {
    data.categories.family = readBooks(categories.family, data.categories.family);
    data.categories.personal = readBooks(categories.personal, data.categories.personal);
  } else if (isRecord(categories)) {
    if (Array.isArray(categories.income)) data.categories.family.income = asCategories(categories.income);
    if (Array.isArray(categories.expense)) data.categories.family.expense = asCategories(categories.expense);
  }
  data.budgets = readBudgets(record.budgets);
  if (Array.isArray(record.accounts)) data.accounts = asAccounts(record.accounts);
  data.transactions = asTransactions(record.transactions);
  const plans = readPlanTables(record);
  data.planTables = plans.tables;
  data.activePlanId = plans.active;
  data.deposits = asDeposits(record.deposits);
  if (typeof record.lastBackup === "string") data.lastBackup = record.lastBackup;
  data.familySalary = readFamilySalary(record.familySalary);
  return data;
}

function fromLegacy(record: Record<string, unknown>): AppData {
  const data = freshData();
  const cats = (record.cats ?? {}) as { thu?: unknown; chi?: unknown };
  const income = asCategories(cats.thu);
  const expense = asCategories(cats.chi);
  if (income.length) data.categories.family.income = income;
  if (expense.length) data.categories.family.expense = expense;
  data.budgets = readBudgets(record.bud);
  if (Array.isArray(record.accs)) data.accounts = asAccounts(record.accs);
  else data.accounts = accountsFromLegacyBalance(record.acc);
  data.transactions = asTransactions(record.tx).map((tx) => repairLegacyTx(tx, record.tx));
  if (!data.accounts.length) data.accounts = freshData().accounts;
  return data;
}

function repairLegacyTx(tx: Transaction, rawList: unknown): Transaction {
  if (tx.accountId) return tx;
  const raw = Array.isArray(rawList) ? rawList.find((item) => isRecord(item) && item.id === tx.id) : undefined;
  const src = isRecord(raw) ? raw.src : undefined;
  const accountId = src === "c" ? "a2" : "a1";
  return { ...tx, accountId, toAccountId: tx.type === "p" ? tx.toAccountId || "a2" : tx.toAccountId };
}

function accountsFromLegacyBalance(value: unknown): Account[] {
  const acc = isRecord(value) ? value : {};
  const open = numberOr(acc.open, 0);
  const debt = numberOr(acc.debt, 0);
  const limit = numberOr(acc.limit, 0);
  return [
    { id: "a1", name: "Tài khoản chính", kind: "bank", opening: open },
    { id: "a2", name: "Thẻ tín dụng", kind: "cr", opening: debt, limit },
  ];
}

function asCategories(value: unknown): Category[] {
  if (!Array.isArray(value)) return [];
  return value.map(asCategory).filter((category): category is Category => category !== null);
}

function asCategory(value: unknown): Category | null {
  if (typeof value === "string" && value.trim()) return { name: value.trim(), subs: [] };
  if (!isRecord(value)) return null;
  const name = typeof value.name === "string" ? value.name : typeof value.n === "string" ? value.n : "";
  if (!name.trim()) return null;
  const rawSubs = Array.isArray(value.subs) ? value.subs : Array.isArray(value.s) ? value.s : [];
  const subs = rawSubs.filter((sub): sub is string => typeof sub === "string" && sub.trim() !== "");
  const color = typeof value.color === "string" ? value.color : typeof value.c === "string" ? value.c : undefined;
  return { name: name.trim(), subs, color };
}

function isScopedBooks(value: unknown): value is { family: unknown; personal: unknown } {
  return isRecord(value) && isRecord(value.family) && isRecord(value.personal) && (Array.isArray(value.family.income) || Array.isArray(value.family.expense));
}

function readBooks(value: unknown, fallback: Books): Books {
  if (!isRecord(value)) return fallback;
  return {
    income: Array.isArray(value.income) ? asCategories(value.income) : fallback.income,
    expense: Array.isArray(value.expense) ? asCategories(value.expense) : fallback.expense,
  };
}

function readBudgets(value: unknown): Record<LedgerScope, Record<string, number>> {
  if (isRecord(value) && (isRecord(value.family) || isRecord(value.personal)) && typeof value.family !== "number" && typeof value.personal !== "number") {
    return {
      family: asBudgets(value.family),
      personal: asBudgets(value.personal),
    };
  }
  return { family: asBudgets(value), personal: {} };
}

function asBudgets(value: unknown): Record<string, number> {
  if (Array.isArray(value)) {
    const entries = value.filter((pair): pair is [unknown, unknown] => Array.isArray(pair) && pair.length >= 2);
    return Object.fromEntries(
      entries
        .map(([name, amount]) => [String(name), numberOr(amount, 0)] as const)
        .filter(([, amount]) => amount > 0),
    );
  }
  if (!isRecord(value)) return {};
  const budgets: Record<string, number> = {};
  for (const [name, amount] of Object.entries(value)) {
    const parsed = numberOr(amount, 0);
    if (parsed > 0) budgets[name] = parsed;
  }
  return budgets;
}

function asAccounts(value: unknown): Account[] {
  if (!Array.isArray(value)) return [];
  return value.map(asAccount).filter((account): account is Account => account !== null);
}

function asAccount(value: unknown): Account | null {
  if (!isRecord(value) || typeof value.id !== "string") return null;
  const name = typeof value.name === "string" ? value.name : typeof value.n === "string" ? value.n : "";
  const kind = (typeof value.kind === "string" ? value.kind : value.k) as AccountKind;
  if (!name || !KINDS.has(kind)) return null;
  const opening = numberOr(value.opening ?? value.o, 0);
  const limitValue = value.limit ?? value.l;
  const limit = limitValue === undefined ? undefined : numberOr(limitValue, 0);
  return { id: value.id, name, kind, opening, limit: kind === "cr" ? (limit ?? 0) : undefined };
}

function asTransactions(value: unknown): Transaction[] {
  if (!Array.isArray(value)) return [];
  return value.map(asTransaction).filter((tx): tx is Transaction => tx !== null);
}

function asTransaction(value: unknown): Transaction | null {
  if (!isRecord(value)) return null;
  const type = (value.type ?? value.t) as TxType;
  const date = typeof value.date === "string" ? value.date : typeof value.d === "string" ? value.d : "";
  const amount = numberOr(value.amount ?? value.a, NaN);
  const id = numberOr(value.id, NaN);
  if (!TYPES.has(type) || !date || !Number.isFinite(amount) || !Number.isFinite(id)) return null;
  const category = typeof value.category === "string" ? value.category : typeof value.c === "string" ? value.c : "";
  const sub = typeof value.sub === "string" ? value.sub : typeof value.sc === "string" ? value.sc : "";
  const accountId = typeof value.accountId === "string" ? value.accountId : typeof value.ac === "string" ? value.ac : "";
  const toAccountId = typeof value.toAccountId === "string" ? value.toAccountId : typeof value.to === "string" ? value.to : "";
  const note = typeof value.note === "string" ? value.note : typeof value.n === "string" ? value.n : "";
  const orderValue = value.order ?? value.ts;
  const order = orderValue === undefined ? undefined : numberOr(orderValue, NaN);
  const scope: LedgerScope = value.scope === "personal" ? "personal" : "family";
  const tx: Transaction = { id, type, date, amount, category, sub, accountId, toAccountId, note, scope };
  if (order !== undefined && Number.isFinite(order)) tx.order = order;
  if (type === "x") {
    const repeat = parseRepeat(value.repeat);
    if (repeat) tx.repeat = repeat;
  }
  return tx;
}

function readPlanTables(record: Record<string, unknown>): { tables: PlanTable[]; active: number } {
  const start = viewingMonth();
  const tables = Array.isArray(record.planTables)
    ? record.planTables.map((item, index) => asPlanTable(item, start, index)).filter((table): table is PlanTable => table !== null)
    : [];
  if (tables.length) {
    const active = tables.some((table) => table.id === record.activePlanId) ? Number(record.activePlanId) : tables[0].id;
    return { tables, active };
  }
  const old = asPlanItems(record.plans, start);
  if (old.length) return { tables: [{ id: 1, name: "Bảng 1", income: { family: 0, personal: 0 }, items: old }], active: 1 };
  return { tables: [emptyPlanTable()], active: 1 };
}

function asPlanTable(value: unknown, fallbackStart: string, index: number): PlanTable | null {
  if (!isRecord(value) || !Array.isArray(value.items)) return null;
  const id = numberOr(value.id, index + 1);
  if (!Number.isInteger(id)) return null;
  const name = typeof value.name === "string" && value.name.trim() ? value.name.trim().slice(0, 40) : `Bảng ${index + 1}`;
  const incomeRaw = isRecord(value.income) ? value.income : {};
  const items = asPlanItems(value.items, fallbackStart);
  const seen = new Set<number>();
  const unique = items.filter((item) => (seen.has(item.id) ? false : (seen.add(item.id), true)));
  return {
    id,
    name,
    income: {
      family: Math.max(0, numberOr(incomeRaw.family, 0)),
      personal: Math.max(0, numberOr(incomeRaw.personal, 0)),
    },
    items: unique,
  };
}

function asPlanItems(value: unknown, fallbackStart: string): PlanItem[] {
  if (!Array.isArray(value)) return [];
  const items: PlanItem[] = [];
  for (const item of value) {
    if (!isRecord(item)) continue;
    const id = numberOr(item.id, NaN);
    const name = typeof item.name === "string" ? item.name.trim() : "";
    const amount = numberOr(item.amount, NaN);
    const every = numberOr(item.every, NaN);
    if (!Number.isInteger(id) || !name || !Number.isFinite(amount) || amount <= 0) continue;
    if (!Number.isInteger(every) || every < 1 || every > PLAN_EVERY_MAX) continue;
    const start = typeof item.start === "string" && isMonthKey(item.start) ? item.start : fallbackStart;
    items.push({
      id,
      name: name.slice(0, 80),
      amount,
      every,
      start,
      scope: item.scope === "personal" ? "personal" : "family",
    });
  }
  return items;
}

function asDeposits(value: unknown): SavingsDeposit[] {
  if (!Array.isArray(value)) return [];
  const deposits: SavingsDeposit[] = [];
  const terms = new Set<number>(SAVINGS_TERMS);
  for (const item of value) {
    if (!isRecord(item)) continue;
    const id = numberOr(item.id, NaN);
    const principal = numberOr(item.principal, NaN);
    const months = numberOr(item.months, NaN);
    const rate = numberOr(item.rate, NaN);
    const start = typeof item.start === "string" ? item.start : "";
    const accountId = typeof item.accountId === "string" ? item.accountId : "";
    const transferId = numberOr(item.transferId, NaN);
    if (!Number.isInteger(id) || !Number.isInteger(transferId) || !accountId || !(principal > 0)) continue;
    if (!terms.has(months) || !(rate > 0) || rate > 30 || !isIsoDate(start)) continue;
    const deposit: SavingsDeposit = {
      id,
      accountId,
      transferId,
      principal,
      start,
      months,
      rate,
      interest: item.interest === "payout" ? "payout" : "compound",
      scope: item.scope === "personal" ? "personal" : "family",
    };
    if (typeof item.payoutAccountId === "string" && item.payoutAccountId) deposit.payoutAccountId = item.payoutAccountId;
    if (typeof item.closed === "string" && isIsoDate(item.closed)) deposit.closed = item.closed;
    deposits.push(deposit);
  }
  return deposits;
}

function readFamilySalary(value: unknown): FamilySalary {
  if (!isRecord(value)) return { regular: 0, bonus: 0 };
  return {
    regular: Math.max(0, Math.round(numberOr(value.regular, 0))),
    bonus: Math.max(0, Math.round(numberOr(value.bonus, 0))),
  };
}

function numberOr(value: unknown, fallback: number): number {
  const parsed = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(parsed) ? parsed : fallback;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object";
}

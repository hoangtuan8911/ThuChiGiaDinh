import { accountSnapshots, checkFigure, monthsOfCycle, parseRepeat, reconcileMove, SAVINGS_INCOME, SAVINGS_TERMS, savingsDue, savingsInterest } from "./calc";
import { emptyPlanTable } from "./defaults";
import type { Account, AppData, Flow, LedgerScope, PlanTable, Repeat, SavingsDeposit, SavingsInterest, Transaction, TxType } from "./types";
import { tr } from "./i18n";
import { isAmountDraft, isIsoDate, isMonthKey, parseAmount, parseRate } from "./money";

export type Result = { ok: true; data: AppData } | { ok: false; error: string };

function copy(data: AppData): AppData {
  return JSON.parse(JSON.stringify(data)) as AppData;
}

function fail(error: string): Result {
  return { ok: false, error };
}

function flowOf(type: TxType): Flow | null {
  if (type === "t") return "income";
  if (type === "x") return "expense";
  return null;
}

export const ADJUST_CATEGORY = "Điều chỉnh số dư";

export function listOf(data: AppData, scope: LedgerScope, flow: Flow) {
  const books = data.categories[scope];
  return flow === "income" ? books.income : books.expense;
}

export interface TxInput {
  id?: number;
  type: TxType;
  amountText: string;
  date: string;
  category: string;
  sub: string;
  accountId: string;
  toAccountId: string;
  note: string;
  scope?: LedgerScope;
  /** Chỉ dùng với khoản chi. Bỏ trống thì tắt nhắc mua lại. */
  repeat?: Repeat | null;
  /** Chỉ khi chuyển vào tài khoản tiết kiệm. */
  savings?: { months: number; rateText: string; interest: SavingsInterest; payoutAccountId: string } | null;
}

export function saveTransaction(data: AppData, input: TxInput): Result {
  if (isAmountDraft(input.amountText)) return fail(tr("Số còn dang dở. Gõ đủ số hoặc thêm k, tr.", "Finish the number, or add k or tr."));
  const amount = parseAmount(input.amountText);
  if (amount === null || amount <= 0) return fail(tr("Số tiền không hợp lệ", "The amount is not valid"));
  if (!isIsoDate(input.date)) return fail(tr("Chọn ngày", "Pick a date"));
  if (!data.accounts.length) return fail(tr("Chưa có tài khoản — bấm 🏦 Tài khoản để thêm", "No account yet — open Accounts to add one"));
  if (!input.accountId || !data.accounts.some((account) => account.id === input.accountId)) return fail(tr("Chọn tài khoản", "Choose an account"));
  const source = data.accounts.find((account) => account.id === input.accountId);
  const target = data.accounts.find((account) => account.id === input.toAccountId);
  if (source?.kind === "sv" && (input.type === "p" || input.type === "x")) {
    return fail(tr("Tiền tiết kiệm chỉ rút bằng Tất toán, trong Số dư tài khoản.", "Savings can only be withdrawn with Settle, under Balances."));
  }
  if (input.type === "p") {
    if (!input.toAccountId) return fail(tr("Chọn tài khoản nhận", "Choose the account that receives the money"));
    if (input.accountId === input.toAccountId) return fail(tr("Chọn 2 tài khoản khác nhau", "Choose two different accounts"));
    if (target?.kind === "sv" && !input.savings) return fail(tr("Chọn kì hạn và lãi suất cho sổ tiết kiệm", "Choose a term and a rate for the savings book"));
  } else if (!input.category || input.category === "__new__") {
    return fail(tr("Chọn danh mục", "Choose a category"));
  }
  if (input.type === "t" && source?.kind === "sv") return fail(tr("Lãi tiết kiệm do app tự ghi khi đáo hạn.", "The app posts savings interest when the term ends."));

  const next = copy(data);
  const existing = input.id ? next.transactions.find((tx) => tx.id === input.id) : undefined;
  const previous = existing ? { ...existing } : undefined;
  const id = existing?.id ?? nextId(next);
  const repeat = input.type === "x" ? parseRepeat(input.repeat) : undefined;
  const tx: Transaction = {
    id,
    type: input.type,
    date: input.date,
    amount,
    category: input.type === "p" ? "Chuyển khoản" : input.category,
    sub: input.type === "p" || input.sub === "__new__" ? "" : input.sub,
    accountId: input.accountId,
    toAccountId: input.type === "p" ? input.toAccountId : "",
    note: input.note.trim(),
    order: existing?.order,
    scope: input.scope ?? existing?.scope ?? "family",
  };
  if (repeat) tx.repeat = repeat;
  if (existing) {
    Object.assign(existing, tx);
    if (!repeat) delete existing.repeat;
  } else next.transactions.push(tx);
  if (input.type === "p" && target?.kind === "sv" && input.savings) {
    const saved = attachDeposit(next, tx, input.savings, previous);
    if (!saved.ok) return saved;
  } else {
    const dropped = detachDeposit(next, tx.id, previous);
    if (!dropped.ok) return dropped;
  }
  return { ok: true, data: next };
}

export interface SplitIncomeInput {
  familyAmount: string;
  personalAmount: string;
  familyCategory: string;
  personalCategory: string;
  accountId: string;
  date: string;
  note: string;
}

/** Một khoản thu về một tài khoản, tách thành hai sổ. Số dư tăng đúng một lần bằng tổng hai phần. */
export function saveSplitIncome(data: AppData, input: SplitIncomeInput): Result {
  const familyError = splitAmountError(input.familyAmount, "Gia đình");
  if (familyError) return fail(familyError);
  const personal = parseAmount(input.personalAmount);
  if (isAmountDraft(input.personalAmount)) return fail(tr("Số Cá nhân còn dang dở. Gõ đủ số hoặc thêm k, tr.", "The Personal amount is unfinished. Finish the number, or add k or tr."));
  if (personal === null || personal < 0) return fail(tr("Số Cá nhân không hợp lệ", "The Personal amount is not valid"));
  if (!input.familyCategory || input.familyCategory === "__new__") return fail(tr("Chọn danh mục Gia đình", "Choose a Family category"));
  if (personal > 0 && (!input.personalCategory || input.personalCategory === "__new__")) return fail(tr("Chọn danh mục Cá nhân", "Choose a Personal category"));
  const family = saveTransaction(data, {
    type: "t",
    amountText: input.familyAmount,
    date: input.date,
    category: input.familyCategory,
    sub: "",
    accountId: input.accountId,
    toAccountId: "",
    note: splitNote(input.note, "Gia đình"),
    scope: "family",
  });
  if (!family.ok) return family;
  if (personal === 0) return family;
  return saveTransaction(family.data, {
    type: "t",
    amountText: input.personalAmount,
    date: input.date,
    category: input.personalCategory,
    sub: "",
    accountId: input.accountId,
    toAccountId: "",
    note: splitNote(input.note, "Cá nhân"),
    scope: "personal",
  });
}

function splitAmountError(text: string, book: string): string | null {
  if (isAmountDraft(text)) return tr(`Số ${book} còn dang dở. Gõ đủ số hoặc thêm k, tr.`, `The ${book} amount is unfinished. Finish the number, or add k or tr.`);
  const amount = parseAmount(text);
  if (amount === null || amount <= 0) return tr(`Số ${book} không hợp lệ`, `The ${book} amount is not valid`);
  return null;
}

function splitNote(note: string, book: string): string {
  const trimmed = note.trim();
  return trimmed ? `${trimmed} · ${book}` : `Phần ${book.toLowerCase()}`;
}

export function deleteTransaction(data: AppData, id: number): Result {
  const deposit = (data.deposits ?? []).find((item) => item.transferId === id);
  if (deposit?.closed) return fail(tr("Khoản tiết kiệm đã tất toán, không xóa chuyển khoản gốc.", "This savings book is settled, so the original transfer cannot be deleted."));
  if (deposit && (deposit.start !== data.transactions.find((tx) => tx.id === id)?.date || deposit.principal !== data.transactions.find((tx) => tx.id === id)?.amount)) {
    return fail(tr("Khoản đã đáo hạn, không xóa chuyển khoản gốc.", "This term has ended, so the original transfer cannot be deleted."));
  }
  const next = copy(data);
  next.transactions = next.transactions.filter((tx) => tx.id !== id);
  next.deposits = (next.deposits ?? []).filter((item) => item.transferId !== id);
  return { ok: true, data: next };
}

/** Đưa một giao dịch sang sổ kia. Danh mục cha và con được thêm vào sổ đích nếu chưa có. */
export function moveTransaction(data: AppData, id: number, scope: LedgerScope): AppData {
  const next = copy(data);
  const tx = next.transactions.find((item) => item.id === id);
  if (!tx || tx.scope === scope) return next;
  const from = tx.scope;
  tx.scope = scope;
  const deposit = (next.deposits ?? []).find((item) => item.transferId === id && !item.closed);
  if (deposit) deposit.scope = scope;
  const flow = flowOf(tx.type);
  if (!flow || !tx.category || tx.category === "Chuyển khoản") return next;
  const list = listOf(next, scope, flow);
  let parent = list.find((category) => category.name === tx.category);
  if (!parent) {
    const source = listOf(next, from, flow).find((category) => category.name === tx.category);
    parent = { name: tx.category, subs: [], color: source?.color };
    list.push(parent);
  }
  if (tx.sub && !parent.subs.includes(tx.sub)) parent.subs.push(tx.sub);
  return next;
}

export function addCategory(data: AppData, flow: Flow, name: string, scope: LedgerScope = "family"): Result {
  const trimmed = name.trim();
  if (!trimmed) return fail(tr("Nhập tên", "Enter a name"));
  const next = copy(data);
  const list = listOf(next, scope, flow);
  if (list.some((category) => category.name === trimmed)) return fail(tr("Đã có danh mục này", "That category already exists"));
  list.push({ name: trimmed, subs: [] });
  return { ok: true, data: next };
}

export function renameCategory(data: AppData, flow: Flow, oldName: string, newName: string, scope: LedgerScope = "family"): Result {
  const trimmed = newName.trim();
  if (!trimmed || trimmed === oldName) return { ok: true, data };
  const next = copy(data);
  const list = listOf(next, scope, flow);
  if (list.some((category) => category.name === trimmed)) return fail(tr("Đã có danh mục này", "That category already exists"));
  const category = list.find((item) => item.name === oldName);
  if (!category) return fail(tr("Không tìm thấy danh mục", "Category not found"));
  const type = flow === "income" ? "t" : "x";
  for (const tx of next.transactions) {
    if (tx.scope === scope && tx.type === type && tx.category === oldName) tx.category = trimmed;
  }
  if (flow === "expense" && next.budgets[scope][oldName]) {
    next.budgets[scope][trimmed] = next.budgets[scope][oldName];
    delete next.budgets[scope][oldName];
  }
  category.name = trimmed;
  return { ok: true, data: next };
}

export function deleteCategory(data: AppData, flow: Flow, name: string, scope: LedgerScope = "family"): AppData {
  const next = copy(data);
  const list = listOf(next, scope, flow);
  const index = list.findIndex((category) => category.name === name);
  if (index >= 0) list.splice(index, 1);
  if (flow === "expense") delete next.budgets[scope][name];
  return next;
}

export function setCategoryColor(data: AppData, flow: Flow, name: string, color: string, scope: LedgerScope = "family"): AppData {
  const next = copy(data);
  const category = listOf(next, scope, flow).find((item) => item.name === name);
  if (category) category.color = color;
  return next;
}

export function addSub(data: AppData, flow: Flow, parent: string, name: string, scope: LedgerScope = "family"): Result {
  const trimmed = name.trim();
  if (!trimmed) return fail(tr("Nhập tên", "Enter a name"));
  const next = copy(data);
  const category = listOf(next, scope, flow).find((item) => item.name === parent);
  if (!category) return fail(tr("Không tìm thấy danh mục", "Category not found"));
  if (category.subs.includes(trimmed)) return fail(tr("Đã có", "Already exists"));
  category.subs.push(trimmed);
  return { ok: true, data: next };
}

export function renameSub(data: AppData, flow: Flow, parent: string, oldName: string, newName: string, scope: LedgerScope = "family"): Result {
  const trimmed = newName.trim();
  if (!trimmed || trimmed === oldName) return { ok: true, data };
  const next = copy(data);
  const category = listOf(next, scope, flow).find((item) => item.name === parent);
  if (!category) return fail(tr("Không tìm thấy danh mục", "Category not found"));
  if (category.subs.includes(trimmed)) return fail(tr("Đã có", "Already exists"));
  const index = category.subs.indexOf(oldName);
  if (index < 0) return fail(tr("Không tìm thấy danh mục con", "Subcategory not found"));
  const type = flow === "income" ? "t" : "x";
  for (const tx of next.transactions) {
    if (tx.scope === scope && tx.type === type && tx.category === parent && tx.sub === oldName) tx.sub = trimmed;
  }
  category.subs[index] = trimmed;
  return { ok: true, data: next };
}

export function deleteSub(data: AppData, flow: Flow, parent: string, name: string, scope: LedgerScope = "family"): AppData {
  const next = copy(data);
  const category = listOf(next, scope, flow).find((item) => item.name === parent);
  if (category) category.subs = category.subs.filter((sub) => sub !== name);
  return next;
}

export interface AccountInput {
  id?: string;
  name: string;
  kind: Account["kind"];
  openingText: string;
  limitText: string;
}

export function saveAccount(data: AppData, input: AccountInput): Result {
  const name = input.name.trim();
  if (!name) return fail(tr("Nhập tên", "Enter a name"));
  if (isAmountDraft(input.openingText) || (input.kind === "cr" && isAmountDraft(input.limitText))) {
    return fail(tr("Số còn dang dở. Gõ đủ số hoặc thêm k, tr.", "Finish the number, or add k or tr."));
  }
  const current = input.id ? data.accounts.find((account) => account.id === input.id) : undefined;
  if (current?.kind === "sv" && input.kind !== "sv" && (data.deposits ?? []).some((deposit) => deposit.accountId === current.id && !deposit.closed)) {
    return fail(tr("Đang có sổ tiết kiệm, không đổi loại tài khoản.", "This account has a savings book, so its type cannot change."));
  }
  const opening = input.openingText.trim() ? parseAmount(input.openingText) : 0;
  if (opening === null) return fail(tr("Số dư không hợp lệ", "The balance is not valid"));
  let limit = 0;
  if (input.kind === "cr") {
    const parsed = input.limitText.trim() ? parseAmount(input.limitText) : 0;
    if (parsed === null || parsed < 0) return fail(tr("Hạn mức không hợp lệ", "The limit is not valid"));
    limit = parsed;
  }
  const next = copy(data);
  const existing = input.id ? next.accounts.find((account) => account.id === input.id) : undefined;
  const account: Account = {
    id: existing?.id ?? `a${nextId(next)}`,
    name,
    kind: input.kind,
    opening,
    limit: input.kind === "cr" ? limit : undefined,
  };
  if (existing) Object.assign(existing, account);
  else next.accounts.push(account);
  return { ok: true, data: next };
}

export function deleteAccount(data: AppData, id: string): Result {
  if (data.transactions.some((tx) => tx.accountId === id || tx.toAccountId === id)) {
    return fail(tr("Tài khoản đã có giao dịch, không xóa được", "This account has entries and cannot be deleted"));
  }
  const next = copy(data);
  next.accounts = next.accounts.filter((account) => account.id !== id);
  return { ok: true, data: next };
}

export function saveFamilySalary(data: AppData, regularText: string, bonusText: string): Result {
  const regular = salaryField(regularText, tr("Tháng thường", "Regular month"));
  if (!regular.ok) return regular;
  const bonus = salaryField(bonusText, tr("Tháng thưởng quý", "Bonus quarter"));
  if (!bonus.ok) return bonus;
  const next = copy(data);
  next.familySalary = { regular: regular.amount, bonus: bonus.amount };
  return { ok: true, data: next };
}

function salaryField(text: string, label: string): { ok: true; amount: number } | { ok: false; error: string } {
  if (!text.trim()) return { ok: true, amount: 0 };
  if (isAmountDraft(text)) return { ok: false, error: tr(`Số ${label} còn dang dở. Gõ đủ số hoặc thêm k, tr.`, `The ${label} amount is unfinished. Finish the number, or add k or tr.`) };
  const amount = parseAmount(text);
  if (amount === null || amount < 0) return { ok: false, error: tr(`Số ${label} không hợp lệ`, `The ${label} amount is not valid`) };
  return { ok: true, amount };
}

export function saveBudgets(data: AppData, texts: Record<string, string>, scope: LedgerScope = "family"): Result {
  const next = copy(data);
  for (const [name, text] of Object.entries(texts)) {
    if (!text.trim()) {
      delete next.budgets[scope][name];
      continue;
    }
    if (isAmountDraft(text)) return fail(tr(`Ngân sách "${name}" còn dang dở. Gõ đủ số hoặc thêm k, tr.`, `The budget for "${name}" is unfinished. Finish the number, or add k or tr.`));
    const amount = parseAmount(text);
    if (amount === null) return fail(tr(`Ngân sách "${name}" không hợp lệ`, `The budget for "${name}" is not valid`));
    if (amount > 0) next.budgets[scope][name] = amount;
    else delete next.budgets[scope][name];
  }
  return { ok: true, data: next };
}

function ensureTable(data: AppData): PlanTable {
  if (!data.planTables?.length) {
    data.planTables = [emptyPlanTable()];
    data.activePlanId = 1;
  }
  const found = data.planTables.find((table) => table.id === data.activePlanId);
  if (found) return found;
  data.activePlanId = data.planTables[0].id;
  return data.planTables[0];
}

export function savePlan(data: AppData, input: { id?: number; name: string; amountText: string; everyText: string; unit: "month" | "year"; start: string; scope: LedgerScope }): Result {
  if (isAmountDraft(input.amountText)) return fail(tr("Số còn dang dở. Gõ đủ số hoặc thêm k, tr.", "Finish the number, or add k or tr."));
  const amount = parseAmount(input.amountText);
  if (amount === null || amount <= 0) return fail(tr("Số tiền không hợp lệ", "The amount is not valid"));
  const name = input.name.trim();
  if (!name) return fail(tr("Nhập tên khoản chi", "Enter an expense name"));
  if (name.length > 80) return fail(tr("Tên quá dài", "The name is too long"));
  const every = monthsOfCycle(input.everyText, input.unit);
  if (every === null) {
    return fail(input.unit === "year" ? tr("Số năm từ 1 đến 5", "Years must be from 1 to 5") : tr("Số tháng từ 1 đến 60. 60 tháng là 5 năm", "Months must be from 1 to 60. 60 months is 5 years"));
  }
  if (!isMonthKey(input.start)) return fail(tr("Chọn tháng bắt đầu", "Pick a start month"));
  const next = copy(data);
  const table = ensureTable(next);
  if (input.id !== undefined) {
    const found = table.items.find((item) => item.id === input.id);
    if (!found) return fail(tr("Không thấy khoản này", "That item was not found"));
    found.name = name;
    found.amount = amount;
    found.every = every;
    found.start = input.start;
    found.scope = input.scope;
    return { ok: true, data: next };
  }
  const id = table.items.reduce((max, item) => Math.max(max, item.id), 0) + 1;
  table.items.push({ id, name, amount, every, start: input.start, scope: input.scope });
  return { ok: true, data: next };
}

export function deletePlan(data: AppData, id: number): AppData {
  const next = copy(data);
  const table = ensureTable(next);
  table.items = table.items.filter((item) => item.id !== id);
  return next;
}

export function renamePlanTable(data: AppData, name: string): Result {
  const trimmed = name.trim();
  if (!trimmed) return fail(tr("Nhập tên bảng", "Enter a table name"));
  if (trimmed.length > 40) return fail(tr("Tên bảng quá dài", "The table name is too long"));
  const next = copy(data);
  const table = ensureTable(next);
  table.name = trimmed;
  return { ok: true, data: next };
}

export function setPlanIncome(data: AppData, scope: LedgerScope, amountText: string): Result {
  const text = amountText.trim();
  let amount = 0;
  if (text) {
    if (isAmountDraft(text)) return fail(tr("Số còn dang dở. Gõ đủ số hoặc thêm k, tr.", "Finish the number, or add k or tr."));
    const parsed = parseAmount(text);
    if (parsed === null || parsed < 0) return fail(tr("Thu dự kiến không hợp lệ", "Planned income is not valid"));
    amount = parsed;
  }
  const next = copy(data);
  ensureTable(next).income[scope] = amount;
  return { ok: true, data: next };
}

export function createPlanTable(data: AppData): AppData {
  const next = copy(data);
  const tables = next.planTables ?? [];
  next.planTables = tables;
  const id = tables.reduce((max, table) => Math.max(max, table.id), 0) + 1;
  const names = new Set(tables.map((table) => table.name));
  let n = tables.length + 1;
  while (names.has(`Bảng ${n}`)) n += 1;
  tables.push(emptyPlanTable(id, `Bảng ${n}`));
  next.activePlanId = id;
  return next;
}

export function duplicatePlanTable(data: AppData): AppData {
  const next = copy(data);
  const source = ensureTable(next);
  const id = next.planTables.reduce((max, table) => Math.max(max, table.id), 0) + 1;
  const names = new Set(next.planTables.map((table) => table.name));
  let copyName = `${source.name} (bản 2)`;
  let n = 3;
  while (names.has(copyName)) {
    copyName = `${source.name} (bản ${n})`;
    n += 1;
  }
  next.planTables.push({
    id,
    name: copyName.slice(0, 40),
    income: { ...source.income },
    items: source.items.map((item) => ({ ...item })),
  });
  next.activePlanId = id;
  return next;
}

export function deletePlanTable(data: AppData): Result {
  const next = copy(data);
  if ((next.planTables ?? []).length <= 1) return fail(tr("Còn một bảng thì không xóa. Xóa từng khoản nếu muốn để trống.", "The last table cannot be deleted. Delete the items if you want it empty."));
  const active = ensureTable(next).id;
  next.planTables = next.planTables.filter((table) => table.id !== active);
  next.activePlanId = next.planTables[0].id;
  return { ok: true, data: next };
}

export function openPlanTable(data: AppData, id: number): AppData {
  const next = copy(data);
  if (!next.planTables.some((table) => table.id === id)) return next;
  next.activePlanId = id;
  return next;
}

function attachDeposit(data: AppData, tx: Transaction, input: { months: number; rateText: string; interest: SavingsInterest; payoutAccountId: string }, previous?: Transaction): Result {
  if (!SAVINGS_TERMS.includes(input.months as (typeof SAVINGS_TERMS)[number])) return fail(tr("Chọn kì hạn 3, 6, 9, 12 hoặc 24 tháng", "Choose a term of 3, 6, 9, 12 or 24 months"));
  const rate = parseRate(input.rateText);
  if (rate === null) return fail(tr("Nhập lãi suất %/năm. Ví dụ 5,5", "Enter a yearly rate. For example 5.5"));
  if (input.interest === "payout") {
    if (!input.payoutAccountId || input.payoutAccountId === tx.toAccountId) return fail(tr("Chọn tài khoản nhận lãi", "Choose the account that receives the interest"));
    if (!data.accounts.some((account) => account.id === input.payoutAccountId)) return fail(tr("Chọn tài khoản nhận lãi", "Choose the account that receives the interest"));
  }
  const deposits = data.deposits ?? [];
  data.deposits = deposits;
  const found = deposits.find((item) => item.transferId === tx.id);
  if (found?.closed) return fail(tr("Khoản tiết kiệm đã tất toán, không sửa được", "This savings book is settled and cannot be edited"));
  if (found && previous && (found.start !== previous.date || found.principal !== previous.amount)) {
    return fail(tr("Khoản đã đáo hạn, không sửa chuyển khoản này.", "This term has ended, so this transfer cannot be edited."));
  }
  const payoutAccountId = input.interest === "payout" ? input.payoutAccountId : undefined;
  if (found) {
    found.accountId = tx.toAccountId || found.accountId;
    found.principal = tx.amount;
    found.start = tx.date;
    found.months = input.months;
    found.rate = rate;
    found.interest = input.interest;
    found.payoutAccountId = payoutAccountId;
    found.scope = tx.scope;
    return { ok: true, data };
  }
  deposits.push({
    id: nextId(data),
    accountId: tx.toAccountId || "",
    transferId: tx.id,
    principal: tx.amount,
    start: tx.date,
    months: input.months,
    rate,
    interest: input.interest,
    payoutAccountId,
    scope: tx.scope,
  });
  return { ok: true, data };
}

function detachDeposit(data: AppData, transferId: number, previous?: Transaction): Result {
  const found = (data.deposits ?? []).find((item) => item.transferId === transferId);
  if (!found) return { ok: true, data };
  if (found.closed) return fail(tr("Khoản tiết kiệm đã tất toán, không sửa được", "This savings book is settled and cannot be edited"));
  if (previous && (found.start !== previous.date || found.principal !== previous.amount)) {
    return fail(tr("Khoản đã đáo hạn, không sửa chuyển khoản này.", "This term has ended, so this transfer cannot be edited."));
  }
  data.deposits = data.deposits.filter((item) => item.transferId !== transferId);
  return { ok: true, data };
}

function ensureSavingsCategory(data: AppData, scope: LedgerScope) {
  const list = data.categories[scope].income;
  if (!list.some((item) => item.name === SAVINGS_INCOME)) list.push({ name: SAVINGS_INCOME, subs: [] });
}

function postSavingsInterest(data: AppData, deposit: SavingsDeposit, interest: number, date: string, accountId: string) {
  ensureSavingsCategory(data, deposit.scope);
  data.transactions.push({
    id: nextId(data),
    type: "t",
    date,
    amount: interest,
    category: SAVINGS_INCOME,
    sub: "",
    accountId,
    toAccountId: "",
    note: `Lãi ${deposit.months} tháng, ${String(deposit.rate).replace(".", ",")}%/năm`,
    scope: deposit.scope,
  });
}

/** Ghi lãi các kì đã qua hạn trước hôm nay, rồi đáo hạn. Đúng ngày đáo hạn thì chưa ghi, để còn tất toán. */
export function rollSavings(data: AppData, today: string): AppData {
  if (!isIsoDate(today)) return data;
  const waiting = (data.deposits ?? []).some((deposit) => !deposit.closed && savingsDue(deposit) < today);
  if (!waiting) return data;
  const next = copy(data);
  for (const deposit of next.deposits) {
    if (deposit.closed) continue;
    let guard = 0;
    while (guard < 80 && savingsDue(deposit) < today) {
      const date = savingsDue(deposit);
      const interest = savingsInterest(deposit.principal, deposit.rate, deposit.months);
      const wanted = deposit.interest === "payout" ? deposit.payoutAccountId : deposit.accountId;
      const accountId = wanted && next.accounts.some((account) => account.id === wanted) ? wanted : deposit.accountId;
      if (interest > 0) postSavingsInterest(next, deposit, interest, date, accountId);
      if (accountId === deposit.accountId) deposit.principal += interest;
      deposit.start = date;
      guard += 1;
    }
  }
  return next;
}

export function settleSavings(data: AppData, input: { depositId: number; toAccountId: string; interestText: string; date: string; today: string }): Result {
  if (!isIsoDate(input.date) || !isIsoDate(input.today) || input.date > input.today) return fail(tr("Chọn ngày tất toán, không chọn ngày mai", "Pick a settlement date, not a future date"));
  if (isAmountDraft(input.interestText)) return fail(tr("Số lãi còn dang dở. Gõ đủ số hoặc thêm k, tr.", "Finish the interest, or add k or tr."));
  const interest = input.interestText.trim() ? parseAmount(input.interestText) : null;
  if (interest === null || interest < 0) return fail(tr("Nhập số lãi. Nếu không có lãi thì nhập 0.", "Enter the interest. If there is none, enter 0."));
  const next = copy(data);
  const deposit = (next.deposits ?? []).find((item) => item.id === input.depositId && !item.closed);
  if (!deposit) return fail(tr("Không thấy sổ tiết kiệm đang gửi", "No open savings book was found"));
  if (input.date < deposit.start) return fail(tr("Ngày tất toán không trước ngày gửi", "The settlement date cannot be before the deposit date"));
  if (input.toAccountId === deposit.accountId) return fail(tr("Chọn tài khoản nhận tiền khác sổ tiết kiệm", "Choose an account other than the savings book"));
  const payout = next.accounts.find((account) => account.id === input.toAccountId);
  if (!payout) return fail(tr("Chọn tài khoản nhận tiền", "Choose the account that receives the money"));
  if (payout.kind === "sv") return fail(tr("Không tất toán vào một sổ tiết kiệm khác", "Do not settle into another savings book"));
  next.transactions.push({
    id: nextId(next),
    type: "p",
    date: input.date,
    amount: deposit.principal,
    category: "Chuyển khoản",
    sub: "",
    accountId: deposit.accountId,
    toAccountId: input.toAccountId,
    note: "Tất toán tiết kiệm",
    scope: deposit.scope,
  });
  if (interest > 0) {
    ensureSavingsCategory(next, deposit.scope);
    next.transactions.push({
      id: nextId(next),
      type: "t",
      date: input.date,
      amount: interest,
      category: SAVINGS_INCOME,
      sub: "",
      accountId: input.toAccountId,
      toAccountId: "",
      note: "Lãi tất toán tiết kiệm",
      scope: deposit.scope,
    });
  }
  deposit.closed = input.date;
  return { ok: true, data: next };
}

/** Ghi khoản chênh: chi hoặc thu theo danh mục, hay chuyển giữa hai tài khoản. */
export function reconcileAccount(data: AppData, input: {
  accountId: string;
  actualText: string;
  date: string;
  scope: LedgerScope;
  today: string;
  how: "category" | "transfer";
  category: string;
  otherAccountId: string;
}): Result {
  if (isAmountDraft(input.actualText)) return fail(tr("Số còn dang dở. Gõ đủ số hoặc thêm k, tr.", "Finish the number, or add k or tr."));
  const actual = input.actualText.trim() ? parseAmount(input.actualText) : null;
  if (actual === null || actual < 0) return fail(tr("Nhập số đang thấy. Không còn tiền thì nhập 0.", "Type the figure you see. If it is empty, type 0."));
  if (!isIsoDate(input.date) || !isIsoDate(input.today) || input.date > input.today) return fail(tr("Chọn ngày đối soát, không chọn ngày mai", "Pick a reconcile date, not a future date"));
  const account = data.accounts.find((item) => item.id === input.accountId);
  if (!account) return fail(tr("Chọn tài khoản", "Choose an account"));
  if (account.kind === "sv") return fail(tr("Sổ tiết kiệm đối soát bằng Tất toán.", "Reconcile a savings book with Settle."));
  const snapshot = accountSnapshots(data, input.today).find((item) => item.account.id === account.id);
  if (!snapshot) return fail(tr("Chọn tài khoản", "Choose an account"));
  const byDebt = account.kind === "cr" && !(account.limit && account.limit > 0);
  const move = reconcileMove(checkFigure(snapshot), actual, byDebt);
  if (!move) return fail(tr("Số đã khớp, không cần điều chỉnh.", "It already matches. No adjustment is needed."));
  const next = copy(data);
  if (input.how === "transfer") {
    const other = next.accounts.find((item) => item.id === input.otherAccountId);
    if (!other || other.id === account.id) return fail(tr("Chọn tài khoản còn lại", "Choose the other account"));
    if (other.kind === "sv") return fail(tr("Không chuyển vào sổ tiết kiệm ở đây. Hãy dùng Chuyển khoản.", "Do not transfer into savings here. Use Transfer."));
    const from = move.type === "x" ? account.id : other.id;
    const to = move.type === "x" ? other.id : account.id;
    return saveTransaction(next, {
      type: "p",
      amountText: String(move.amount),
      date: input.date,
      category: "",
      sub: "",
      accountId: from,
      toAccountId: to,
      note: "Đối soát số dư",
      scope: input.scope,
    });
  }
  const category = input.category.trim();
  if (!category) return fail(tr("Chọn danh mục", "Choose a category"));
  const list = listOf(next, input.scope, move.type === "t" ? "income" : "expense");
  if (!list.some((item) => item.name === category)) {
    if (category !== ADJUST_CATEGORY) return fail(tr("Chọn danh mục", "Choose a category"));
    list.push({ name: ADJUST_CATEGORY, subs: [] });
  }
  return saveTransaction(next, {
    type: move.type,
    amountText: String(move.amount),
    date: input.date,
    category,
    sub: "",
    accountId: account.id,
    toAccountId: "",
    note: "Đối soát số dư",
    scope: input.scope,
  });
}

function nextId(data: AppData): number {
  let max = 0;
  for (const tx of data.transactions) max = Math.max(max, tx.id);
  for (const deposit of data.deposits ?? []) max = Math.max(max, deposit.id);
  for (const account of data.accounts) {
    const match = /^a(\d+)$/.exec(account.id);
    if (match) max = Math.max(max, Number(match[1]));
  }
  return Math.max(Date.now(), max + 1);
}

export function txFlow(type: TxType): Flow | null {
  return flowOf(type);
}

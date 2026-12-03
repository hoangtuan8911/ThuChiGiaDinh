import { monthsOfCycle, parseRepeat } from "./calc";
import { emptyPlanTable } from "./defaults";
import type { Account, AppData, Flow, LedgerScope, PlanTable, Repeat, Transaction, TxType } from "./types";
import { isAmountDraft, isIsoDate, isMonthKey, parseAmount } from "./money";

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
}

export function saveTransaction(data: AppData, input: TxInput): Result {
  if (isAmountDraft(input.amountText)) return fail("Số còn dang dở. Gõ đủ số hoặc thêm k, tr.");
  const amount = parseAmount(input.amountText);
  if (amount === null || amount <= 0) return fail("Số tiền không hợp lệ");
  if (!isIsoDate(input.date)) return fail("Chọn ngày");
  if (!data.accounts.length) return fail("Chưa có tài khoản — bấm 🏦 Tài khoản để thêm");
  if (!input.accountId || !data.accounts.some((account) => account.id === input.accountId)) return fail("Chọn tài khoản");
  if (input.type === "p") {
    if (!input.toAccountId) return fail("Chọn tài khoản nhận");
    if (input.accountId === input.toAccountId) return fail("Chọn 2 tài khoản khác nhau");
  } else if (!input.category || input.category === "__new__") {
    return fail("Chọn danh mục");
  }

  const next = copy(data);
  const existing = input.id ? next.transactions.find((tx) => tx.id === input.id) : undefined;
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
  const personalError = splitAmountError(input.personalAmount, "Cá nhân");
  if (personalError) return fail(personalError);
  if (!input.familyCategory || input.familyCategory === "__new__") return fail("Chọn danh mục Gia đình");
  if (!input.personalCategory || input.personalCategory === "__new__") return fail("Chọn danh mục Cá nhân");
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
  if (isAmountDraft(text)) return `Số ${book} còn dang dở. Gõ đủ số hoặc thêm k, tr.`;
  const amount = parseAmount(text);
  if (amount === null || amount <= 0) return `Số ${book} không hợp lệ`;
  return null;
}

function splitNote(note: string, book: string): string {
  const trimmed = note.trim();
  return trimmed ? `${trimmed} · ${book}` : `Phần ${book.toLowerCase()}`;
}

export function deleteTransaction(data: AppData, id: number): AppData {
  const next = copy(data);
  next.transactions = next.transactions.filter((tx) => tx.id !== id);
  return next;
}

/** Đưa một giao dịch sang sổ kia. Danh mục cha và con được thêm vào sổ đích nếu chưa có. */
export function moveTransaction(data: AppData, id: number, scope: LedgerScope): AppData {
  const next = copy(data);
  const tx = next.transactions.find((item) => item.id === id);
  if (!tx || tx.scope === scope) return next;
  const from = tx.scope;
  tx.scope = scope;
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
  if (!trimmed) return fail("Nhập tên");
  const next = copy(data);
  const list = listOf(next, scope, flow);
  if (list.some((category) => category.name === trimmed)) return fail("Đã có danh mục này");
  list.push({ name: trimmed, subs: [] });
  return { ok: true, data: next };
}

export function renameCategory(data: AppData, flow: Flow, oldName: string, newName: string, scope: LedgerScope = "family"): Result {
  const trimmed = newName.trim();
  if (!trimmed || trimmed === oldName) return { ok: true, data };
  const next = copy(data);
  const list = listOf(next, scope, flow);
  if (list.some((category) => category.name === trimmed)) return fail("Đã có danh mục này");
  const category = list.find((item) => item.name === oldName);
  if (!category) return fail("Không tìm thấy danh mục");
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
  if (!trimmed) return fail("Nhập tên");
  const next = copy(data);
  const category = listOf(next, scope, flow).find((item) => item.name === parent);
  if (!category) return fail("Không tìm thấy danh mục");
  if (category.subs.includes(trimmed)) return fail("Đã có");
  category.subs.push(trimmed);
  return { ok: true, data: next };
}

export function renameSub(data: AppData, flow: Flow, parent: string, oldName: string, newName: string, scope: LedgerScope = "family"): Result {
  const trimmed = newName.trim();
  if (!trimmed || trimmed === oldName) return { ok: true, data };
  const next = copy(data);
  const category = listOf(next, scope, flow).find((item) => item.name === parent);
  if (!category) return fail("Không tìm thấy danh mục");
  if (category.subs.includes(trimmed)) return fail("Đã có");
  const index = category.subs.indexOf(oldName);
  if (index < 0) return fail("Không tìm thấy danh mục con");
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
  if (!name) return fail("Nhập tên");
  if (isAmountDraft(input.openingText) || (input.kind === "cr" && isAmountDraft(input.limitText))) {
    return fail("Số còn dang dở. Gõ đủ số hoặc thêm k, tr.");
  }
  const opening = input.openingText.trim() ? parseAmount(input.openingText) : 0;
  if (opening === null) return fail("Số dư không hợp lệ");
  let limit = 0;
  if (input.kind === "cr") {
    const parsed = input.limitText.trim() ? parseAmount(input.limitText) : 0;
    if (parsed === null || parsed < 0) return fail("Hạn mức không hợp lệ");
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
    return fail("Tài khoản đã có giao dịch, không xóa được");
  }
  const next = copy(data);
  next.accounts = next.accounts.filter((account) => account.id !== id);
  return { ok: true, data: next };
}

export function saveBudgets(data: AppData, texts: Record<string, string>, scope: LedgerScope = "family"): Result {
  const next = copy(data);
  for (const [name, text] of Object.entries(texts)) {
    if (!text.trim()) {
      delete next.budgets[scope][name];
      continue;
    }
    if (isAmountDraft(text)) return fail(`Ngân sách "${name}" còn dang dở. Gõ đủ số hoặc thêm k, tr.`);
    const amount = parseAmount(text);
    if (amount === null) return fail(`Ngân sách "${name}" không hợp lệ`);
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
  if (isAmountDraft(input.amountText)) return fail("Số còn dang dở. Gõ đủ số hoặc thêm k, tr.");
  const amount = parseAmount(input.amountText);
  if (amount === null || amount <= 0) return fail("Số tiền không hợp lệ");
  const name = input.name.trim();
  if (!name) return fail("Nhập tên khoản chi");
  if (name.length > 80) return fail("Tên quá dài");
  const every = monthsOfCycle(input.everyText, input.unit);
  if (every === null) {
    return fail(input.unit === "year" ? "Số năm từ 1 đến 5" : "Số tháng từ 1 đến 60. 60 tháng là 5 năm");
  }
  if (!isMonthKey(input.start)) return fail("Chọn tháng bắt đầu");
  const next = copy(data);
  const table = ensureTable(next);
  if (input.id !== undefined) {
    const found = table.items.find((item) => item.id === input.id);
    if (!found) return fail("Không thấy khoản này");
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
  if (!trimmed) return fail("Nhập tên bảng");
  if (trimmed.length > 40) return fail("Tên bảng quá dài");
  const next = copy(data);
  const table = ensureTable(next);
  table.name = trimmed;
  return { ok: true, data: next };
}

export function setPlanIncome(data: AppData, scope: LedgerScope, amountText: string): Result {
  const text = amountText.trim();
  let amount = 0;
  if (text) {
    if (isAmountDraft(text)) return fail("Số còn dang dở. Gõ đủ số hoặc thêm k, tr.");
    const parsed = parseAmount(text);
    if (parsed === null || parsed < 0) return fail("Thu dự kiến không hợp lệ");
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
  if ((next.planTables ?? []).length <= 1) return fail("Còn một bảng thì không xóa. Xóa từng khoản nếu muốn để trống.");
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

function nextId(data: AppData): number {
  let max = 0;
  for (const tx of data.transactions) max = Math.max(max, tx.id);
  for (const account of data.accounts) {
    const match = /^a(\d+)$/.exec(account.id);
    if (match) max = Math.max(max, Number(match[1]));
  }
  return Math.max(Date.now(), max + 1);
}

export function txFlow(type: TxType): Flow | null {
  return flowOf(type);
}

import { accountSnapshots, checkFigure, monthsOfCycle, parseRepeat, reconcileMove, SAVINGS_INCOME, SAVINGS_TERMS, savingsDue, savingsInterest } from "./calc";
import { emptyPlanTable } from "./defaults";
import type { Account, AppData, Flow, LedgerScope, PlanTable, Repeat, SavingsDeposit, SavingsInterest, Transaction, TxType } from "./types";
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
  if (isAmountDraft(input.amountText)) return fail("Số còn dang dở. Gõ đủ số hoặc thêm k, tr.");
  const amount = parseAmount(input.amountText);
  if (amount === null || amount <= 0) return fail("Số tiền không hợp lệ");
  if (!isIsoDate(input.date)) return fail("Chọn ngày");
  if (!data.accounts.length) return fail("Chưa có tài khoản — bấm 🏦 Tài khoản để thêm");
  if (!input.accountId || !data.accounts.some((account) => account.id === input.accountId)) return fail("Chọn tài khoản");
  const source = data.accounts.find((account) => account.id === input.accountId);
  const target = data.accounts.find((account) => account.id === input.toAccountId);
  if (source?.kind === "sv" && (input.type === "p" || input.type === "x")) {
    return fail("Tiền tiết kiệm chỉ rút bằng Tất toán, trong Số dư tài khoản.");
  }
  if (input.type === "p") {
    if (!input.toAccountId) return fail("Chọn tài khoản nhận");
    if (input.accountId === input.toAccountId) return fail("Chọn 2 tài khoản khác nhau");
    if (target?.kind === "sv" && !input.savings) return fail("Chọn kì hạn và lãi suất cho sổ tiết kiệm");
  } else if (!input.category || input.category === "__new__") {
    return fail("Chọn danh mục");
  }
  if (input.type === "t" && source?.kind === "sv") return fail("Lãi tiết kiệm do app tự ghi khi đáo hạn.");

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

export function deleteTransaction(data: AppData, id: number): Result {
  const deposit = (data.deposits ?? []).find((item) => item.transferId === id);
  if (deposit?.closed) return fail("Khoản tiết kiệm đã tất toán, không xóa chuyển khoản gốc.");
  if (deposit && (deposit.start !== data.transactions.find((tx) => tx.id === id)?.date || deposit.principal !== data.transactions.find((tx) => tx.id === id)?.amount)) {
    return fail("Khoản đã đáo hạn, không xóa chuyển khoản gốc.");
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
  const current = input.id ? data.accounts.find((account) => account.id === input.id) : undefined;
  if (current?.kind === "sv" && input.kind !== "sv" && (data.deposits ?? []).some((deposit) => deposit.accountId === current.id && !deposit.closed)) {
    return fail("Đang có sổ tiết kiệm, không đổi loại tài khoản.");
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

function attachDeposit(data: AppData, tx: Transaction, input: { months: number; rateText: string; interest: SavingsInterest; payoutAccountId: string }, previous?: Transaction): Result {
  if (!SAVINGS_TERMS.includes(input.months as (typeof SAVINGS_TERMS)[number])) return fail("Chọn kì hạn 3, 6, 9, 12 hoặc 24 tháng");
  const rate = parseRate(input.rateText);
  if (rate === null) return fail("Nhập lãi suất %/năm. Ví dụ 5,5");
  if (input.interest === "payout") {
    if (!input.payoutAccountId || input.payoutAccountId === tx.toAccountId) return fail("Chọn tài khoản nhận lãi");
    if (!data.accounts.some((account) => account.id === input.payoutAccountId)) return fail("Chọn tài khoản nhận lãi");
  }
  const deposits = data.deposits ?? [];
  data.deposits = deposits;
  const found = deposits.find((item) => item.transferId === tx.id);
  if (found?.closed) return fail("Khoản tiết kiệm đã tất toán, không sửa được");
  if (found && previous && (found.start !== previous.date || found.principal !== previous.amount)) {
    return fail("Khoản đã đáo hạn, không sửa chuyển khoản này.");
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
  if (found.closed) return fail("Khoản tiết kiệm đã tất toán, không sửa được");
  if (previous && (found.start !== previous.date || found.principal !== previous.amount)) {
    return fail("Khoản đã đáo hạn, không sửa chuyển khoản này.");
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
  if (!isIsoDate(input.date) || !isIsoDate(input.today) || input.date > input.today) return fail("Chọn ngày tất toán, không chọn ngày mai");
  if (isAmountDraft(input.interestText)) return fail("Số lãi còn dang dở. Gõ đủ số hoặc thêm k, tr.");
  const interest = input.interestText.trim() ? parseAmount(input.interestText) : null;
  if (interest === null || interest < 0) return fail("Nhập số lãi. Nếu không có lãi thì nhập 0.");
  const next = copy(data);
  const deposit = (next.deposits ?? []).find((item) => item.id === input.depositId && !item.closed);
  if (!deposit) return fail("Không thấy sổ tiết kiệm đang gửi");
  if (input.date < deposit.start) return fail("Ngày tất toán không trước ngày gửi");
  if (input.toAccountId === deposit.accountId) return fail("Chọn tài khoản nhận tiền khác sổ tiết kiệm");
  const payout = next.accounts.find((account) => account.id === input.toAccountId);
  if (!payout) return fail("Chọn tài khoản nhận tiền");
  if (payout.kind === "sv") return fail("Không tất toán vào một sổ tiết kiệm khác");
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
  if (isAmountDraft(input.actualText)) return fail("Số còn dang dở. Gõ đủ số hoặc thêm k, tr.");
  const actual = input.actualText.trim() ? parseAmount(input.actualText) : null;
  if (actual === null || actual < 0) return fail("Nhập số đang thấy. Không còn tiền thì nhập 0.");
  if (!isIsoDate(input.date) || !isIsoDate(input.today) || input.date > input.today) return fail("Chọn ngày đối soát, không chọn ngày mai");
  const account = data.accounts.find((item) => item.id === input.accountId);
  if (!account) return fail("Chọn tài khoản");
  if (account.kind === "sv") return fail("Sổ tiết kiệm đối soát bằng Tất toán.");
  const snapshot = accountSnapshots(data, input.today).find((item) => item.account.id === account.id);
  if (!snapshot) return fail("Chọn tài khoản");
  const byDebt = account.kind === "cr" && !(account.limit && account.limit > 0);
  const move = reconcileMove(checkFigure(snapshot), actual, byDebt);
  if (!move) return fail("Số đã khớp, không cần điều chỉnh.");
  const next = copy(data);
  if (input.how === "transfer") {
    const other = next.accounts.find((item) => item.id === input.otherAccountId);
    if (!other || other.id === account.id) return fail("Chọn tài khoản còn lại");
    if (other.kind === "sv") return fail("Không chuyển vào sổ tiết kiệm ở đây. Hãy dùng Chuyển khoản.");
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
  if (!category) return fail("Chọn danh mục");
  const list = listOf(next, input.scope, move.type === "t" ? "income" : "expense");
  if (!list.some((item) => item.name === category)) {
    if (category !== ADJUST_CATEGORY) return fail("Chọn danh mục");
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

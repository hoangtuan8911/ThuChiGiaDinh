export type AccountKind = "bank" | "ew" | "cash" | "cr";
export type TxType = "t" | "x" | "p";
/** Khoản chi sẽ mua lại sau một số tháng hoặc năm. */
export type RepeatUnit = "month" | "year";
export interface Repeat {
  every: number;
  unit: RepeatUnit;
}
export type Flow = "income" | "expense";
export type LedgerScope = "family" | "personal";
/** Dùng cho Báo cáo và Xuất PDF: thêm "all" để xem tổng cả hai sổ cộng lại. */
export type ReportScope = LedgerScope | "all";

export const SCOPE_LABEL: Record<LedgerScope, string> = {
  family: "Gia đình",
  personal: "Cá nhân",
};

export const REPORT_SCOPE_LABEL: Record<ReportScope, string> = {
  ...SCOPE_LABEL,
  all: "Tổng",
};

export interface Account {
  id: string;
  name: string;
  kind: AccountKind;
  /** bank/ew/cash: số dư ban đầu. cr: dư nợ ban đầu. */
  opening: number;
  /** Chỉ thẻ tín dụng. 0 hoặc thiếu = chưa đặt hạn mức. */
  limit?: number;
}

export interface Category {
  name: string;
  subs: string[];
  color?: string;
}

export interface Transaction {
  id: number;
  type: TxType;
  date: string;
  amount: number;
  category: string;
  sub?: string;
  accountId: string;
  toAccountId?: string;
  note?: string;
  /** Thứ tự trong cùng ngày. Thiếu thì lấy id. Số lớn hơn hiện phía trên. */
  order?: number;
  scope: LedgerScope;
  /** Chỉ khoản chi. Ví dụ 3 tháng/lần hoặc 2 năm/lần, tính từ ngày giao dịch. */
  repeat?: Repeat;
}

export interface Books {
  income: Category[];
  expense: Category[];
}

/** Một khoản dự tính, chưa ghi vào sổ. `every` là số tháng giữa hai lần, từ 1 đến 60. `start` là tháng lương của lần đầu. */
export interface PlanItem {
  id: number;
  name: string;
  amount: number;
  every: number;
  start: string;
  scope: LedgerScope;
}

/** Một bảng dự tính. Có thể lưu nhiều bảng và mở lại để sửa. */
export interface PlanTable {
  id: number;
  name: string;
  /** Thu dự kiến mỗi tháng lương, để thấy tháng nào chi vượt thu. */
  income: Record<LedgerScope, number>;
  items: PlanItem[];
}

export interface AppData {
  version: 3;
  categories: Record<LedgerScope, Books>;
  budgets: Record<LedgerScope, Record<string, number>>;
  accounts: Account[];
  transactions: Transaction[];
  planTables: PlanTable[];
  activePlanId: number;
  lastBackup?: string;
}

export type Tone = "ok" | "warn" | "bad" | "none";

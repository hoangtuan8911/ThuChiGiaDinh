export type AccountKind = "bank" | "ew" | "cash" | "cr" | "sv";
/** Lãi nhập gốc rồi đáo hạn, hoặc lãi trả về một tài khoản khác. */
export type SavingsInterest = "compound" | "payout";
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

/** Một sổ tiết kiệm, sinh ra khi chuyển tiền vào tài khoản tiết kiệm. */
export interface SavingsDeposit {
  id: number;
  /** Tài khoản tiết kiệm đang giữ tiền. */
  accountId: string;
  /** Chuyển khoản đã gửi tiền vào. */
  transferId: number;
  principal: number;
  /** Ngày bắt đầu kì hiện tại. */
  start: string;
  /** 3, 6, 9, 12 hoặc 24 tháng. */
  months: number;
  /** Lãi suất %/năm. */
  rate: number;
  interest: SavingsInterest;
  /** Tài khoản nhận lãi khi không nhập gốc. */
  payoutAccountId?: string;
  scope: LedgerScope;
  /** Ngày tất toán. Còn trống là sổ đang gửi. */
  closed?: string;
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

/** Lương gia đình đã cài. 0 = chưa cài mức đó. */
export interface FamilySalary {
  regular: number;
  bonus: number;
}

export interface AppData {
  version: 3;
  categories: Record<LedgerScope, Books>;
  budgets: Record<LedgerScope, Record<string, number>>;
  accounts: Account[];
  transactions: Transaction[];
  planTables: PlanTable[];
  activePlanId: number;
  deposits: SavingsDeposit[];
  lastBackup?: string;
  familySalary: FamilySalary;
}

export type Tone = "ok" | "warn" | "bad" | "none";

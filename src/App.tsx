import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import {
  accountSnapshots,
  accountStatement,
  statementLookback,
  statementPdfFilename,
  type StatementLookback,
  allCategories,
  backupAgeDays,
  categoryColor,
  categorySpend,
  formatRate,
  groupByWeek,
  isScheduledExpense,
  monthTotals,
  scheduledSpend,
  moveWithinDay,
  activePlanTable,
  cashOutlook,
  familySalaryAmount,
  isBonusSalaryMonth,
  checkFigure,
  comparesDebt,
  reconcileMove,
  type AccountStatement,
  type CashMonth,
  nextBuyDate,
  parseRepeat,
  planHits,
  planLabel,
  planYearTotals,
  recentAmounts,
  repeatLabel,
  SAVINGS_TERMS,
  savingsDue,
  savingsInterest,
  searchExpenses,
  type AccountSnapshot,
} from "./calc";
import { freshData } from "./defaults";
import fontUrl from "./fonts/Roboto-Regular.ttf?url";
import { getLang, reportScopeName, scopeName, setLang, tr, trCloud, useLang } from "./i18n";
import { editAmount, formatAmountTyping, formatDay, formatFullDay, formatSyncTime, formatVnd, isAmountDraft, ledgerMonthOf, monthBounds, monthLabel, monthRangeLabel, parseAmount, parseRate, shiftMonth, shortVnd, todayISO, viewingMonth } from "./money";
import {
  ADJUST_CATEGORY,
  addCategory,
  addSub,
  createPlanTable,
  deleteAccount,
  deleteCategory,
  deletePlan,
  deletePlanTable,
  duplicatePlanTable,
  deleteSub,
  deleteTransaction,
  moveTransaction,
  listOf,
  openPlanTable,
  renameCategory,
  renamePlanTable,
  renameSub,
  reconcileAccount,
  rollSavings,
  saveAccount,
  saveBudgets,
  saveFamilySalary,
  savePlan,
  setPlanIncome,
  settleSavings,
  saveSplitIncome,
  saveTransaction,
  setCategoryColor,
  type AccountInput,
  type Result,
} from "./mutate";
import { cloudConfig, currentEmail, pullBook, pushBook, readDirty, readReceiptImage, readStamp, signIn, signOut, signUp, writeDirty, writeStamp } from "./cloud";
import { fillFromReceipt, shrinkImage } from "./receipt";
import { RELEASES, VERSION, shortStamp } from "./releases";
import { cloudStatus, planSync } from "./cloudSync";
import { normalize } from "./migrate";
import { ReportSheet, type ReportExport } from "./report";
import { SOURCE } from "./source";
import { storageNotice } from "./browserNotice";
import { openingSwipe, swipeEdge, type ScreenEdge } from "./edge";
import { currentRevision, loadAppData, loadMirror, loadUndo, mirrorCurrent, rememberRevision, saveAppData, saveUndo } from "./storage";
import { SCOPE_LABEL, type Account, type AccountKind, type AppData, type FamilySalary, type Flow, type LedgerScope, type PlanItem, type Repeat, type ReportScope, type SavingsInterest, type Tone, type Transaction, type TxType } from "./types";

const KIND_ICON: Record<AccountKind, string> = { bank: "🏦", ew: "📱", cash: "💵", cr: "💳", sv: "🪙" };
/** Lúc build (Actions build khi đăng lên Pages), để biết trang đang mở là bản mới hay bản cũ còn kẹt trong cache. */
const BUILD_TIME = __BUILD_TIME__;

function helpArticles(): { title: string; body: string }[] {
  return [
  { title: tr("Hai sổ", "Two ledgers"), body: tr("Gạt trái là Gia đình (nền sáng), gạt phải là Cá nhân (nền tối). Trên điện thoại công tắc ở cuối màn hình. Trên máy tính công tắc ở đầu trang. Bấm đúng phía đang chọn thì không đổi. Mỗi sổ có danh mục cha, danh mục con, ngân sách và giao dịch riêng. Số dư tài khoản là số chung của cả hai sổ.", "Left is Family (light). Right is Personal (dark). On a phone the switch sits at the bottom. On a computer it sits in the header. Tapping the side that is already selected does nothing. Each ledger has its own categories, budgets and entries. Account balances are shared.") },
  { title: tr("Mở menu", "Open the menu"), body: tr("Trên điện thoại, vuốt từ mép trái hoặc mép phải vào trong, hoặc bấm ☰ Menu. Trên máy tính, menu nằm sẵn ở cột trái. Nút ↻ ở đầu trang tải lại app — hữu khi mở từ bookmark hoặc icon Màn hình chính.", "On a phone, swipe in from the left or right edge, or tap Menu. On a computer the menu is the left column. The refresh button at the top reloads the app — useful from a bookmark or Home Screen icon.") },
  { title: tr("Sẽ mua lại", "Buy again"), body: tr("Trên khoản chi, bật Sẽ mua lại rồi chọn số tháng (từ 1 đến 11) hoặc số năm (từ 1 đến 5). Không bắt buộc. Khoản cũ bấm vào để sửa cũng được, cả sổ Gia đình lẫn Cá nhân. Báo cáo có mục Cần mua lại để xem lần tới và ước tính 12 tháng. Sổ vẫn chỉ ghi một lần.", "On an expense, turn on Buy again and pick 1 to 11 months or 1 to 5 years. Optional. Old entries can be edited too, on either ledger. The report lists the next date and a 12-month estimate. The ledger still stores the purchase once.") },
  { title: tr("Nhập liệu ngay trên trang chủ", "Enter it on the home page"), body: tr("Form khóa sau mỗi lần lưu hoặc sửa xong. Bấm Thu, Chi hoặc Chuyển thì mới nhập được khoản tiếp. Chọn danh mục và tài khoản trước. Số tiền ở cuối, tự có dấu chấm phần nghìn. Các số đã nhập của danh mục đó hiện phía trên ô tiền, bấm để điền lại. Vẫn gõ được 50k hoặc 1,5tr. Nếu ngày chi sau hôm nay, khoản là dự kiến: đã ghi vào sổ nhưng chưa trừ tài khoản. Đến đúng ngày đó mới trừ.", "The form locks after every save or edit. Tap Income, Expense or Transfer before the next entry. Pick the category and account first. The amount is last and adds thousand dots. Amounts used for that category sit above the field; tap one to fill it again. 50k and 1.5tr still work. An expense dated after today is planned: it is in the ledger but not taken from the account until that day.") },
  { title: tr("Nhập chi từ ảnh", "Expense from a photo"), body: tr("Đăng nhập Mây trước. Bấm 📷 Chọn từ ảnh ở góc dưới bên phải (máy tính: trên đầu trang) và chọn ảnh biên lai chuyển khoản (MoMo, ngân hàng…). AI đọc số tiền, ngày, giờ, người nhận, nội dung, gợi ý danh mục, danh mục con và tài khoản. Ảnh đơn hàng (Shopee, Lazada…) thì ghi chú chỉ là tên sản phẩm. Ô nền vàng là ô AI điền: xem lại, sửa nếu sai, rồi bấm Lưu. App không tự lưu. Nếu người nhận là chính chủ sổ, form chuyển sang Chuyển để anh chọn tài khoản nhận.", "Sign in to the cloud first. Tap From a photo at the bottom right (on a computer: in the header) and pick a transfer receipt. AI reads the amount, date, time, recipient and message, and suggests a category and account. Yellow fields were filled by AI: check them, fix any mistakes, then save. Nothing is saved automatically. If the recipient is the ledger owner, the form switches to Transfer so you can pick the receiving account.") },
  { title: tr("Chia lương", "Split pay"), body: tr("Bấm Thu, rồi Chia lương hai sổ. Nếu đã cài Lương gia đình trong Menu → Sổ, nhập Tổng thu: phần Gia đình lấy mức tháng thường hoặc tháng thưởng quý (1, 4, 7, 10, 12 theo tháng sổ), phần còn lại là Cá nhân. Vẫn sửa được trước khi lưu. Chưa cài thì nhập từng phần như trước. Tiền trong tài khoản tăng bằng tổng, chỉ một lần.", "Choose Income, then Split pay across both ledgers. If Family salary is set under Menu → Ledger, enter the Total: the Family share is the regular or quarterly-bonus amount (months 1, 4, 7, 10, 12 of the ledger month), and the rest is Personal. You can still edit before saving. Until it is set, enter each share as before. The account goes up by the total, once.") },
  { title: tr("Sửa, xóa, sắp xếp", "Edit, delete, reorder"), body: tr("Giao dịch của tuần này hiện ngay. Các tuần khác chỉ còn một dòng tổng thu và tổng chi, bấm Xem để mở. Chạm dòng không sửa. Bấm nút Sửa cạnh ▲ ▼, rồi Đồng ý, form mới mở. Lưu hoặc hủy xong thì form khóa lại. ▲ ▼ đổi chỗ với giao dịch liền kề trong cùng ngày. Nút Chuyển sang Cá nhân hoặc Gia đình đưa khoản đó sang sổ kia, kể cả khoản đã nhập từ trước.", "This week’s entries show at once. Other weeks are one income and expense line; tap Show to open them. Tapping the row does not edit. Tap Edit beside ▲ ▼, then Yes, and the form opens. Saving or canceling locks the form again. ▲ ▼ swaps it with the next entry on the same day. Move to Personal or Family sends it to the other ledger, including old entries.") },
  { title: tr("Tìm khoản đã chi", "Find an expense"), body: tr("Bấm Tìm ở mục Giao dịch, hoặc mở Menu rồi chọn Tìm khoản đã chi. Gõ số tiền để xem khoản chi đó đã ghi chưa. Chọn Gia đình, Cá nhân, hoặc Cả hai. Bấm một dòng rồi Đồng ý thì mới mở ra sửa.", "Tap Find under Entries, or open the menu and choose Find an expense. Type the amount to see if it was recorded. Pick Family, Personal, or Both. Tap a row and confirm before it opens for editing.") },
  { title: tr("Chuyển tháng", "Change month"), body: tr("Nút ◀ ▶ đổi tháng đang xem. Cả sổ Gia đình và Cá nhân tính một tháng từ ngày 25 tháng trước đến ngày 24. Lương về sớm vào ngày 23 hoặc 24 vẫn tính vào tháng mới, không rơi xuống tháng trước. Từ ngày 25 thì đang ở tháng kế. Số dư tài khoản là số đến hiện tại, không phụ thuộc tháng.", "◀ ▶ changes the month. Both ledgers run from the 25th of the previous month through the 24th. Pay on the 23rd or 24th still counts in the new month. From the 25th you are in the next month. Balances are up to today and do not follow the month.") },
  { title: tr("Tổng thu chi và số dư", "Totals and balances"), body: tr("Mở Menu rồi chọn Tổng thu chi hoặc Số dư tài khoản. Tổng thu chi theo tháng đang xem và sổ đang chọn. Số dư tài khoản là số đến hiện tại, dùng chung cho cả hai sổ. Bấm một tài khoản để xem sao kê kiểu ngân hàng: đầu kỳ, từng dòng vào/ra của cả hai sổ, cuối kỳ, và Xuất PDF. Trong Số dư, mục Đối soát hiện số sổ và hạn mức khả dụng của thẻ. Nhập số thật. Số thật ít hơn thì ghi chi vào một danh mục, hoặc chuyển sang tài khoản khác. Số thật nhiều hơn thì ghi thu, hoặc chuyển từ tài khoản khác vào. Phần lệch là cả một khoản, không tách từng món đã quên.", "Open the menu and choose Income and expense or Balances. Totals follow the month and ledger you are viewing. Balances are up to today and shared. Tap an account for a bank-style statement: opening balance, each in/out line from both ledgers, closing balance, and Export PDF. Under Balances, Reconcile shows the book figure and the card’s available limit. Type the real figure. If it is lower, record an expense or a transfer out. If it is higher, record income or a transfer in. The gap is one entry, not each forgotten item.") },
  { title: tr("Danh mục", "Categories"), body: tr("Mỗi sổ có danh mục riêng. Thêm, đổi tên, đổi màu, xóa danh mục cha và danh mục con của sổ đang chọn. Đổi tên cập nhật giao dịch cũ và ngân sách của sổ đó. Xóa danh mục không xóa giao dịch cũ.", "Each ledger has its own categories. Add, rename, recolor or delete parent and child categories for the ledger you are viewing. Renaming updates old entries and that ledger’s budget. Deleting a category does not delete old entries.") },
  { title: tr("Tài khoản", "Accounts"), body: tr("Ngân hàng, ví điện tử, tiền mặt, thẻ tín dụng và tiết kiệm. Thẻ nhập dư nợ ban đầu và hạn mức. Khả dụng = hạn mức − dư nợ, không cộng vào số dư các tài khoản khác. Tiết kiệm để số dư ban đầu bằng 0, tiền vào bằng chuyển khoản. Tài khoản đã có giao dịch thì không xóa được.", "Bank, e-wallet, cash, credit card and savings. A card has an opening balance owed and a limit. Available = limit − owed, and is not added to the other balances. Leave a savings opening balance at 0; money goes in by transfer. An account with entries cannot be deleted.") },
  { title: tr("Chuyển khoản", "Transfers"), body: tr("Dùng để trả thẻ hoặc chuyển giữa các tài khoản. Không tính là thu hay chi. Chuyển vào tiết kiệm thì chọn kì hạn, lãi suất mỗi năm, và lãi nhập gốc hay trả về tài khoản khác. App tự chia lãi suất cho 12 tháng. Sau ngày đáo hạn, mở app là lãi được ghi và sổ tự đáo hạn. Đúng ngày đáo hạn thì chưa tự ghi, để còn tất toán. Rút sớm thì vào Số dư, bấm Tất toán, nhập tài khoản nhận và số lãi ngân hàng báo.", "Use this to pay a card or move money between accounts. It is not income or expense. A transfer into savings needs a term, a yearly rate, and whether interest compounds or pays out to another account. The app splits the rate across 12 months. After the due date, opening the app posts the interest and closes the term. On the due date itself it waits, so you can still settle early. To withdraw early, open Balances, tap Settle, and enter the account and the interest the bank reported.") },
  { title: tr("Ngân sách", "Budget"), body: tr("Hạn mức chi mỗi tháng cho từng danh mục cha của sổ đang chọn. Dưới 80% bình thường, từ 80% đến 100% là Sát mức (cam), trên 100% là VƯỢT (đỏ).", "A monthly spending limit for each parent category of the ledger you are viewing. Under 80% is normal, 80% to 100% is Near limit (amber), over 100% is OVER (red).") },
  { title: tr("Cảnh báo màu", "Color warnings"), body: tr("Chi/Thu từ 90% tô cam, trên 100% tô đỏ. Còn lại âm và số dư âm có dấu ⚠. Thẻ còn dưới 20% hạn mức thì cam, âm thì đỏ.", "Expense over income turns amber from 90% and red over 100%. A negative remainder or balance shows ⚠. A card under 20% of its limit is amber, and red if it goes negative.") },
  { title: tr("Báo cáo", "Reports"), body: tr("Mở Menu rồi chọn Báo cáo. Chọn sổ Gia đình, Cá nhân, hoặc Tổng để xem cả hai sổ cộng lại. Theo tháng vẽ thu chi từng ngày. Theo khoảng vẽ từng tháng. Theo ngày chọn từ một ngày đến một ngày và cộng đúng khoảng đó. Bấm Xuất PDF để in báo cáo đang xem. Chuyển khoản không tính.", "Open the menu and choose Reports. Pick Family, Personal, or Combined. By month draws each day. By range draws each month. By date adds up exactly the dates you pick. Export PDF prints the report you are viewing. Transfers are not counted.") },
  { title: tr("Khoản sẽ chi", "Planned spending"), body: tr("Mở Menu, chọn Khoản sẽ chi. Ghi khoản hằng tháng, hoặc sau một số tháng hay một số năm, tối đa 5 năm. Chọn tháng bắt đầu để khoản không rơi vào tháng khác. Nhập thu dự kiến để thấy tháng nào chi nhiều và tháng nào chi vượt thu. Biểu đồ cột và đường nối cho thấy số chi từng tháng, để nhìn mức tăng giảm. Xuất PDF cũng vẽ biểu đồ đó, kèm số tiền từng tháng. Lưu được nhiều bảng, mở lại để sửa. Chưa ghi vào sổ và chưa trừ số dư. Khác với Sẽ mua lại trên từng khoản chi.", "Open the menu and choose Planned spending. Record a monthly item, or one every few months or years, up to 5 years. Pick the start month so it lands in the right month. Enter planned income to see heavy months and months over income. The columns and the line show each month’s expense. The PDF draws the same chart with the amounts. You can keep several tables. Nothing is posted and nothing is taken from the balance. This is separate from Buy again on a single expense.") },
  { title: tr("Xuất PDF", "Export PDF"), body: tr("Trong Báo cáo bấm Xuất PDF để in phần đang xem. Menu vẫn có Xuất PDF: chọn sổ, Thu + Chi hoặc Chỉ chi, có in số dư hay không, in tháng đang xem hoặc thêm các tháng trước (tối đa 6). Biểu đồ cột của bản đó vẫn là 12 tháng, nét đứt là chi trung bình.", "In Reports, Export PDF prints what you are viewing. The menu also has Export PDF: pick the ledger, In + Out or Expenses only, whether to include balances, and this month or up to 6 earlier months. That chart is still 12 months, and the dashed line is average expense.") },
  { title: tr("Dữ liệu trên Supabase", "Data on Supabase"), body: tr("Sổ được lưu trên Supabase. Icon mây ở đầu trang: mây gạch chéo là mất kết nối, mây thường là đang nối. Dòng chữ bên cạnh cho biết lần đồng bộ gần nhất. Mất mạng thì máy vẫn giữ sổ và đẩy lên khi có mạng lại. Mở Menu rồi chọn Mây để đăng nhập. Cùng email trên điện thoại khác thì dùng chung một sổ.", "The ledger is stored on Supabase. The cloud icon in the header is crossed out when disconnected and plain when connected. The line beside it is the last sync. Offline, the device keeps the book and sends it when the network returns. Open the menu and choose Cloud to sign in. The same email on another phone shares this book.") },
  { title: tr("Dữ liệu nằm trên máy này", "Data stays on this device"), body: tr("Khi chưa đăng nhập Mây, app không gửi số liệu đi đâu. Vẫn có thể mở Menu, chọn Sao lưu ra file JSON rồi Khôi phục trên máy kia.", "Until you sign in to the cloud, the app sends nothing away. You can still open the menu, back up a JSON file, and restore it on the other device.") },
  { title: tr("Xóa toàn bộ dữ liệu", "Delete all data"), body: tr("Mở Menu, chọn Xóa toàn bộ dữ liệu để xóa hết giao dịch, danh mục, tài khoản và ngân sách, bắt đầu nhập lại từ đầu. Bản đang dùng vẫn được giữ để Hoàn tác nếu bấm nhầm. Nếu đang đăng nhập Mây, sổ trên mây cũng bị xóa theo. Nên Sao lưu trước khi xóa.", "Open the menu and choose Delete all data to clear entries, categories, accounts and budgets and start over. The current copy is kept so you can undo. If you are signed in to the cloud, that copy is deleted too. Back up first.") },
  { title: tr("Dữ liệu có thể mất", "Data can be missing"), body: tr("Trên iPhone, Chrome, Safari và icon Màn hình chính là ba sổ khác nhau. Sổ nhập trong Chrome không hiện khi mở icon. Muốn đưa sang icon: trong Chrome mở Menu, bấm Sao lưu, mở icon, mở Menu, bấm Khôi phục. Sau đó chỉ nhập ở một chỗ. Tab Riêng tư, Zalo hoặc Facebook cũng là sổ khác.", "On an iPhone, Chrome, Safari and the Home Screen icon are three different books. What you enter in Chrome does not show on the icon. To move it: in Chrome open the menu, back up, open the icon, open the menu, and restore. After that, enter data in one place only. A private tab, Zalo or Facebook is another book too.") },
  { title: tr("Xem mã nguồn", "View the source"), body: tr("Nhấn Ctrl+Alt+T, hoặc chạm ba lần vào tiêu đề.", "Press Ctrl+Alt+T, or tap the title three times.") },
  ];
}

type Dialog =
  | { kind: "msg"; text: string }
  | { kind: "yes"; text: string; onYes: () => void }
  | { kind: "ask"; title: string; onOk: (value: string) => void }
  | { kind: "accounts" }
  | { kind: "account"; id?: string }
  | { kind: "cats"; flow: Flow }
  | { kind: "budgets" }
  | { kind: "salary" }
  | { kind: "report" }
  | { kind: "pdf" }
  | { kind: "help" }
  | { kind: "news" }
  | { kind: "menu"; side?: ScreenEdge }
  | { kind: "find" }
  | { kind: "plans" }
  | { kind: "totals" }
  | { kind: "balances" }
  | { kind: "statement"; accountId: string }
  | { kind: "source" }
  | { kind: "cloud" }
  | { kind: "cloud-pick"; remote: AppData; updatedAt: string };

const loaded = loadAppData();
const opened = rollSavings(loaded.data, todayISO());

export function App() {
  useLang();
  const [data, setData] = useState<AppData>(opened);
  const dataRef = useRef(data);
  const [saveError, setSaveError] = useState<string | null>(loaded.error);
  const [month, setMonth] = useState(() => viewingMonth(new Date()));
  const [scope, setScope] = useState<LedgerScope>(readScope);
  const [hasUndo, setHasUndo] = useState(() => loadUndo() !== null);
  const [storageEnv] = useState(() => readStorageEnv());
  const storageWarning = storageNotice({ ...storageEnv, hasEntries: data.transactions.length > 0 });
  const [dialogs, setDialogs] = useState<Dialog[]>([]);
  const [catsOpen, setCatsOpen] = useState(false);
  const [showBook, setShowBook] = useState(false);
  const [statusOpen, setStatusOpen] = useState(false);
  const [weekOpen, setWeekOpen] = useState<Record<string, boolean>>({});
  const [editing, setEditing] = useState<number | null>(null);
  const [entryOpen, setEntryOpen] = useState(false);
  const [type, setType] = useState<TxType>("x");
  const [rememberedType, setRememberedType] = useState<TxType>("x");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayISO);
  const [category, setCategory] = useState("Ăn uống");
  const [sub, setSub] = useState("");
  const [accountId, setAccountId] = useState("");
  const [toAccountId, setToAccountId] = useState("");
  const [note, setNote] = useState("");
  const [repeat, setRepeat] = useState<Repeat | null>(null);
  const [termMonths, setTermMonths] = useState(6);
  const [rateText, setRateText] = useState("");
  const [interestMode, setInterestMode] = useState<SavingsInterest>("compound");
  const [payoutId, setPayoutId] = useState("");
  const [split, setSplit] = useState(false);
  const [familyAmount, setFamilyAmount] = useState("");
  const [personalAmount, setPersonalAmount] = useState("");
  const [splitPayTotal, setSplitPayTotal] = useState("");
  const [familyShareTouched, setFamilyShareTouched] = useState(false);
  const [personalShareTouched, setPersonalShareTouched] = useState(false);
  const [familyCategory, setFamilyCategory] = useState("Lương");
  const [personalCategory, setPersonalCategory] = useState("Lương");
  const formRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const photoRef = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  /** Các ô AI vừa điền từ ảnh, tô nền vàng để anh xem lại. */
  const [aiFilled, setAiFilled] = useState<string[]>([]);
  const taps = useRef<number[]>([]);
  const mirrorChecked = useRef(false);
  const cloudReady = useRef(false);
  const uploadGen = useRef(0);
  const saveErrorRef = useRef(saveError);
  saveErrorRef.current = saveError;
  const [cloudEmail, setCloudEmail] = useState<string | null>(null);
  const [cloudOnline, setCloudOnline] = useState(() => navigator.onLine);
  const [cloudSyncing, setCloudSyncing] = useState(() => cloudConfig() !== null);
  const [cloudFailed, setCloudFailed] = useState(false);
  const [syncedAt, setSyncedAt] = useState<string | null>(() => readStamp());
  const cloudBusy = useRef(false);
  const dialogsRef = useRef(dialogs);
  dialogsRef.current = dialogs;

  useEffect(() => {
    let tracking: { x: number; y: number; side: ScreenEdge } | null = null;
    let swallowClick = false;
    let swallowTimer = 0;

    function onStart(event: TouchEvent) {
      if (window.matchMedia("(min-width: 980px)").matches) return;
      if (event.touches.length !== 1 || dialogsRef.current.length > 0) {
        tracking = null;
        return;
      }
      const touch = event.touches[0];
      const side = swipeEdge(touch.clientX, window.innerWidth);
      if (!side || (event.target instanceof Element && event.target.closest("input, textarea, select, button, a"))) {
        tracking = null;
        return;
      }
      tracking = { x: touch.clientX, y: touch.clientY, side };
    }

    function onMove(event: TouchEvent) {
      if (!tracking || event.touches.length !== 1) return;
      const touch = event.touches[0];
      const dx = touch.clientX - tracking.x;
      const dy = touch.clientY - tracking.y;
      const inward = tracking.side === "left" ? dx : -dx;
      if (inward > 12 && Math.abs(dx) > Math.abs(dy)) event.preventDefault();
      const side = openingSwipe({
        startX: tracking.x,
        startY: tracking.y,
        x: touch.clientX,
        y: touch.clientY,
        width: window.innerWidth,
      });
      if (!side) return;
      tracking = null;
      swallowClick = true;
      window.clearTimeout(swallowTimer);
      swallowTimer = window.setTimeout(() => { swallowClick = false; }, 350);
      setDialogs((list) => (list.length > 0 ? list : [...list, { kind: "menu", side }]));
    }

    function onEnd() {
      tracking = null;
    }

    function onClick(event: MouseEvent) {
      if (!swallowClick) return;
      swallowClick = false;
      event.preventDefault();
      event.stopPropagation();
    }

    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: false });
    window.addEventListener("touchend", onEnd);
    window.addEventListener("touchcancel", onEnd);
    window.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
      window.removeEventListener("touchcancel", onEnd);
      window.removeEventListener("click", onClick, true);
      window.clearTimeout(swallowTimer);
    };
  }, []);

  function commit(next: AppData) {
    const rolled = rollSavings(next, todayISO());
    dataRef.current = rolled;
    setData(rolled);
    setSaveError(saveAppData(rolled));
    writeDirty(true);
    if (cloudReady.current) void uploadCurrent();
  }

  function adoptRemote(book: AppData, updatedAt: string) {
    const rolled = rollSavings(book, todayISO());
    dataRef.current = rolled;
    setData(rolled);
    setSaveError(saveAppData(rolled));
    writeStamp(updatedAt);
    writeDirty(rolled !== book);
    setSyncedAt(updatedAt);
    setCloudFailed(false);
    if (rolled !== book && cloudReady.current) void uploadCurrent();
  }

  function markCloudDown() {
    setCloudFailed(true);
    setCloudSyncing(false);
  }

  async function uploadCurrent(quiet = false): Promise<string | null> {
    if (!cloudConfig() || !(await currentEmail())) return null;
    if (!navigator.onLine) {
      markCloudDown();
      return tr("Mất kết nối Supabase.", "Supabase disconnected.");
    }
    if (!quiet) setCloudSyncing(true);
    const gen = ++uploadGen.current;
    const snapshot = dataRef.current;
    let result: Awaited<ReturnType<typeof pushBook>>;
    try {
      result = await pushBook(snapshot);
    } catch {
      if (gen !== uploadGen.current) return null;
      markCloudDown();
      return tr("Mất kết nối Supabase.", "Supabase disconnected.");
    }
    if (gen !== uploadGen.current) return null;
    if (!quiet) setCloudSyncing(false);
    if (!result.ok) {
      markCloudDown();
      return result.error;
    }
    writeStamp(result.updatedAt);
    setSyncedAt(result.updatedAt);
    setCloudFailed(false);
    if (dataRef.current === snapshot) writeDirty(false);
    return null;
  }

  async function syncFromCloud(quiet = false): Promise<string | null> {
    if (cloudBusy.current) return null;
    if (!cloudConfig()) {
      setCloudSyncing(false);
      return null;
    }
    const email = await currentEmail();
    setCloudEmail(email);
    if (!email) {
      setCloudSyncing(false);
      return null;
    }
    if (!navigator.onLine) {
      markCloudDown();
      return tr("Mất kết nối Supabase.", "Supabase disconnected.");
    }
    cloudBusy.current = true;
    if (!quiet) setCloudSyncing(true);
    try {
      const pulled = await pullBook();
      if (!pulled.ok) {
        markCloudDown();
        return pulled.error;
      }
      const remote = pulled.remote;
      const action = planSync({
        localCount: dataRef.current.transactions.length,
        remote: remote ? { updatedAt: remote.updatedAt, count: remote.book.transactions.length } : null,
        syncedAt: readStamp(),
        dirty: readDirty(),
      });
      if (action === "download" && remote) adoptRemote(remote.book, remote.updatedAt);
      if (action === "upload") {
        const error = await uploadCurrent(quiet);
        if (error) return error;
        if (readDirty()) return uploadCurrent(quiet);
      }
      if (action === "ask" && remote) {
        setDialogs((list) => (list.some((item) => item.kind === "cloud-pick") ? list : [...list, { kind: "cloud-pick", remote: remote.book, updatedAt: remote.updatedAt }]));
      }
      if (action !== "upload") {
        setCloudFailed(false);
        setSyncedAt(readStamp());
      }
      return null;
    } catch {
      markCloudDown();
      return tr("Mất kết nối Supabase.", "Supabase disconnected.");
    } finally {
      cloudBusy.current = false;
      if (!quiet) setCloudSyncing(false);
    }
  }

  function push(dialog: Dialog) {
    setDialogs((list) => [...list, dialog]);
  }

  function pop() {
    setDialogs((list) => list.slice(0, -1));
  }

  function apply(result: Result) {
    if (!result.ok) {
      push({ kind: "msg", text: result.error });
      return;
    }
    commit(result.data);
  }

  useEffect(() => {
    // Safari trên iPhone tô vùng giờ/pin theo theme-color: để cùng màu đầu trang của sổ đang mở.
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", scope === "family" ? "#166534" : "#c2410c");
  }, [scope]);

  useEffect(() => {
    if (opened === loaded.data) return;
    setSaveError(saveAppData(opened));
    writeDirty(true);
  }, []);

  useEffect(() => {
    let cancel = false;
    void loadMirror().then(async (mirror) => {
      if (cancel) return;
      if (mirror && mirror.revision > currentRevision()) {
        rememberRevision(mirror.revision);
        commit(mirror.data);
      } else if (!saveErrorRef.current) {
        void mirrorCurrent(dataRef.current);
      }
      mirrorChecked.current = true;
      const email = await currentEmail();
      if (cancel) return;
      setCloudEmail(email);
      if (email) await syncFromCloud();
      else setCloudSyncing(false);
      cloudReady.current = true;
      if (readDirty() && email) await uploadCurrent();
    });
    const flush = () => {
      if (!mirrorChecked.current) return;
      saveAppData(dataRef.current);
    };
    const onHide = () => {
      if (document.visibilityState === "hidden") flush();
      else void syncFromCloud(true);
    };
    const onOnline = () => {
      setCloudOnline(true);
      void syncFromCloud();
    };
    const onOffline = () => setCloudOnline(false);
    const timer = window.setInterval(() => {
      if (document.visibilityState !== "visible" || !navigator.onLine) return;
      void syncFromCloud(true);
    }, 30000);
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    void navigator.storage?.persist?.();
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey && event.altKey && event.key.toLowerCase() === "t") {
        event.preventDefault();
        setDialogs((list) => [...list, { kind: "source" }]);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      cancel = true;
      window.clearInterval(timer);
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  function openFound(tx: Transaction) {
    pop();
    if (tx.scope !== scope) {
      setScope(tx.scope);
      try {
        localStorage.setItem(SCOPE_KEY, tx.scope);
      } catch {
        /* Máy không cho ghi thì chỉ đổi trong phiên này. */
      }
    }
    askEdit(tx);
  }

  function chooseScope(next: LedgerScope) {
    if (next === scope) return;
    setScope(next);
    try {
      localStorage.setItem(SCOPE_KEY, next);
    } catch {
      /* Máy không cho ghi thì chỉ đổi trong phiên này. */
    }
    lockEntry(dataRef.current, next);
  }

  /** Nguồn tiền không có giá trị mặc định: bắt chọn lại mỗi lần để tránh lỡ tay chọn nhầm tài khoản. */
  function blank(nextType: TxType, book: AppData, nextScope: LedgerScope = scope) {
    setEditing(null);
    setType(nextType);
    setAmount("");
    setDate(todayISO());
    setNote("");
    setRepeat(null);
    setTermMonths(6);
    setRateText("");
    setInterestMode("compound");
    setPayoutId("");
    const names = nextType === "p" ? [] : listOf(book, nextScope, nextType === "t" ? "income" : "expense").map((item) => item.name);
    setCategory(names[0] ?? "");
    setSub("");
    setAccountId("");
    setToAccountId("");
    setSplit(false);
    setFamilyAmount("");
    setPersonalAmount("");
    setSplitPayTotal("");
    setFamilyShareTouched(false);
    setPersonalShareTouched(false);
    setAiFilled([]);
  }

  function lockEntry(book: AppData = dataRef.current, nextScope: LedgerScope = scope) {
    blank(rememberedType, book, nextScope);
    setEntryOpen(false);
  }

  function chooseType(next: TxType) {
    if (!entryOpen && editing === null) {
      setEntryOpen(true);
      blank(next, dataRef.current);
      setRememberedType(next);
      return;
    }
    setEntryOpen(true);
    setType(next);
    if (next !== "t") setSplit(false);
    if (editing === null) setRememberedType(next);
    const selected = dataRef.current.accounts.find((account) => account.id === accountId);
    if (selected?.kind === "sv") setAccountId("");
    if (next === "p") return;
    const flow: Flow = next === "t" ? "income" : "expense";
    const names = listOf(dataRef.current, scope, flow).map((item) => item.name);
    const picked = names.includes(category) ? category : (names[0] ?? "");
    const parent = listOf(dataRef.current, scope, flow).find((item) => item.name === picked);
    setCategory(picked);
    setSub(parent?.subs.includes(sub) ? sub : "");
  }

  async function onPhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setReading(true);
    try {
      const image = await shrinkImage(file);
      const names = listOf(dataRef.current, scope, "expense").map((item) => ({ name: item.name, subs: item.subs }));
      const result = await readReceiptImage(image.data, image.mime, names);
      if (!result.ok) {
        push({ kind: "msg", text: result.error });
        return;
      }
      const fill = fillFromReceipt(result.read, dataRef.current.accounts, names, dataRef.current.transactions);
      const filled: string[] = [];
      // Nút nằm ở thanh dưới: mở form trống trước rồi mới điền, kể cả khi form đang khóa hay đang ở Thu/Chuyển.
      blank(fill.type, dataRef.current);
      setEntryOpen(true);
      formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      if (fill.amount) { setAmount(fill.amount); filled.push("amount"); }
      if (fill.date) { setDate(fill.date); filled.push("date"); }
      if (fill.note) { setNote(fill.note); filled.push("note"); }
      if (fill.category) { setCategory(fill.category); setSub(fill.sub); filled.push("category"); }
      if (fill.sub) filled.push("sub");
      if (fill.accountId) { setAccountId(fill.accountId); filled.push("account"); }
      setAiFilled(filled);
    } catch {
      push({ kind: "msg", text: tr("Không mở được ảnh này.", "Could not open this image.") });
    } finally {
      setReading(false);
    }
  }

  function askEdit(tx: Transaction) {
    const title = `${tx.category}${tx.sub ? ` › ${tx.sub}` : ""}`;
    push({
      kind: "yes",
      text: tr(`Sửa ${title} · ${formatVnd(tx.amount)}?`, `Edit ${title} · ${formatVnd(tx.amount)}?`),
      onYes: () => beginEdit(tx),
    });
  }

  function beginEdit(tx: Transaction) {
    setEntryOpen(true);
    setEditing(tx.id);
    setType(tx.type);
    setAmount(formatAmountTyping(String(tx.amount)));
    setDate(tx.date);
    setCategory(tx.category);
    setSub(tx.sub ?? "");
    setAccountId(tx.accountId);
    setToAccountId(tx.toAccountId || "");
    setNote(tx.note ?? "");
    setRepeat(tx.type === "x" ? parseRepeat(tx.repeat) ?? null : null);
    const deposit = (dataRef.current.deposits ?? []).find((item) => item.transferId === tx.id);
    setTermMonths(deposit?.months ?? 6);
    setRateText(deposit ? String(deposit.rate).replace(".", ",") : "");
    setInterestMode(deposit?.interest ?? "compound");
    setPayoutId(deposit?.payoutAccountId ?? "");
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function toggleSplit() {
    if (!split) {
      const family = incomeName(dataRef.current, "family");
      setFamilyCategory(family);
      setPersonalCategory(incomeName(dataRef.current, "personal"));
      setFamilyShareTouched(false);
      setPersonalShareTouched(false);
      applySalarySplit(splitPayTotal, date, family, false, false);
    }
    setSplit((on) => !on);
  }

  function applySalarySplit(totalText: string, onDate: string, familyCat: string, familyTouched: boolean, personalTouched: boolean) {
    const preset = familyCat === "Lương" ? familySalaryAmount(dataRef.current.familySalary, onDate) : null;
    if (preset === null) return;
    if (!familyTouched) setFamilyAmount(formatAmountTyping(String(preset)));
    const family = familyTouched ? (parseAmount(familyAmount) ?? 0) : preset;
    if (personalTouched) return;
    const total = parseAmount(totalText);
    if (total === null) return;
    const rest = total - family;
    setPersonalAmount(rest >= 0 ? formatAmountTyping(String(rest)) : "");
  }

  function onSave() {
    if (type === "t" && editing === null && split) {
      const family = parseAmount(familyAmount) ?? 0;
      const total = parseAmount(splitPayTotal);
      if (salaryAuto && (total === null || total < family)) {
        push({ kind: "msg", text: tr("Tổng nhỏ hơn lương gia đình.", "The total is less than the family salary.") });
        return;
      }
      const result = saveSplitIncome(dataRef.current, {
        familyAmount,
        personalAmount: personalAmount.trim() === "" && salaryAuto ? "0" : personalAmount,
        familyCategory,
        personalCategory,
        accountId,
        date,
        note,
      });
      if (!result.ok) {
        push({ kind: "msg", text: result.error });
        return;
      }
      commit(result.data);
      setMonth(ledgerMonthOf(date, "t"));
      lockEntry(result.data);
      return;
    }
    const result = saveTransaction(dataRef.current, {
      id: editing ?? undefined,
      type,
      amountText: amount,
      date,
      category,
      sub,
      accountId,
      toAccountId,
      note,
      scope,
      repeat: type === "x" ? repeat : null,
      savings: type === "p" && dataRef.current.accounts.find((account) => account.id === toAccountId)?.kind === "sv"
        ? { months: termMonths, rateText, interest: interestMode, payoutAccountId: payoutId }
        : null,
    });
    if (!result.ok) {
      push({ kind: "msg", text: result.error });
      return;
    }
    commit(result.data);
    setMonth(ledgerMonthOf(date, type));
    lockEntry(result.data);
  }

  function move(id: number, direction: -1 | 1) {
    const current = dataRef.current;
    commit({ ...current, transactions: moveWithinDay(current.transactions, id, direction) });
  }

  function moveScope(id: number) {
    const nextScope: LedgerScope = scope === "family" ? "personal" : "family";
    const next = moveTransaction(dataRef.current, id, nextScope);
    commit(next);
    if (editing === id) lockEntry(next, scope);
  }

  async function backup() {
    const payload = JSON.stringify(dataRef.current, null, 2);
    const blob = new Blob([payload], { type: "application/json" });
    const filename = `thu-chi-backup-${todayISO()}.json`;
    const file = new File([blob], filename, { type: "application/json" });
    if (canShareFile(file)) {
      try {
        await navigator.share({ files: [file], title: tr("Sao lưu Thu Chi Gia Đình", "Thu Chi Gia Đình backup") });
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
        downloadBlob(blob, filename);
      }
    } else {
      downloadBlob(blob, filename);
    }
    commit({ ...dataRef.current, lastBackup: todayISO() });
  }

  async function onRestoreFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const next = normalize(JSON.parse(await file.text()) as unknown);
      if (!next) {
        push({ kind: "msg", text: tr("File không đúng định dạng sổ thu chi.", "This file is not a ledger backup.") });
        return;
      }
      push({
        kind: "yes",
        text: tr("Khôi phục sẽ ghi đè sổ hiện tại. Bản đang dùng được giữ lại để hoàn tác.", "Restore replaces the current ledger. The current copy is kept so you can undo."),
        onYes: () => {
          saveUndo(dataRef.current);
          setHasUndo(true);
          commit(next);
          lockEntry(next);
        },
      });
    } catch {
      push({ kind: "msg", text: tr("Không đọc được file.", "Could not read the file.") });
    }
  }

  function resetAllData() {
    push({
      kind: "yes",
      text: tr("Xóa toàn bộ dữ liệu (giao dịch, danh mục, tài khoản, ngân sách, khoản sẽ chi, sổ tiết kiệm) để nhập lại từ đầu? Bản đang dùng được giữ lại để hoàn tác. Nếu đang đăng nhập Mây, sổ trên mây cũng sẽ bị xóa theo.", "Delete every entry, category, account, budget, plan and savings book and start over? The current copy is kept so you can undo. If you are signed in to the cloud, that copy is deleted too."),
      onYes: () => {
        saveUndo(dataRef.current);
        setHasUndo(true);
        const next = freshData();
        commit(next);
        lockEntry(next);
      },
    });
  }

  async function exportPdf(includeBalances: boolean, picked: ReportScope, span: number, expenseOnly: boolean) {
    pop();
    try {
      const { buildPdf } = await import("./pdf");
      const font = await loadFont();
      const count = Math.min(6, Math.max(1, Math.round(span) || 1));
      const blob = await buildPdf(dataRef.current, month, font, {
        includeBalances,
        scope: picked,
        span: count,
        today: todayISO(),
        lang: getLang(),
        expenseOnly,
      });
      const range = count > 1 ? `${shiftMonth(month, 1 - count)}-${month}` : month;
      const name = pdfName(picked, range);
      await sharePdf(blob, expenseOnly ? name.replace(/\.pdf$/, "-chi.pdf") : name);
    } catch {
      push({ kind: "msg", text: tr("Không xuất được PDF.", "Could not export the PDF.") });
    }
  }

  async function exportReport(request: ReportExport) {
    pop();
    try {
      const { buildPdf } = await import("./pdf");
      const font = await loadFont();
      const end = request.kind === "month" ? request.month : request.kind === "months" ? request.endMonth : month;
      const blob = await buildPdf(dataRef.current, end, font, {
        includeBalances: false,
        scope: request.scope,
        span: request.kind === "months" ? request.span : 1,
        spanMax: request.kind === "months" ? request.span : undefined,
        dates: request.kind === "dates" ? { from: request.from, to: request.to } : undefined,
        today: todayISO(),
        lang: getLang(),
      });
      const range = request.kind === "dates"
        ? `${request.from}-${request.to}`
        : request.kind === "months" && request.span > 1
          ? `${shiftMonth(request.endMonth, 1 - request.span)}-${request.endMonth}`
          : end;
      await sharePdf(blob, pdfName(request.scope, range));
    } catch {
      push({ kind: "msg", text: tr("Không xuất được PDF.", "Could not export the PDF.") });
    }
  }

  async function exportPlan(picked: ReportScope, years: 1 | 2 | 3) {
    try {
      const { buildPlanPdf } = await import("./pdf");
      const font = await loadFont();
      const table = activePlanTable(dataRef.current);
      const blob = await buildPlanPdf({ table, scope: picked, from: month, years, fontBase64: font });
      await sharePdf(blob, `dong-tien-${picked}-${month}-${years}nam.pdf`);
    } catch {
      push({ kind: "msg", text: tr("Không xuất được PDF.", "Could not export the PDF.") });
    }
  }

  async function exportStatement(statement: AccountStatement) {
    try {
      const { buildAccountStatementPdf } = await import("./pdf");
      const font = await loadFont();
      const blob = await buildAccountStatementPdf({ statement, fontBase64: font });
      await sharePdf(blob, statementPdfFilename(statement.account.name, todayISO()));
    } catch {
      push({ kind: "msg", text: tr("Không xuất được PDF.", "Could not export the PDF.") });
    }
  }

  async function sharePdf(blob: Blob, filename: string) {
    const file = new File([blob], filename, { type: "application/pdf" });
    if (canShareFile(file)) {
      try {
        await navigator.share({ files: [file], title: filename });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    downloadBlob(blob, filename);
  }

  function onTitle() {
    const now = Date.now();
    taps.current = taps.current.filter((time) => now - time < 600);
    taps.current.push(now);
    if (taps.current.length >= 3) {
      taps.current = [];
      push({ kind: "source" });
    }
  }

  const today = todayISO();
  const scopedTx = data.transactions.filter((tx) => tx.scope === scope);
  const totals = monthTotals(scopedTx, month, scope, today);
  const ahead = scheduledSpend(scopedTx, month, today, scope);
  const snapshots = accountSnapshots(data, today);
  const spends = categorySpend(data, month, scope, today);
  const weeks = groupByWeek(scopedTx, month, today, scope);
  const colors = allCategories(data, scope);
  const age = backupAgeDays(data.lastBackup, todayISO());
  const flow: Flow | null = type === "t" ? "income" : type === "x" ? "expense" : null;
  const parents = flow ? listOf(data, scope, flow) : [];
  const categoryOptions = parents.map((item) => item.name);
  if (category && flow && !categoryOptions.includes(category)) categoryOptions.push(category);
  const parent = parents.find((item) => item.name === category);
  const subOptions = [...(parent?.subs ?? [])];
  if (sub && !subOptions.includes(sub)) subOptions.push(sub);
  const accountLabel = type === "t" ? tr("Vào tài khoản", "Into account") : type === "x" ? tr("Chi từ tài khoản", "From account") : tr("Từ tài khoản", "From account");
  const sourceAccounts = data.accounts.filter((account) => account.kind !== "sv" || (editing !== null && account.id === accountId));
  const suggestions = recentAmounts(data.transactions, { scope, type, category, sub });
  const typedAmount = parseAmount(amount);
  const splitting = type === "t" && editing === null && split;
  const familyNames = listOf(data, "family", "income").map((item) => item.name);
  const personalNames = listOf(data, "personal", "income").map((item) => item.name);
  const familyPart = parseAmount(familyAmount) ?? 0;
  const personalPart = parseAmount(personalAmount) ?? 0;
  const splitTotal = (familyPart > 0 ? familyPart : 0) + (personalPart > 0 ? personalPart : 0);
  const savingAccount = type === "p" ? data.accounts.find((account) => account.id === toAccountId) : undefined;
  const savingTarget = savingAccount?.kind === "sv";
  const savingRate = parseRate(rateText);
  const savingPreview = savingTarget && savingRate && typedAmount && typedAmount > 0 ? savingsInterest(typedAmount, savingRate, termMonths) : null;
  const salaryPreset = splitting && familyCategory === "Lương" ? familySalaryAmount(data.familySalary, date) : null;
  const salaryAuto = salaryPreset !== null;
  const personalParsed = parseAmount(personalAmount);
  const typedTotal = parseAmount(splitPayTotal);
  const canSave = entryOpen && accountId !== "" && /^\d{4}-\d{2}-\d{2}$/.test(date) && (
    splitting
      ? (parseAmount(familyAmount) ?? 0) > 0 && (
        salaryAuto
          ? personalParsed !== null && personalParsed >= 0 && typedTotal !== null && typedTotal >= (parseAmount(familyAmount) ?? 0)
          : (personalParsed ?? 0) > 0
      )
      : (typedAmount ?? 0) > 0 && (type === "p"
        ? toAccountId !== "" && toAccountId !== accountId && (!savingTarget || (Boolean(savingRate) && (interestMode !== "payout" || payoutId !== "")))
        : category !== "")
  );
  const cloudLine = cloudStatus({
    configured: cloudConfig() !== null,
    signedIn: cloudEmail !== null,
    online: cloudOnline,
    syncing: cloudSyncing,
    failed: cloudFailed,
    syncedLabel: syncedAt ? formatSyncTime(syncedAt) : null,
  });

  function onCloudLine() {
    if (!cloudConfig() || !cloudEmail) {
      push({ kind: "cloud" });
      return;
    }
    void syncFromCloud();
  }

  return (
    <div className={`page ${scope}${statusOpen || saveError ? " status-open" : ""}`}>
      <header>
        <div className="top">
          <div className="brand">
            <img className="brand-logo" src={`${import.meta.env.BASE_URL}logo-128.png`} alt="TaKebong" />
            <div className="brand-text">
              <h1 onClick={onTitle}>Thu Chi Gia Đình</h1>
              <button type="button" className="ver" onClick={() => push({ kind: "news" })}>v{VERSION} · {shortStamp(BUILD_TIME)}</button>
            </div>
          </div>
          <div className="scope-bar">
            <button type="button" className={scope === "family" ? "scope-name on" : "scope-name"} onClick={() => chooseScope("family")}>{tr("Gia đình", "Family")}</button>
            <button
              type="button"
              className={`scope-switch ${scope}`}
              role="switch"
              aria-checked={scope === "personal"}
              aria-label={scope === "family" ? tr("Đang sổ Gia đình, gạt sang Cá nhân", "Family ledger, switch to Personal") : tr("Đang sổ Cá nhân, gạt sang Gia đình", "Personal ledger, switch to Family")}
              onClick={() => chooseScope(scope === "family" ? "personal" : "family")}
            >
              <i />
            </button>
            <button type="button" className={scope === "personal" ? "scope-name on" : "scope-name"} onClick={() => chooseScope("personal")}>{tr("Cá nhân", "Personal")}</button>
            {cloudConfig() !== null && (
              <button type="button" className="photo-btn" disabled={reading || editing !== null} onClick={() => photoRef.current?.click()}>
                {reading ? tr("Đang đọc…", "Reading…") : tr("📷 Chọn từ ảnh", "📷 From a photo")}
              </button>
            )}
            <input ref={photoRef} type="file" accept="image/*" hidden onChange={(event) => void onPhoto(event)} />
          </div>
          <div className="top-actions">
            <button type="button" className="status-toggle" aria-expanded={statusOpen} aria-label={statusOpen ? tr("Ẩn mây", "Hide cloud") : tr("Mây", "Cloud")} onClick={() => setStatusOpen((open) => !open)}>
              <CloudMark mode={cloudLine.mode} />
            </button>
            <button
              type="button"
              className="refresh-btn"
              aria-label={tr("Làm mới trang", "Refresh the page")}
              title={tr("Làm mới trang", "Refresh the page")}
              onClick={() => window.location.reload()}
            >
              ↻
            </button>
            <button type="button" className="menu-btn" aria-haspopup="dialog" onClick={() => push({ kind: "menu", side: "right" })}>☰ {tr("Menu", "Menu")}</button>
          </div>
        </div>
        <input ref={fileRef} className="hidden" type="file" accept="application/json,.json" onChange={(event) => void onRestoreFile(event)} />
        <div className="status-row">
          <button type="button" className={`cloud-line ${cloudLine.mode}`} onClick={onCloudLine}>
            <CloudMark mode={cloudLine.mode} />
            <span className="cloud-copy">
              <strong>{trCloud(cloudLine.title)}</strong>
              {cloudLine.detail && <small>{cloudLine.detail}</small>}
            </span>
          </button>
          <div className="status" role="status">{saveError ? `⚠ ${saveError}` : `${tr("Đã lưu trên máy", "Saved on this phone")}${data.lastBackup ? ` · ${tr("sao lưu", "backup")} ${formatFullDay(data.lastBackup)}` : ""}`}</div>
        </div>
        <div className="mn">
          <button type="button" aria-label={tr("Tháng trước", "Previous month")} onClick={() => setMonth((value) => shiftMonth(value, -1))}>◀</button>
          <b>
            {monthLabel(month)}
            <small>{monthRangeLabel(month)}</small>
          </b>
          <button type="button" aria-label={tr("Tháng sau", "Next month")} onClick={() => setMonth((value) => shiftMonth(value, 1))}>▶</button>
        </div>
      </header>
      <main>
        {storageWarning && <div className="banner keep">{storageWarning}</div>}
        {(age === null || age >= 30) && (
          <button type="button" className="banner" onClick={() => void backup()}>
            {age === null ? tr("Chưa sao lưu lần nào — Sao lưu ngay", "No backup yet — Back up now") : tr(`Đã ${age} ngày chưa sao lưu — Sao lưu ngay`, `${age} days since the last backup — Back up now`)}
          </button>
        )}
        {hasUndo && (
          <div className="undo-bar">
            <span>{tr("Đã khôi phục. Có thể quay lại sổ trước đó.", "Restored. You can go back to the previous ledger.")}</span>
            <button type="button" onClick={() => {
              const previous = loadUndo();
              saveUndo(null);
              setHasUndo(false);
              if (previous) {
                commit(previous);
                lockEntry(previous);
              }
            }}>{tr("Hoàn tác", "Undo")}</button>
            <button type="button" onClick={() => { saveUndo(null); setHasUndo(false); }}>{tr("Giữ bản này", "Keep this one")}</button>
          </div>
        )}
        <div className="desk">
        <nav className="rail" aria-label="Menu">
          <MenuSheet
            docked
            onClose={() => {}}
            onPick={(next) => push(next)}
            onBackup={() => void backup()}
            onRestore={() => fileRef.current?.click()}
            onReset={resetAllData}
          />
        </nav>
        <div className="c fm gap" id="fm" ref={formRef}>
          <div className="fm-fields">
          <h3>{!entryOpen
            ? tr("Chọn loại giao dịch", "Choose a type")
            : (editing === null ? tr("Thêm giao dịch", "Add an entry") : tr("Sửa giao dịch", "Edit entry"))}</h3>
          <div className="seg three">
            <button type="button" className={entryOpen && type === "t" ? "on t" : "t"} onClick={() => chooseType("t")}>{tr("Thu", "Income")}</button>
            <button type="button" className={entryOpen && type === "x" ? "on x" : "x"} onClick={() => chooseType("x")}>{tr("Chi", "Expense")}</button>
            <button type="button" className={entryOpen && type === "p" ? "on p" : "p"} onClick={() => chooseType("p")}>{tr("Chuyển", "Transfer")}</button>
          </div>
          {!entryOpen && (
            <small className="hint">{tr("Form đang khóa. Bấm Thu, Chi hoặc Chuyển để nhập.", "The form is locked. Tap Income, Expense or Transfer to enter.")}</small>
          )}
          {entryOpen && <>
          {type === "t" && editing === null && (
            <button type="button" className={split ? "split-toggle on" : "split-toggle"} onClick={toggleSplit}>
              {split ? tr("Đang chia lương hai sổ", "Splitting pay across both ledgers") : tr("Chia lương hai sổ", "Split pay across both ledgers")}
            </button>
          )}
          {aiFilled.length > 0 && <small className="hint ai-hint">{tr("Ô nền vàng do AI đọc từ ảnh. Xem lại rồi bấm Lưu.", "Yellow fields were read from the photo. Check them, then save.")}</small>}
          {splitting && <small className="hint">{tr("Một khoản về một tài khoản. Mỗi sổ chỉ ghi phần của sổ đó.", "One payment into one account. Each ledger records only its share.")}</small>}
          {type !== "p" && !splitting && (
            <div className="g2">
              <div>
                <label>{tr("Danh mục", "Category")}</label>
                <select className={aiFilled.includes("category") ? "ai" : undefined} value={category} onChange={(event) => {
                  const value = event.target.value;
                  if (value !== "__new__") {
                    setCategory(value);
                    setSub("");
                    return;
                  }
                  const currentFlow: Flow = type === "t" ? "income" : "expense";
                  push({
                    kind: "ask",
                    title: tr("Tên danh mục mới", "New category name"),
                    onOk: (name) => {
                      const trimmed = name.trim();
                      if (!trimmed) return;
                      const result = addCategory(dataRef.current, currentFlow, trimmed, scope);
                      if (!result.ok) {
                        push({ kind: "msg", text: result.error });
                        return;
                      }
                      commit(result.data);
                      setCategory(trimmed);
                      setSub("");
                    },
                  });
                }}>
                  {categoryOptions.map((name) => <option key={name} value={name}>{name}</option>)}
                  <option value="__new__">{tr("＋ Thêm danh mục mới…", "＋ Add a category…")}</option>
                </select>
              </div>
              <div>
                <label>{tr("Danh mục con", "Subcategory")}</label>
                <select className={aiFilled.includes("sub") ? "ai" : undefined} value={sub} onChange={(event) => {
                  const value = event.target.value;
                  if (value !== "__new__") {
                    setSub(value);
                    return;
                  }
                  const currentFlow: Flow = type === "t" ? "income" : "expense";
                  const parentName = category;
                  push({
                    kind: "ask",
                    title: tr("Tên danh mục con", "New subcategory name"),
                    onOk: (name) => {
                      const trimmed = name.trim();
                      if (!trimmed) return;
                      const result = addSub(dataRef.current, currentFlow, parentName, trimmed, scope);
                      if (!result.ok) {
                        push({ kind: "msg", text: result.error });
                        return;
                      }
                      commit(result.data);
                      setSub(trimmed);
                    },
                  });
                }}>
                  <option value="">{tr("— không —", "— none —")}</option>
                  {subOptions.map((name) => <option key={name} value={name}>{name}</option>)}
                  <option value="__new__">{tr("＋ Thêm danh mục con…", "＋ Add a subcategory…")}</option>
                </select>
              </div>
            </div>
          )}
          <div className="g2">
            <div>
              <label>{accountLabel}</label>
              <select className={aiFilled.includes("account") ? "ai" : undefined} value={accountId} onChange={(event) => setAccountId(event.target.value)}>
                <option value="">{tr("— Chọn tài khoản —", "— Choose an account —")}</option>
                {sourceAccounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
              </select>
            </div>
            {type === "p" ? (
              <div>
                <label>{tr("Đến tài khoản", "To account")}</label>
                <select value={toAccountId} onChange={(event) => setToAccountId(event.target.value)}>
                  <option value="">{tr("— Chọn tài khoản —", "— Choose an account —")}</option>
                  {data.accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
                </select>
              </div>
            ) : (
              <div>
                <label>{tr("Ngày", "Date")}</label>
                <input
                  type="date"
                  className={aiFilled.includes("date") ? "ai" : undefined}
                  value={date}
                  onChange={(event) => {
                    const next = event.target.value;
                    setDate(next);
                    if (splitting) applySalarySplit(splitPayTotal, next, familyCategory, familyShareTouched, personalShareTouched);
                  }}
                />
              </div>
            )}
          </div>
          {type === "x" && date > today && (
            <small className="hint">{tr(`Dự kiến chi trước. Khoản đã ghi vào sổ, chưa trừ tài khoản. Đến ngày ${formatFullDay(date)} mới trừ.`, `Planned ahead. It is on the ledger, and the account is charged on ${formatFullDay(date)}.`)}</small>
          )}
          {type === "p" && (
            <>
              <label>{tr("Ngày", "Date")}</label>
              <input type="date" className={aiFilled.includes("date") ? "ai" : undefined} value={date} onChange={(event) => setDate(event.target.value)} />
            </>
          )}
          {savingTarget && (
            <>
              <label htmlFor="saving-term">{tr("Kì hạn", "Term")}</label>
              <select id="saving-term" value={termMonths} onChange={(event) => setTermMonths(Number(event.target.value))}>
                {SAVINGS_TERMS.map((months) => <option key={months} value={months}>{months} {tr("tháng", "months")}</option>)}
              </select>
              <label htmlFor="saving-rate">{tr("Lãi suất %/năm", "Interest % / year")}</label>
              <input id="saving-rate" inputMode="decimal" value={rateText} onChange={(event) => setRateText(event.target.value)} />
              <small className="hint">{tr("App chia cho 12 rồi nhân với số tháng và số tiền gửi.", "The app divides the yearly rate by 12, then multiplies by the months and the amount.")}</small>
              <div className="seg">
                <button type="button" className={interestMode === "compound" ? "on p" : ""} onClick={() => setInterestMode("compound")}>{tr("Lãi nhập gốc", "Compound")}</button>
                <button type="button" className={interestMode === "payout" ? "on p" : ""} onClick={() => setInterestMode("payout")}>{tr("Lãi về tài khoản", "Pay out")}</button>
              </div>
              {interestMode === "payout" && (
                <>
                  <label htmlFor="saving-payout">{tr("Tài khoản nhận lãi", "Account that receives interest")}</label>
                  <select id="saving-payout" value={payoutId} onChange={(event) => setPayoutId(event.target.value)}>
                    <option value="">{tr("— Chọn tài khoản —", "— Choose an account —")}</option>
                    {data.accounts.filter((account) => account.kind !== "sv" && account.id !== toAccountId).map((account) => (
                      <option key={account.id} value={account.id}>{account.name}</option>
                    ))}
                  </select>
                </>
              )}
              {savingPreview !== null && /^\d{4}-\d{2}-\d{2}$/.test(date) && (
                <small className="hint">
                  {tr("Lãi đủ hạn", "Interest at maturity")} {formatVnd(savingPreview)}. {tr("Đáo hạn", "Matures")} {formatFullDay(savingsDue({ id: 0, accountId: toAccountId, transferId: 0, principal: typedAmount ?? 0, start: date, months: termMonths, rate: savingRate ?? 0, interest: interestMode, scope }))}.
                  {interestMode === "compound" ? tr(" Sau hạn, lãi cộng vào gốc và tự gửi tiếp.", " After that, interest is added to the principal and the term rolls on.") : tr(" Sau hạn, gốc gửi tiếp, lãi ghi vào mục thu của tài khoản nhận.", " After that, the principal rolls on and the interest is recorded as income in the receiving account.")}
                  {tr(" Đúng ngày đáo hạn thì chưa tự ghi, để còn tất toán.", " On the maturity date itself nothing is posted yet, so you can still close it early.")}
                </small>
              )}
            </>
          )}
          <label>{tr("Ghi chú", "Note")}</label>
          <input className={aiFilled.includes("note") ? "ai" : undefined} value={note} onChange={(event) => setNote(event.target.value)} />
          {type === "x" && (
            <>
              <button type="button" className={repeat ? "split-toggle on buy" : "split-toggle"} onClick={() => setRepeat(repeat ? null : { every: 1, unit: "month" })}>
                {repeat ? tr("Sẽ mua lại", "Buy again") : tr("Sẽ mua lại (không bắt buộc)", "Buy again (optional)")}
              </button>
              {repeat && (
                <>
                  <label htmlFor="repeat-every">{tr("Bao lâu một lần", "How often")}</label>
                  <div className="repeat-row">
                    <select
                      id="repeat-every"
                      aria-label={tr("Số", "Count")}
                      value={repeat.every}
                      onChange={(event) => setRepeat({ ...repeat, every: Number(event.target.value) })}
                    >
                      {Array.from({ length: repeat.unit === "year" ? 5 : 11 }, (_, index) => index + 1).map((count) => (
                        <option key={count} value={count}>{count}</option>
                      ))}
                    </select>
                    <div className="seg">
                      <button type="button" className={repeat.unit === "month" ? "on x" : ""} onClick={() => setRepeat({ unit: "month", every: Math.min(repeat.every, 11) })}>{tr("Tháng", "Months")}</button>
                      <button type="button" className={repeat.unit === "year" ? "on x" : ""} onClick={() => setRepeat({ unit: "year", every: Math.min(repeat.every, 5) })}>{tr("Năm", "Years")}</button>
                    </div>
                  </div>
                  {/^\d{4}-\d{2}-\d{2}$/.test(date) && (
                    <small className="hint">{repeatLabel(repeat)}. {tr("Lần tới", "Next")} {formatFullDay(nextBuyDate(date, repeat, todayISO()))}. {tr("Chưa ghi thêm giao dịch.", "No extra entry is written yet.")}</small>
                  )}
                </>
              )}
            </>
          )}
          {splitting ? (
            <>
              {salaryAuto && (
                <>
                  <label htmlFor="split-total">{tr("Tổng thu", "Total income")}</label>
                  <MoneyField
                    id="split-total"
                    value={splitPayTotal}
                    onChange={(value) => {
                      setSplitPayTotal(value);
                      applySalarySplit(value, date, familyCategory, familyShareTouched, personalShareTouched);
                    }}
                  />
                  <small className="hint">
                    {isBonusSalaryMonth(ledgerMonthOf(date, "t"))
                      ? tr("Tháng thưởng quý: phần Gia đình lấy mức đã cài, còn lại là Cá nhân.", "Bonus quarter: Family takes the set amount, the rest is Personal.")
                      : tr("Tháng thường: phần Gia đình lấy mức đã cài, còn lại là Cá nhân.", "Regular month: Family takes the set amount, the rest is Personal.")}
                  </small>
                  {typedTotal !== null && familyPart > 0 && typedTotal < familyPart && (
                    <p className="err">{tr("Tổng nhỏ hơn lương gia đình.", "The total is less than the family salary.")}</p>
                  )}
                </>
              )}
              <ShareBox
                title={tr("Phần Gia đình", "Family share")}
                tone="family"
                names={familyNames}
                category={familyCategory}
                onCategory={(value) => {
                  setFamilyCategory(value);
                  setFamilyShareTouched(false);
                  applySalarySplit(splitPayTotal, date, value, false, personalShareTouched);
                }}
                amount={familyAmount}
                onAmount={(value) => {
                  setFamilyShareTouched(true);
                  setFamilyAmount(value);
                  if (!personalShareTouched) {
                    const total = parseAmount(splitPayTotal);
                    const family = parseAmount(value) ?? 0;
                    if (total !== null) {
                      const rest = total - family;
                      setPersonalAmount(rest >= 0 ? formatAmountTyping(String(rest)) : "");
                    }
                  }
                }}
                suggestions={recentAmounts(data.transactions, { scope: "family", type: "t", category: familyCategory })}
              />
              <ShareBox
                title={tr("Phần Cá nhân", "Personal share")}
                tone="personal"
                names={personalNames}
                category={personalCategory}
                onCategory={setPersonalCategory}
                amount={personalAmount}
                onAmount={(value) => {
                  setPersonalShareTouched(true);
                  setPersonalAmount(value);
                }}
                suggestions={recentAmounts(data.transactions, { scope: "personal", type: "t", category: personalCategory })}
              />
              {splitTotal > 0 && <div className="share-total">{tr("Về tài khoản", "Into the account")} {formatVnd(splitTotal)}</div>}
            </>
          ) : (
            <>
              <label htmlFor="amount">{tr("Số tiền", "Amount")}</label>
              {suggestions.length > 0 && (
                <div className="amt-picks" aria-label={tr("Số đã nhập", "Amounts used before")}>
                  {suggestions.map((value) => (
                    <button
                      type="button"
                      key={value}
                      className={typedAmount === value ? "on" : ""}
                      onClick={() => setAmount(formatAmountTyping(String(value)))}
                    >
                      {formatVnd(value)}
                    </button>
                  ))}
                </div>
              )}
              <MoneyField id="amount" className={aiFilled.includes("amount") ? "ai" : undefined} value={amount} onChange={setAmount} />
            </>
          )}
          </>}
          </div>
          <div className="fm-dock">
          {entryOpen && <div className="btns">
            <button type="button" className="b2" onClick={() => lockEntry()}>{editing === null ? tr("Huỷ & Ẩn", "Cancel & hide") : tr("Hủy sửa", "Cancel")}</button>
            {editing !== null && (
              <button type="button" className="b3" onClick={() => {
                const id = editing;
                push({
                  kind: "yes",
                  text: tr("Xóa giao dịch này?", "Delete this entry?"),
                  onYes: () => {
                    const result = deleteTransaction(dataRef.current, id);
                    if (!result.ok) {
                      push({ kind: "msg", text: result.error });
                      return;
                    }
                    commit(result.data);
                    lockEntry(result.data);
                  },
                });
              }}>{tr("Xóa", "Delete")}</button>
            )}
            <button type="button" className="b1" onClick={onSave} disabled={!canSave}>{tr("Lưu", "Save")}</button>
          </div>}
          <button type="button" className="book-open" onClick={() => setShowBook((open) => !open)}>
            {showBook ? tr("Ẩn chi tiết tháng này", "Hide this month") : tr("Xem chi tiết tháng này", "Show this month")}
          </button>
          </div>
        </div>
        <div className={showBook ? "desk-feed on" : "desk-feed"}>
        <Fold
          label={tr("Chi tiết theo mục", "By category")}
          income={totals.income}
          expense={totals.expense}
          open={catsOpen}
          onToggle={() => setCatsOpen((open) => !open)}
        >
          <div className="list">
            {spends.length === 0 && <div className="empty">{tr("Chưa có khoản chi", "No expenses yet")}</div>}
            {spends.map((row) => (
              <div key={row.name} className={`cat ${row.tone === "bad" ? "ov" : ""}`}>
                <div className="h">
                  <b>
                    <i className="dot" style={{ background: categoryColor(colors, row.name) }} />
                    {row.name}
                    {row.tag && <span className={`tag ${row.tag === "VƯỢT" ? "ov" : "w"}`}>{row.tag === "VƯỢT" ? tr("VƯỢT", "OVER") : tr("Sát mức", "Near limit")}</span>}
                  </b>
                  <span className="amt x">{formatVnd(row.total)}</span>
                </div>
                {row.caption && <small>{row.caption}</small>}
                <div className={`bar ${row.tone === "bad" ? "ov" : row.tone === "warn" ? "wr2" : ""}`}>
                  <i style={{ width: `${Math.min(100, row.percent)}%` }} />
                </div>
                {row.subs.map((child) => (
                  <div key={child.name} className="sc"><span>↳ {child.name}</span><span>{formatVnd(child.total)}</span></div>
                ))}
              </div>
            ))}
          </div>
        </Fold>
        <div className="tx-head">
          <h2>{tr("Giao dịch", "Entries")} · {scopeName(scope)}</h2>
          <button type="button" onClick={() => push({ kind: "find" })}>{tr("Tìm", "Find")}</button>
        </div>
        {ahead > 0 && <small className="hint">{tr("Dự kiến chưa trừ tài khoản", "Planned, not charged yet")}: {formatVnd(ahead)}. {tr("Đến đúng ngày mới trừ.", "The account is charged on that day.")}</small>}
        {weeks.buckets.length === 0 && <div className="list"><div className="empty">{tr(`Chưa có giao dịch trong sổ ${SCOPE_LABEL[scope].toLowerCase()}. Nhập ở form phía trên.`, `No entries in the ${scopeName(scope).toLowerCase()} ledger yet. Add one in the form above.`)}</div></div>}
        {weeks.buckets.map((bucket) => {
          const open = weekOpen[bucket.start] ?? bucket.start === weeks.currentStart;
          const label = bucket.start === weeks.currentStart ? tr("Tuần này", "This week") : `${formatDay(bucket.start)}–${formatDay(bucket.end)}`;
          return (
            <Fold
              key={bucket.start}
              label={label}
              income={bucket.income}
              expense={bucket.expense}
              open={open}
              onToggle={() => setWeekOpen((current) => ({ ...current, [bucket.start]: !open }))}
            >
              <div className="list">
                {bucket.transactions.length === 0 && <div className="empty">{tr("Chưa có giao dịch trong tuần này.", "Nothing in this week yet.")}</div>}
                {bucket.transactions.map((tx) => (
                  <div key={tx.id} className="row" style={{ borderLeft: `4px solid ${tx.type === "p" ? "var(--pri)" : categoryColor(colors, tx.category)}` }}>
                    <div className="l">
                      <b>{tx.category}{tx.sub ? ` › ${tx.sub}` : ""}</b>
                      <small>
                        {formatDay(tx.date)} · {accountName(data, tx.accountId)}
                        {tx.type === "p" ? ` → ${accountName(data, tx.toAccountId)}` : ""}
                        {tx.note ? ` · ${tx.note}` : ""}
                        {tx.repeat ? ` · ${repeatLabel(tx.repeat)}` : ""}
                        {depositTerm(data, tx)}
                        {isScheduledExpense(tx, today) ? tr(" · Dự kiến, chưa trừ tài khoản", " · Planned, not charged yet") : ""}
                      </small>
                      <button type="button" className="jump" onClick={(event) => { event.stopPropagation(); moveScope(tx.id); }}>
                        {tr("Chuyển sang", "Move to")} {scope === "family" ? tr("Cá nhân", "Personal") : tr("Gia đình", "Family")}
                      </button>
                    </div>
                    <span className={`amt ${isScheduledExpense(tx, today) ? "ahead" : tx.type}`}>{isScheduledExpense(tx, today) ? `${tr("dự kiến", "planned")} ` : tx.type === "t" ? "+" : tx.type === "p" ? "⇄ " : "−"}{formatVnd(tx.amount)}</span>
                    <span className="mv">
                      <button type="button" aria-label={tr("Sửa", "Edit")} onClick={() => askEdit(tx)}>{tr("Sửa", "Edit")}</button>
                      <button type="button" aria-label={tr("Đưa lên", "Move up")} onClick={() => move(tx.id, -1)}>▲</button>
                      <button type="button" aria-label={tr("Đưa xuống", "Move down")} onClick={() => move(tx.id, 1)}>▼</button>
                    </span>
                  </div>
                ))}
              </div>
            </Fold>
          );
        })}
        </div>
        </div>
      </main>
      {dialogs.map((dialog, index) => dialog.kind === "menu" ? (
        <MenuDrawer
          key={index}
          side={dialog.side ?? "right"}
          onClose={pop}
          onPick={(next) => { pop(); push(next); }}
          onBackup={() => { pop(); void backup(); }}
          onRestore={() => { fileRef.current?.click(); pop(); }}
          onReset={() => { pop(); resetAllData(); }}
        />
      ) : (
        <Sheet key={index} onClose={pop}>
          {dialog.kind === "msg" && (
            <>
              <h3>{dialog.text}</h3>
              <div className="btns"><button type="button" className="b1" onClick={pop}>OK</button></div>
            </>
          )}
          {dialog.kind === "yes" && (
            <>
              <h3>{dialog.text}</h3>
              <div className="btns">
                <button type="button" className="b2" onClick={pop}>{tr("Không", "No")}</button>
                <button type="button" className="b3" onClick={() => { pop(); dialog.onYes(); }}>{tr("Đồng ý", "Yes")}</button>
              </div>
            </>
          )}
          {dialog.kind === "ask" && <AskDialog title={dialog.title} onCancel={pop} onOk={(value) => { pop(); dialog.onOk(value); }} />}
          {dialog.kind === "accounts" && (
            <AccountsSheet
              data={data}
              onClose={pop}
              onAdd={() => push({ kind: "account" })}
              onEdit={(id) => push({ kind: "account", id })}
            />
          )}
          {dialog.kind === "account" && (
            <AccountForm
              initial={data.accounts.find((account) => account.id === dialog.id)}
              onCancel={pop}
              onSave={(input) => {
                const result = saveAccount(dataRef.current, input);
                if (!result.ok) {
                  push({ kind: "msg", text: result.error });
                  return;
                }
                commit(result.data);
                pop();
              }}
              onDelete={dialog.id ? () => {
                const id = dialog.id;
                if (!id) return;
                const blocked = deleteAccount(dataRef.current, id);
                if (!blocked.ok) {
                  push({ kind: "msg", text: blocked.error });
                  return;
                }
                const name = dataRef.current.accounts.find((account) => account.id === id)?.name ?? "";
                push({
                  kind: "yes",
                  text: tr(`Xóa tài khoản "${name}"?`, `Delete account "${name}"?`),
                  onYes: () => {
                    const removed = deleteAccount(dataRef.current, id);
                    if (!removed.ok) {
                      push({ kind: "msg", text: removed.error });
                      return;
                    }
                    commit(removed.data);
                    pop();
                  },
                });
              } : undefined}
            />
          )}
          {dialog.kind === "cats" && (
            <CategorySheet
              data={data}
              scope={scope}
              flow={dialog.flow}
              onFlow={(next) => setDialogs((list) => list.map((item, itemIndex) => itemIndex === index && item.kind === "cats" ? { ...item, flow: next } : item))}
              onClose={pop}
              onApply={apply}
              onCommit={commit}
              onColor={(name, color) => commit(setCategoryColor(dataRef.current, dialog.flow, name, color, scope))}
              onAsk={(title, onOk) => push({ kind: "ask", title, onOk })}
              onYes={(text, onYes) => push({ kind: "yes", text, onYes })}
            />
          )}
          {dialog.kind === "salary" && (
            <SalarySheet
              salary={data.familySalary}
              onCancel={pop}
              onSave={(regular, bonus) => {
                const result = saveFamilySalary(dataRef.current, regular, bonus);
                if (!result.ok) {
                  push({ kind: "msg", text: result.error });
                  return;
                }
                commit(result.data);
                pop();
              }}
            />
          )}
          {dialog.kind === "budgets" && (
            <BudgetForm
              names={data.categories[scope].expense.map((item) => item.name)}
              budgets={data.budgets[scope]}
              onCancel={pop}
              onSave={(texts) => {
                const result = saveBudgets(dataRef.current, texts, scope);
                if (!result.ok) {
                  push({ kind: "msg", text: result.error });
                  return;
                }
                commit(result.data);
                pop();
              }}
            />
          )}
          {dialog.kind === "report" && <ReportSheet transactions={data.transactions} endMonth={month} today={todayISO()} initialScope={scope} onClose={pop} onExport={(request) => void exportReport(request)} />}
          {dialog.kind === "pdf" && <PdfSheet month={month} initialScope={scope} onClose={pop} onExport={(includeBalances, picked, span, expenseOnly) => void exportPdf(includeBalances, picked, span, expenseOnly)} />}
          {dialog.kind === "find" && <FindSheet data={data} onClose={pop} onOpen={openFound} />}
          {dialog.kind === "plans" && (
            <PlanSheet
              data={data}
              month={month}
              initialScope={scope}
              onClose={pop}
              onCommit={commit}
              onError={(text) => push({ kind: "msg", text })}
              onExport={(picked, years) => void exportPlan(picked, years)}
            />
          )}
          {dialog.kind === "totals" && (
            <>
              <h3>{tr("Tổng thu chi", "Income and expense")} · {scopeName(scope)}</h3>
              <small className="hint">{monthLabel(month)} · {monthRangeLabel(month)}. {tr("Lương ngày 23 hoặc 24 vẫn tính vào tháng này.", "Pay on the 23rd or 24th still counts in this month.")}</small>
              <div className="grid">
                <div className="c thu"><small>{tr("Tổng thu", "Income")}</small><div className="v">{formatVnd(totals.income)}</div></div>
                <div className="c chi"><small>{tr("Tổng chi", "Expense")}</small><div className="v">{formatVnd(totals.expense)}</div></div>
                <div className={`c ${totals.left < 0 ? "bad" : "ok"}`}><small>{tr("Còn lại", "Left")}</small><div className="v">{totals.left < 0 ? "⚠ " : ""}{formatVnd(totals.left)}</div></div>
                <div className={`c ${toneClass(totals.tone)}`}><small>{tr("Chi / Thu", "Expense / income")}</small><div className="v">{totals.ratioText}{totals.ratioNote}</div></div>
              </div>
              {ahead > 0 && <small className="hint">{tr("Dự kiến chưa trừ tài khoản", "Planned, not charged yet")}: {formatVnd(ahead)}. {tr("Tổng chi phía trên chưa tính khoản này.", "The expense total above leaves this out.")}</small>}
              <div className="btns"><button type="button" className="b1" onClick={pop}>{tr("Đóng", "Close")}</button></div>
            </>
          )}
          {dialog.kind === "balances" && (
            <>
              <h3>{tr("Số dư tài khoản", "Balances")}</h3>
              <small className="hint">{tr("Số đến hiện tại, dùng chung cho cả hai sổ. Bấm một tài khoản để xem sao kê.", "Balance as of today, shared by both ledgers. Tap an account for its statement.")}</small>
              {snapshots.length === 0 && <p>{tr("Chưa có tài khoản.", "No accounts yet.")}</p>}
              <div className="grid">
                {snapshots.map((snapshot) => (
                  <button
                    type="button"
                    key={snapshot.account.id}
                    className={`c ${toneClass(snapshot.tone)}`}
                    onClick={() => push({ kind: "statement", accountId: snapshot.account.id })}
                  >
                    <small>{KIND_ICON[snapshot.account.kind]} {snapshot.account.name}{snapshot.account.kind === "cr" ? tr(" · khả dụng", " · available") : ""}</small>
                    <div className="v">{primaryText(snapshot)}</div>
                    {snapshot.debt !== null && (
                      <small>{tr("Dư nợ", "Owed")} {formatVnd(snapshot.debt)}{snapshot.account.limit ? ` / ${formatVnd(snapshot.account.limit)}` : ""}</small>
                    )}
                    <small className="hint">{tr("Sao kê ›", "Statement ›")}</small>
                  </button>
                ))}
              </div>
              <ReconcilePanel data={data} scope={scope} onCommit={commit} onError={(text) => push({ kind: "msg", text })} />
              <SavingsPanel data={data} onCommit={commit} onError={(text) => push({ kind: "msg", text })} />
              <div className="btns"><button type="button" className="b1" onClick={pop}>{tr("Đóng", "Close")}</button></div>
            </>
          )}
          {dialog.kind === "statement" && (
            <StatementSheet
              data={data}
              accountId={dialog.accountId}
              month={month}
              onClose={pop}
              onExport={(statement) => void exportStatement(statement)}
            />
          )}
          {dialog.kind === "news" && (
            <>
              <h3>{tr("Có gì mới", "What's new")}</h3>
              <div className="gd">
                {RELEASES.map((release) => (
                  <div key={release.version}>
                    <p><b>v{release.version}</b> · {formatFullDay(release.date)}</p>
                    {release.items.map((item) => <p key={item}>• {item}</p>)}
                  </div>
                ))}
              </div>
              <div className="btns"><button type="button" className="b1" onClick={pop}>{tr("Đóng", "Close")}</button></div>
            </>
          )}
          {dialog.kind === "help" && (
            <>
              <h3>❓ {tr("Hướng dẫn", "Guide")}</h3>
              <div className="gd">
                {helpArticles().map((item) => <p key={item.title}>• <b>{item.title}</b>: {item.body}</p>)}
              </div>
              <div className="btns"><button type="button" className="b1" onClick={pop}>{tr("Đóng", "Close")}</button></div>
            </>
          )}
          {dialog.kind === "cloud" && (
            <CloudSheet
              email={cloudEmail}
              onClose={pop}
              onSignedIn={() => {
                void (async () => {
                  setCloudEmail(await currentEmail());
                  pop();
                  cloudReady.current = true;
                  const error = await syncFromCloud();
                  if (error) push({ kind: "msg", text: error });
                })();
              }}
              onSignedOut={() => {
                setCloudEmail(null);
                setSyncedAt(null);
                setCloudFailed(false);
                setCloudSyncing(false);
                pop();
              }}
            />
          )}
          {dialog.kind === "cloud-pick" && (
            <>
              <h3>{tr("Hai sổ khác nhau", "Two different ledgers")}</h3>
              <p>{tr(`Máy này có ${data.transactions.length} giao dịch. Mây có ${dialog.remote.transactions.length} giao dịch. Chọn bản muốn giữ.`, `This phone has ${data.transactions.length} entries. The cloud has ${dialog.remote.transactions.length}. Choose which copy to keep.`)}</p>
              <div className="btns">
                <button type="button" className="b2" onClick={() => { adoptRemote(dialog.remote, dialog.updatedAt); pop(); }}>{tr("Dùng sổ trên mây", "Use the cloud copy")}</button>
                <button type="button" className="b1" onClick={() => { pop(); void uploadCurrent().then((error) => { if (error) push({ kind: "msg", text: error }); }); }}>{tr("Đưa sổ máy này lên mây", "Upload this phone")}</button>
              </div>
            </>
          )}
          {dialog.kind === "source" && (
            <>
              <h3>📄 {tr("Mã nguồn", "Source")}</h3>
              <pre>{SOURCE}</pre>
              <div className="btns"><button type="button" className="b1" onClick={pop}>{tr("Đóng", "Close")}</button></div>
            </>
          )}
        </Sheet>
      ))}
    </div>
  );
}

function Fold({ label, income, expense, open, onToggle, children }: {
  label: string;
  income: number;
  expense: number;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <div className={open ? "fold open" : "fold"}>
      <button type="button" className="sum-line" aria-expanded={open} onClick={onToggle}>
        <span className="sum-label">{label}</span>
        <span className="sum-amts">
          <span className="amt t">+{formatVnd(income)}</span>
          <span className="amt x">−{formatVnd(expense)}</span>
        </span>
        <span className="sum-act">{open ? tr("Ẩn", "Hide") : tr("Xem", "Show")}</span>
      </button>
      {open && <div className="fold-body">{children}</div>}
    </div>
  );
}

function MenuDrawer({ side = "right", onClose, onPick, onBackup, onRestore, onReset }: {
  side?: ScreenEdge;
  onClose: () => void;
  onPick: (dialog: Dialog) => void;
  onBackup: () => void;
  onRestore: () => void;
  onReset: () => void;
}) {
  const [closing, setClosing] = useState(false);
  const closeRef = useRef(onClose);
  const done = useRef(false);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const blockClick = useRef(false);
  closeRef.current = onClose;

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previous; };
  }, []);

  function finish() {
    if (done.current) return;
    done.current = true;
    closeRef.current();
  }

  function requestClose() {
    if (done.current || closing) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      finish();
      return;
    }
    setClosing(true);
  }

  useEffect(() => {
    if (!closing) return;
    const timer = window.setTimeout(finish, 260);
    return () => window.clearTimeout(timer);
  }, [closing]);

  return (
    <div className={`drawer-bg ${side}${closing ? " closing" : ""}`} onClick={(event) => { if (event.target === event.currentTarget) requestClose(); }}>
      <div
        className="drawer"
        role="dialog"
        aria-label="Menu"
        onAnimationEnd={(event) => { if (closing && event.animationName.startsWith("drawer-out")) finish(); }}
        onTouchStart={(event) => {
          const touch = event.changedTouches[0];
          drag.current = { x: touch.clientX, y: touch.clientY };
        }}
        onTouchEnd={(event) => {
          const start = drag.current;
          drag.current = null;
          if (!start) return;
          const touch = event.changedTouches[0];
          const dx = touch.clientX - start.x;
          const dy = touch.clientY - start.y;
          if (Math.abs(dx) < 16) return;
          blockClick.current = true;
          if (Math.abs(dx) < 56 || Math.abs(dy) > Math.abs(dx)) return;
          if ((side === "left" && dx < 0) || (side === "right" && dx > 0)) requestClose();
        }}
        onClickCapture={(event) => {
          if (!blockClick.current) return;
          blockClick.current = false;
          event.preventDefault();
          event.stopPropagation();
        }}
      >
        <MenuSheet onClose={requestClose} onPick={onPick} onBackup={onBackup} onRestore={onRestore} onReset={onReset} />
      </div>
    </div>
  );
}

function PlanTrend({ rows }: { rows: CashMonth[] }) {
  if (rows.length === 0) return null;
  const col = 48;
  const plotH = 112;
  const top = 10;
  const width = rows.length * col;
  const height = top + plotH + 34;
  const income = rows[0]?.income ?? 0;
  const peak = Math.max(1, ...rows.map((row) => row.expense));
  const yOf = (value: number) => top + plotH - (Math.max(0, value) / peak) * plotH;
  const xOf = (index: number) => index * col + col / 2;
  const line = rows.map((row, index) => `${xOf(index)},${yOf(row.expense)}`).join(" ");
  const first = rows[0];
  const last = rows[rows.length - 1];
  const highest = rows.reduce((best, row) => (row.expense > best.expense ? row : best), first);
  const years = new Set(rows.map((row) => row.month.slice(0, 4)));
  const showIncome = income > 0 && income <= peak;
  return (
    <>
      <div className="legend">
        <span><i className="chi" /> {tr("Chi", "Expense")}</span>
        <span><i className="line" /> {tr("Đường nối", "Line")}</span>
        {showIncome && <span><i className="thu" /> {tr("Thu dự kiến", "Planned income")}</span>}
      </div>
      <div className="chart-scroll">
        <svg
          className="plan-chart"
          width={width}
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={tr(
            `Chi từng tháng từ ${monthLabel(first.month)} đến ${monthLabel(last.month)}. Cao nhất ${monthLabel(highest.month)} ${formatVnd(highest.expense)}.`,
            `Monthly expense from ${monthLabel(first.month)} to ${monthLabel(last.month)}. Highest is ${monthLabel(highest.month)} ${formatVnd(highest.expense)}.`,
          )}
        >
          <line className="axis" x1="0" y1={top + plotH} x2={width} y2={top + plotH} />
          {rows.map((row, index) => {
            const y = yOf(row.expense);
            const barH = top + plotH - y;
            return (
              <g key={row.month}>
                {barH > 0 && (
                  <rect className={row.over ? "bar over" : row.heavy ? "bar hot" : "bar"} x={xOf(index) - 9} y={y} width="18" height={barH} rx="3">
                    <title>{`${monthLabel(row.month)}: ${formatVnd(row.expense)}`}</title>
                  </rect>
                )}
                <text className="amt" x={xOf(index)} y={top + plotH + 13} textAnchor="middle">{shortVnd(row.expense)}</text>
                <text className="mo" x={xOf(index)} y={height - 4} textAnchor="middle">{planAxis(row.month, years.size > 1)}</text>
              </g>
            );
          })}
          {showIncome && <line className="income" x1="0" y1={yOf(income)} x2={width} y2={yOf(income)} />}
          <polyline className="trend" points={line} />
          {rows.map((row, index) => <circle key={`${row.month}-dot`} className="dot" cx={xOf(index)} cy={yOf(row.expense)} r="2.5" />)}
        </svg>
      </div>
      <small className="hint">
        {tr("Cột và đường là số chi từng tháng. Số dưới cột là số tiền. Vuốt ngang nếu xem nhiều tháng.", "Columns and the line are each month’s expense. The number under a column is the amount. Swipe sideways for more months.")}
        {showIncome ? tr(" Nét đứt xanh là thu dự kiến.", " The dashed green line is planned income.") : ""}
      </small>
    </>
  );
}

function planAxis(month: string, multiYear: boolean): string {
  const [year, mon] = month.split("-");
  const label = `T${Number(mon)}`;
  return multiYear ? `${label}/${year.slice(2)}` : label;
}

function PlanSheet({ data, month, initialScope, onClose, onCommit, onError, onExport }: {
  data: AppData;
  month: string;
  initialScope: LedgerScope;
  onClose: () => void;
  onCommit: (next: AppData) => void;
  onError: (text: string) => void;
  onExport: (scope: ReportScope, years: 1 | 2 | 3) => void;
}) {
  const table = activePlanTable(data);
  const [view, setView] = useState<ReportScope>(initialScope);
  const [book, setBook] = useState<LedgerScope>(initialScope);
  const [tableName, setTableName] = useState(table.name);
  const [horizon, setHorizon] = useState<1 | 2 | 3>(1);
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [every, setEvery] = useState("1");
  const [unit, setUnit] = useState<"month" | "year">("month");
  const [start, setStart] = useState(month);
  const [editing, setEditing] = useState<number | null>(null);
  const [incomeFamily, setIncomeFamily] = useState(table.income.family ? formatAmountTyping(String(table.income.family)) : "");
  const [incomePersonal, setIncomePersonal] = useState(table.income.personal ? formatAmountTyping(String(table.income.personal)) : "");
  const scopeOf = view === "all" ? book : view;
  const items = table.items.filter((item) => view === "all" || item.scope === view)
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name, "vi") || a.id - b.id);
  const draftIncome = (scope: LedgerScope) => {
    const text = scope === "family" ? incomeFamily : incomePersonal;
    if (!text.trim()) return 0;
    return parseAmount(text) ?? table.income[scope];
  };
  const preview = {
    ...table,
    income: {
      family: view === "personal" ? table.income.family : draftIncome("family"),
      personal: view === "family" ? table.income.personal : draftIncome("personal"),
    },
  };
  const outlook = planYearTotals(preview, view, month);
  const flow = cashOutlook(preview, view, month, horizon * 12);
  const heavy = flow.filter((row) => row.heavy);
  const over = flow.filter((row) => row.over);

  useEffect(() => {
    setTableName(table.name);
    setIncomeFamily(table.income.family ? formatAmountTyping(String(table.income.family)) : "");
    setIncomePersonal(table.income.personal ? formatAmountTyping(String(table.income.personal)) : "");
    setEditing(null);
    setName("");
    setAmount("");
    setEvery("1");
    setUnit("month");
    setStart(month);
    setBook(initialScope);
  }, [table.id, month, initialScope]);

  function reset() {
    setEditing(null);
    setName("");
    setAmount("");
    setEvery("1");
    setUnit("month");
    setStart(month);
    setBook(view === "all" ? initialScope : view);
  }

  function edit(plan: PlanItem) {
    setEditing(plan.id);
    setName(plan.name);
    setAmount(formatAmountTyping(String(plan.amount)));
    if (plan.every % 12 === 0) {
      setUnit("year");
      setEvery(String(plan.every / 12));
    } else {
      setUnit("month");
      setEvery(String(plan.every));
    }
    setStart(plan.start);
    setBook(plan.scope);
    if (view !== "all") setView(plan.scope);
  }

  function withIncome(base: AppData): AppData | null {
    let next = base;
    if (view !== "personal") {
      const result = setPlanIncome(next, "family", incomeFamily);
      if (!result.ok) {
        onError(result.error);
        return null;
      }
      next = result.data;
    }
    if (view !== "family") {
      const result = setPlanIncome(next, "personal", incomePersonal);
      if (!result.ok) {
        onError(result.error);
        return null;
      }
      next = result.data;
    }
    return next;
  }

  function onSave() {
    const ready = withIncome(data);
    if (!ready) return;
    const result = savePlan(ready, { id: editing ?? undefined, name, amountText: amount, everyText: every, unit, start, scope: scopeOf });
    if (!result.ok) {
      onError(result.error);
      return;
    }
    onCommit(result.data);
    setEditing(null);
    setName("");
    setAmount("");
    setEvery("1");
    setUnit("month");
    setStart(month);
    requestAnimationFrame(() => document.querySelector(".grid.years")?.scrollIntoView({ block: "nearest" }));
  }

  function onDelete(id: number) {
    onCommit(deletePlan(data, id));
    if (editing === id) reset();
  }

  function takeIncome() {
    let next = data;
    const scopes: LedgerScope[] = view === "all" ? ["family", "personal"] : [view];
    for (const scope of scopes) {
      const found = monthTotals(data.transactions, month, scope).income;
      const text = found ? formatAmountTyping(String(found)) : "";
      const result = setPlanIncome(next, scope, text);
      if (!result.ok) {
        onError(result.error);
        return;
      }
      next = result.data;
      if (scope === "family") setIncomeFamily(text);
      else setIncomePersonal(text);
    }
    onCommit(next);
  }

  function nextLabel(plan: PlanItem): string {
    const hit = planHits(plan, month, 36)[0];
    return hit ? tr(`lần tới ${monthLabel(hit)}`, `next ${monthLabel(hit)}`) : tr("ngoài 3 năm đang xem", "beyond the 3 years shown");
  }

  return (
    <>
      <h3>{tr("Khoản sẽ chi", "Planned spending")}</h3>
      <small className="hint">{tr("Dự tính dòng tiền. Chọn tháng bắt đầu để khoản rơi đúng tháng. Chưa ghi vào sổ và chưa trừ số dư. Khác với Sẽ mua lại trên từng khoản chi.", "A cash-flow plan. Pick the start month so the item lands in the right month. Nothing is posted and nothing is taken from the balance. Separate from Buy again on a single expense.")}</small>
      <label htmlFor="plan-table-name">{tr("Tên bảng", "Table name")}</label>
      <input
        id="plan-table-name"
        value={tableName}
        maxLength={40}
        onChange={(event) => setTableName(event.target.value)}
        onBlur={(event) => {
          const value = event.currentTarget.value;
          if (value.trim() === table.name) return;
          const result = renamePlanTable(data, value);
          if (!result.ok) {
            onError(result.error);
            setTableName(table.name);
            return;
          }
          onCommit(result.data);
        }}
      />
      <label htmlFor="plan-table-open">{tr("Mở bảng đã lưu", "Open a saved table")}</label>
      <select id="plan-table-open" value={table.id} onChange={(event) => onCommit(openPlanTable(data, Number(event.target.value)))}>
        {data.planTables.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
      <div className="btns">
        <button type="button" className="b2" onClick={() => onCommit(createPlanTable(data))}>{tr("Bảng mới", "New table")}</button>
        <button type="button" className="b2" onClick={() => onCommit(duplicatePlanTable(data))}>{tr("Nhân bản", "Duplicate")}</button>
        <button type="button" className="b2" onClick={() => {
          const result = deletePlanTable(data);
          if (!result.ok) onError(result.error);
          else onCommit(result.data);
        }}>{tr("Xóa bảng", "Delete table")}</button>
      </div>
      <div className="seg three">
        <button type="button" className={view === "family" ? "on p" : ""} onClick={() => setView("family")}>{reportScopeName("family")}</button>
        <button type="button" className={view === "personal" ? "on p" : ""} onClick={() => setView("personal")}>{reportScopeName("personal")}</button>
        <button type="button" className={view === "all" ? "on p" : ""} onClick={() => setView("all")}>{reportScopeName("all")}</button>
      </div>
      {view !== "personal" && (
        <>
          <label htmlFor="plan-income-family">{tr("Thu dự kiến mỗi tháng", "Planned income each month")}{view === "all" ? ` · ${tr("Gia đình", "Family")}` : ""}</label>
          <MoneyField id="plan-income-family" value={incomeFamily} onChange={setIncomeFamily} />
        </>
      )}
      {view !== "family" && (
        <>
          <label htmlFor="plan-income-personal">{tr("Thu dự kiến mỗi tháng", "Planned income each month")}{view === "all" ? ` · ${tr("Cá nhân", "Personal")}` : ""}</label>
          <MoneyField id="plan-income-personal" value={incomePersonal} onChange={setIncomePersonal} />
        </>
      )}
      <div className="btns">
        <button type="button" className="b2" onClick={() => {
          const ready = withIncome(data);
          if (ready) onCommit(ready);
        }}>{tr("Lưu thu", "Save income")}</button>
        <button type="button" className="b2" onClick={takeIncome}>{tr("Lấy thu tháng này", "Use this month’s income")}</button>
      </div>
      <div className="grid years">
        {outlook.map((item) => (
          <div className={`c ${item.left < 0 ? "bad" : "chi"}`} key={item.year}>
            <small>{tr(`Chi ${item.year} năm`, `${item.year} years`)}</small>
            <div className="v">{formatVnd(item.expense)}</div>
          </div>
        ))}
      </div>
      <small className="hint">
        {over.length > 0 ? tr(`Vượt thu: ${over.map((row) => monthLabel(row.month)).join(", ")}.`, `Over income: ${over.map((row) => monthLabel(row.month)).join(", ")}.`) : tr("Chưa có tháng nào chi vượt thu.", "No month spends more than income.")}
        {heavy.length > 0 ? tr(` Chi nhiều: ${heavy.map((row) => monthLabel(row.month)).join(", ")}.`, ` Heavy: ${heavy.map((row) => monthLabel(row.month)).join(", ")}.`) : tr(" Các tháng chi đều nhau.", " The months are even.")}
      </small>
      <div className="seg three">
        <button type="button" className={horizon === 1 ? "on p" : ""} onClick={() => setHorizon(1)}>{tr("1 năm", "1 year")}</button>
        <button type="button" className={horizon === 2 ? "on p" : ""} onClick={() => setHorizon(2)}>{tr("2 năm", "2 years")}</button>
        <button type="button" className={horizon === 3 ? "on p" : ""} onClick={() => setHorizon(3)}>{tr("3 năm", "3 years")}</button>
      </div>
      <PlanTrend rows={flow} />
      <div>
        {flow.map((row) => (
          <div className={`row${row.over ? " over" : row.heavy ? " hot" : ""}`} key={row.month}>
            <div className="l">
              <b>{monthLabel(row.month)}{row.over ? tr(" · vượt thu", " · over income") : row.heavy ? tr(" · chi nhiều", " · heavy") : ""}</b>
              <small>{row.names.length ? row.names.join(", ") : tr("Không có khoản", "No items")} · {tr("chi", "expense")} {formatVnd(row.expense)}</small>
            </div>
            <span className={row.left < 0 ? "amt x" : "amt t"}>{formatVnd(row.left)}</span>
          </div>
        ))}
      </div>
      <div>
        {items.map((plan) => (
          <div className="row" key={plan.id}>
            <div className="l">
              <b>{plan.name}</b>
              <small>{planLabel(plan.every)} · {tr("từ", "from")} {monthLabel(plan.start)} · {nextLabel(plan)}{view === "all" ? ` · ${scopeName(plan.scope)}` : ""}</small>
            </div>
            <span className="amt x">{formatVnd(plan.amount)}</span>
            <button type="button" className="b2 mini" onClick={() => edit(plan)}>{tr("Sửa", "Edit")}</button>
            <button type="button" className="b2 mini" onClick={() => onDelete(plan.id)}>{tr("Xóa", "Delete")}</button>
          </div>
        ))}
        {items.length === 0 && <small className="hint">{tr("Chưa có khoản nào trong bảng này.", "This table has no items yet.")}</small>}
      </div>
      <label htmlFor="plan-name">{editing === null ? tr("Tên khoản chi", "Expense name") : tr("Sửa khoản chi", "Edit expense")}</label>
      <input id="plan-name" value={name} maxLength={80} onChange={(event) => setName(event.target.value)} />
      <label htmlFor="plan-amount">{tr("Số tiền mỗi lần", "Amount each time")}</label>
      <MoneyField id="plan-amount" value={amount} onChange={setAmount} />
      <label htmlFor="plan-every">{unit === "year" ? tr("Cứ mấy năm chi một lần", "Every how many years") : tr("Cứ mấy tháng chi một lần", "Every how many months")}</label>
      <input
        id="plan-every"
        inputMode="numeric"
        value={every}
        onChange={(event) => setEvery(event.target.value.replace(/\D/g, "").slice(0, unit === "year" ? 1 : 2))}
      />
      <div className="seg">
        <button type="button" className={unit === "month" ? "on p" : ""} onClick={() => setUnit("month")}>{tr("Tháng", "Months")}</button>
        <button type="button" className={unit === "year" ? "on p" : ""} onClick={() => setUnit("year")}>{tr("Năm", "Years")}</button>
      </div>
      <small className="hint">{unit === "year" ? tr("Từ 1 đến 5 năm.", "From 1 to 5 years.") : tr("Từ 1 đến 60 tháng. Số 1 là hằng tháng. 60 tháng là 5 năm.", "From 1 to 60 months. 1 is every month. 60 months is 5 years.")}</small>
      <label htmlFor="plan-start">{tr("Tháng bắt đầu", "Start month")}</label>
      <input id="plan-start" type="month" value={start} onChange={(event) => setStart(event.target.value)} />
      <small className="hint">{tr("Lần chi đầu tiên. Các lần sau cách đúng chu kỳ. Tháng tính từ ngày 25.", "The first time it is spent. Later ones follow the same gap. A month starts on the 25th.")}</small>
      {view === "all" && (
        <div className="seg">
          <button type="button" className={book === "family" ? "on p" : ""} onClick={() => setBook("family")}>{scopeName("family")}</button>
          <button type="button" className={book === "personal" ? "on p" : ""} onClick={() => setBook("personal")}>{scopeName("personal")}</button>
        </div>
      )}
      <div className="btns">
        <button type="button" className="b1" onClick={onSave}>{editing === null ? tr("Thêm", "Add") : tr("Lưu", "Save")}</button>
        {editing !== null && <button type="button" className="b2" onClick={reset}>{tr("Hủy", "Cancel")}</button>}
        <button type="button" className="b2" onClick={() => {
          const ready = withIncome(data);
          if (!ready) return;
          onCommit(ready);
          onExport(view, horizon);
        }}>{tr("Xuất PDF", "Export PDF")}</button>
        <button type="button" className="b2" onClick={onClose}>{tr("Đóng", "Close")}</button>
      </div>
    </>
  );
}

type MenuPinId =
  | "totals" | "find" | "balances"
  | "accounts" | "cats" | "budgets" | "salary"
  | "report" | "pdf"
  | "plans"
  | "backup" | "restore" | "cloud" | "reset";

type MenuGroupId = "figures" | "book" | "report" | "plan" | "data";

type MenuEntry = {
  id: MenuPinId;
  icon: string;
  label: string;
  danger?: boolean;
  run: () => void;
};

type MenuGroup = { id: MenuGroupId; label: string; items: MenuEntry[] };

const MENU_PIN_KEY = "tcgd_menu_pins";
const MENU_PIN_IDS: MenuPinId[] = [
  "totals", "find", "balances",
  "accounts", "cats", "budgets", "salary",
  "report", "pdf",
  "plans",
  "backup", "restore", "cloud", "reset",
];

function readMenuPins(): Set<MenuPinId> {
  try {
    const raw = localStorage.getItem(MENU_PIN_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((id): id is MenuPinId => MENU_PIN_IDS.includes(id as MenuPinId)));
  } catch {
    return new Set();
  }
}

function writeMenuPins(pins: Set<MenuPinId>) {
  try {
    localStorage.setItem(MENU_PIN_KEY, JSON.stringify([...pins]));
  } catch {
    /* ignore quota / private mode */
  }
}

function MenuSheet({ onClose, onPick, onBackup, onRestore, onReset, docked = false }: {
  onClose: () => void;
  onPick: (dialog: Dialog) => void;
  onBackup: () => void;
  onRestore: () => void;
  onReset: () => void;
  docked?: boolean;
}) {
  useLang();
  const [group, setGroup] = useState<MenuGroupId | null>(null);
  const [pins, setPins] = useState<Set<MenuPinId>>(() => readMenuPins());
  const groups: MenuGroup[] = [
    {
      id: "figures",
      label: tr("Số liệu", "Figures"),
      items: [
        { id: "totals", icon: "💵", label: tr("Tổng thu chi", "Income and expense"), run: () => onPick({ kind: "totals" }) },
        { id: "find", icon: "🔍", label: tr("Tìm khoản đã chi", "Find an expense"), run: () => onPick({ kind: "find" }) },
        { id: "balances", icon: "💳", label: tr("Số dư tài khoản", "Balances"), run: () => onPick({ kind: "balances" }) },
      ],
    },
    {
      id: "book",
      label: tr("Sổ", "Ledger"),
      items: [
        { id: "accounts", icon: "🏦", label: tr("Tài khoản", "Accounts"), run: () => onPick({ kind: "accounts" }) },
        { id: "cats", icon: "⚙", label: tr("Danh mục", "Categories"), run: () => onPick({ kind: "cats", flow: "expense" }) },
        { id: "budgets", icon: "🎯", label: tr("Ngân sách", "Budgets"), run: () => onPick({ kind: "budgets" }) },
        { id: "salary", icon: "💼", label: tr("Lương gia đình", "Family salary"), run: () => onPick({ kind: "salary" }) },
      ],
    },
    {
      id: "report",
      label: tr("Báo cáo", "Reports"),
      items: [
        { id: "report", icon: "📊", label: tr("Báo cáo", "Report"), run: () => onPick({ kind: "report" }) },
        { id: "pdf", icon: "📄", label: tr("Xuất PDF", "Export PDF"), run: () => onPick({ kind: "pdf" }) },
      ],
    },
    {
      id: "plan",
      label: tr("Dự tính", "Planning"),
      items: [
        { id: "plans", icon: "📅", label: tr("Khoản sẽ chi", "Planned spending"), run: () => onPick({ kind: "plans" }) },
      ],
    },
    {
      id: "data",
      label: tr("Dữ liệu", "Data"),
      items: [
        { id: "backup", icon: "💾", label: tr("Sao lưu", "Back up"), run: onBackup },
        { id: "restore", icon: "📥", label: tr("Khôi phục", "Restore"), run: onRestore },
        { id: "cloud", icon: "☁", label: tr("Mây", "Cloud"), run: () => onPick({ kind: "cloud" }) },
        { id: "reset", icon: "🗑", label: tr("Xóa toàn bộ dữ liệu", "Delete all data"), danger: true, run: onReset },
      ],
    },
  ];

  function toggleGroup(id: MenuGroupId) {
    setGroup((current) => current === id ? null : id);
  }

  function togglePin(id: MenuPinId) {
    setPins((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      writeMenuPins(next);
      return next;
    });
  }

  function renderItem(item: MenuEntry, withPin: boolean) {
    if (!withPin) {
      return (
        <button key={item.id} type="button" className={item.danger ? "danger" : undefined} onClick={item.run}>
          <span aria-hidden="true">{item.icon}</span> {item.label}
        </button>
      );
    }
    const pinned = pins.has(item.id);
    return (
      <div key={item.id} className="menu-item">
        <button type="button" className={item.danger ? "menu-go danger" : "menu-go"} onClick={item.run}>
          <span aria-hidden="true">{item.icon}</span> {item.label}
        </button>
        <button
          type="button"
          className={pinned ? "menu-pin on" : "menu-pin"}
          aria-label={pinned ? tr(`Bỏ ghim ${item.label}`, `Unpin ${item.label}`) : tr(`Ghim ${item.label}`, `Pin ${item.label}`)}
          aria-pressed={pinned}
          onClick={() => togglePin(item.id)}
        >
          <span aria-hidden="true">📌</span>
        </button>
      </div>
    );
  }

  return (
    <>
      {!docked && (
        <div className="drawer-head">
          <h3>{tr("Menu", "Menu")}</h3>
          <button type="button" className="drawer-x" aria-label={tr("Đóng menu", "Close menu")} onClick={onClose}>✕</button>
        </div>
      )}
      {groups.map((section) => {
        if (docked) {
          return (
            <div key={section.id}>
              <p className="menu-label">{section.label}</p>
              <div className="menu-list">
                {section.items.map((item) => renderItem(item, false))}
              </div>
            </div>
          );
        }
        const open = group === section.id;
        const visible = open ? section.items : section.items.filter((item) => pins.has(item.id));
        return (
          <div key={section.id}>
            <button
              type="button"
              className={open ? "menu-label on" : "menu-label"}
              onClick={() => toggleGroup(section.id)}
            >
              {section.label}
            </button>
            {visible.length > 0 && (
              <div className="menu-list">
                {visible.map((item) => renderItem(item, true))}
              </div>
            )}
          </div>
        );
      })}
      <div className="menu-list tail">
        <button type="button" onClick={() => onPick({ kind: "help" })}><span aria-hidden="true">❓</span> {tr("Hướng dẫn", "Guide")}</button>
      </div>
      <p className="menu-label quiet">{tr("Ngôn ngữ", "Language")}</p>
      <div className="seg lang">
        <button type="button" className={getLang() === "vi" ? "on p" : ""} onClick={() => setLang("vi")}>Vi</button>
        <button type="button" className={getLang() === "en" ? "on p" : ""} onClick={() => setLang("en")}>En</button>
      </div>
      {!docked && <div className="btns"><button type="button" className="b2" onClick={onClose}>{tr("Đóng", "Close")}</button></div>}
    </>
  );
}

function CloudMark({ mode }: { mode: "on" | "off" | "sync" }) {
  return (
    <svg className="cloud-mark" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M7 17h10a3.5 3.5 0 0 0 .4-7 5 5 0 0 0-9.7-1.3A3.5 3.5 0 0 0 7 17z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      {mode === "off" && <path d="M4.5 4.5l15 15" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />}
    </svg>
  );
}

function CloudSheet({ email, onClose, onSignedIn, onSignedOut }: { email: string | null; onClose: () => void; onSignedIn: () => void; onSignedOut: () => void }) {
  const [mode] = useState<"in" | "up">("in");
  const [address, setAddress] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!cloudConfig()) {
    return (
      <>
        <h3>{tr("Đưa sổ lên Supabase", "Put the ledger on Supabase")}</h3>
        <div className="gd">
          <p>{tr("1. Tạo project trên supabase.com.", "1. Create a project on supabase.com.")}</p>
          <p>{tr("2. Authentication, Providers, Email: tắt Confirm email.", "2. Authentication, Providers, Email: turn off Confirm email.")}</p>
          <p>{tr("3. SQL Editor: chạy file supabase/schema.sql.", "3. SQL Editor: run supabase/schema.sql.")}</p>
          <p>{tr("4. Bấm Connect ở trên cùng project. Copy Project URL, dạng https://xxxx.supabase.co. Trong Settings, API Keys, tab Publishable and secret: copy khóa bắt đầu bằng sb_publishable_. Đó là khóa anon mới. Không copy sb_secret_ hay service_role.", "4. Tap Connect at the top of the project. Copy the Project URL, like https://xxxx.supabase.co. In Settings, API Keys, Publishable and secret: copy the key that starts with sb_publishable_. That is the new anon key. Do not copy sb_secret_ or service_role.")}</p>
          <p>{tr("5. Tạo file .env cạnh package.json. Dán URL vào VITE_SUPABASE_URL và khóa publishable vào VITE_SUPABASE_ANON_KEY, rồi chạy lại app. Trang GitHub thì thêm hai secret cùng tên cho Actions.", "5. Create a .env file next to package.json. Put the URL in VITE_SUPABASE_URL and the publishable key in VITE_SUPABASE_ANON_KEY, then restart the app. On GitHub Pages, add the same two secrets for Actions.")}</p>
          <p>{tr("6. Bấm Mây, tạo một tài khoản. Điện thoại khác đăng nhập cùng email thì thấy sổ này.", "6. Open Cloud and create an account. Another phone signed in with the same email sees this ledger.")}</p>
        </div>
        <div className="btns"><button type="button" className="b1" onClick={onClose}>{tr("Đóng", "Close")}</button></div>
      </>
    );
  }
  if (email) {
    return (
      <>
        <h3>{tr("Mây", "Cloud")}</h3>
        <p>{tr(`Đang đăng nhập ${email}. Sổ lưu trên Supabase. Icon mây ở đầu trang báo khi mất kết nối, và dòng bên cạnh là lần đồng bộ gần nhất.`, `Signed in as ${email}. The ledger is on Supabase. The cloud icon in the header shows when the connection drops, and the line beside it is the last sync.`)}</p>
        <div className="btns">
          <button type="button" className="b2" onClick={() => void signOut().then(onSignedOut)}>{tr("Đăng xuất", "Sign out")}</button>
          <button type="button" className="b1" onClick={onClose}>{tr("Đóng", "Close")}</button>
        </div>
      </>
    );
  }
  async function submit() {
    if (password.length < 6) {
      setError(tr("Mật khẩu cần ít nhất 6 ký tự.", "The password needs at least 6 characters."));
      return;
    }
    setBusy(true);
    setError(null);
    if (mode === "in") {
      const message = await signIn(address, password);
      setBusy(false);
      if (message) setError(message);
      else onSignedIn();
      return;
    }
    const created = await signUp(address, password);
    setBusy(false);
    if (created.error) {
      setError(created.error);
      return;
    }
    if (created.needsConfirm) {
      setError(tr("Đã tạo tài khoản. Mở email để xác nhận rồi đăng nhập, hoặc tắt Confirm email trên Supabase.", "Account created. Open the email to confirm, then sign in, or turn off Confirm email in Supabase."));
      return;
    }
    onSignedIn();
  }
  return (
    <>
      <h3>{mode === "in" ? tr("Đăng nhập mây", "Sign in to the cloud") : tr("Tạo tài khoản mây", "Create a cloud account")}</h3>
      <label>Email</label>
      <input type="email" autoComplete="username" value={address} onChange={(event) => setAddress(event.target.value)} />
      <label>{tr("Mật khẩu", "Password")}</label>
      <input type="password" autoComplete={mode === "in" ? "current-password" : "new-password"} value={password} onChange={(event) => setPassword(event.target.value)} />
      {error && <p className="err">{error}</p>}
      <div className="btns">
        <button type="button" className="b1" disabled={busy} onClick={() => void submit()}>{busy ? tr("Đang làm…", "Working…") : mode === "in" ? tr("Đăng nhập", "Sign in") : tr("Tạo", "Create")}</button>
      </div>
    </>
  );
}

function PdfSheet({ month, initialScope, onClose, onExport }: {
  month: string;
  initialScope: LedgerScope;
  onClose: () => void;
  onExport: (includeBalances: boolean, scope: ReportScope, span: number, expenseOnly: boolean) => void;
}) {
  const [picked, setPicked] = useState<ReportScope>(initialScope);
  const [balances, setBalances] = useState(false);
  const [expenseOnly, setExpenseOnly] = useState(false);
  const [many, setMany] = useState(false);
  const [count, setCount] = useState("3");
  const span = many ? pdfSpan(count) : 1;
  return (
    <>
      <h3>{tr("Xuất PDF", "Export PDF")}</h3>
      <small className="hint">{tr("Báo cáo", "Report")} {monthLabel(month)}. {tr("Biểu đồ cột là 12 tháng, nét đứt là chi trung bình. Chi tiết là tháng này, hoặc thêm các tháng trước.", "The columns cover 12 months and the dashed line is average expense. The detail is this month, or earlier months too.")}</small>
      <small className="hint">{tr("Sổ", "Ledger")}</small>
      <div className="seg three">
        <button type="button" className={picked === "family" ? "on p" : ""} onClick={() => setPicked("family")}>{reportScopeName("family")}</button>
        <button type="button" className={picked === "personal" ? "on p" : ""} onClick={() => setPicked("personal")}>{reportScopeName("personal")}</button>
        <button type="button" className={picked === "all" ? "on p" : ""} onClick={() => setPicked("all")}>{reportScopeName("all")}</button>
      </div>
      <small className="hint">{tr("Nội dung", "Content")}</small>
      <div className="seg">
        <button type="button" className={expenseOnly ? "" : "on p"} onClick={() => setExpenseOnly(false)}>{tr("Thu + Chi", "In + Out")}</button>
        <button type="button" className={expenseOnly ? "on p" : ""} onClick={() => setExpenseOnly(true)}>{tr("Chỉ chi", "Expenses only")}</button>
      </div>
      <small className="hint">{tr("Chi tiết chi tiêu", "Spending detail")}</small>
      <div className="seg">
        <button type="button" className={many ? "" : "on p"} onClick={() => setMany(false)}>{tr("Tháng này", "This month")}</button>
        <button type="button" className={many ? "on p" : ""} onClick={() => setMany(true)}>{tr("Nhiều tháng", "Several months")}</button>
      </div>
      {many && (
        <>
          <label htmlFor="pdf-span">{tr("Số tháng, tối đa 6", "Number of months, up to 6")}</label>
          <input
            id="pdf-span"
            inputMode="numeric"
            value={count}
            onChange={(event) => {
              const digits = event.target.value.replace(/\D/g, "");
              const last = digits.slice(-1);
              if (!last || last === "0") {
                setCount("");
                return;
              }
              setCount(String(Math.min(6, Number(last))));
            }}
          />
          <small className="hint">
            {span > 1 ? tr(`In ${span} tháng, đến ${monthLabel(month).toLowerCase()}.`, `Prints ${span} months, through ${monthLabel(month)}.`) : tr("Nhập từ 1 đến 6.", "Enter 1 to 6.")}
          </small>
        </>
      )}
      <small className="hint">{tr("Số dư tài khoản", "Balances")}</small>
      <div className="seg">
        <button type="button" className={balances ? "" : "on p"} onClick={() => setBalances(false)}>{tr("Không xuất", "Leave out")}</button>
        <button type="button" className={balances ? "on p" : ""} onClick={() => setBalances(true)}>{tr("Xuất số dư", "Include balances")}</button>
      </div>
      <div className="btns">
        <button type="button" className="b2" onClick={onClose}>{tr("Hủy", "Cancel")}</button>
        <button type="button" className="b1" onClick={() => onExport(balances, picked, span, expenseOnly)}>{tr("Xuất", "Export")}</button>
      </div>
    </>
  );
}

function pdfSpan(text: string): number {
  const value = Number(text);
  if (!Number.isInteger(value) || value < 1) return 1;
  return Math.min(6, value);
}

function Sheet({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  return (
    <div className="ov-bg" onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="sh" role="dialog">{children}</div>
    </div>
  );
}

function FindSheet({ data, onClose, onOpen }: { data: AppData; onClose: () => void; onOpen: (tx: Transaction) => void }) {
  const [book, setBook] = useState<ReportScope>("all");
  const [text, setText] = useState("");
  const draft = isAmountDraft(text);
  const amount = draft ? null : parseAmount(text);
  const ready = amount !== null && amount > 0;
  const hits = ready ? searchExpenses(data.transactions, { amount, scope: book }) : [];
  const shown = hits.slice(0, 30);
  return (
    <>
      <h3>{tr("Tìm khoản đã chi", "Find an expense")}</h3>
      <small className="hint">{tr("Gõ số tiền để xem khoản chi đó đã ghi chưa. Chọn một sổ hoặc cả hai.", "Type an amount to see if that expense was recorded. Pick one ledger or both.")}</small>
      <div className="seg three">
        <button type="button" className={book === "family" ? "on p" : ""} onClick={() => setBook("family")}>{tr("Gia đình", "Family")}</button>
        <button type="button" className={book === "personal" ? "on p" : ""} onClick={() => setBook("personal")}>{tr("Cá nhân", "Personal")}</button>
        <button type="button" className={book === "all" ? "on p" : ""} onClick={() => setBook("all")}>{tr("Cả hai", "Both")}</button>
      </div>
      <label htmlFor="find-amount">{tr("Số tiền đã chi", "Amount spent")}</label>
      <MoneyField id="find-amount" value={text} onChange={setText} />
      {text.trim() === "" ? null : draft ? (
        <p className="hint">{tr("Số còn dang dở. Gõ đủ số hoặc thêm k, tr.", "Finish the number, or add k or tr.")}</p>
      ) : !ready ? (
        <p className="hint">{tr("Không đọc được số tiền.", "That amount could not be read.")}</p>
      ) : hits.length === 0 ? (
        <div className="empty">{tr("Chưa ghi khoản chi", "No expense recorded for")} {formatVnd(amount)}.</div>
      ) : (
        <>
          <p className="hint">
            {tr("Đã ghi", "Recorded")} {hits.length} {tr("khoản chi", "expenses of")} {formatVnd(amount)}
            {book === "all" ? tr(" ở cả hai sổ.", " across both ledgers.") : tr(` trong sổ ${scopeName(book).toLowerCase()}.`, ` in the ${scopeName(book).toLowerCase()} ledger.`)}
          </p>
          <div className="list">
            {shown.map((tx) => (
              <button type="button" key={tx.id} className="row" onClick={() => onOpen(tx)}>
                <div className="l">
                  <b>{tx.category}{tx.sub ? ` › ${tx.sub}` : ""}</b>
                  <small>
                    {formatFullDay(tx.date)} · {scopeName(tx.scope)} · {accountName(data, tx.accountId)}
                    {tx.note ? ` · ${tx.note}` : ""}
                  </small>
                </div>
                <span className="amt x">−{formatVnd(tx.amount)}</span>
              </button>
            ))}
          </div>
          {hits.length > shown.length && <p className="hint">{tr(`Đang hiện ${shown.length} khoản mới nhất.`, `Showing the ${shown.length} newest.`)}</p>}
        </>
      )}
      <div className="btns"><button type="button" className="b2" onClick={onClose}>{tr("Đóng", "Close")}</button></div>
    </>
  );
}

function AskDialog({ title, onCancel, onOk }: { title: string; onCancel: () => void; onOk: (value: string) => void }) {
  const [value, setValue] = useState("");
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  return (
    <>
      <h3>{title}</h3>
      <input ref={ref} value={value} onChange={(event) => setValue(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") onOk(value); }} />
      <div className="btns">
        <button type="button" className="b2" onClick={onCancel}>{tr("Hủy", "Cancel")}</button>
        <button type="button" className="b1" onClick={() => onOk(value)}>OK</button>
      </div>
    </>
  );
}

function AccountsSheet({ data, onClose, onAdd, onEdit }: { data: AppData; onClose: () => void; onAdd: () => void; onEdit: (id: string) => void }) {
  const snapshots = accountSnapshots(data, todayISO());
  return (
    <>
      <h3>🏦 {tr("Tài khoản / nguồn tiền", "Accounts")}</h3>
      <div className="list">
        {snapshots.length === 0 && <div className="empty">{tr("Chưa có tài khoản", "No accounts yet")}</div>}
        {snapshots.map((snapshot) => (
          <button type="button" key={snapshot.account.id} className="row" onClick={() => onEdit(snapshot.account.id)}>
            <div className="l">
              <b>{KIND_ICON[snapshot.account.kind]} {snapshot.account.name}</b>
              <small>{snapshot.account.kind === "cr" ? tr("Khả dụng ", "Available ") : tr("Số dư ", "Balance ")}{snapshot.primary || formatVnd(snapshot.available)}</small>
            </div>
            <span>✏</span>
          </button>
        ))}
      </div>
      <div className="btns">
        <button type="button" className="b2" onClick={onClose}>{tr("Đóng", "Close")}</button>
        <button type="button" className="b1" onClick={onAdd}>＋ {tr("Tài khoản", "Account")}</button>
      </div>
    </>
  );
}

function incomeName(data: AppData, scope: LedgerScope): string {
  const names = listOf(data, scope, "income").map((item) => item.name);
  return names.includes("Lương") ? "Lương" : (names[0] ?? "");
}

function ShareBox({ title, tone, names, category, onCategory, amount, onAmount, suggestions }: {
  title: string;
  tone: "family" | "personal";
  names: string[];
  category: string;
  onCategory: (value: string) => void;
  amount: string;
  onAmount: (value: string) => void;
  suggestions: number[];
}) {
  const picked = names.includes(category) ? category : (names[0] ?? "");
  const typed = parseAmount(amount);
  return (
    <div className={`share ${tone}`}>
      <b>{title}</b>
      <label>{tr("Danh mục", "Category")}</label>
      <select value={picked} onChange={(event) => onCategory(event.target.value)}>
        {names.map((name) => <option key={name} value={name}>{name}</option>)}
      </select>
      <label>{tr("Số tiền", "Amount")}</label>
      {suggestions.length > 0 && (
        <div className="amt-picks" aria-label={`${tr("Số đã nhập", "Amounts used before")} ${title}`}>
          {suggestions.map((value) => (
            <button
              type="button"
              key={value}
              className={typed === value ? "on" : ""}
              onClick={() => onAmount(formatAmountTyping(String(value)))}
            >
              {formatVnd(value)}
            </button>
          ))}
        </div>
      )}
      <MoneyField value={amount} onChange={onAmount} />
    </div>
  );
}

function MoneyField({ id, className, value, onChange }: { id?: string; className?: string; value: string; onChange: (value: string) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const caret = useRef<number | null>(null);

  useEffect(() => {
    if (!ref.current) return;
    const pos = caret.current;
    if (pos === null) {
      if (document.activeElement === ref.current) {
        const end = ref.current.value.length;
        ref.current.setSelectionRange(end, end);
      }
      return;
    }
    caret.current = null;
    ref.current.setSelectionRange(pos, pos);
  }, [value]);

  function onInput(event: ChangeEvent<HTMLInputElement>) {
    const next = editAmount(value, event.target.value, event.target.selectionStart ?? event.target.value.length);
    caret.current = next.cursor;
    if (next.text === value) {
      event.target.value = next.text;
      event.target.setSelectionRange(next.cursor, next.cursor);
      return;
    }
    onChange(next.text);
  }

  return (
    <input
      id={id}
      className={className}
      ref={ref}
      inputMode="decimal"
      autoComplete="off"
      value={value}
      onChange={onInput}
    />
  );
}

function depositTerm(data: AppData, tx: Transaction): string {
  if (tx.type !== "p") return "";
  const item = (data.deposits ?? []).find((deposit) => deposit.transferId === tx.id);
  if (!item) return "";
  return tr(
    ` · ${item.months} tháng · ${formatRate(item.rate)}${item.closed ? " · đã tất toán" : ""}`,
    ` · ${item.months} months · ${formatRate(item.rate)}${item.closed ? " · settled" : ""}`,
  );
}

function figureCaption(figure: AccountStatement["figure"]): string {
  if (figure === "available") return tr("Khả dụng", "Available");
  if (figure === "debt") return tr("Dư nợ", "Owed");
  return tr("Số dư", "Balance");
}

const STATEMENT_LOOKBACKS: StatementLookback[] = ["1w", "2w", "3w", "1m"];

function statementLookbackLabel(preset: StatementLookback): string {
  if (preset === "1w") return tr("1 tuần", "1 week");
  if (preset === "2w") return tr("2 tuần", "2 weeks");
  if (preset === "3w") return tr("3 tuần", "3 weeks");
  return tr("1 tháng", "1 month");
}

function StatementSheet({ data, accountId, month, onClose, onExport }: {
  data: AppData;
  accountId: string;
  month: string;
  onClose: () => void;
  onExport: (statement: AccountStatement) => void;
}) {
  useLang();
  const today = todayISO();
  const bounds = monthBounds(month) ?? { start: `${month}-01`, end: today };
  const [from, setFrom] = useState(bounds.start);
  const [to, setTo] = useState(bounds.end);
  const [lookback, setLookback] = useState<StatementLookback | "custom">("custom");
  const statement = accountStatement(data, accountId, from, to, today);
  const account = data.accounts.find((item) => item.id === accountId);

  function applyLookback(preset: StatementLookback) {
    const range = statementLookback(today, preset);
    setLookback(preset);
    setFrom(range.from);
    setTo(range.to);
  }

  if (!account || !statement) {
    return (
      <>
        <h3>{tr("Sao kê tài khoản", "Account statement")}</h3>
        <p className="hint">{tr("Không đọc được tài khoản hoặc khoảng ngày.", "Could not read the account or date range.")}</p>
        <div className="btns"><button type="button" className="b1" onClick={onClose}>{tr("Đóng", "Close")}</button></div>
      </>
    );
  }
  const label = figureCaption(statement.figure);
  return (
    <>
      <h3>{tr("Sao kê", "Statement")} · {KIND_ICON[account.kind]} {account.name}</h3>
      <small className="hint">{tr("Gộp cả Gia đình và Cá nhân để đối chiếu tài khoản thật. Chi dự kiến chưa trừ thì không vào số dư chạy. Dòng mới nhất ở trên.", "Family and Personal combined, for matching the real account. Planned expenses are not in the running balance. Newest lines first.")}</small>
      <div className="presets" role="group" aria-label={tr("Khoảng sao kê", "Statement range")}>
        {STATEMENT_LOOKBACKS.map((preset) => (
          <button
            key={preset}
            type="button"
            className={lookback === preset ? "on" : ""}
            onClick={() => applyLookback(preset)}
          >
            {statementLookbackLabel(preset)}
          </button>
        ))}
      </div>
      <div className="g2">
        <div>
          <label htmlFor="stmt-from">{tr("Từ ngày", "From")}</label>
          <input
            id="stmt-from"
            type="date"
            value={from}
            onChange={(event) => {
              setLookback("custom");
              setFrom(event.target.value);
            }}
          />
        </div>
        <div>
          <label htmlFor="stmt-to">{tr("Đến ngày", "To")}</label>
          <input
            id="stmt-to"
            type="date"
            value={to}
            onChange={(event) => {
              setLookback("custom");
              setTo(event.target.value);
            }}
          />
        </div>
      </div>
      <div className="grid">
        <div className="c"><small>{label} {tr("đầu kỳ", "opening")}</small><div className="v">{formatVnd(statement.opening)}</div></div>
        <div className="c"><small>{label} {tr("cuối kỳ", "closing")}</small><div className={`v ${statement.closing < 0 ? "bad" : ""}`}>{formatVnd(statement.closing)}</div></div>
        <div className="c thu"><small>{tr("Tổng vào", "Total in")}</small><div className="v">{formatVnd(statement.totalIn)}</div></div>
        <div className="c chi"><small>{tr("Tổng ra", "Total out")}</small><div className="v">{formatVnd(statement.totalOut)}</div></div>
      </div>
      <div className="list gap">
        {statement.lines.length === 0 && <div className="empty">{tr("Không có giao dịch trong khoảng này.", "No entries in this range.")}</div>}
        {statement.lines.map((line) => (
          <div key={line.id} className="row stmt-line">
            <div className="l">
              <b>{line.title}</b>
              <small>{formatFullDay(line.date)} · {scopeName(line.scope)}</small>
            </div>
            <span className="amt">
              {line.inflow > 0 && <span className="t">+{formatVnd(line.inflow)}</span>}
              {line.outflow > 0 && <span className="x">−{formatVnd(line.outflow)}</span>}
              <small className="bal">{label} {formatVnd(line.balance)}</small>
            </span>
          </div>
        ))}
      </div>
      {statement.planned.length > 0 && (
        <>
          <h4>{tr("Chi dự kiến (chưa trừ tài khoản)", "Planned expenses (not charged yet)")}</h4>
          <div className="list">
            {statement.planned.map((row) => (
              <div key={row.id} className="row">
                <div className="l">
                  <b>{row.title}</b>
                  <small>{formatFullDay(row.date)} · {scopeName(row.scope)}</small>
                </div>
                <span className="amt ahead">{tr("dự kiến", "planned")} {formatVnd(row.amount)}</span>
              </div>
            ))}
          </div>
        </>
      )}
      <div className="btns">
        <button type="button" className="b2" onClick={() => onExport(statement)}>{tr("Xuất PDF", "Export PDF")}</button>
        <button type="button" className="b1" onClick={onClose}>{tr("Đóng", "Close")}</button>
      </div>
    </>
  );
}

function ReconcilePanel({ data, scope, onCommit, onError }: { data: AppData; scope: LedgerScope; onCommit: (next: AppData) => void; onError: (text: string) => void }) {
  const snaps = accountSnapshots(data, todayISO()).filter((snapshot) => snapshot.account.kind !== "sv");
  const [actuals, setActuals] = useState<Record<string, string>>({});
  const [date, setDate] = useState(todayISO);
  const [book, setBook] = useState<LedgerScope>(scope);
  const [how, setHow] = useState<Record<string, "category" | "transfer">>({});
  const [category, setCategory] = useState<Record<string, string>>({});
  const [otherId, setOtherId] = useState<Record<string, string>>({});
  if (snaps.length === 0) return null;
  const others = data.accounts.filter((account) => account.kind !== "sv");

  function chosenCategory(flow: "income" | "expense", accountId: string): string {
    const names = listOf(data, book, flow).map((item) => item.name);
    const options = names.includes(ADJUST_CATEGORY) ? names : [...names, ADJUST_CATEGORY];
    const current = category[accountId] ?? "";
    if (options.includes(current)) return current;
    if (options.includes(ADJUST_CATEGORY)) return ADJUST_CATEGORY;
    return options[0] ?? "";
  }

  function save(accountId: string, actualText: string, flow: "income" | "expense") {
    const result = reconcileAccount(data, {
      accountId,
      actualText,
      date,
      scope: book,
      today: todayISO(),
      how: how[accountId] ?? "category",
      category: chosenCategory(flow, accountId),
      otherAccountId: otherId[accountId] ?? "",
    });
    if (!result.ok) {
      onError(result.error);
      return;
    }
    onCommit(result.data);
  }

  return (
    <>
      <h3>{tr("Đối soát số dư", "Reconcile balances")}</h3>
      <small className="hint">{tr("Nhập số thật của từng tài khoản. Thẻ nhập hạn mức khả dụng. App hiện phần lệch và cách ghi.", "Type the real figure for each account. For a card, type the available limit. The app shows the gap and how to record it.")}</small>
      <label htmlFor="reconcile-date">{tr("Ngày của khoản lệch", "Date of the adjustment")}</label>
      <input id="reconcile-date" type="date" value={date} onChange={(event) => setDate(event.target.value)} />
      <div className="seg">
        <button type="button" className={book === "family" ? "on p" : ""} onClick={() => setBook("family")}>{scopeName("family")}</button>
        <button type="button" className={book === "personal" ? "on p" : ""} onClick={() => setBook("personal")}>{scopeName("personal")}</button>
      </div>
      {snaps.map((snapshot) => {
        const id = snapshot.account.id;
        const text = actuals[id] ?? "";
        const byDebt = comparesDebt(snapshot);
        const figure = checkFigure(snapshot);
        const parsed = text.trim() && !isAmountDraft(text) ? parseAmount(text) : null;
        const move = parsed !== null && parsed >= 0 ? reconcileMove(figure, parsed, byDebt) : undefined;
        const mode = how[id] ?? "category";
        const flow = move?.type === "t" ? "income" : "expense";
        const names = move ? listOf(data, book, flow).map((item) => item.name) : [];
        const options = names.includes(ADJUST_CATEGORY) ? names : [...names, ADJUST_CATEGORY];
        const picked = chosenCategory(flow, id);
        const label = byDebt ? tr("Dư nợ sổ", "Book debt") : snapshot.account.kind === "cr" ? tr("Khả dụng", "Available") : tr("Sổ đang", "Book balance");
        return (
          <div key={id}>
            <div className="row">
              <div className="l">
                <b>{KIND_ICON[snapshot.account.kind]} {snapshot.account.name}</b>
                <small>{label} {formatVnd(figure)}{byDebt ? tr(" · chưa có hạn mức", " · no limit yet") : ""}</small>
              </div>
            </div>
            <label htmlFor={`reconcile-${id}`}>{byDebt ? tr("Dư nợ thật", "Real debt") : snapshot.account.kind === "cr" ? tr("Khả dụng thật", "Real available") : tr("Số dư thật", "Real balance")}</label>
            <MoneyField id={`reconcile-${id}`} value={text} onChange={(value) => setActuals((prev) => ({ ...prev, [id]: value }))} />
            {parsed === null ? (
              <small className="hint">{tr("Nhập số đang thấy. Hết tiền thì nhập 0.", "Type the figure you see. If it is empty, type 0.")}</small>
            ) : !move ? (
              <small className="hint">{tr("Đã khớp.", "It matches.")}</small>
            ) : (
              <>
                <small className="hint">
                  {tr("Lệch", "Gap")} {formatVnd(move.amount)}. {gapHint(snapshot.account.kind, byDebt, move.type)}
                </small>
                <div className="seg">
                  <button type="button" className={mode === "category" ? "on p" : ""} onClick={() => setHow((prev) => ({ ...prev, [id]: "category" }))}>
                    {move.type === "x" ? tr("Ghi chi", "Record expense") : tr("Ghi thu", "Record income")}
                  </button>
                  <button type="button" className={mode === "transfer" ? "on p" : ""} onClick={() => setHow((prev) => ({ ...prev, [id]: "transfer" }))}>
                    {move.type === "x" ? tr("Chuyển đi", "Transfer out") : tr("Chuyển vào", "Transfer in")}
                  </button>
                </div>
                {mode === "category" ? (
                  <select aria-label={tr("Danh mục khoản lệch", "Category for the gap")} value={picked} onChange={(event) => setCategory((prev) => ({ ...prev, [id]: event.target.value }))}>
                    {options.map((name) => <option key={name} value={name}>{name}</option>)}
                  </select>
                ) : (
                  <select aria-label={tr("Tài khoản còn lại", "The other account")} value={otherId[id] ?? ""} onChange={(event) => setOtherId((prev) => ({ ...prev, [id]: event.target.value }))}>
                    <option value="">{tr("— Chọn tài khoản —", "— Choose an account —")}</option>
                    {others.filter((account) => account.id !== id).map((account) => (
                      <option key={account.id} value={account.id}>{account.name}</option>
                    ))}
                  </select>
                )}
                <div className="btns">
                  <button type="button" className="b1" onClick={() => save(id, text, flow)}>{tr("Ghi khoản lệch", "Record the gap")}</button>
                </div>
              </>
            )}
          </div>
        );
      })}
    </>
  );
}

function gapHint(kind: AccountKind, byDebt: boolean, type: "t" | "x"): string {
  if (kind === "cr" && !byDebt && type === "t") return tr("Khả dụng thật cao hơn. Trả thẻ thì chuyển từ tài khoản đã trả. Hoàn tiền thì ghi thu.", "Available is higher. If you paid the card, transfer from the account that paid. A refund is income.");
  if (kind === "cr" && !byDebt) return tr("Khả dụng thật thấp hơn. Thường là đã quẹt thẻ mà quên ghi chi.", "Available is lower. Usually a card spend that was not recorded.");
  if (byDebt && type === "x") return tr("Dư nợ thật cao hơn. Ghi chi nếu đã quẹt thẻ. Chuyển đi nếu đã rút tiền mặt từ thẻ.", "Debt is higher. Record an expense for a card spend, or a transfer out for a cash advance.");
  if (byDebt) return tr("Dư nợ thật thấp hơn. Thường là đã trả thẻ: chuyển từ tài khoản đã trả.", "Debt is lower. Usually a card payment: transfer from the account that paid.");
  if (type === "x") return tr("Số thật ít hơn. Ghi chi nếu đã tiêu. Chuyển đi nếu tiền đang nằm ở tài khoản khác.", "The real figure is lower. Record an expense if it was spent, or a transfer out if the money is in another account.");
  return tr("Số thật nhiều hơn. Ghi thu nếu có tiền vào. Chuyển vào nếu tiền lấy từ tài khoản khác.", "The real figure is higher. Record income if money came in, or a transfer in if it came from another account.");
}

function SavingsPanel({ data, onCommit, onError }: { data: AppData; onCommit: (next: AppData) => void; onError: (text: string) => void }) {
  const open = (data.deposits ?? []).filter((deposit) => !deposit.closed);
  const [settleId, setSettleId] = useState<number | null>(null);
  const [toAccountId, setToAccountId] = useState("");
  const [interest, setInterest] = useState("");
  const [date, setDate] = useState(todayISO);
  if (open.length === 0 && settleId === null) return null;
  const current = open.find((deposit) => deposit.id === settleId) ?? null;

  function begin(id: number) {
    setSettleId(id);
    setToAccountId("");
    setInterest("");
    setDate(todayISO());
  }

  function save() {
    if (!current) return;
    const result = settleSavings(data, { depositId: current.id, toAccountId, interestText: interest, date, today: todayISO() });
    if (!result.ok) {
      onError(result.error);
      return;
    }
    onCommit(result.data);
    setSettleId(null);
  }

  return (
    <>
      <h3>{tr("Sổ tiết kiệm đang gửi", "Savings on deposit")}</h3>
      <small className="hint">{tr("Sau ngày đáo hạn, mở app là lãi được ghi và sổ tự gửi tiếp. Đúng ngày đáo hạn thì bấm Tất toán nếu muốn rút.", "After the due date, opening the app posts the interest and rolls the term. On the due date, tap Settle if you want to withdraw.")}</small>
      {open.map((deposit) => {
        const account = data.accounts.find((item) => item.id === deposit.accountId);
        const due = savingsDue(deposit);
        const expected = savingsInterest(deposit.principal, deposit.rate, deposit.months);
        const matured = due <= todayISO();
        return (
          <div className="row" key={deposit.id}>
            <div className="l">
              <b>{account?.name ?? tr("Tiết kiệm", "Savings")} · {formatVnd(deposit.principal)}</b>
              <small>
                {deposit.months} {tr("tháng", "months")} · {formatRate(deposit.rate)} · {tr("đáo hạn", "due")} {formatFullDay(due)}
                {matured ? tr(" · đến hạn", " · due") : ""}
                {" · "}{deposit.interest === "compound" ? tr("lãi nhập gốc", "interest compounds") : tr("lãi về tài khoản khác", "interest pays out")}
                {" · "}{tr("lãi đủ hạn", "interest at term")} {formatVnd(expected)}
              </small>
            </div>
            <button type="button" className="b2 mini" onClick={() => begin(deposit.id)}>{tr("Tất toán", "Settle")}</button>
          </div>
        );
      })}
      {current && (
        <>
          <label htmlFor="settle-account">{tr("Tài khoản nhận tiền gốc", "Account that receives the principal")}</label>
          <select id="settle-account" value={toAccountId} onChange={(event) => setToAccountId(event.target.value)}>
            <option value="">{tr("— Chọn tài khoản —", "— Choose an account —")}</option>
            {data.accounts.filter((account) => account.id !== current.accountId && account.kind !== "sv").map((account) => (
              <option key={account.id} value={account.id}>{account.name}</option>
            ))}
          </select>
          <label htmlFor="settle-interest">{tr("Số lãi thực nhận", "Interest actually received")}</label>
          <MoneyField id="settle-interest" value={interest} onChange={setInterest} />
          <small className="hint">{tr("Tất toán sớm thì lãi suất khác. Nhập đúng số lãi ngân hàng báo. Không có lãi thì nhập 0.", "Settling early uses a different rate. Type the interest the bank reported. If there is none, type 0.")}</small>
          <label htmlFor="settle-date">{tr("Ngày tất toán", "Settlement date")}</label>
          <input id="settle-date" type="date" value={date} onChange={(event) => setDate(event.target.value)} />
          <div className="btns">
            <button type="button" className="b1" onClick={save}>{tr("Ghi tất toán", "Record settlement")}</button>
            <button type="button" className="b2" onClick={() => setSettleId(null)}>{tr("Hủy", "Cancel")}</button>
          </div>
        </>
      )}
    </>
  );
}

function AccountForm({ initial, onCancel, onSave, onDelete }: { initial?: Account; onCancel: () => void; onSave: (input: AccountInput) => void; onDelete?: () => void }) {
  const [name, setName] = useState(initial?.name ?? "");
  const [kind, setKind] = useState<AccountKind>(initial?.kind ?? "bank");
  const [opening, setOpening] = useState(initial?.opening ? formatAmountTyping(String(initial.opening)) : "");
  const [limit, setLimit] = useState(initial?.limit ? formatAmountTyping(String(initial.limit)) : "");
  return (
    <>
      <h3>{initial ? tr("Sửa tài khoản", "Edit account") : tr("Thêm tài khoản", "Add account")}</h3>
      <label>{tr("Tên", "Name")}</label>
      <input value={name} onChange={(event) => setName(event.target.value)} />
      <label>{tr("Loại", "Type")}</label>
      <select value={kind} onChange={(event) => setKind(event.target.value as AccountKind)}>
        <option value="bank">🏦 {tr("Ngân hàng", "Bank")}</option>
        <option value="ew">📱 {tr("Ví điện tử", "E-wallet")}</option>
        <option value="cash">💵 {tr("Tiền mặt", "Cash")}</option>
        <option value="cr">💳 {tr("Thẻ tín dụng", "Credit card")}</option>
        <option value="sv">🪙 {tr("Tiết kiệm", "Savings")}</option>
      </select>
      {kind === "sv" && <small className="hint">{tr("Nên để số dư ban đầu bằng 0. Mỗi lần chuyển tiền vào là một sổ, có kì hạn và lãi suất.", "Leave the opening balance at 0. Each transfer in starts a term, with its own length and rate.")}</small>}
      <label>{kind === "cr" ? tr("Dư nợ ban đầu (đã chi, chưa trả)", "Opening balance owed") : tr("Số dư ban đầu", "Opening balance")}</label>
      <MoneyField value={opening} onChange={setOpening} />
      {kind === "cr" && (
        <>
          <label>{tr("Hạn mức", "Limit")}</label>
          <MoneyField value={limit} onChange={setLimit} />
        </>
      )}
      <div className="btns">
        <button type="button" className="b2" onClick={onCancel}>{tr("Hủy", "Cancel")}</button>
        {onDelete && <button type="button" className="b3" onClick={onDelete}>{tr("Xóa", "Delete")}</button>}
        <button type="button" className="b1" onClick={() => onSave({ id: initial?.id, name, kind, openingText: opening, limitText: limit })}>{tr("Lưu", "Save")}</button>
      </div>
    </>
  );
}

function CategorySheet({ data, scope, flow, onFlow, onClose, onApply, onCommit, onColor, onAsk, onYes }: {
  data: AppData;
  scope: LedgerScope;
  flow: Flow;
  onFlow: (flow: Flow) => void;
  onClose: () => void;
  onApply: (result: Result) => void;
  onCommit: (data: AppData) => void;
  onColor: (name: string, color: string) => void;
  onAsk: (title: string, onOk: (value: string) => void) => void;
  onYes: (text: string, onYes: () => void) => void;
}) {
  const categories = listOf(data, scope, flow);
  return (
    <>
      <h3>⚙ {tr("Danh mục", "Categories")} · {scopeName(scope)}</h3>
      <div className="seg">
        <button type="button" className={flow === "income" ? "on t" : "t"} onClick={() => onFlow("income")}>{tr("Thu", "Income")}</button>
        <button type="button" className={flow === "expense" ? "on x" : "x"} onClick={() => onFlow("expense")}>{tr("Chi", "Expense")}</button>
      </div>
      <div className="list gap">
        {categories.length === 0 && <div className="empty">{tr("Chưa có danh mục", "No categories yet")}</div>}
        {categories.map((item) => (
          <div key={item.name} className="cat">
            <div className="h">
              <b>
                <input
                  className="cc"
                  type="color"
                  aria-label={`${tr("Màu", "Color")} ${item.name}`}
                  value={item.color || categoryColor(categories, item.name)}
                  onChange={(event) => onColor(item.name, event.target.value)}
                />
                {" "}{item.name}
              </b>
              <span className="actions">
                <button type="button" className="sm" onClick={() => onAsk(tr(`Tên danh mục con của "${item.name}"`, `Subcategory of "${item.name}"`), (name) => { if (name.trim()) onApply(addSub(data, flow, item.name, name, scope)); })}>＋ {tr("con", "sub")}</button>
                <button type="button" className="sm" onClick={() => onAsk(tr("Đổi tên danh mục", "Rename category"), (name) => { if (name.trim()) onApply(renameCategory(data, flow, item.name, name, scope)); })}>✏</button>
                <button type="button" className="sm" onClick={() => onYes(tr(`Xóa danh mục "${item.name}"? Các giao dịch cũ vẫn giữ nguyên tên này.`, `Delete category "${item.name}"? Old entries keep this name.`), () => onCommit(deleteCategory(data, flow, item.name, scope)))}>🗑</button>
              </span>
            </div>
            {item.subs.map((child) => (
              <div key={child} className="sc">
                <span>↳ {child}</span>
                <span className="actions">
                  <button type="button" className="sm" onClick={() => onAsk(tr("Đổi tên danh mục con", "Rename subcategory"), (name) => { if (name.trim()) onApply(renameSub(data, flow, item.name, child, name, scope)); })}>✏</button>
                  <button type="button" className="sm" onClick={() => onYes(tr(`Xóa danh mục con "${child}"?`, `Delete subcategory "${child}"?`), () => onCommit(deleteSub(data, flow, item.name, child, scope)))}>🗑</button>
                </span>
              </div>
            ))}
          </div>
        ))}
      </div>
      <div className="btns">
        <button type="button" className="b2" onClick={onClose}>{tr("Đóng", "Close")}</button>
        <button type="button" className="b1" onClick={() => onAsk(tr("Tên danh mục mới", "New category name"), (name) => { if (name.trim()) onApply(addCategory(data, flow, name, scope)); })}>＋ {tr("Danh mục", "Category")}</button>
      </div>
    </>
  );
}

function SalarySheet({ salary, onCancel, onSave }: { salary: FamilySalary; onCancel: () => void; onSave: (regular: string, bonus: string) => void }) {
  const [regular, setRegular] = useState(salary.regular > 0 ? formatAmountTyping(String(salary.regular)) : "");
  const [bonus, setBonus] = useState(salary.bonus > 0 ? formatAmountTyping(String(salary.bonus)) : "");
  return (
    <>
      <h3>💼 {tr("Lương gia đình", "Family salary")}</h3>
      <small className="hint">{tr("Cài số Gia đình nhận mỗi tháng. Tháng sổ 1, 4, 7, 10, 12 dùng mức thưởng quý. Khi chia lương, nhập Tổng thu: phần còn lại là Cá nhân. Để trống = chưa cài.", "Set the Family share for each month. Ledger months 1, 4, 7, 10 and 12 use the quarterly bonus. When splitting pay, enter the Total: the rest is Personal. Blank means not set.")}</small>
      <label htmlFor="salary-regular">{tr("Tháng thường", "Regular month")}</label>
      <MoneyField id="salary-regular" value={regular} onChange={setRegular} />
      <label htmlFor="salary-bonus">{tr("Tháng thưởng quý (1, 4, 7, 10, 12)", "Bonus quarter (1, 4, 7, 10, 12)")}</label>
      <MoneyField id="salary-bonus" value={bonus} onChange={setBonus} />
      <div className="btns">
        <button type="button" className="b2" onClick={onCancel}>{tr("Hủy", "Cancel")}</button>
        <button type="button" className="b1" onClick={() => onSave(regular, bonus)}>{tr("Lưu", "Save")}</button>
      </div>
    </>
  );
}

function BudgetForm({ names, budgets, onCancel, onSave }: { names: string[]; budgets: Record<string, number>; onCancel: () => void; onSave: (texts: Record<string, string>) => void }) {
  const [texts, setTexts] = useState<Record<string, string>>(() => Object.fromEntries(names.map((name) => [name, budgets[name] ? formatAmountTyping(String(budgets[name])) : ""])));
  return (
    <>
      <h3>🎯 {tr("Ngân sách tháng theo danh mục", "Monthly budget by category")}</h3>
      <small className="hint">{tr("Để trống hoặc 0 = không giới hạn. Vượt ngân sách sẽ bị tô đỏ.", "Blank or 0 means no limit. Going over the budget turns red.")}</small>
      {names.map((name) => (
        <div key={name}>
          <label>{name}</label>
          <MoneyField value={texts[name] ?? ""} onChange={(value) => setTexts((current) => ({ ...current, [name]: value }))} />
        </div>
      ))}
      <div className="btns">
        <button type="button" className="b2" onClick={onCancel}>{tr("Đóng", "Close")}</button>
        <button type="button" className="b1" onClick={() => onSave(texts)}>{tr("Lưu", "Save")}</button>
      </div>
    </>
  );
}

const SCOPE_KEY = "tcgd_scope";

function readScope(): LedgerScope {
  try {
    return localStorage.getItem(SCOPE_KEY) === "personal" ? "personal" : "family";
  } catch {
    return "family";
  }
}

function readStorageEnv(): Omit<Parameters<typeof storageNotice>[0], "hasEntries"> {
  let canWrite = true;
  try {
    localStorage.setItem("tcgd_probe", "1");
    localStorage.removeItem("tcgd_probe");
  } catch {
    canWrite = false;
  }
  const agent = navigator.userAgent;
  return {
    canWrite,
    inApp: /Zalo|FBAN|FBAV|Instagram|Line\//.test(agent),
    ios: /iPhone|iPad|iPod/.test(agent),
    chrome: /CriOS/.test(agent),
    standalone:
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true,
  };
}

function toneClass(tone: Tone): string {
  if (tone === "bad") return "bad";
  if (tone === "warn") return "wr";
  if (tone === "ok") return "ok";
  return "";
}

function primaryText(snapshot: AccountSnapshot): string {
  if (snapshot.primary) return snapshot.primary;
  return `${snapshot.showWarning ? "⚠ " : ""}${formatVnd(snapshot.available)}`;
}

function accountName(data: AppData, id: string | undefined): string {
  return data.accounts.find((account) => account.id === id)?.name ?? "?";
}

function pdfName(scope: ReportScope, range: string): string {
  const book = scope === "family" ? "gia-dinh" : scope === "personal" ? "ca-nhan" : "tong";
  return `thu-chi-${book}-${range}.pdf`;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function canShareFile(file: File): boolean {
  try {
    return !!navigator.canShare?.({ files: [file] });
  } catch {
    return false;
  }
}

let fontTask: Promise<string> | null = null;

function loadFont(): Promise<string> {
  fontTask ??= fetch(fontUrl)
    .then((response) => {
      if (!response.ok) throw new Error("font");
      return response.arrayBuffer();
    })
    .then((buffer) => bytesToBase64(new Uint8Array(buffer)))
    .catch((error: unknown) => {
      fontTask = null;
      throw error;
    });
  return fontTask;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return btoa(binary);
}

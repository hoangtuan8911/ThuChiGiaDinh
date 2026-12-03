import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import {
  accountSnapshots,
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
  checkFigure,
  comparesDebt,
  reconcileMove,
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
import { getLang, setLang, tr, trCloud, useLang } from "./i18n";
import { editAmount, formatAmountTyping, formatDateTime, formatDay, formatFullDay, formatSyncTime, formatVnd, isAmountDraft, ledgerMonthOf, monthLabel, monthRangeLabel, parseAmount, parseRate, shiftMonth, shortVnd, todayISO, viewingMonth } from "./money";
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
  savePlan,
  setPlanIncome,
  settleSavings,
  saveSplitIncome,
  saveTransaction,
  setCategoryColor,
  type AccountInput,
  type Result,
} from "./mutate";
import { cloudConfig, currentEmail, pullBook, pushBook, readDirty, readStamp, signIn, signOut, signUp, writeDirty, writeStamp } from "./cloud";
import { cloudStatus, planSync } from "./cloudSync";
import { normalize } from "./migrate";
import { ReportSheet, type ReportExport } from "./report";
import { SOURCE } from "./source";
import { storageNotice } from "./browserNotice";
import { openingSwipe, swipeEdge, type ScreenEdge } from "./edge";
import { currentRevision, loadAppData, loadMirror, loadUndo, mirrorCurrent, rememberRevision, saveAppData, saveUndo } from "./storage";
import { REPORT_SCOPE_LABEL, SCOPE_LABEL, type Account, type AccountKind, type AppData, type Flow, type LedgerScope, type PlanItem, type Repeat, type ReportScope, type SavingsInterest, type Tone, type Transaction, type TxType } from "./types";

const KIND_ICON: Record<AccountKind, string> = { bank: "🏦", ew: "📱", cash: "💵", cr: "💳", sv: "🪙" };
/** Lúc build (Actions build khi đăng lên Pages), để biết trang đang mở là bản mới hay bản cũ còn kẹt trong cache. */
const BUILD_TIME = __BUILD_TIME__;

const HELP: { title: string; body: string }[] = [
  { title: "Hai sổ", body: "Gạt trái là Gia đình (nền sáng), gạt phải là Cá nhân (nền tối). Trên điện thoại công tắc ở cuối màn hình. Trên máy tính công tắc ở đầu trang. Bấm đúng phía đang chọn thì không đổi. Mỗi sổ có danh mục cha, danh mục con, ngân sách và giao dịch riêng. Số dư tài khoản là số chung của cả hai sổ." },
  { title: "Mở menu", body: "Trên điện thoại, vuốt từ mép trái hoặc mép phải vào trong, hoặc bấm ☰ Menu. Trên máy tính, menu nằm sẵn ở cột trái." },
  { title: "Sẽ mua lại", body: "Trên khoản chi, bật Sẽ mua lại rồi chọn số tháng (từ 1 đến 11) hoặc số năm (từ 1 đến 5). Không bắt buộc. Khoản cũ bấm vào để sửa cũng được, cả sổ Gia đình lẫn Cá nhân. Báo cáo có mục Cần mua lại để xem lần tới và ước tính 12 tháng. Sổ vẫn chỉ ghi một lần." },
  { title: "Nhập liệu ngay trên trang chủ", body: "Chọn sổ Gia đình hoặc Cá nhân, rồi chọn Thu, Chi hoặc Chuyển. Chọn danh mục và tài khoản trước. Số tiền ở cuối, tự có dấu chấm phần nghìn. Các số đã nhập của danh mục đó hiện phía trên ô tiền, bấm để điền lại. Vẫn gõ được 50k hoặc 1,5tr. Nếu ngày chi sau hôm nay, khoản là dự kiến: đã ghi vào sổ nhưng chưa trừ tài khoản. Đến đúng ngày đó mới trừ." },
  { title: "Chia lương", body: "Bấm Thu, rồi Chia lương hai sổ. Nhập phần Gia đình và phần Cá nhân, chọn cùng một tài khoản. Tiền trong tài khoản tăng bằng tổng hai phần, chỉ một lần. Sổ Gia đình chỉ tính phần gia đình. Sổ Cá nhân chỉ tính phần cá nhân. Muốn sửa hoặc xóa thì vào đúng sổ của phần đó." },
  { title: "Sửa, xóa, sắp xếp", body: "Giao dịch của tuần này hiện ngay. Các tuần khác chỉ còn một dòng tổng thu và tổng chi, bấm Xem để mở. Chạm một giao dịch để đưa lên form. ▲ ▼ đổi chỗ với giao dịch liền kề trong cùng ngày. Nút Chuyển sang Cá nhân hoặc Gia đình đưa khoản đó sang sổ kia, kể cả khoản đã nhập từ trước." },
  { title: "Tìm khoản đã chi", body: "Bấm Tìm ở mục Giao dịch, hoặc mở Menu rồi chọn Tìm khoản đã chi. Gõ số tiền để xem khoản chi đó đã ghi chưa. Chọn Gia đình, Cá nhân, hoặc Cả hai. Bấm một dòng để mở khoản đó ra sửa." },
  { title: "Chuyển tháng", body: "Nút ◀ ▶ đổi tháng đang xem. Cả sổ Gia đình và Cá nhân tính một tháng từ ngày 25 tháng trước đến ngày 24. Lương về sớm vào ngày 23 hoặc 24 vẫn tính vào tháng mới, không rơi xuống tháng trước. Từ ngày 25 thì đang ở tháng kế. Số dư tài khoản là số đến hiện tại, không phụ thuộc tháng." },
  { title: "Tổng thu chi và số dư", body: "Mở Menu rồi chọn Tổng thu chi hoặc Số dư tài khoản. Tổng thu chi theo tháng đang xem và sổ đang chọn. Số dư tài khoản là số đến hiện tại, dùng chung cho cả hai sổ. Trong Số dư, mục Đối soát hiện số sổ và hạn mức khả dụng của thẻ. Nhập số thật. Số thật ít hơn thì ghi chi vào một danh mục, hoặc chuyển sang tài khoản khác. Số thật nhiều hơn thì ghi thu, hoặc chuyển từ tài khoản khác vào. Phần lệch là cả một khoản, không tách từng món đã quên." },
  { title: "Danh mục", body: "Mỗi sổ có danh mục riêng. Thêm, đổi tên, đổi màu, xóa danh mục cha và danh mục con của sổ đang chọn. Đổi tên cập nhật giao dịch cũ và ngân sách của sổ đó. Xóa danh mục không xóa giao dịch cũ." },
  { title: "Tài khoản", body: "Ngân hàng, ví điện tử, tiền mặt, thẻ tín dụng và tiết kiệm. Thẻ nhập dư nợ ban đầu và hạn mức. Khả dụng = hạn mức − dư nợ, không cộng vào số dư các tài khoản khác. Tiết kiệm để số dư ban đầu bằng 0, tiền vào bằng chuyển khoản. Tài khoản đã có giao dịch thì không xóa được." },
  { title: "Chuyển khoản", body: "Dùng để trả thẻ hoặc chuyển giữa các tài khoản. Không tính là thu hay chi. Chuyển vào tiết kiệm thì chọn kì hạn, lãi suất mỗi năm, và lãi nhập gốc hay trả về tài khoản khác. App tự chia lãi suất cho 12 tháng. Sau ngày đáo hạn, mở app là lãi được ghi và sổ tự đáo hạn. Đúng ngày đáo hạn thì chưa tự ghi, để còn tất toán. Rút sớm thì vào Số dư, bấm Tất toán, nhập tài khoản nhận và số lãi ngân hàng báo." },
  { title: "Ngân sách", body: "Hạn mức chi mỗi tháng cho từng danh mục cha của sổ đang chọn. Dưới 80% bình thường, từ 80% đến 100% là Sát mức (cam), trên 100% là VƯỢT (đỏ)." },
  { title: "Cảnh báo màu", body: "Chi/Thu từ 90% tô cam, trên 100% tô đỏ. Còn lại âm và số dư âm có dấu ⚠. Thẻ còn dưới 20% hạn mức thì cam, âm thì đỏ." },
  { title: "Báo cáo", body: "Mở Menu rồi chọn Báo cáo. Chọn sổ Gia đình, Cá nhân, hoặc Tổng để xem cả hai sổ cộng lại. Theo tháng vẽ thu chi từng ngày. Theo khoảng vẽ từng tháng. Theo ngày chọn từ một ngày đến một ngày và cộng đúng khoảng đó. Bấm Xuất PDF để in báo cáo đang xem. Chuyển khoản không tính." },
  { title: "Khoản sẽ chi", body: "Mở Menu, chọn Khoản sẽ chi. Ghi khoản hằng tháng, hoặc sau một số tháng hay một số năm, tối đa 5 năm. Chọn tháng bắt đầu để khoản không rơi vào tháng khác. Nhập thu dự kiến để thấy tháng nào chi nhiều và tháng nào chi vượt thu. Biểu đồ cột và đường nối cho thấy số chi từng tháng, để nhìn mức tăng giảm. Xuất PDF cũng vẽ biểu đồ đó, kèm số tiền từng tháng. Lưu được nhiều bảng, mở lại để sửa. Chưa ghi vào sổ và chưa trừ số dư. Khác với Sẽ mua lại trên từng khoản chi." },
  { title: "Xuất PDF", body: "Trong Báo cáo bấm Xuất PDF để in phần đang xem. Menu vẫn có Xuất PDF: chọn sổ, có in số dư hay không, in tháng đang xem hoặc thêm các tháng trước (tối đa 6). Biểu đồ cột của bản đó vẫn là 12 tháng, nét đứt là chi trung bình." },
  { title: "Dữ liệu trên Supabase", body: "Sổ được lưu trên Supabase. Icon mây ở đầu trang: mây gạch chéo là mất kết nối, mây thường là đang nối. Dòng chữ bên cạnh cho biết lần đồng bộ gần nhất. Mất mạng thì máy vẫn giữ sổ và đẩy lên khi có mạng lại. Mở Menu rồi chọn Mây để đăng nhập. Cùng email trên điện thoại khác thì dùng chung một sổ." },
  { title: "Dữ liệu nằm trên máy này", body: "Khi chưa đăng nhập Mây, app không gửi số liệu đi đâu. Vẫn có thể mở Menu, chọn Sao lưu ra file JSON rồi Khôi phục trên máy kia." },
  { title: "Xóa toàn bộ dữ liệu", body: "Mở Menu, chọn Xóa toàn bộ dữ liệu để xóa hết giao dịch, danh mục, tài khoản và ngân sách, bắt đầu nhập lại từ đầu. Bản đang dùng vẫn được giữ để Hoàn tác nếu bấm nhầm. Nếu đang đăng nhập Mây, sổ trên mây cũng bị xóa theo. Nên Sao lưu trước khi xóa." },
  { title: "Dữ liệu có thể mất", body: "Trên iPhone, Chrome, Safari và icon Màn hình chính là ba sổ khác nhau. Sổ nhập trong Chrome không hiện khi mở icon. Muốn đưa sang icon: trong Chrome mở Menu, bấm Sao lưu, mở icon, mở Menu, bấm Khôi phục. Sau đó chỉ nhập ở một chỗ. Tab Riêng tư, Zalo hoặc Facebook cũng là sổ khác." },
  { title: "Xem mã nguồn", body: "Nhấn Ctrl+Alt+T, hoặc chạm ba lần vào tiêu đề." },
];

type Dialog =
  | { kind: "msg"; text: string }
  | { kind: "yes"; text: string; onYes: () => void }
  | { kind: "ask"; title: string; onOk: (value: string) => void }
  | { kind: "accounts" }
  | { kind: "account"; id?: string }
  | { kind: "cats"; flow: Flow }
  | { kind: "budgets" }
  | { kind: "report" }
  | { kind: "pdf" }
  | { kind: "help" }
  | { kind: "menu"; side?: ScreenEdge }
  | { kind: "find" }
  | { kind: "plans" }
  | { kind: "totals" }
  | { kind: "balances" }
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
  const [familyCategory, setFamilyCategory] = useState("Lương");
  const [personalCategory, setPersonalCategory] = useState("Lương");
  const formRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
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
      return "Mất kết nối Supabase.";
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
      return "Mất kết nối Supabase.";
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
      return "Mất kết nối Supabase.";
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
      return "Mất kết nối Supabase.";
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
    beginEdit(tx);
  }

  function chooseScope(next: LedgerScope) {
    if (next === scope) return;
    setScope(next);
    try {
      localStorage.setItem(SCOPE_KEY, next);
    } catch {
      /* Máy không cho ghi thì chỉ đổi trong phiên này. */
    }
    blank(rememberedType, dataRef.current, next);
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
  }

  function chooseType(next: TxType) {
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

  function beginEdit(tx: Transaction) {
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
      setFamilyCategory(incomeName(dataRef.current, "family"));
      setPersonalCategory(incomeName(dataRef.current, "personal"));
    }
    setSplit((on) => !on);
  }

  function onSave() {
    if (type === "t" && editing === null && split) {
      const result = saveSplitIncome(dataRef.current, {
        familyAmount,
        personalAmount,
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
      blank("t", result.data);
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
    const nextType = editing === null ? type : rememberedType;
    commit(result.data);
    setMonth(ledgerMonthOf(date, type));
    blank(nextType, result.data);
  }

  function move(id: number, direction: -1 | 1) {
    const current = dataRef.current;
    commit({ ...current, transactions: moveWithinDay(current.transactions, id, direction) });
  }

  function moveScope(id: number) {
    const nextScope: LedgerScope = scope === "family" ? "personal" : "family";
    const next = moveTransaction(dataRef.current, id, nextScope);
    commit(next);
    if (editing === id) blank(rememberedType, next, scope);
  }

  async function backup() {
    const payload = JSON.stringify(dataRef.current, null, 2);
    const blob = new Blob([payload], { type: "application/json" });
    const filename = `thu-chi-backup-${todayISO()}.json`;
    const file = new File([blob], filename, { type: "application/json" });
    if (canShareFile(file)) {
      try {
        await navigator.share({ files: [file], title: "Sao lưu Thu Chi Gia Đình" });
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
        push({ kind: "msg", text: "File không đúng định dạng sổ thu chi." });
        return;
      }
      push({
        kind: "yes",
        text: "Khôi phục sẽ ghi đè sổ hiện tại. Bản đang dùng được giữ lại để hoàn tác.",
        onYes: () => {
          saveUndo(dataRef.current);
          setHasUndo(true);
          commit(next);
          blank(rememberedType, next);
        },
      });
    } catch {
      push({ kind: "msg", text: "Không đọc được file." });
    }
  }

  function resetAllData() {
    push({
      kind: "yes",
      text: "Xóa toàn bộ dữ liệu (giao dịch, danh mục, tài khoản, ngân sách, khoản sẽ chi, sổ tiết kiệm) để nhập lại từ đầu? Bản đang dùng được giữ lại để hoàn tác. Nếu đang đăng nhập Mây, sổ trên mây cũng sẽ bị xóa theo.",
      onYes: () => {
        saveUndo(dataRef.current);
        setHasUndo(true);
        const next = freshData();
        commit(next);
        blank(rememberedType, next);
      },
    });
  }

  async function exportPdf(includeBalances: boolean, picked: ReportScope, span: number) {
    pop();
    try {
      const { buildPdf } = await import("./pdf");
      const font = await loadFont();
      const count = Math.min(6, Math.max(1, Math.round(span) || 1));
      const blob = await buildPdf(dataRef.current, month, font, { includeBalances, scope: picked, span: count, today: todayISO(), lang: getLang() });
      const range = count > 1 ? `${shiftMonth(month, 1 - count)}-${month}` : month;
      await sharePdf(blob, pdfName(picked, range));
    } catch {
      push({ kind: "msg", text: "Không xuất được PDF." });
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
      push({ kind: "msg", text: "Không xuất được PDF." });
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
      push({ kind: "msg", text: "Không xuất được PDF." });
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
  const canSave = accountId !== "" && /^\d{4}-\d{2}-\d{2}$/.test(date) && (
    splitting
      ? (parseAmount(familyAmount) ?? 0) > 0 && (parseAmount(personalAmount) ?? 0) > 0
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
          <h1 onClick={onTitle}>💰 Thu Chi Gia Đình</h1>
          <div className="scope-bar">
            <button type="button" className={scope === "family" ? "scope-name on" : "scope-name"} onClick={() => chooseScope("family")}>{tr("Gia đình", "Family")}</button>
            <button
              type="button"
              className={`scope-switch ${scope}`}
              role="switch"
              aria-checked={scope === "personal"}
              aria-label={scope === "family" ? "Đang sổ Gia đình, gạt sang Cá nhân" : "Đang sổ Cá nhân, gạt sang Gia đình"}
              onClick={() => chooseScope(scope === "family" ? "personal" : "family")}
            >
              <i />
            </button>
            <button type="button" className={scope === "personal" ? "scope-name on" : "scope-name"} onClick={() => chooseScope("personal")}>{tr("Cá nhân", "Personal")}</button>
          </div>
          <button type="button" className="menu-btn" aria-haspopup="dialog" onClick={() => push({ kind: "menu", side: "right" })}>☰ {tr("Menu", "Menu")}</button>
        </div>
        <input ref={fileRef} className="hidden" type="file" accept="application/json,.json" onChange={(event) => void onRestoreFile(event)} />
        <button type="button" className="status-toggle" aria-expanded={statusOpen} onClick={() => setStatusOpen((open) => !open)}>
          {statusOpen ? tr("Ẩn mây", "Hide cloud") : tr("Mây", "Cloud")} {statusOpen ? "▴" : "▾"}
        </button>
        <div className="status-row">
          <button type="button" className={`cloud-line ${cloudLine.mode}`} onClick={onCloudLine}>
            <CloudMark mode={cloudLine.mode} />
            <span className="cloud-copy">
              <strong>{trCloud(cloudLine.title)}</strong>
              {cloudLine.detail && <small>{cloudLine.detail}</small>}
            </span>
          </button>
          <div className="status" role="status">{saveError ? `⚠ ${saveError}` : `${tr("Đã lưu trên máy", "Saved on this phone")}${data.lastBackup ? ` · ${tr("sao lưu", "backup")} ${formatFullDay(data.lastBackup)}` : ""}`}</div>
          <div className="build-time">{tr("Cập nhật lúc", "Updated")}: {formatDateTime(BUILD_TIME)}</div>
        </div>
        <div className="mn">
          <button type="button" aria-label="Tháng trước" onClick={() => setMonth((value) => shiftMonth(value, -1))}>◀</button>
          <b>
            {monthLabel(month)}
            <small>{monthRangeLabel(month)}</small>
          </b>
          <button type="button" aria-label="Tháng sau" onClick={() => setMonth((value) => shiftMonth(value, 1))}>▶</button>
        </div>
      </header>
      <main>
        {storageWarning && <div className="banner keep">{storageWarning}</div>}
        {(age === null || age >= 30) && (
          <button type="button" className="banner" onClick={() => void backup()}>
            {age === null ? "Chưa sao lưu lần nào — Sao lưu ngay" : `Đã ${age} ngày chưa sao lưu — Sao lưu ngay`}
          </button>
        )}
        {hasUndo && (
          <div className="undo-bar">
            <span>Đã khôi phục. Có thể quay lại sổ trước đó.</span>
            <button type="button" onClick={() => {
              const previous = loadUndo();
              saveUndo(null);
              setHasUndo(false);
              if (previous) {
                commit(previous);
                blank(rememberedType, previous);
              }
            }}>Hoàn tác</button>
            <button type="button" onClick={() => { saveUndo(null); setHasUndo(false); }}>Giữ bản này</button>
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
          <h3>{editing === null ? tr("Thêm giao dịch", "Add an entry") : tr("Sửa giao dịch", "Edit entry")}</h3>
          <div className="seg three">
            <button type="button" className={type === "t" ? "on t" : "t"} onClick={() => chooseType("t")}>{tr("Thu", "Income")}</button>
            <button type="button" className={type === "x" ? "on x" : "x"} onClick={() => chooseType("x")}>{tr("Chi", "Expense")}</button>
            <button type="button" className={type === "p" ? "on p" : "p"} onClick={() => chooseType("p")}>{tr("Chuyển", "Transfer")}</button>
          </div>
          {type === "t" && editing === null && (
            <button type="button" className={split ? "split-toggle on" : "split-toggle"} onClick={toggleSplit}>
              {split ? "Đang chia lương hai sổ" : "Chia lương hai sổ"}
            </button>
          )}
          {splitting && <small className="hint">Một khoản về một tài khoản. Mỗi sổ chỉ ghi phần của sổ đó.</small>}
          {type !== "p" && !splitting && (
            <div className="g2">
              <div>
                <label>{tr("Danh mục", "Category")}</label>
                <select value={category} onChange={(event) => {
                  const value = event.target.value;
                  if (value !== "__new__") {
                    setCategory(value);
                    setSub("");
                    return;
                  }
                  const currentFlow: Flow = type === "t" ? "income" : "expense";
                  push({
                    kind: "ask",
                    title: "Tên danh mục mới",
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
                  <option value="__new__">＋ Thêm danh mục mới…</option>
                </select>
              </div>
              <div>
                <label>{tr("Danh mục con", "Subcategory")}</label>
                <select value={sub} onChange={(event) => {
                  const value = event.target.value;
                  if (value !== "__new__") {
                    setSub(value);
                    return;
                  }
                  const currentFlow: Flow = type === "t" ? "income" : "expense";
                  const parentName = category;
                  push({
                    kind: "ask",
                    title: "Tên danh mục con",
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
                  <option value="">— không —</option>
                  {subOptions.map((name) => <option key={name} value={name}>{name}</option>)}
                  <option value="__new__">＋ Thêm danh mục con…</option>
                </select>
              </div>
            </div>
          )}
          <div className="g2">
            <div>
              <label>{accountLabel}</label>
              <select value={accountId} onChange={(event) => setAccountId(event.target.value)}>
                <option value="">— Chọn tài khoản —</option>
                {sourceAccounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
              </select>
            </div>
            {type === "p" ? (
              <div>
                <label>{tr("Đến tài khoản", "To account")}</label>
                <select value={toAccountId} onChange={(event) => setToAccountId(event.target.value)}>
                  <option value="">— Chọn tài khoản —</option>
                  {data.accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
                </select>
              </div>
            ) : (
              <div>
                <label>{tr("Ngày", "Date")}</label>
                <input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
              </div>
            )}
          </div>
          {type === "x" && date > today && (
            <small className="hint">Dự kiến chi trước. Khoản đã ghi vào sổ, chưa trừ tài khoản. Đến ngày {formatFullDay(date)} mới trừ.</small>
          )}
          {type === "p" && (
            <>
              <label>{tr("Ngày", "Date")}</label>
              <input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
            </>
          )}
          {savingTarget && (
            <>
              <label htmlFor="saving-term">Kì hạn</label>
              <select id="saving-term" value={termMonths} onChange={(event) => setTermMonths(Number(event.target.value))}>
                {SAVINGS_TERMS.map((months) => <option key={months} value={months}>{months} tháng</option>)}
              </select>
              <label htmlFor="saving-rate">Lãi suất %/năm</label>
              <input id="saving-rate" inputMode="decimal" value={rateText} onChange={(event) => setRateText(event.target.value)} />
              <small className="hint">App chia cho 12 rồi nhân với số tháng và số tiền gửi.</small>
              <div className="seg">
                <button type="button" className={interestMode === "compound" ? "on p" : ""} onClick={() => setInterestMode("compound")}>Lãi nhập gốc</button>
                <button type="button" className={interestMode === "payout" ? "on p" : ""} onClick={() => setInterestMode("payout")}>Lãi về tài khoản</button>
              </div>
              {interestMode === "payout" && (
                <>
                  <label htmlFor="saving-payout">Tài khoản nhận lãi</label>
                  <select id="saving-payout" value={payoutId} onChange={(event) => setPayoutId(event.target.value)}>
                    <option value="">— Chọn tài khoản —</option>
                    {data.accounts.filter((account) => account.kind !== "sv" && account.id !== toAccountId).map((account) => (
                      <option key={account.id} value={account.id}>{account.name}</option>
                    ))}
                  </select>
                </>
              )}
              {savingPreview !== null && /^\d{4}-\d{2}-\d{2}$/.test(date) && (
                <small className="hint">
                  Lãi đủ hạn {formatVnd(savingPreview)}. Đáo hạn {formatFullDay(savingsDue({ id: 0, accountId: toAccountId, transferId: 0, principal: typedAmount ?? 0, start: date, months: termMonths, rate: savingRate ?? 0, interest: interestMode, scope }))}.
                  {interestMode === "compound" ? " Sau hạn, lãi cộng vào gốc và tự gửi tiếp." : " Sau hạn, gốc gửi tiếp, lãi ghi vào mục thu của tài khoản nhận."}
                  {" "}Đúng ngày đáo hạn thì chưa tự ghi, để còn tất toán.
                </small>
              )}
            </>
          )}
          <label>{tr("Ghi chú", "Note")}</label>
          <input value={note} onChange={(event) => setNote(event.target.value)} />
          {type === "x" && (
            <>
              <button type="button" className={repeat ? "split-toggle on buy" : "split-toggle"} onClick={() => setRepeat(repeat ? null : { every: 1, unit: "month" })}>
                {repeat ? "Sẽ mua lại" : "Sẽ mua lại (không bắt buộc)"}
              </button>
              {repeat && (
                <>
                  <label htmlFor="repeat-every">Bao lâu một lần</label>
                  <div className="repeat-row">
                    <select
                      id="repeat-every"
                      aria-label="Số"
                      value={repeat.every}
                      onChange={(event) => setRepeat({ ...repeat, every: Number(event.target.value) })}
                    >
                      {Array.from({ length: repeat.unit === "year" ? 5 : 11 }, (_, index) => index + 1).map((count) => (
                        <option key={count} value={count}>{count}</option>
                      ))}
                    </select>
                    <div className="seg">
                      <button type="button" className={repeat.unit === "month" ? "on x" : ""} onClick={() => setRepeat({ unit: "month", every: Math.min(repeat.every, 11) })}>Tháng</button>
                      <button type="button" className={repeat.unit === "year" ? "on x" : ""} onClick={() => setRepeat({ unit: "year", every: Math.min(repeat.every, 5) })}>Năm</button>
                    </div>
                  </div>
                  {/^\d{4}-\d{2}-\d{2}$/.test(date) && (
                    <small className="hint">{repeatLabel(repeat)}. Lần tới {formatFullDay(nextBuyDate(date, repeat, todayISO()))}. Chưa ghi thêm giao dịch.</small>
                  )}
                </>
              )}
            </>
          )}
          {splitting ? (
            <>
              <ShareBox
                title="Phần Gia đình"
                tone="family"
                names={familyNames}
                category={familyCategory}
                onCategory={setFamilyCategory}
                amount={familyAmount}
                onAmount={setFamilyAmount}
                suggestions={recentAmounts(data.transactions, { scope: "family", type: "t", category: familyCategory })}
              />
              <ShareBox
                title="Phần Cá nhân"
                tone="personal"
                names={personalNames}
                category={personalCategory}
                onCategory={setPersonalCategory}
                amount={personalAmount}
                onAmount={setPersonalAmount}
                suggestions={recentAmounts(data.transactions, { scope: "personal", type: "t", category: personalCategory })}
              />
              {splitTotal > 0 && <div className="share-total">Về tài khoản {formatVnd(splitTotal)}</div>}
            </>
          ) : (
            <>
              <label htmlFor="amount">{tr("Số tiền", "Amount")}</label>
              {suggestions.length > 0 && (
                <div className="amt-picks" aria-label="Số đã nhập">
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
              <MoneyField id="amount" value={amount} onChange={setAmount} />
            </>
          )}
          </div>
          <div className="fm-dock">
          <div className="btns">
            <button type="button" className="b2" onClick={() => blank(rememberedType, dataRef.current)}>{editing === null ? tr("Làm mới", "Clear") : tr("Hủy sửa", "Cancel")}</button>
            {editing !== null && (
              <button type="button" className="b3" onClick={() => {
                const id = editing;
                push({
                  kind: "yes",
                  text: "Xóa giao dịch này?",
                  onYes: () => {
                    const result = deleteTransaction(dataRef.current, id);
                    if (!result.ok) {
                      push({ kind: "msg", text: result.error });
                      return;
                    }
                    commit(result.data);
                    blank(rememberedType, result.data);
                  },
                });
              }}>Xóa</button>
            )}
            <button type="button" className="b1" onClick={onSave} disabled={!canSave}>{tr("Lưu", "Save")}</button>
          </div>
          <button type="button" className="book-open" onClick={() => setShowBook((open) => !open)}>
            {showBook ? tr("Ẩn chi tiết tháng này", "Hide this month") : tr("Xem chi tiết tháng này", "Show this month")}
          </button>
          </div>
        </div>
        <div className={showBook ? "desk-feed on" : "desk-feed"}>
        <Fold
          label="Chi tiết theo mục"
          income={totals.income}
          expense={totals.expense}
          open={catsOpen}
          onToggle={() => setCatsOpen((open) => !open)}
        >
          <div className="list">
            {spends.length === 0 && <div className="empty">Chưa có khoản chi</div>}
            {spends.map((row) => (
              <div key={row.name} className={`cat ${row.tone === "bad" ? "ov" : ""}`}>
                <div className="h">
                  <b>
                    <i className="dot" style={{ background: categoryColor(colors, row.name) }} />
                    {row.name}
                    {row.tag && <span className={`tag ${row.tag === "VƯỢT" ? "ov" : "w"}`}>{row.tag}</span>}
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
          <h2>Giao dịch · {SCOPE_LABEL[scope]}</h2>
          <button type="button" onClick={() => push({ kind: "find" })}>Tìm</button>
        </div>
        {ahead > 0 && <small className="hint">Dự kiến chưa trừ tài khoản: {formatVnd(ahead)}. Đến đúng ngày mới trừ.</small>}
        {weeks.buckets.length === 0 && <div className="list"><div className="empty">Chưa có giao dịch trong sổ {SCOPE_LABEL[scope].toLowerCase()}. Nhập ở form phía trên.</div></div>}
        {weeks.buckets.map((bucket) => {
          const open = weekOpen[bucket.start] ?? bucket.start === weeks.currentStart;
          const label = bucket.start === weeks.currentStart ? "Tuần này" : `${formatDay(bucket.start)}–${formatDay(bucket.end)}`;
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
                {bucket.transactions.length === 0 && <div className="empty">Chưa có giao dịch trong tuần này.</div>}
                {bucket.transactions.map((tx) => (
                  <div key={tx.id} className="row" style={{ borderLeft: `4px solid ${tx.type === "p" ? "var(--pri)" : categoryColor(colors, tx.category)}` }} onClick={() => beginEdit(tx)}>
                    <div className="l">
                      <b>{tx.category}{tx.sub ? ` › ${tx.sub}` : ""}</b>
                      <small>
                        {formatDay(tx.date)} · {accountName(data, tx.accountId)}
                        {tx.type === "p" ? ` → ${accountName(data, tx.toAccountId)}` : ""}
                        {tx.note ? ` · ${tx.note}` : ""}
                        {tx.repeat ? ` · ${repeatLabel(tx.repeat)}` : ""}
                        {depositTerm(data, tx)}
                        {isScheduledExpense(tx, today) ? " · Dự kiến, chưa trừ tài khoản" : ""}
                      </small>
                      <button type="button" className="jump" onClick={(event) => { event.stopPropagation(); moveScope(tx.id); }}>
                        Chuyển sang {scope === "family" ? "Cá nhân" : "Gia đình"}
                      </button>
                    </div>
                    <span className={`amt ${isScheduledExpense(tx, today) ? "ahead" : tx.type}`}>{isScheduledExpense(tx, today) ? "dự kiến " : tx.type === "t" ? "+" : tx.type === "p" ? "⇄ " : "−"}{formatVnd(tx.amount)}</span>
                    <span className="mv">
                      <button type="button" aria-label="Đưa lên" onClick={(event) => { event.stopPropagation(); move(tx.id, -1); }}>▲</button>
                      <button type="button" aria-label="Đưa xuống" onClick={(event) => { event.stopPropagation(); move(tx.id, 1); }}>▼</button>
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
                <button type="button" className="b2" onClick={pop}>Không</button>
                <button type="button" className="b3" onClick={() => { pop(); dialog.onYes(); }}>Đồng ý</button>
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
                  text: `Xóa tài khoản "${name}"?`,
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
          {dialog.kind === "pdf" && <PdfSheet month={month} initialScope={scope} onClose={pop} onExport={(includeBalances, picked, span) => void exportPdf(includeBalances, picked, span)} />}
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
              <h3>Tổng thu chi · {SCOPE_LABEL[scope]}</h3>
              <small className="hint">{monthLabel(month)} · {monthRangeLabel(month)}. Lương ngày 23 hoặc 24 vẫn tính vào tháng này.</small>
              <div className="grid">
                <div className="c thu"><small>Tổng thu</small><div className="v">{formatVnd(totals.income)}</div></div>
                <div className="c chi"><small>Tổng chi</small><div className="v">{formatVnd(totals.expense)}</div></div>
                <div className={`c ${totals.left < 0 ? "bad" : "ok"}`}><small>Còn lại</small><div className="v">{totals.left < 0 ? "⚠ " : ""}{formatVnd(totals.left)}</div></div>
                <div className={`c ${toneClass(totals.tone)}`}><small>Chi / Thu</small><div className="v">{totals.ratioText}{totals.ratioNote}</div></div>
              </div>
              {ahead > 0 && <small className="hint">Dự kiến chưa trừ tài khoản: {formatVnd(ahead)}. Tổng chi phía trên chưa tính khoản này.</small>}
              <div className="btns"><button type="button" className="b1" onClick={pop}>Đóng</button></div>
            </>
          )}
          {dialog.kind === "balances" && (
            <>
              <h3>Số dư tài khoản</h3>
              <small className="hint">Số đến hiện tại, dùng chung cho cả hai sổ.</small>
              {snapshots.length === 0 && <p>Chưa có tài khoản.</p>}
              <div className="grid">
                {snapshots.map((snapshot) => (
                  <div key={snapshot.account.id} className={`c ${toneClass(snapshot.tone)}`}>
                    <small>{KIND_ICON[snapshot.account.kind]} {snapshot.account.name}{snapshot.account.kind === "cr" ? " · khả dụng" : ""}</small>
                    <div className="v">{primaryText(snapshot)}</div>
                    {snapshot.debt !== null && (
                      <small>Dư nợ {formatVnd(snapshot.debt)}{snapshot.account.limit ? ` / ${formatVnd(snapshot.account.limit)}` : ""}</small>
                    )}
                  </div>
                ))}
              </div>
              <ReconcilePanel data={data} scope={scope} onCommit={commit} onError={(text) => push({ kind: "msg", text })} />
              <SavingsPanel data={data} onCommit={commit} onError={(text) => push({ kind: "msg", text })} />
              <div className="btns"><button type="button" className="b1" onClick={pop}>Đóng</button></div>
            </>
          )}
          {dialog.kind === "help" && (
            <>
              <h3>❓ Hướng dẫn</h3>
              <div className="gd">
                {HELP.map((item) => <p key={item.title}>• <b>{item.title}</b>: {item.body}</p>)}
              </div>
              <div className="btns"><button type="button" className="b1" onClick={pop}>Đóng</button></div>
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
              <h3>Hai sổ khác nhau</h3>
              <p>Máy này có {data.transactions.length} giao dịch. Mây có {dialog.remote.transactions.length} giao dịch. Chọn bản muốn giữ.</p>
              <div className="btns">
                <button type="button" className="b2" onClick={() => { adoptRemote(dialog.remote, dialog.updatedAt); pop(); }}>Dùng sổ trên mây</button>
                <button type="button" className="b1" onClick={() => { pop(); void uploadCurrent().then((error) => { if (error) push({ kind: "msg", text: error }); }); }}>Đưa sổ máy này lên mây</button>
              </div>
            </>
          )}
          {dialog.kind === "source" && (
            <>
              <h3>📄 Mã nguồn</h3>
              <pre>{SOURCE}</pre>
              <div className="btns"><button type="button" className="b1" onClick={pop}>Đóng</button></div>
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
        <span className="sum-act">{open ? "Ẩn" : "Xem"}</span>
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
        <span><i className="chi" /> Chi</span>
        <span><i className="line" /> Đường nối</span>
        {showIncome && <span><i className="thu" /> Thu dự kiến</span>}
      </div>
      <div className="chart-scroll">
        <svg
          className="plan-chart"
          width={width}
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={`Chi từng tháng từ ${monthLabel(first.month)} đến ${monthLabel(last.month)}. Cao nhất ${monthLabel(highest.month)} ${formatVnd(highest.expense)}.`}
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
        Cột và đường là số chi từng tháng. Số dưới cột là số tiền. Vuốt ngang nếu xem nhiều tháng.
        {showIncome ? " Nét đứt xanh là thu dự kiến." : ""}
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
    return hit ? `lần tới ${monthLabel(hit)}` : "ngoài 3 năm đang xem";
  }

  return (
    <>
      <h3>Khoản sẽ chi</h3>
      <small className="hint">Dự tính dòng tiền. Chọn tháng bắt đầu để khoản rơi đúng tháng. Chưa ghi vào sổ và chưa trừ số dư. Khác với Sẽ mua lại trên từng khoản chi.</small>
      <label htmlFor="plan-table-name">Tên bảng</label>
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
      <label htmlFor="plan-table-open">Mở bảng đã lưu</label>
      <select id="plan-table-open" value={table.id} onChange={(event) => onCommit(openPlanTable(data, Number(event.target.value)))}>
        {data.planTables.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
      <div className="btns">
        <button type="button" className="b2" onClick={() => onCommit(createPlanTable(data))}>Bảng mới</button>
        <button type="button" className="b2" onClick={() => onCommit(duplicatePlanTable(data))}>Nhân bản</button>
        <button type="button" className="b2" onClick={() => {
          const result = deletePlanTable(data);
          if (!result.ok) onError(result.error);
          else onCommit(result.data);
        }}>Xóa bảng</button>
      </div>
      <div className="seg three">
        <button type="button" className={view === "family" ? "on p" : ""} onClick={() => setView("family")}>{REPORT_SCOPE_LABEL.family}</button>
        <button type="button" className={view === "personal" ? "on p" : ""} onClick={() => setView("personal")}>{REPORT_SCOPE_LABEL.personal}</button>
        <button type="button" className={view === "all" ? "on p" : ""} onClick={() => setView("all")}>{REPORT_SCOPE_LABEL.all}</button>
      </div>
      {view !== "personal" && (
        <>
          <label htmlFor="plan-income-family">Thu dự kiến mỗi tháng{view === "all" ? " · Gia đình" : ""}</label>
          <MoneyField id="plan-income-family" value={incomeFamily} onChange={setIncomeFamily} />
        </>
      )}
      {view !== "family" && (
        <>
          <label htmlFor="plan-income-personal">Thu dự kiến mỗi tháng{view === "all" ? " · Cá nhân" : ""}</label>
          <MoneyField id="plan-income-personal" value={incomePersonal} onChange={setIncomePersonal} />
        </>
      )}
      <div className="btns">
        <button type="button" className="b2" onClick={() => {
          const ready = withIncome(data);
          if (ready) onCommit(ready);
        }}>Lưu thu</button>
        <button type="button" className="b2" onClick={takeIncome}>Lấy thu tháng này</button>
      </div>
      <div className="grid years">
        {outlook.map((item) => (
          <div className={`c ${item.left < 0 ? "bad" : "chi"}`} key={item.year}>
            <small>Chi {item.year} năm</small>
            <div className="v">{formatVnd(item.expense)}</div>
          </div>
        ))}
      </div>
      <small className="hint">
        {over.length > 0 ? `Vượt thu: ${over.map((row) => monthLabel(row.month)).join(", ")}.` : "Chưa có tháng nào chi vượt thu."}
        {heavy.length > 0 ? ` Chi nhiều: ${heavy.map((row) => monthLabel(row.month)).join(", ")}.` : " Các tháng chi đều nhau."}
      </small>
      <div className="seg three">
        <button type="button" className={horizon === 1 ? "on p" : ""} onClick={() => setHorizon(1)}>1 năm</button>
        <button type="button" className={horizon === 2 ? "on p" : ""} onClick={() => setHorizon(2)}>2 năm</button>
        <button type="button" className={horizon === 3 ? "on p" : ""} onClick={() => setHorizon(3)}>3 năm</button>
      </div>
      <PlanTrend rows={flow} />
      <div>
        {flow.map((row) => (
          <div className={`row${row.over ? " over" : row.heavy ? " hot" : ""}`} key={row.month}>
            <div className="l">
              <b>{monthLabel(row.month)}{row.over ? " · vượt thu" : row.heavy ? " · chi nhiều" : ""}</b>
              <small>{row.names.length ? row.names.join(", ") : "Không có khoản"} · chi {formatVnd(row.expense)}</small>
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
              <small>{planLabel(plan.every)} · từ {monthLabel(plan.start)} · {nextLabel(plan)}{view === "all" ? ` · ${SCOPE_LABEL[plan.scope]}` : ""}</small>
            </div>
            <span className="amt x">{formatVnd(plan.amount)}</span>
            <button type="button" className="b2 mini" onClick={() => edit(plan)}>Sửa</button>
            <button type="button" className="b2 mini" onClick={() => onDelete(plan.id)}>Xóa</button>
          </div>
        ))}
        {items.length === 0 && <small className="hint">Chưa có khoản nào trong bảng này.</small>}
      </div>
      <label htmlFor="plan-name">{editing === null ? "Tên khoản chi" : "Sửa khoản chi"}</label>
      <input id="plan-name" value={name} maxLength={80} onChange={(event) => setName(event.target.value)} />
      <label htmlFor="plan-amount">Số tiền mỗi lần</label>
      <MoneyField id="plan-amount" value={amount} onChange={setAmount} />
      <label htmlFor="plan-every">{unit === "year" ? "Cứ mấy năm chi một lần" : "Cứ mấy tháng chi một lần"}</label>
      <input
        id="plan-every"
        inputMode="numeric"
        value={every}
        onChange={(event) => setEvery(event.target.value.replace(/\D/g, "").slice(0, unit === "year" ? 1 : 2))}
      />
      <div className="seg">
        <button type="button" className={unit === "month" ? "on p" : ""} onClick={() => setUnit("month")}>Tháng</button>
        <button type="button" className={unit === "year" ? "on p" : ""} onClick={() => setUnit("year")}>Năm</button>
      </div>
      <small className="hint">{unit === "year" ? "Từ 1 đến 5 năm." : "Từ 1 đến 60 tháng. Số 1 là hằng tháng. 60 tháng là 5 năm."}</small>
      <label htmlFor="plan-start">Tháng bắt đầu</label>
      <input id="plan-start" type="month" value={start} onChange={(event) => setStart(event.target.value)} />
      <small className="hint">Lần chi đầu tiên. Các lần sau cách đúng chu kỳ. Tháng tính từ ngày 25.</small>
      {view === "all" && (
        <div className="seg">
          <button type="button" className={book === "family" ? "on p" : ""} onClick={() => setBook("family")}>{SCOPE_LABEL.family}</button>
          <button type="button" className={book === "personal" ? "on p" : ""} onClick={() => setBook("personal")}>{SCOPE_LABEL.personal}</button>
        </div>
      )}
      <div className="btns">
        <button type="button" className="b1" onClick={onSave}>{editing === null ? "Thêm" : "Lưu"}</button>
        {editing !== null && <button type="button" className="b2" onClick={reset}>Hủy</button>}
        <button type="button" className="b2" onClick={() => {
          const ready = withIncome(data);
          if (!ready) return;
          onCommit(ready);
          onExport(view, horizon);
        }}>Xuất PDF</button>
        <button type="button" className="b2" onClick={onClose}>Đóng</button>
      </div>
    </>
  );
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
  const [group, setGroup] = useState<string | null>(null);
  function toggle(id: string) {
    setGroup((current) => current === id ? null : id);
  }
  return (
    <>
      {!docked && (
        <div className="drawer-head">
          <h3>{tr("Menu", "Menu")}</h3>
          <button type="button" className="drawer-x" aria-label={tr("Đóng menu", "Close menu")} onClick={onClose}>✕</button>
        </div>
      )}
      <button type="button" className={group === "figures" ? "menu-label on" : "menu-label"} onClick={() => toggle("figures")}>{tr("Số liệu", "Figures")}</button>
      {group === "figures" && (
        <div className="menu-list">
          <button type="button" onClick={() => onPick({ kind: "totals" })}><span aria-hidden="true">💵</span> {tr("Tổng thu chi", "Income and expense")}</button>
          <button type="button" onClick={() => onPick({ kind: "find" })}><span aria-hidden="true">🔍</span> {tr("Tìm khoản đã chi", "Find an expense")}</button>
          <button type="button" onClick={() => onPick({ kind: "balances" })}><span aria-hidden="true">💳</span> {tr("Số dư tài khoản", "Balances")}</button>
        </div>
      )}
      <button type="button" className={group === "book" ? "menu-label on" : "menu-label"} onClick={() => toggle("book")}>{tr("Sổ", "Ledger")}</button>
      {group === "book" && (
        <div className="menu-list">
          <button type="button" onClick={() => onPick({ kind: "accounts" })}><span aria-hidden="true">🏦</span> {tr("Tài khoản", "Accounts")}</button>
          <button type="button" onClick={() => onPick({ kind: "cats", flow: "expense" })}><span aria-hidden="true">⚙</span> {tr("Danh mục", "Categories")}</button>
          <button type="button" onClick={() => onPick({ kind: "budgets" })}><span aria-hidden="true">🎯</span> {tr("Ngân sách", "Budgets")}</button>
        </div>
      )}
      <button type="button" className={group === "report" ? "menu-label on" : "menu-label"} onClick={() => toggle("report")}>{tr("Báo cáo", "Reports")}</button>
      {group === "report" && (
        <div className="menu-list">
          <button type="button" onClick={() => onPick({ kind: "report" })}><span aria-hidden="true">📊</span> {tr("Báo cáo", "Report")}</button>
          <button type="button" onClick={() => onPick({ kind: "pdf" })}><span aria-hidden="true">📄</span> {tr("Xuất PDF", "Export PDF")}</button>
        </div>
      )}
      <button type="button" className={group === "plan" ? "menu-label on" : "menu-label"} onClick={() => toggle("plan")}>{tr("Dự tính", "Planning")}</button>
      {group === "plan" && (
        <div className="menu-list">
          <button type="button" onClick={() => onPick({ kind: "plans" })}><span aria-hidden="true">📅</span> {tr("Khoản sẽ chi", "Planned spending")}</button>
        </div>
      )}
      <button type="button" className={group === "data" ? "menu-label on" : "menu-label"} onClick={() => toggle("data")}>{tr("Dữ liệu", "Data")}</button>
      {group === "data" && (
        <div className="menu-list">
          <button type="button" onClick={onBackup}><span aria-hidden="true">💾</span> {tr("Sao lưu", "Back up")}</button>
          <button type="button" onClick={onRestore}><span aria-hidden="true">📥</span> {tr("Khôi phục", "Restore")}</button>
          <button type="button" onClick={() => onPick({ kind: "cloud" })}><span aria-hidden="true">☁</span> {tr("Mây", "Cloud")}</button>
          <button type="button" className="danger" onClick={onReset}><span aria-hidden="true">🗑</span> {tr("Xóa toàn bộ dữ liệu", "Delete all data")}</button>
        </div>
      )}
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
  const [mode, setMode] = useState<"in" | "up">("in");
  const [address, setAddress] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!cloudConfig()) {
    return (
      <>
        <h3>Đưa sổ lên Supabase</h3>
        <div className="gd">
          <p>1. Tạo project trên supabase.com.</p>
          <p>2. Authentication, Providers, Email: tắt Confirm email.</p>
          <p>3. SQL Editor: chạy file supabase/schema.sql.</p>
          <p>4. Bấm Connect ở trên cùng project. Copy Project URL, dạng https://xxxx.supabase.co. Trong Settings, API Keys, tab Publishable and secret: copy khóa bắt đầu bằng sb_publishable_. Đó là khóa anon mới. Không copy sb_secret_ hay service_role.</p>
          <p>5. Tạo file .env cạnh package.json. Dán URL vào VITE_SUPABASE_URL và khóa publishable vào VITE_SUPABASE_ANON_KEY, rồi chạy lại app. Trang GitHub thì thêm hai secret cùng tên cho Actions.</p>
          <p>6. Bấm Mây, tạo một tài khoản. Điện thoại khác đăng nhập cùng email thì thấy sổ này.</p>
        </div>
        <div className="btns"><button type="button" className="b1" onClick={onClose}>Đóng</button></div>
      </>
    );
  }
  if (email) {
    return (
      <>
        <h3>Mây</h3>
        <p>Đang đăng nhập {email}. Sổ lưu trên Supabase. Icon mây ở đầu trang báo khi mất kết nối, và dòng bên cạnh là lần đồng bộ gần nhất.</p>
        <div className="btns">
          <button type="button" className="b2" onClick={() => void signOut().then(onSignedOut)}>Đăng xuất</button>
          <button type="button" className="b1" onClick={onClose}>Đóng</button>
        </div>
      </>
    );
  }
  async function submit() {
    if (password.length < 6) {
      setError("Mật khẩu cần ít nhất 6 ký tự.");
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
      setError("Đã tạo tài khoản. Mở email để xác nhận rồi đăng nhập, hoặc tắt Confirm email trên Supabase.");
      return;
    }
    onSignedIn();
  }
  return (
    <>
      <h3>{mode === "in" ? "Đăng nhập mây" : "Tạo tài khoản mây"}</h3>
      <label>Email</label>
      <input type="email" autoComplete="username" value={address} onChange={(event) => setAddress(event.target.value)} />
      <label>Mật khẩu</label>
      <input type="password" autoComplete={mode === "in" ? "current-password" : "new-password"} value={password} onChange={(event) => setPassword(event.target.value)} />
      {error && <p className="err">{error}</p>}
      <div className="btns">
        <button type="button" className="b2" onClick={() => setMode(mode === "in" ? "up" : "in")}>{mode === "in" ? "Tạo tài khoản" : "Đã có tài khoản"}</button>
        <button type="button" className="b1" disabled={busy} onClick={() => void submit()}>{busy ? "Đang làm…" : mode === "in" ? "Đăng nhập" : "Tạo"}</button>
      </div>
    </>
  );
}

function PdfSheet({ month, initialScope, onClose, onExport }: { month: string; initialScope: LedgerScope; onClose: () => void; onExport: (includeBalances: boolean, scope: ReportScope, span: number) => void }) {
  const [picked, setPicked] = useState<ReportScope>(initialScope);
  const [balances, setBalances] = useState(false);
  const [many, setMany] = useState(false);
  const [count, setCount] = useState("3");
  const span = many ? pdfSpan(count) : 1;
  return (
    <>
      <h3>Xuất PDF</h3>
      <small className="hint">Báo cáo {monthLabel(month)}. Biểu đồ cột là 12 tháng, nét đứt là chi trung bình. Chi tiết là tháng này, hoặc thêm các tháng trước.</small>
      <small className="hint">Sổ</small>
      <div className="seg three">
        <button type="button" className={picked === "family" ? "on p" : ""} onClick={() => setPicked("family")}>{REPORT_SCOPE_LABEL.family}</button>
        <button type="button" className={picked === "personal" ? "on p" : ""} onClick={() => setPicked("personal")}>{REPORT_SCOPE_LABEL.personal}</button>
        <button type="button" className={picked === "all" ? "on p" : ""} onClick={() => setPicked("all")}>{REPORT_SCOPE_LABEL.all}</button>
      </div>
      <small className="hint">Chi tiết chi tiêu</small>
      <div className="seg">
        <button type="button" className={many ? "" : "on p"} onClick={() => setMany(false)}>Tháng này</button>
        <button type="button" className={many ? "on p" : ""} onClick={() => setMany(true)}>Nhiều tháng</button>
      </div>
      {many && (
        <>
          <label htmlFor="pdf-span">Số tháng, tối đa 6</label>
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
            {span > 1 ? `In ${span} tháng, đến ${monthLabel(month).toLowerCase()}.` : "Nhập từ 1 đến 6."}
          </small>
        </>
      )}
      <small className="hint">Số dư tài khoản</small>
      <div className="seg">
        <button type="button" className={balances ? "" : "on p"} onClick={() => setBalances(false)}>Không xuất</button>
        <button type="button" className={balances ? "on p" : ""} onClick={() => setBalances(true)}>Xuất số dư</button>
      </div>
      <div className="btns">
        <button type="button" className="b2" onClick={onClose}>Hủy</button>
        <button type="button" className="b1" onClick={() => onExport(balances, picked, span)}>Xuất</button>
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
      <h3>Tìm khoản đã chi</h3>
      <small className="hint">Gõ số tiền để xem khoản chi đó đã ghi chưa. Chọn một sổ hoặc cả hai.</small>
      <div className="seg three">
        <button type="button" className={book === "family" ? "on p" : ""} onClick={() => setBook("family")}>Gia đình</button>
        <button type="button" className={book === "personal" ? "on p" : ""} onClick={() => setBook("personal")}>Cá nhân</button>
        <button type="button" className={book === "all" ? "on p" : ""} onClick={() => setBook("all")}>Cả hai</button>
      </div>
      <label htmlFor="find-amount">Số tiền đã chi</label>
      <MoneyField id="find-amount" value={text} onChange={setText} />
      {text.trim() === "" ? null : draft ? (
        <p className="hint">Số còn dang dở. Gõ đủ số hoặc thêm k, tr.</p>
      ) : !ready ? (
        <p className="hint">Không đọc được số tiền.</p>
      ) : hits.length === 0 ? (
        <div className="empty">Chưa ghi khoản chi {formatVnd(amount)}.</div>
      ) : (
        <>
          <p className="hint">
            Đã ghi {hits.length} khoản chi {formatVnd(amount)}
            {book === "all" ? " ở cả hai sổ." : ` trong sổ ${SCOPE_LABEL[book].toLowerCase()}.`}
          </p>
          <div className="list">
            {shown.map((tx) => (
              <button type="button" key={tx.id} className="row" onClick={() => onOpen(tx)}>
                <div className="l">
                  <b>{tx.category}{tx.sub ? ` › ${tx.sub}` : ""}</b>
                  <small>
                    {formatFullDay(tx.date)} · {SCOPE_LABEL[tx.scope]} · {accountName(data, tx.accountId)}
                    {tx.note ? ` · ${tx.note}` : ""}
                  </small>
                </div>
                <span className="amt x">−{formatVnd(tx.amount)}</span>
              </button>
            ))}
          </div>
          {hits.length > shown.length && <p className="hint">Đang hiện {shown.length} khoản mới nhất.</p>}
        </>
      )}
      <div className="btns"><button type="button" className="b2" onClick={onClose}>Đóng</button></div>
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
        <button type="button" className="b2" onClick={onCancel}>Hủy</button>
        <button type="button" className="b1" onClick={() => onOk(value)}>OK</button>
      </div>
    </>
  );
}

function AccountsSheet({ data, onClose, onAdd, onEdit }: { data: AppData; onClose: () => void; onAdd: () => void; onEdit: (id: string) => void }) {
  const snapshots = accountSnapshots(data, todayISO());
  return (
    <>
      <h3>🏦 Tài khoản / nguồn tiền</h3>
      <div className="list">
        {snapshots.length === 0 && <div className="empty">Chưa có tài khoản</div>}
        {snapshots.map((snapshot) => (
          <button type="button" key={snapshot.account.id} className="row" onClick={() => onEdit(snapshot.account.id)}>
            <div className="l">
              <b>{KIND_ICON[snapshot.account.kind]} {snapshot.account.name}</b>
              <small>{snapshot.account.kind === "cr" ? "Khả dụng " : "Số dư "}{snapshot.primary || formatVnd(snapshot.available)}</small>
            </div>
            <span>✏</span>
          </button>
        ))}
      </div>
      <div className="btns">
        <button type="button" className="b2" onClick={onClose}>Đóng</button>
        <button type="button" className="b1" onClick={onAdd}>＋ Tài khoản</button>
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
      <label>Danh mục</label>
      <select value={picked} onChange={(event) => onCategory(event.target.value)}>
        {names.map((name) => <option key={name} value={name}>{name}</option>)}
      </select>
      <label>Số tiền</label>
      {suggestions.length > 0 && (
        <div className="amt-picks" aria-label={`Số đã nhập ${title}`}>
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

function MoneyField({ id, value, onChange }: { id?: string; value: string; onChange: (value: string) => void }) {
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
  return ` · ${item.months} tháng · ${formatRate(item.rate)}${item.closed ? " · đã tất toán" : ""}`;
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
      <h3>Đối soát số dư</h3>
      <small className="hint">Nhập số thật của từng tài khoản. Thẻ nhập hạn mức khả dụng. App hiện phần lệch và cách ghi.</small>
      <label htmlFor="reconcile-date">Ngày của khoản lệch</label>
      <input id="reconcile-date" type="date" value={date} onChange={(event) => setDate(event.target.value)} />
      <div className="seg">
        <button type="button" className={book === "family" ? "on p" : ""} onClick={() => setBook("family")}>{SCOPE_LABEL.family}</button>
        <button type="button" className={book === "personal" ? "on p" : ""} onClick={() => setBook("personal")}>{SCOPE_LABEL.personal}</button>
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
        const label = byDebt ? "Dư nợ sổ" : snapshot.account.kind === "cr" ? "Khả dụng" : "Sổ đang";
        return (
          <div key={id}>
            <div className="row">
              <div className="l">
                <b>{KIND_ICON[snapshot.account.kind]} {snapshot.account.name}</b>
                <small>{label} {formatVnd(figure)}{byDebt ? " · chưa có hạn mức" : ""}</small>
              </div>
            </div>
            <label htmlFor={`reconcile-${id}`}>{byDebt ? "Dư nợ thật" : snapshot.account.kind === "cr" ? "Khả dụng thật" : "Số dư thật"}</label>
            <MoneyField id={`reconcile-${id}`} value={text} onChange={(value) => setActuals((prev) => ({ ...prev, [id]: value }))} />
            {parsed === null ? (
              <small className="hint">Nhập số đang thấy. Hết tiền thì nhập 0.</small>
            ) : !move ? (
              <small className="hint">Đã khớp.</small>
            ) : (
              <>
                <small className="hint">
                  Lệch {formatVnd(move.amount)}. {gapHint(snapshot.account.kind, byDebt, move.type)}
                </small>
                <div className="seg">
                  <button type="button" className={mode === "category" ? "on p" : ""} onClick={() => setHow((prev) => ({ ...prev, [id]: "category" }))}>
                    {move.type === "x" ? "Ghi chi" : "Ghi thu"}
                  </button>
                  <button type="button" className={mode === "transfer" ? "on p" : ""} onClick={() => setHow((prev) => ({ ...prev, [id]: "transfer" }))}>
                    {move.type === "x" ? "Chuyển đi" : "Chuyển vào"}
                  </button>
                </div>
                {mode === "category" ? (
                  <select aria-label="Danh mục khoản lệch" value={picked} onChange={(event) => setCategory((prev) => ({ ...prev, [id]: event.target.value }))}>
                    {options.map((name) => <option key={name} value={name}>{name}</option>)}
                  </select>
                ) : (
                  <select aria-label="Tài khoản còn lại" value={otherId[id] ?? ""} onChange={(event) => setOtherId((prev) => ({ ...prev, [id]: event.target.value }))}>
                    <option value="">— Chọn tài khoản —</option>
                    {others.filter((account) => account.id !== id).map((account) => (
                      <option key={account.id} value={account.id}>{account.name}</option>
                    ))}
                  </select>
                )}
                <div className="btns">
                  <button type="button" className="b1" onClick={() => save(id, text, flow)}>Ghi khoản lệch</button>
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
  if (kind === "cr" && !byDebt && type === "t") return "Khả dụng thật cao hơn. Trả thẻ thì chuyển từ tài khoản đã trả. Hoàn tiền thì ghi thu.";
  if (kind === "cr" && !byDebt) return "Khả dụng thật thấp hơn. Thường là đã quẹt thẻ mà quên ghi chi.";
  if (byDebt && type === "x") return "Dư nợ thật cao hơn. Ghi chi nếu đã quẹt thẻ. Chuyển đi nếu đã rút tiền mặt từ thẻ.";
  if (byDebt) return "Dư nợ thật thấp hơn. Thường là đã trả thẻ: chuyển từ tài khoản đã trả.";
  if (type === "x") return "Số thật ít hơn. Ghi chi nếu đã tiêu. Chuyển đi nếu tiền đang nằm ở tài khoản khác.";
  return "Số thật nhiều hơn. Ghi thu nếu có tiền vào. Chuyển vào nếu tiền lấy từ tài khoản khác.";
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
      <h3>Sổ tiết kiệm đang gửi</h3>
      <small className="hint">Sau ngày đáo hạn, mở app là lãi được ghi và sổ tự gửi tiếp. Đúng ngày đáo hạn thì bấm Tất toán nếu muốn rút.</small>
      {open.map((deposit) => {
        const account = data.accounts.find((item) => item.id === deposit.accountId);
        const due = savingsDue(deposit);
        const expected = savingsInterest(deposit.principal, deposit.rate, deposit.months);
        const matured = due <= todayISO();
        return (
          <div className="row" key={deposit.id}>
            <div className="l">
              <b>{account?.name ?? "Tiết kiệm"} · {formatVnd(deposit.principal)}</b>
              <small>
                {deposit.months} tháng · {formatRate(deposit.rate)} · đáo hạn {formatFullDay(due)}
                {matured ? " · đến hạn" : ""}
                {" · "}{deposit.interest === "compound" ? "lãi nhập gốc" : "lãi về tài khoản khác"}
                {" · lãi đủ hạn "}{formatVnd(expected)}
              </small>
            </div>
            <button type="button" className="b2 mini" onClick={() => begin(deposit.id)}>Tất toán</button>
          </div>
        );
      })}
      {current && (
        <>
          <label htmlFor="settle-account">Tài khoản nhận tiền gốc</label>
          <select id="settle-account" value={toAccountId} onChange={(event) => setToAccountId(event.target.value)}>
            <option value="">— Chọn tài khoản —</option>
            {data.accounts.filter((account) => account.id !== current.accountId && account.kind !== "sv").map((account) => (
              <option key={account.id} value={account.id}>{account.name}</option>
            ))}
          </select>
          <label htmlFor="settle-interest">Số lãi thực nhận</label>
          <MoneyField id="settle-interest" value={interest} onChange={setInterest} />
          <small className="hint">Tất toán sớm thì lãi suất khác. Nhập đúng số lãi ngân hàng báo. Không có lãi thì nhập 0.</small>
          <label htmlFor="settle-date">Ngày tất toán</label>
          <input id="settle-date" type="date" value={date} onChange={(event) => setDate(event.target.value)} />
          <div className="btns">
            <button type="button" className="b1" onClick={save}>Ghi tất toán</button>
            <button type="button" className="b2" onClick={() => setSettleId(null)}>Hủy</button>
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
      <h3>{initial ? "Sửa tài khoản" : "Thêm tài khoản"}</h3>
      <label>Tên</label>
      <input value={name} onChange={(event) => setName(event.target.value)} />
      <label>Loại</label>
      <select value={kind} onChange={(event) => setKind(event.target.value as AccountKind)}>
        <option value="bank">🏦 Ngân hàng</option>
        <option value="ew">📱 Ví điện tử</option>
        <option value="cash">💵 Tiền mặt</option>
        <option value="cr">💳 Thẻ tín dụng</option>
        <option value="sv">🪙 Tiết kiệm</option>
      </select>
      {kind === "sv" && <small className="hint">Nên để số dư ban đầu bằng 0. Mỗi lần chuyển tiền vào là một sổ, có kì hạn và lãi suất.</small>}
      <label>{kind === "cr" ? "Dư nợ ban đầu (đã chi, chưa trả)" : "Số dư ban đầu"}</label>
      <MoneyField value={opening} onChange={setOpening} />
      {kind === "cr" && (
        <>
          <label>Hạn mức</label>
          <MoneyField value={limit} onChange={setLimit} />
        </>
      )}
      <div className="btns">
        <button type="button" className="b2" onClick={onCancel}>Hủy</button>
        {onDelete && <button type="button" className="b3" onClick={onDelete}>Xóa</button>}
        <button type="button" className="b1" onClick={() => onSave({ id: initial?.id, name, kind, openingText: opening, limitText: limit })}>Lưu</button>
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
      <h3>⚙ Danh mục · {SCOPE_LABEL[scope]}</h3>
      <div className="seg">
        <button type="button" className={flow === "income" ? "on t" : "t"} onClick={() => onFlow("income")}>Thu</button>
        <button type="button" className={flow === "expense" ? "on x" : "x"} onClick={() => onFlow("expense")}>Chi</button>
      </div>
      <div className="list gap">
        {categories.length === 0 && <div className="empty">Chưa có danh mục</div>}
        {categories.map((item) => (
          <div key={item.name} className="cat">
            <div className="h">
              <b>
                <input
                  className="cc"
                  type="color"
                  aria-label={`Màu ${item.name}`}
                  value={item.color || categoryColor(categories, item.name)}
                  onChange={(event) => onColor(item.name, event.target.value)}
                />
                {" "}{item.name}
              </b>
              <span className="actions">
                <button type="button" className="sm" onClick={() => onAsk(`Tên danh mục con của "${item.name}"`, (name) => { if (name.trim()) onApply(addSub(data, flow, item.name, name, scope)); })}>＋ con</button>
                <button type="button" className="sm" onClick={() => onAsk("Đổi tên danh mục", (name) => { if (name.trim()) onApply(renameCategory(data, flow, item.name, name, scope)); })}>✏</button>
                <button type="button" className="sm" onClick={() => onYes(`Xóa danh mục "${item.name}"? Các giao dịch cũ vẫn giữ nguyên tên này.`, () => onCommit(deleteCategory(data, flow, item.name, scope)))}>🗑</button>
              </span>
            </div>
            {item.subs.map((child) => (
              <div key={child} className="sc">
                <span>↳ {child}</span>
                <span className="actions">
                  <button type="button" className="sm" onClick={() => onAsk("Đổi tên danh mục con", (name) => { if (name.trim()) onApply(renameSub(data, flow, item.name, child, name, scope)); })}>✏</button>
                  <button type="button" className="sm" onClick={() => onYes(`Xóa danh mục con "${child}"?`, () => onCommit(deleteSub(data, flow, item.name, child, scope)))}>🗑</button>
                </span>
              </div>
            ))}
          </div>
        ))}
      </div>
      <div className="btns">
        <button type="button" className="b2" onClick={onClose}>Đóng</button>
        <button type="button" className="b1" onClick={() => onAsk("Tên danh mục mới", (name) => { if (name.trim()) onApply(addCategory(data, flow, name, scope)); })}>＋ Danh mục</button>
      </div>
    </>
  );
}

function BudgetForm({ names, budgets, onCancel, onSave }: { names: string[]; budgets: Record<string, number>; onCancel: () => void; onSave: (texts: Record<string, string>) => void }) {
  const [texts, setTexts] = useState<Record<string, string>>(() => Object.fromEntries(names.map((name) => [name, budgets[name] ? formatAmountTyping(String(budgets[name])) : ""])));
  return (
    <>
      <h3>🎯 Ngân sách tháng theo danh mục</h3>
      <small className="hint">Để trống hoặc 0 = không giới hạn. Vượt ngân sách sẽ bị tô đỏ.</small>
      {names.map((name) => (
        <div key={name}>
          <label>{name}</label>
          <MoneyField value={texts[name] ?? ""} onChange={(value) => setTexts((current) => ({ ...current, [name]: value }))} />
        </div>
      ))}
      <div className="btns">
        <button type="button" className="b2" onClick={onCancel}>Đóng</button>
        <button type="button" className="b1" onClick={() => onSave(texts)}>Lưu</button>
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

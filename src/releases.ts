/**
 * Phiên bản app, ghi tay mỗi lần đẩy code lên main:
 * sửa nhỏ tăng số cuối (1.1.0 → 1.1.1), thay đổi lớn tăng số giữa (1.1.x → 1.2.0).
 * Thêm một mục vào đầu RELEASES và sửa "version" trong package.json cho khớp.
 */
export interface Release {
  version: string;
  date: string;
  items: string[];
}

export const RELEASES: Release[] = [
  {
    version: "1.2.7",
    date: "2026-12-27",
    items: [
      "Nút đổi sổ thành nút tròn cùng cỡ nút 📷: 🏠 là Gia đình, 👤 là Cá nhân, bấm để đổi.",
    ],
  },
  {
    version: "1.2.6",
    date: "2026-12-27",
    items: [
      "Bỏ thanh dưới cùng. Nút đổi sổ (ghi Gia đình hoặc Cá nhân, bấm để đổi) nằm bên trái tháng, nút 📷 Chọn từ ảnh nằm bên phải tháng.",
      "Hết lỗi thanh dưới bị cao lên sau khi bấm ↻ trên iPhone, vì không còn thanh dưới.",
    ],
  },
  {
    version: "1.2.5",
    date: "2026-12-27",
    items: [
      "iPhone (mở từ icon Màn hình chính): sau khi bấm ↻ tải lại, thanh dưới cùng nằm sát đáy, không còn hở.",
      "Gỡ khung đo số tạm thời của bản 1.2.4.",
    ],
  },
  {
    version: "1.2.4",
    date: "2026-12-27",
    items: [
      "Trả khung trang về như bản 1.2.1: vuốt lại cuộn được cả màn hình (bản 1.2.3 làm thanh dưới kẹt).",
      "Tạm thời: khung nhỏ góc trên hiện số đo màn hình để tìm lỗi thanh dưới sau khi tải lại. Bấm ✕ để tắt.",
      "Gỡ tính năng xem mã nguồn (Ctrl+Alt+T, chạm 3 lần vào tiêu đề).",
    ],
  },
  {
    version: "1.2.3",
    date: "2026-12-27",
    items: [
      "iPhone: đổi khung trang trên điện thoại (trang cuộn bên trong, thanh dưới gắn cố định ở đáy) để sau khi bấm ↻ tải lại, thanh dưới không bị cao lên.",
      "Bỏ cách tự cuộn nhẹ của bản 1.2.2 vì chưa hết lỗi.",
    ],
  },
  {
    version: "1.2.2",
    date: "2026-12-27",
    items: [
      "iPhone (mở từ icon Màn hình chính): sau khi bấm ↻ tải lại, thanh dưới cùng tự về sát đáy, không cần vuốt.",
    ],
  },
  {
    version: "1.2.1",
    date: "2026-12-27",
    items: [
      "Nút 📷 Chọn từ ảnh chuyển ra góc dưới bên phải, bấm từ màn hình chính là đọc và mở sẵn form Chi.",
      "Thanh gạt Gia đình/Cá nhân dồn sang trái.",
      "Sổ có nhiều thẻ tín dụng: ảnh ghi trả bằng thẻ thì chọn thẻ của lần chi gần nhất cùng danh mục con.",
    ],
  },
  {
    version: "1.2.0",
    date: "2026-12-27",
    items: [
      "Chọn từ ảnh: AI chọn luôn danh mục con (ví dụ ảnh Shopee chọn Shopee).",
      "Ảnh ghi trả bằng thẻ tín dụng và sổ chỉ có 1 thẻ tín dụng: tự chọn thẻ đó.",
      "Ảnh đơn hàng (Shopee, Lazada…): ghi chú chỉ là tên sản phẩm, số tiền lấy Thành tiền.",
      "Không lấy nhầm giờ trên thanh trạng thái điện thoại.",
    ],
  },
  {
    version: "1.1.1",
    date: "2026-12-26",
    items: ["Icon trên Màn hình chính và tab trình duyệt đổi sang logo TaKebong.", "Dòng phiên bản và giờ cập nhật canh phải theo tên app.", "Đầu trang cao hơn trên điện thoại, vùng giờ/pin cùng màu đầu trang.", "Nút Làm mới đổi tên thành Huỷ & Ẩn."],
  },
  {
    version: "1.1.0",
    date: "2026-12-26",
    items: [
      "Nhập chi từ ảnh biên lai chuyển khoản: AI đọc số tiền, ngày, người nhận, điền sẵn form.",
      "Đầu trang mới: logo TaKebong, phiên bản và ngày cập nhật; nút Mây thu thành biểu tượng ☁.",
      "Ẩn nút Tạo tài khoản ở mục Mây.",
      "Bấm vào dòng phiên bản để xem Có gì mới.",
    ],
  },
  {
    version: "1.0.0",
    date: "2026-12-23",
    items: ["Các tính năng trước ngày 26/12/2026."],
  },
];

export const VERSION = RELEASES[0].version;

/** "26/12 11:47" theo giờ của máy đang mở app. */
export function shortStamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

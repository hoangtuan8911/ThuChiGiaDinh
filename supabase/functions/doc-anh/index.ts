// Đọc ảnh biên lai chuyển khoản bằng Gemini, trả về các ô để điền sẵn form Chi.
// Khóa GEMINI_API_KEY nằm trong Supabase Secrets, không bao giờ có trong code.
// OWNER_NAMES (Secrets, không bắt buộc): tên chủ sổ, cách nhau bằng dấu phẩy, để nhận ra "chuyển cho chính mình".
// Chỉ người đã đăng nhập gọi được (verify_jwt bật khi deploy).

const MODEL = "gemini-3.5-flash-lite";
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const SCHEMA = {
  type: "object",
  properties: {
    kind: { type: "string", enum: ["order", "transfer"], description: "order = ảnh đơn hàng mua sắm (Shopee, Lazada, Tiki…); transfer = chuyển khoản, thanh toán khác" },
    amount: { type: "number", description: "Số tiền đã trả, đơn vị VND, số nguyên dương. Đơn hàng: lấy Thành tiền, không lấy giá gốc" },
    date: { type: "string", description: "Ngày giao dịch dạng YYYY-MM-DD, rỗng nếu không thấy" },
    time: { type: "string", description: "Giờ giao dịch dạng HH:MM in trong nội dung giao dịch. Không lấy đồng hồ trên thanh trạng thái điện thoại (góc trên cùng). Không thấy thì rỗng" },
    recipient: { type: "string", description: "Tên người nhận hoặc đơn vị nhận, giữ nguyên chữ trong ảnh" },
    content: { type: "string", description: "Nội dung hoặc tin nhắn chuyển khoản. Đơn hàng: tên sản phẩm. Rỗng nếu không có" },
    payment: { type: "string", description: "Phương thức thanh toán ghi trong ảnh, ví dụ Thẻ Tín dụng/Ghi nợ, ShopeePay, Ví MoMo. Không thấy thì rỗng" },
    app: { type: "string", description: "Tên ứng dụng hoặc ngân hàng của NGƯỜI CHUYỂN (logo, tiêu đề màn hình), ví dụ MoMo, VCB Digibank. Không lấy ngân hàng nhận. Không thấy thì rỗng" },
    category: { type: "string", description: "Một tên trong danh sách danh mục đã cho, hoặc rỗng nếu không chắc" },
    sub: { type: "string", description: "Một danh mục con của danh mục đã chọn, trong danh sách đã cho, hoặc rỗng nếu không chắc" },
  },
  required: ["kind", "amount", "date", "time", "recipient", "content", "payment", "app", "category", "sub"],
};

function fold(text: string): string {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toUpperCase().replace(/\s+/g, " ").trim();
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Chỉ nhận POST." }, 405);

  const key = Deno.env.get("GEMINI_API_KEY");
  if (!key) return json({ error: "Chưa dán khóa GEMINI_API_KEY vào Supabase Secrets." }, 500);

  let input: { image?: string; mime?: string; categories?: unknown[] };
  try {
    input = await req.json();
  } catch {
    return json({ error: "Dữ liệu gửi lên không đúng." }, 400);
  }
  const image = typeof input.image === "string" ? input.image : "";
  if (!image || image.length > 6_000_000) return json({ error: "Ảnh trống hoặc quá lớn." }, 400);
  // Mỗi danh mục: { name, subs }. Bản app cũ gửi chuỗi tên, vẫn nhận.
  const categories = (Array.isArray(input.categories) ? input.categories : []).slice(0, 200).flatMap((item) => {
    if (typeof item === "string") return [{ name: item, subs: [] as string[] }];
    const entry = item as { name?: unknown; subs?: unknown };
    if (typeof entry?.name !== "string") return [];
    const subs = Array.isArray(entry.subs) ? entry.subs.filter((sub): sub is string => typeof sub === "string").slice(0, 50) : [];
    return [{ name: entry.name, subs }];
  });
  const categoryText = categories.map((item) => (item.subs.length ? `${item.name} (con: ${item.subs.join(", ")})` : item.name)).join(" | ");

  const prompt = [
    "Đây là ảnh chụp màn hình một giao dịch chuyển khoản hoặc thanh toán ở Việt Nam.",
    "Đọc và trả về JSON theo schema. Số tiền là số VND của giao dịch (bỏ dấu chấm, dấu phẩy, chữ đ/VND), không lấy phí, số dư hay mã giao dịch.",
    "Ngày ghi trong ảnh theo kiểu ngày/tháng/năm.",
    "Giờ: chỉ lấy giờ in trong nội dung giao dịch, bỏ qua đồng hồ trên thanh trạng thái điện thoại.",
    "App/ngân hàng là của người chuyển, nhận ra qua logo hoặc giao diện; không lấy dòng Ngân hàng nhận.",
    "Ảnh đơn hàng (Shopee, Lazada, Tiki…): kind = order, amount = Thành tiền, content = tên sản phẩm, recipient = tên shop.",
    `Danh mục chi để chọn: ${categoryText || "(không có)"}. Chỉ chọn đúng một tên danh mục, và nếu được thì một danh mục con của nó, đúng chữ trong danh sách; không chắc thì để rỗng. Ví dụ ảnh Shopee thì danh mục con là Shopee nếu có.`,
  ].join("\n");

  // Tài liệu REST mới ghi responseFormat; nếu model chưa nhận thì thử lại kiểu cũ responseMimeType + responseJsonSchema.
  const configs = [
    { responseFormat: { text: { mimeType: "APPLICATION_JSON", schema: SCHEMA } } },
    { responseMimeType: "application/json", responseJsonSchema: SCHEMA },
  ];
  let res: Response | null = null;
  for (const generationConfig of configs) {
    res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        contents: [{ parts: [{ inline_data: { mime_type: input.mime || "image/jpeg", data: image } }, { text: prompt }] }],
        generationConfig,
      }),
    });
    if (res.status !== 400) break;
  }
  if (!res || !res.ok) {
    const status = res?.status ?? 0;
    const detail = res ? (await res.text()).slice(0, 200) : "";
    const error = status === 429 ? "Gemini đang giới hạn lượt dùng miễn phí. Thử lại sau." : `Gemini báo lỗi ${status}: ${detail}`;
    return json({ error }, 502);
  }

  const data = await res.json();
  const text: string = (data?.candidates?.[0]?.content?.parts ?? []).map((part: { text?: string }) => part.text ?? "").join("");
  let parsed: Record<string, unknown>;
  try {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    parsed = JSON.parse(text.slice(start, end + 1));
  } catch {
    return json({ error: "Không đọc được kết quả từ Gemini." }, 502);
  }

  const owners = (Deno.env.get("OWNER_NAMES") ?? "").split(",").map(fold).filter(Boolean);
  const recipient = typeof parsed.recipient === "string" ? parsed.recipient : "";
  return json({ ...parsed, self: owners.includes(fold(recipient)) });
});

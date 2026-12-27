import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("Không tìm thấy #root");

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => undefined);
  });
}

// iOS (app mở từ icon Màn hình chính): sau khi tải lại, thanh dưới cùng bị đẩy lên cao
// cho tới khi người dùng cuộn. Tự cuộn 1 điểm rồi trả về để iOS tính lại khung màn hình.
function nudgeScroll() {
  const y = window.scrollY;
  window.scrollTo(0, y + 1);
  requestAnimationFrame(() => window.scrollTo(0, y));
}
window.addEventListener("load", () => setTimeout(nudgeScroll, 100));
window.addEventListener("pageshow", (event) => {
  if (event.persisted) setTimeout(nudgeScroll, 100);
});

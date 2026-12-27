// TẠM THỜI (v1.2.4): khung đo kích thước màn hình để tìm lỗi thanh dưới bị đẩy lên
// sau khi tải lại trên iPhone. Gỡ khi đã có số liệu.
import { useEffect, useState } from "react";

function cssLength(prop: "height" | "paddingTop" | "paddingBottom", value: string): number {
  const el = document.createElement("div");
  el.style.cssText = "position:absolute;visibility:hidden;pointer-events:none;top:0;left:0;width:1px";
  el.style[prop] = value;
  document.body.appendChild(el);
  const px = prop === "height" ? el.getBoundingClientRect().height : parseFloat(getComputedStyle(el)[prop]);
  el.remove();
  return Math.round(px);
}

function measure(): string {
  const vv = window.visualViewport;
  const bar = document.querySelector(".scope-bar")?.getBoundingClientRect();
  const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  return [
    `standalone ${standalone ? "có" : "không"}`,
    `screen.h ${screen.height}  innerH ${window.innerHeight}`,
    `docEl.clientH ${document.documentElement.clientHeight}`,
    `vv.h ${vv ? Math.round(vv.height) : "-"}  vv.top ${vv ? Math.round(vv.offsetTop) : "-"}`,
    `scrollY ${Math.round(window.scrollY)}  scrollH ${document.documentElement.scrollHeight}`,
    `safe top ${cssLength("paddingTop", "env(safe-area-inset-top)")}  bottom ${cssLength("paddingBottom", "env(safe-area-inset-bottom)")}`,
    `vh ${cssLength("height", "100vh")} dvh ${cssLength("height", "100dvh")} svh ${cssLength("height", "100svh")} lvh ${cssLength("height", "100lvh")}`,
    `thanh dưới top ${bar ? Math.round(bar.top) : "-"} bottom ${bar ? Math.round(bar.bottom) : "-"}`,
  ].join("\n");
}

export function ViewportProbe() {
  const [open, setOpen] = useState(true);
  const [text, setText] = useState("");

  useEffect(() => {
    if (!open) return;
    const update = () => setText(measure());
    update();
    const timer = window.setInterval(update, 500);
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    window.visualViewport?.addEventListener("resize", update);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      window.visualViewport?.removeEventListener("resize", update);
    };
  }, [open]);

  if (!open) return null;
  return (
    <div
      style={{
        position: "fixed",
        zIndex: 99,
        top: "calc(env(safe-area-inset-top) + 4px)",
        left: 4,
        maxWidth: "calc(100% - 8px)",
        background: "rgba(0,0,0,0.78)",
        color: "#fff",
        font: "10px/1.35 ui-monospace, Menlo, monospace",
        padding: "4px 26px 4px 6px",
        borderRadius: 6,
        whiteSpace: "pre",
        pointerEvents: "auto",
      }}
    >
      {text}
      <button
        type="button"
        onClick={() => setOpen(false)}
        style={{ position: "absolute", top: 2, right: 2, border: 0, background: "#fff", color: "#000", borderRadius: 4, fontSize: 11, padding: "1px 5px" }}
      >
        ✕
      </button>
    </div>
  );
}

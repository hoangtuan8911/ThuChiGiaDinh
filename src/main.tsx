import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { ViewportProbe } from "./ViewportProbe";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("Không tìm thấy #root");

createRoot(root).render(
  <StrictMode>
    <App />
    <ViewportProbe />
  </StrictMode>,
);

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => undefined);
  });
}

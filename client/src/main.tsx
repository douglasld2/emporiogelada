import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";

// After a deploy, a tab left open asks for page files that no longer exist:
// reload to get the new version, at most once a minute so it never loops.
window.addEventListener("vite:preloadError", () => {
  const last = Number(sessionStorage.getItem("reloaded_at") ?? 0);
  if (Date.now() - last < 60_000) return;
  sessionStorage.setItem("reloaded_at", String(Date.now()));
  window.location.reload();
});

createRoot(document.getElementById("root")!).render(<App />);

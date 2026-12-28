import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app";
import { UpdateBanner } from "./pwa-settings";
import { registerServiceWorker } from "./pwa";
import { applyTheme, readDarkMode } from "./theme";
import { applyViewPreferences } from "./view-preferences";

applyTheme(readDarkMode());
applyViewPreferences();

const root = document.getElementById("root");
if (!root) throw new Error("Root element not found.");

createRoot(root).render(
  <StrictMode>
    <App />
    <UpdateBanner />
  </StrictMode>,
);

registerServiceWorker();

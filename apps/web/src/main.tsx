import { initializeLanguage } from "./language-packages";
import "./index.css";
async function start() {
  await initializeLanguage();
  await import("./render");
}
void start();

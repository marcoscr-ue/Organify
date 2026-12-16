import { version as desktopVersion } from "../../desktop/package.json";
import { version } from "../package.json";

export function appVersion() {
  return typeof window !== "undefined" && window.__TAURI__
    ? desktopVersion
    : version;
}

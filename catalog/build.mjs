import { URL } from "node:url";
import { Buffer } from "node:buffer";
import {
  copyFileSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createHash } from "node:crypto";
import process from "node:process";

const languages = [
  { code: "de", name: "Deutsch", revision: 3 },
  { code: "en-GB", name: "English (UK)", revision: 3 },
  { code: "zh-CN", name: "简体中文", revision: 3 },
  { code: "es", name: "Español", revision: 5 },
  { code: "fr", name: "Français", revision: 3 },
  { code: "pt-BR", name: "Português (Brasil)", revision: 3 },
];
const migration = process.argv.includes("--migration");
const local = migration || process.argv.includes("--dev");
const path = (file) => new URL(file, import.meta.url);
const output = path(
  local ? "../apps/web/public/catalog/v1/" : "dist/languages/v1/",
);
const variables = (text) => (text.match(/\{\d+\}/g) ?? []).sort().join();
const codes = new Set(["en"]);
const files = new Map();
const index = [];
for (const { code, name, revision } of languages) {
  if (
    !/^[a-z]{2,3}(-[A-Z]{2})?$/.test(code) ||
    codes.has(code) ||
    !name.trim() ||
    name.length > 64 ||
    !Number.isSafeInteger(revision) ||
    revision < 1
  )
    throw new Error("Invalid language: " + code);
  codes.add(code);
  if (migration && code !== "es") continue;
  const contents = readFileSync(
    path("languages/v1/" + code + ".json"),
    "utf8",
  ).replace(/\r\n/g, "\n");
  const bytes = Buffer.byteLength(contents);
  const entries = JSON.parse(contents);
  if (
    bytes > 1024 * 1024 ||
    !entries ||
    typeof entries !== "object" ||
    Array.isArray(entries) ||
    !Object.keys(entries).length
  )
    throw new Error("Invalid dictionary: " + code);
  for (const [key, value] of Object.entries(entries)) {
    if (
      !key.trim() ||
      typeof value !== "string" ||
      !value.trim() ||
      variables(key) !== variables(value)
    )
      throw new Error("Invalid translation: " + code + " / " + key);
  }
  files.set(code + ".json", contents);
  index.push({
    code,
    name,
    revision,
    bytes,
    sha256: createHash("sha256").update(contents).digest("hex"),
  });
}
if (!codes.has("es") || index.length > 100) throw new Error("Invalid catalog");
const manifest = JSON.stringify(index, null, 2) + "\n";
if (process.argv.includes("--manifest")) {
  process.stdout.write(manifest);
} else {
  mkdirSync(output, { recursive: true });
  // Vite copies public/ verbatim. Exclude development packages from installers.
  if (migration) {
    for (const { code } of languages) {
      if (code !== "es")
        rmSync(new URL(code + ".json", output), { force: true });
    }
  }
  for (const [file, contents] of files)
    writeFileSync(new URL(file, output), contents);
  writeFileSync(new URL("index.json", output), manifest);
  if (!local) {
    copyFileSync(path("_headers"), path("dist/_headers"));
    writeFileSync(
      path("dist/404.html"),
      "<!doctype html><title>Not found</title>Not found",
    );
    writeFileSync(
      path("dist/index.html"),
      '<!doctype html><html lang="en"><meta charset="utf-8"><title>Organify Packages</title><h1>Organify Packages</h1><a href="/languages/v1/index.json">Language catalog v1</a></html>',
    );
  }
}

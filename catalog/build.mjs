import { URL } from "node:url";
import { Buffer } from "node:buffer";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import process from "node:process";

const languages = [{ code: "es", name: "Español", revision: 1 }];
const local = process.argv.includes("--migration");
const path = (file) => new URL(file, import.meta.url);
const output = path(
  local ? "../apps/web/public/catalog/v1/" : "dist/languages/v1/",
);
const variables = (text) => (text.match(/\{\d+\}/g) ?? []).sort().join();
const codes = new Set(["en"]);
const files = new Map();
const index = [];
for (const { code, name, revision } of languages) {
  if (local && code !== "es") continue;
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

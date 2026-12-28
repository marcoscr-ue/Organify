import process from "node:process";
import { URL } from "node:url";
import { createHash } from "node:crypto";
import { Buffer } from "node:buffer";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const input = process.argv[2] || process.env.VITE_LANGUAGE_CATALOG;
assert(input, "Provide the public HTTPS address ending in /languages/v1/");
const base = new URL(input.replace(/\/?$/, "/"));
assert(
  base.protocol === "https:" &&
    base.pathname.endsWith("/languages/v1/") &&
    !base.search &&
    !base.hash &&
    !base.username &&
    !base.password,
  "Invalid catalog URL",
);
async function read(file) {
  const url = new URL(file, base);
  const response = await globalThis.fetch(url, {
    headers: { Origin: "https://localhost" },
    redirect: "error",
    signal: globalThis.AbortSignal.timeout(15000),
  });
  assert.equal(response.status, 200, url.href);
  assert.equal(
    response.headers.get("access-control-allow-origin"),
    "*",
    "Check _headers for " + url.href,
  );
  assert.match(
    response.headers.get("content-type") || "",
    /^application\/json/i,
    url.href,
  );
  return (await response.text()).replace(/\r\n/g, "\n");
}
const entries = JSON.parse(await read("index.json"));
const expected = JSON.parse(
  readFileSync(
    new URL("./dist/languages/v1/index.json", import.meta.url),
    "utf8",
  ),
);
assert.deepEqual(
  entries,
  expected,
  "The live manifest differs from the local build",
);
for (const entry of expected) {
  const contents = await read(entry.code + ".json");
  assert.equal(Buffer.byteLength(contents), entry.bytes);
  assert.equal(
    createHash("sha256").update(contents).digest("hex"),
    entry.sha256,
  );
  process.stdout.write(
    "OK " +
      entry.code +
      " r" +
      entry.revision +
      " (" +
      entry.bytes +
      " bytes)\n",
  );
}

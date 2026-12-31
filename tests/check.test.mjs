import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { parse, loadModule } from "plpgsql-parser";
import { execFileSync } from "node:child_process";
await loadModule();
import { issue, digest, reconcile } from "../domain.mjs";
import { randomBytes } from "node:crypto";
import QR from "qrcode";
import write from "write-excel-file/node";
const scale = 10n ** 16n;
test("100000 MB x 0.20 YER with 20% fee", () => {
  assert.deepEqual(
    reconcile([{ up: "40000000000", down: "60000000000" }], 200000, 2000),
    {
      bytes: 100000000000n,
      gross: 20000n * scale,
      fee: 4000n * scale,
      net: 16000n * scale,
    },
  );
});
test("duplicate, stale and terminal cumulative counters", () => {
  const a = [1, 1, 4, 2, 5, 6].map((x) => ({ up: x, down: x, stop: x === 5 }));
  assert.equal(reconcile(a, 1, 1).bytes, 10n);
  for (const dir of ["up", "down"])
    assert.equal(reconcile(a, 1, 1, dir).bytes, 5n);
});
test("one byte preserves fractional commission", () =>
  assert.equal(reconcile([{ up: 1, down: 0 }], 1, 1).fee, 1n));
test("500 unique codes and keyed lookup", () => {
  const batch = issue(500, 18),
    key = randomBytes(32);
  assert.equal(new Set(batch).size, 500);
  for (const x of batch) assert.match(x, /^\d{18}$/);
  assert.equal(digest(batch[0], key), digest(batch[0], key));
  assert.notEqual(digest(batch[0], key), digest(batch[0], randomBytes(32)));
  assert.throws(() => issue(501, 16));
  assert.throws(() => issue(1, 8));
  assert.throws(() => digest("123", key));
});
test("QR and spreadsheet encoding", async () => {
  const code = issue(1, 18)[0];
  assert.match(await QR.toDataURL(code), /^data:image\/png/);
  assert.ok((await write([[code]]).toBuffer()).length > 500);
});
test("22 governorates and 333 districts", () => {
  const a = Object.values(JSON.parse(readFileSync("src/regions.json")));
  assert.equal(a.length, 22);
  assert.equal(a.flat().length, 333);
});
for (const name of readdirSync("supabase/migrations"))
  test("parse " + name, async () => {
    const sql = readFileSync("supabase/migrations/" + name, "utf8");
    assert.deepEqual((await parse(sql)).errors, []);
  });
test("empty-project migration and acceptance syntax", async () => {
  const python = process.platform === "win32" ? "python" : "python3";
  const sql = execFileSync(python, ["ops/supabase.py", "render"], {
    encoding: "utf8",
  });
  assert.deepEqual((await parse(sql)).errors, []);
  assert.deepEqual(
    (await parse(readFileSync("tests/acceptance.sql", "utf8"))).errors,
    [],
  );
});

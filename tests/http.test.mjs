import { checkPrint } from "./print.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { chromium } from "playwright-core";
test("isolated API restart, five Arabic routes, simulated batch PDF and downloads", async () => {
  const base = "http://127.0.0.1:3100";
  for (let i = 0; i < 2; i++) {
    const proc = spawn(process.execPath, ["api.mjs"], {
      env: { PATH: process.env.PATH },
      stdio: "inherit",
    });
    try {
      await new Promise((r) => setTimeout(r, 900));
      assert.equal(proc.exitCode, null);
      assert.equal((await fetch(base + "/api/live")).status, 200);
      assert.equal((await fetch(base + "/api/ready")).status, 503);
      assert.equal(
        (await fetch(base + "/api/issue", { method: "POST" })).status,
        503,
      );
      if (i === 0) {
        const origin = "https://unifiedcard.pages.dev";
        const preflight = await fetch(base + "/api/lookup", {
          method: "OPTIONS",
          headers: { Origin: origin, "Access-Control-Request-Method": "POST" },
        });
        assert.equal(preflight.status, 204);
        assert.equal(
          preflight.headers.get("access-control-allow-origin"),
          origin,
        );
        assert.match(preflight.headers.get("vary"), /Origin/i);
        for (const foreign of [
          "https://unifiedcard.pages.dev.example.org",
          "null",
        ]) {
          const denied = await fetch(base + "/api/config", {
            headers: { Origin: foreign },
          });
          assert.equal(denied.status, 403);
          assert.equal(denied.headers.get("access-control-allow-origin"), null);
        }

        const browser = await chromium.launch({
          executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
        });
        try {
          const p = await browser.newPage({
            viewport: { width: 390, height: 844 },
          });
          for (const route of [
            "admin",
            "owner",
            "pos",
            "customer",
            "register",
          ]) {
            await p.goto(base + "/" + route);
            await p
              .getByText("لم يُربط", { exact: false })
              .waitFor({ timeout: 4000 });
            assert.equal(await p.locator("form button").isDisabled(), true);
            assert.equal(
              await p.evaluate(
                () => document.documentElement.scrollWidth <= innerWidth,
              ),
              true,
            );
          }
          await p.selectOption("[name=province]", "عدن");
          assert.equal(await p.locator("[name=district] option").count(), 8);
          await checkPrint(browser, base);
        } finally {
          await browser.close();
        }
      }
    } finally {
      if (proc.exitCode === null) {
        proc.kill();
        await once(proc, "exit");
      }
    }
  }
});

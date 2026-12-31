import { checkPrint } from "./print.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright-core";

async function waitForApi(proc, base) {
  for (let attempt = 0; attempt < 100 && proc.exitCode === null; attempt++) {
    const response = await fetch(base + "/api/live").catch(() => null);
    if (response?.ok) return response;
    await delay(100);
  }
  throw new Error("Isolated API failed to start");
}

test("isolated API restart, Arabic routes, owner portal, recovery and print", async () => {
  const base = "http://127.0.0.1:3100";
  for (let i = 0; i < 2; i++) {
    const env = { ...process.env };
    for (const name of Object.keys(env)) {
      if (name.toUpperCase().startsWith("UR_")) delete env[name];
    }
    const proc = spawn(process.execPath, ["api.mjs"], {
      env,
      stdio: "inherit",
    });
    try {
      assert.equal((await waitForApi(proc, base)).status, 200);
      assert.equal((await fetch(base + "/api/ready")).status, 503);
      assert.equal(
        (await fetch(base + "/api/issue", { method: "POST" })).status,
        503,
      );
      if (i === 0) {
        for (const origin of [
          "https://unifiedcard.pages.dev",
          "https://unifiedcard.zarymofeed.workers.dev",
        ]) {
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
        }
        for (const foreign of [
          "https://unifiedcard.pages.dev.example.org",
          "https://unifiedcard.zarymofeed.workers.dev.example.org",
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
          await p.goto(base);
          await p.getByRole("heading", { name: "الكرت الموحد للشبكات" }).waitFor();
          assert.equal(await p.getByRole("link", { name: "سجّل شبكتك" }).getAttribute("href"), "/register");
          for (const route of [
            "admin",
            "owner",
            "pos",
            "customer",
            "register",
            "login",
          ]) {
            await p.goto(base + "/" + route);
            await p
              .getByText("لم يُربط", { exact: false })
              .waitFor({ timeout: 4000 });
            assert.equal(await p.locator('form button[type="submit"]').isDisabled(), true);
            assert.equal(
              await p.evaluate(
                () => document.documentElement.scrollWidth <= innerWidth,
              ),
              true,
              `Horizontal overflow on /${route}`,
            );
          }
          await p.goto(base + "/register");
          await p.selectOption("[name=province]", "عدن");
          assert.equal(await p.locator("[name=district] option").count(), 8);
          assert.ok(await p.locator("[name=area]").isVisible());
          assert.ok(await p.locator("[name=password_confirmation]").isVisible());
          await p.route("**/api/config", (route) => route.fulfill({
            json: {
              url: base,
              key: "mock-publishable-key",
            },
          }));
          await p.route(/\/auth\/v1\/recover\?/, async (route) => {
            assert.equal(route.request().postDataJSON().email, "owner@example.test");
            assert.equal(new URL(route.request().url()).searchParams.get("redirect_to"), base + "/recover");
            await route.fulfill({ json: {} });
          });
          await p.route("**/auth/v1/verify", async (route) => {
            const payload = route.request().postDataJSON();
            assert.equal(payload.type, "recovery");
            if (payload.token_hash === "invalid-test-token") {
              return route.fulfill({ status: 403, json: { code: "otp_expired", msg: "Expired test token" } });
            }
            assert.equal(payload.token_hash, "valid-test-token");
            await route.fulfill({ json: {
              access_token: "mock-access-token",
              refresh_token: "mock-refresh-token",
              expires_in: 3600,
              user: { id: "test-owner" },
            } });
          });
          await p.route("**/auth/v1/user", async (route) => {
            assert.equal(route.request().method(), "PUT");
            assert.equal(route.request().postDataJSON().password, "Example-test-only-password");
            await route.fulfill({ json: { id: "test-owner" } });
          });
          await p.route(/\/auth\/v1\/logout(?:\?|$)/, (route) => route.fulfill({ status: 204 }));
          p.setDefaultTimeout(6000);
          await p.goto(base + "/owner");
          await p.getByRole("button", { name: "نسيت كلمة المرور" }).click();
          await p.locator("[name=email]").fill("owner@example.test");
          await p.locator('form button[type="submit"]').click();
          await p.getByText("إذا كان البريد مسجلاً").waitFor();
          await p.goto(base + "/recover?token_hash=invalid-test-token");
          await p.getByText("رابط الاستعادة غير صالح").waitFor();
          assert.equal(p.url(), base + "/recover");
          assert.equal(await p.locator("form").count(), 0);
          await p.goto(base + "/recover?token_hash=valid-test-token");
          await p.locator("[name=password]").fill("Example-test-only-password");
          await p.locator("[name=password_confirmation]").fill("different-password");
          await p.locator('form button[type="submit"]').click();
          await p.getByText("كلمة المرور وتأكيدها غير متطابقين").waitFor();
          await p.locator("[name=password_confirmation]").fill("Example-test-only-password");
          await p.locator('form button[type="submit"]').click();
          await p.getByText("تم تحديث كلمة المرور").waitFor();
          await p.unrouteAll();
          const owner = await browser.newPage({ viewport: { width: 390, height: 844 } });
          try {
            const authBase = base + "/owner-test";
            await owner.route("**/api/config", (route) => route.fulfill({
              json: { url: authBase, key: "mock-publishable-key" },
            }));
            await owner.route(authBase + "/**", (route) => {
              const endpoint = new URL(route.request().url()).pathname;
              if (endpoint.endsWith("/token")) return route.fulfill({ json: {
                user: { id: "test-owner" }, access_token: "test-access",
                refresh_token: "test-refresh", expires_in: 3600,
              } });
              if (endpoint.endsWith("/profiles")) return route.fulfill({ json: { enabled: true } });
              if (endpoint.endsWith("/user_roles")) return route.fulfill({ json: [{ role_name: "owner" }] });
              if (endpoint.endsWith("/owner_portal")) return route.fulfill({ json: {
                owner: "مالك تجريبي",
                networks: [{ id: "test-network", name: "شبكة الاختبار", location: null }],
                routers: [{
                  id: "test-router", name: "راوتر الاختبار", version: 7,
                  network: "شبكة الاختبار", suspended: false, verified_at: null,
                  last_accounting: null, bytes: "0", accounting_recent: false,
                }],
                day: { mb: "10", online: 1 },
                month: { mb: "200", gross: "40", fee: "8", net: "32" }, wallet: "32",
              } });
              return route.fulfill({ status: 404, json: {} });
            });
            owner.setDefaultTimeout(8000);
            await owner.goto(base + "/login");
            await owner.locator("[name=email]").fill("owner@example.test");
            await owner.locator("[name=password]").fill("Example-test-only-password");
            await owner.getByRole("button", { name: "إظهار كلمة المرور" }).click();
            assert.equal(await owner.locator("[name=password]").getAttribute("type"), "text");
            await owner.locator('form button[type="submit"]').click();
            await owner.getByRole("heading", { name: /مالك تجريبي/ }).waitFor();
            assert.equal(owner.url(), base + "/owner");
            await owner.reload();
            await owner.getByRole("heading", { name: /مالك تجريبي/ }).waitFor();
            await owner.getByRole("navigation", { name: "أقسام لوحة المالك" })
              .getByRole("button", { name: "الراوترات" }).click();
            assert.equal(await owner.locator("[name=network_id]").count(), 0);
            await owner.getByRole("button", { name: "إضافة راوتر" }).click();
            await owner.getByRole("button", { name: "تفاصيل الربط" }).click();
            await owner.getByRole("heading", { name: "تعليمات الربط" }).waitFor();
            assert.equal(await owner.locator("[name=network_id]").inputValue(), "test-network");
            assert.ok(await owner.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
            assert.equal(new URL(owner.url()).searchParams.get("view"), "network_routers");
            await owner.reload();
            await owner.getByRole("button", { name: "تفاصيل الربط" }).waitFor();
          } finally {
            await owner.close();
          }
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

import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const base = new URL(process.argv[2] || "http://127.0.0.1:3212");
if (base.protocol !== "https:" && base.hostname !== "127.0.0.1") {
  throw new Error("Pages smoke test requires HTTPS");
}

const routes = {
  "/": "الكرت الموحد للشبكات",
  "/admin": "الإدارة",
  "/register": "تسجيل شبكة",
  "/owner": "صاحب الشبكة",
  "/pos": "نقطة البيع",
  "/customer": "بوابة العميل",
};

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
});
try {
  for (const width of [390, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    try {
      for (const [path, heading] of Object.entries(routes)) {
        const url = new URL(path, base).href;
        for (const response of [await page.goto(url), await page.reload()]) {
          assert.equal(response.status(), 200);
          assert.equal(response.url(), url, "deep link must preserve the path");
          assert.match(
            response.headers()["content-security-policy"],
            /frame-ancestors 'none'/,
          );
        }
        await page
          .getByRole("heading", { name: heading, exact: true })
          .waitFor({ timeout: 5000 });
        assert.equal(await page.locator("html").getAttribute("dir"), "rtl");
        assert.ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        );
      }
    } finally {
      await page.close();
    }
  }
  console.log("Pages smoke test: six routes, reloads, mobile, desktop and RTL");
} finally {
  await browser.close();
}

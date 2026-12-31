import assert from "node:assert/strict";
import { issue } from "../domain.mjs";
import { randomUUID, randomBytes } from "node:crypto";
export async function checkPrint(browser, base) {
  const p = await browser.newPage();
  const ref = "ozrwtsnlgfuhabmtvrbj";
  const url = base + "/test-only";
  const user = { id: randomUUID(), email: "print@example.invalid" };
  const codes = issue(3, 18);
  await p.route("**/api/config", (r) =>
    r.fulfill({ json: { url, key: "sb_publishable_" + randomUUID() } }),
  );
  await p.route(url + "/**", (r) => {
    const path = new URL(r.request().url()).pathname;
    const headers = {
      "access-control-allow-origin": base,
      "access-control-allow-methods": "GET,POST,OPTIONS",
      "access-control-allow-headers": "*",
    };
    if (r.request().method() === "OPTIONS")
      return r.fulfill({
        headers: {
          ...headers,
          "access-control-allow-headers":
            r.request().headers()["access-control-request-headers"] || "*",
        },
      });
    const json = path.endsWith("/token")
      ? {
          user,
          access_token: randomUUID(),
          refresh_token: randomUUID(),
          expires_in: 3600,
          token_type: "bearer",
        }
      : path.endsWith("/user")
        ? user
        : path.endsWith("/user_roles")
          ? [{ role_name: "admin" }]
          : path.endsWith("/profiles") ? { enabled: true } : [];
    return r.fulfill({ headers, json });
  });
  await p.route("**/api/issue", (r) =>
    r.fulfill({ json: { codes, data: randomUUID() } }),
  );
  p.setDefaultTimeout(4500);
  await p.goto(base + "/admin");
  await p.fill("[name=email]", user.email);
  await p.fill("[name=password]", randomBytes(20).toString("hex"));
  await p.click('form button[type="submit"]');
  await p.getByText("دفعات الكروت", { exact: true }).click();
  await p.fill("[name=version]", randomUUID());
  await p.fill("[name=count]", "3");
  await p.click("form button");
  await p.locator("article img[src]").last().waitFor();
  assert.equal(await p.locator("article").count(), 3);
  await p.emulateMedia({ media: "print" });
  const pdf = await p.pdf({ format: "A4" });
  assert.equal(pdf.subarray(0, 4).toString(), "%PDF");
  assert.ok(pdf.length > 3000);
  await p.emulateMedia({ media: "screen" });
  for (const label of ["TXT", "Excel"]) {
    const [file] = await Promise.all([
      p.waitForEvent("download"),
      p.getByText(label, { exact: true }).click(),
    ]);
    assert.equal(await file.failure(), null);
  }
  await p.close();
}

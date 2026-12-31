import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { total, limits, handle } from "../radius/bridge.mjs";
import { issue } from "../domain.mjs";
test("Gigawords counters and invalid input", () => {
  assert.equal(total(3, 2), "8589934595");
  for (const v of [null, -1, 4294967296, "", 1.2])
    assert.throws(() => total(v));
  assert.throws(() => total(0, 2147483648));
});
test("MikroTik quota and timeout", () => {
  const r = limits({
    bytes: "4294967303",
    timeout: 90,
    direction: "both",
    upload: 100,
    download: 500,
  });
  assert.equal(r["Mikrotik-Total-Limit"], 7);
  assert.equal(r["Mikrotik-Total-Limit-Gigawords"], 1);
  assert.equal(r["Mikrotik-Rate-Limit"], "100/500");
  assert.throws(() => limits({ timeout: 0 }));
});
test("access and accounting bind opaque Class to tunnel source", async () => {
  const calls = [],
    db = {
      rpc: async (name, args) => {
        calls.push(args);
        return { data: { timeout: 5 } };
      },
    };
  const key = randomBytes(32),
    nas = "10.89.0.2",
    code = issue(1, 18)[0];
  const reply = await handle(
    { kind: "Access", nas, device: "a", code },
    db,
    key,
  );
  const packet = {
    kind: "Stop",
    nas,
    tag: reply.Class,
    input: 3,
    inputHigh: 1,
    output: 4,
    seconds: 5,
  };
  await handle(packet, db, key);
  assert.equal(calls[0].session_key, calls[1].sid);
  assert.equal(calls[1].u, "4294967299");
  assert.equal(calls[1].finished, true);
  assert.ok(!JSON.stringify(calls).includes(code));
  await handle({ ...packet, nas: "10.89.0.3" }, db, key);
  assert.notEqual(calls[1].sid, calls[2].sid);
  await assert.rejects(handle({ ...packet, nas: "192.0.2.1" }, db, key));
});
import { provision } from "../radius/provision.mjs";
import { randomUUID } from "node:crypto";
test("unique router identities and no default routes", () => {
  const make = (version, address) =>
    provision({ id: randomUUID(), address, version });
  const a = make(6, "10.89.0.3"),
    b = make(7, "10.89.0.4");
  assert.equal(a.requireIPsec, true);
  assert.notEqual(a.radiusSecret, b.radiusSecret);
  assert.equal(b.allowedIPs, "10.89.0.4/32");
  assert.equal(Buffer.from(b.publicKey, "base64").length, 32);
  for (const x of [a, b]) {
    assert.equal(x.defaultRoute, false);
    assert.equal(x.destination, "10.89.0.1/32");
    assert.equal(x.state, "pending");
  }
  for (const ip of ["0.0.0.0", "10.89.0.1", "10.89.0.299", "10.89.1.1/24"])
    assert.throws(() => make(7, ip));
  assert.throws(() => make(5, "10.89.0.5"));
});

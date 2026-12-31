import { randomInt, createHmac } from "node:crypto";
export function issue(count, length) {
  if (
    !Number.isInteger(count) ||
    count < 1 ||
    count > 500 ||
    !Number.isInteger(length) ||
    length < 16 ||
    length > 24
  )
    throw Error("invalid size");
  const codes = new Set();
  while (codes.size < count)
    codes.add(Array.from({ length }, () => randomInt(10)).join(""));
  return [...codes];
}
export function digest(code, key) {
  if (
    typeof code !== "string" ||
    !/^\d{16,24}$/.test(code) ||
    !key ||
    key.length < 32
  )
    throw Error("invalid input");
  return createHmac("sha256", key).update(code).digest("hex");
}
// Independent reconciliation in 10^-16 YER units
export function reconcile(events, rateMicros, bps, direction = "both") {
  let up = 0n,
    down = 0n,
    bytes = 0n;
  for (const e of events) {
    const u = BigInt(e.up),
      d = BigInt(e.down);
    if (u < up || d < down) continue;
    bytes +=
      (direction === "down" ? 0n : u - up) +
      (direction === "up" ? 0n : d - down);
    up = u;
    down = d;
    if (e.stop) break;
  }
  const gross = bytes * BigInt(rateMicros) * 10000n,
    fee = bytes * BigInt(rateMicros) * BigInt(bps);
  return { bytes, gross, fee, net: gross - fee };
}

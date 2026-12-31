import { createHmac, randomUUID } from "node:crypto";
import { digest } from "../domain.mjs";
const word = 1n << 32n;
function unsigned(value) {
  const s = String(value);
  if (!/^\d{1,10}$/.test(s) || BigInt(s) >= word) throw Error("counter");
  return BigInt(s);
}
export function total(low, high = 0) {
  const value = unsigned(high) * word + unsigned(low);
  if (value >= 1n << 63n) throw Error("bigint overflow");
  return value.toString();
}
export function limits(grant) {
  const out = {
    "Session-Timeout": Number(grant.timeout),
    "Acct-Interim-Interval": 60,
  };
  if (
    !Number.isSafeInteger(out["Session-Timeout"]) ||
    out["Session-Timeout"] <= 0
  )
    throw Error("timeout");
  if (grant.bytes != null) {
    const b = BigInt(grant.bytes);
    if (b <= 0n || b >= 1n << 63n) throw Error("quota");
    const name =
      "Mikrotik-" +
      { both: "Total", up: "Recv", down: "Xmit" }[grant.direction] +
      "-Limit";
    if (name.includes("undefined")) throw Error("direction");
    out[name] = Number(b % word);
    out[name + "-Gigawords"] = Number(b / word);
  }
  if (grant.upload || grant.download)
    out["Mikrotik-Rate-Limit"] = [grant.upload || 0, grant.download || 0].join(
      "/",
    );
  return out;
}
export async function handle(request, db, key) {
  const { nas, kind, device, code, tag } = request;
  if (!/^10\.89\.\d{1,3}\.\d{1,3}$/.test(nas)) throw Error("source");
  const mac = (x) => createHmac("sha256", key).update(x).digest("hex");
  if (kind === "Access") {
    if (!device || typeof device !== "string") throw Error("device");
    const id = randomUUID();
    const { data, error } = await db.rpc("open_session", {
      nas_ip: nas,
      code_digest: digest(code, key),
      device_digest: mac("device:" + device.toUpperCase()),
      session_key: mac(nas + ":" + id),
      account_key: id,
    });
    if (error || !data) throw Error("denied");
    return { ...limits(data), Class: id };
  }
  if (
    !["Start", "Interim-Update", "Stop"].includes(kind) ||
    !/^[a-f0-9-]{36}$/.test(tag)
  )
    throw Error("event");
  const start = kind === "Start";
  const { error } = await db.rpc("account_usage", {
    sid: mac(nas + ":" + tag),
    u: start ? "0" : total(request.input, request.inputHigh),
    d: start ? "0" : total(request.output, request.outputHigh),
    elapsed: start ? 0 : Number(unsigned(request.seconds)),
    finished: kind === "Stop",
  });
  if (error) throw Error("accounting");
  return {};
}

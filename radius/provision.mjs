import { randomBytes, generateKeyPairSync } from "node:crypto";
import { isIPv4 } from "node:net";
function secret() {
  return randomBytes(32).toString("hex");
}
export function provision({ id, address, version }) {
  if (
    !isIPv4(address) ||
    !address.startsWith("10.89.") ||
    ["10.89.0.0", "10.89.0.1", "10.89.255.255"].includes(address)
  )
    throw Error("tunnel address");
  if (!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id))
    throw Error("identity");
  const name = "uc-" + id;
  const shared = {
    name,
    address,
    radiusSecret: secret(),
    destination: "10.89.0.1/32",
    defaultRoute: false,
    state: "pending",
  };
  if (version === 6)
    return {
      ...shared,
      protocol: "L2TP/IPsec",
      user: name,
      password: secret(),
      ipsecSecret: secret(),
      requireIPsec: true,
    };
  if (version !== 7) throw Error("version");
  const { privateKey, publicKey } = generateKeyPairSync("x25519");
  const encode = (x) => Buffer.from(x, "base64url").toString("base64");
  return {
    ...shared,
    protocol: "WireGuard",
    privateKey: encode(privateKey.export({ format: "jwk" }).d),
    publicKey: encode(publicKey.export({ format: "jwk" }).x),
    allowedIPs: address + "/32",
  };
}

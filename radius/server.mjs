import http from "node:http";
import { chmodSync } from "node:fs";
import { handle } from "./bridge.mjs";
export function startRadiusBridge(db, key) {
  const path = "/run/unifiedcard/radius.sock";
  const server = http.createServer(async (req, res) => {
    try {
      if (req.method !== "POST" || req.url !== "/radius") throw Error();
      let body = "";
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 4096) throw Error();
      }
      const result = await handle(JSON.parse(body), db, key);
      res
        .writeHead(200, { "Content-Type": "application/json" })
        .end(JSON.stringify(result));
    } catch {
      res.writeHead(403).end();
    }
  });
  server.listen(path, () => chmodSync(path, 0o660));
  return server;
}

const approved = new Set([
  "https://unifiedcard.pages.dev",
  "https://unifiedcard.zarymofeed.workers.dev",
]);

export function apiCors(req, res, next) {
  res.vary("Origin");
  const origin = req.get("Origin");
  const sameOrigin = origin === "https://srv2068402.hstgr.cloud";
  if (origin && !sameOrigin && !approved.has(origin))
    return res.sendStatus(403);
  if (approved.has(origin)) {
    res.set("Access-Control-Allow-Origin", origin);
  }
  if (req.method !== "OPTIONS") return next();
  if (!approved.has(origin)) return res.sendStatus(403);
  const method = req.get("Access-Control-Request-Method");
  if (method !== "GET" && method !== "POST") return res.sendStatus(405);
  res.set("Access-Control-Allow-Methods", "GET, POST");
  res.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
  return res.sendStatus(204);
}

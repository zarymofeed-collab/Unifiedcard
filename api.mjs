import { apiCors } from "./ops/cors.mjs";
import express from "express";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { createClient } from "@supabase/supabase-js";
import { createClient as cache } from "redis";
import { issue, digest } from "./domain.mjs";
import { freemem, totalmem, loadavg } from "node:os";
import { statfs } from "node:fs/promises";
const {
  UR_PUBLIC_KEY: key,
  UR_SERVICE_KEY: secret,
  UR_CARD_KEY: pepper,
} = process.env;
const ref = "ozrwtsnlgfuhabmtvrbj";
const configured =
  key?.startsWith("sb_publishable_") && secret && pepper?.length >= 32;
const url = "https://" + ref + ".supabase.co";
const db =
  configured &&
  createClient(url, secret, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
const redis = cache({
  url: "redis://127.0.0.1:6379",
  disableOfflineQueue: true,
});
redis.on("error", () => {});
if (configured) redis.connect().catch(() => {});
const app = express();
app.set("trust proxy", "loopback");
app.use("/api", apiCors);
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        connectSrc: ["'self'", ...(configured ? [url] : [])],
        upgradeInsecureRequests: null,
      },
    },
  }),
  express.json({ limit: "12kb" }),
);
app.use("/api", (_, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
app.get("/api/live", (_, res) => res.json({ live: true }));
app.get("/api/ready", async (_, res) => {
  const ready =
    !!db &&
    redis.isReady &&
    (await redis.ping()) === "PONG" &&
    !(await db.from("roles").select("name").limit(1)).error;
  res.status(ready ? 200 : 503).json({ ready });
});
app.get("/api/config", (_, res) =>
  configured
    ? res.json({ url, key })
    : res.status(503).json({ error: "لم يُربط مشروع Unifiedcard بعد" }),
);
app.use("/api", rateLimit({ windowMs: 60000, limit: 30 }));
app.post("/api/:op", async (req, res) => {
  if (!db || !redis.isReady) return res.sendStatus(503);
  const op = req.params.op;
  let actor_id = null;
  if (op !== "lookup") {
    const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
    if (!token) return res.sendStatus(401);
    const {
      data: { user },
    } = await db.auth.getUser(token);
    if (!user) return res.sendStatus(401);
    actor_id = user.id;
  }
  if (op === "health") {
    const { data } = await db
      .from("user_roles")
      .select("role_name,profiles!inner(enabled)")
      .eq("user_id", actor_id)
      .eq("profiles.enabled", true)
      .in("role_name", ["admin", "super_admin"]);
    if (!data?.length) return res.sendStatus(403);
    const disk = await statfs("/");
    return res.json({
      load: loadavg(),
      memoryFree: freemem(),
      memoryTotal: totalmem(),
      diskFree: disk.bavail * disk.bsize,
      redis: await redis.ping(),
    });
  }
  if (!["issue", "sell", "lookup"].includes(op)) return res.sendStatus(404);
  const { count, length, code, version, point } = req.body;
  let codes, items;
  try {
    if (op === "issue") {
      codes = issue(count, length);
      items = codes.map((x) => ({
        hash: digest(x, pepper),
        tail: x.slice(-4),
      }));
    } else items = { hash: digest(code, pepper) };
  } catch {
    return res.sendStatus(400);
  }
  const { data, error } = await db.rpc("card_operation", {
    actor_id,
    op,
    vid: version || null,
    point: point || null,
    items,
  });
  if (error) return res.sendStatus(400);
  res.json({ data, codes });
});
app.use(express.static("dist"));
app.get(["/", "/admin", "/owner", "/register", "/pos", "/customer", "/recover", "/login"], (_, res) =>
  res.sendFile("index.html", { root: "dist" }),
);
app.use((err, req, res, next) => res.sendStatus(500));
app.listen(3100, "127.0.0.1");
if (configured && process.env.UR_RADIUS_BRIDGE === "enabled") {
  const { startRadiusBridge } = await import("./radius/server.mjs");
  startRadiusBridge(db, pepper);
}

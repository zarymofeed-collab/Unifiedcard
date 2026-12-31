import { apiOrigin } from "./api-origin";
import { createRoot } from "react-dom/client";
import { useState, useEffect } from "react";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import QR from "qrcode";
import regions from "./regions.json";
import "./style.css";
const path = location.pathname.replace(/^\/+|\/+$/g, "") || "customer";
const areas: Record<string, string[]> = regions;
const routes: Record<string, string> = {
  customer: "بوابة العميل",
  register: "تسجيل شبكة",
  owner: "صاحب الشبكة",
  pos: "نقطة البيع",
  admin: "الإدارة",
};
const tables: Record<string, string> = {
  summary: "نظرة عامة",
  inventory: "مخزون الكروت",
  profiles: "الحسابات",
  networks: "الشبكات",
  branches: "الفروع",
  network_routers: "الراوترات",
  plans: "الباقات",
  plan_versions: "أسعار وإصدارات",
  card_batches: "دفعات الكروت",
  radacct: "الجلسات",
  radpostauth: "المصادقة",
  usage_ledger: "المستحقات",
  wallets: "المحافظ",
  wallet_transactions: "كشف الحساب",
  withdrawal_requests: "طلبات الصرف",
  invoices: "الفواتير",
  settlements: "التسويات",
  sales_points: "نقاط البيع",
  sales_transactions: "المبيعات",
  support_tickets: "الدعم",
  notifications: "الإشعارات",
  user_roles: "الأدوار",
  audit_logs: "سجل العمليات",
  health: "حالة الخادم",
};
const fields: Record<string, string> = {
  mb: "الاستهلاك بالميجا",
  online: "جلسات نشطة حديثًا",
  sales: "قيمة المبيعات",
  tail: "آخر أربع خانات",
  sold: "مباع",
  used_bytes: "المستهلك بالبايت",
  expires_at: "انتهاء الصلاحية",
  first_at: "أول دخول",
  last_at: "آخر دخول",
  name: "الاسم",
  full_name: "الاسم الكامل",
  phone: "الهاتف",
  email: "البريد الإلكتروني",
  password: "كلمة المرور",
  password_confirmation: "تأكيد كلمة المرور",
  network: "اسم الشبكة",
  network_id: "معرّف الشبكة",
  version: "الإصدار",
  amount: "المبلغ بالريال",
  price: "السعر",
  rate: "سعر الميجا",
  quota: "الحجم بالبايت",
  seconds: "مدة الاستخدام بالثواني",
  validity: "الصلاحية بالثواني",
  bps: "العمولة من ١٠٠٠٠",
  upload: "الرفع",
  download: "التنزيل",
  devices: "الأجهزة",
  concurrent: "الجلسات المتزامنة",
  body: "الرسالة",
  user_id: "معرّف المستخدم",
  count: "العدد",
  length: "طول الرقم",
  point: "معرّف نقطة البيع",
  code: "رقم الكرت",
  id: "المعرّف",
  owner_id: "المالك",
  available: "المتاح",
  held: "قيد المراجعة",
  paid: "المصروف",
  created_at: "التاريخ",
  gross: "الإجمالي",
  net: "الصافي",
  fee: "العمولة",
  enabled: "مفعّل",
  state: "الحالة",
  address: "العنوان",
  province: "المحافظة",
  district: "المديرية",
  area: "المنطقة",
  plan_id: "معرّف الباقة",
};
const forms: Record<string, string[]> = {
  networks: ["network", "name"],
  branches: ["branch", "network_id", "name"],
  network_routers: ["router", "network_id", "name"],
  plans: [
    "plan",
    "id",
    "name",
    "price",
    "rate",
    "quota",
    "upload",
    "download",
    "seconds",
    "validity",
    "bps",
    "devices",
    "concurrent",
  ],
  withdrawal_requests: ["withdraw", "amount"],
  support_tickets: ["ticket", "body"],
  sales_points: ["point", "user_id", "name", "bps"],
  card_batches: ["issue", "version", "point", "count", "length"],
  sales_transactions: ["sell", "code"],
};
let db: SupabaseClient;
async function api(op: string, d: object) {
  const token = (await db.auth.getSession()).data.session?.access_token;
  const r = await fetch(apiOrigin + "/api/" + op, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: JSON.stringify(d),
  });
  if (!r.ok) throw Error();
  return r.json();
}
function input(name: string) {
  return (
    <label key={name}>
      {name === "id" ? "معرّف الباقة عند إضافة إصدار (اختياري)" : fields[name]}
      <input
        name={name}
        required={
          ![
            "id",
            "point",
            "quota",
            "upload",
            "download",
            "seconds",
            "bps",
          ].includes(name)
        }
        type={name === "password_confirmation" ? "password" : ["password", "email"].includes(name) ? name : "text"}
        defaultValue={
          (
            { devices: 1, concurrent: 1, count: 10, length: 18 } as Record<
              string,
              number
            >
          )[name]
        }
      />
    </label>
  );
}
function Print({ codes }: { codes: string[] }) {
  const [images, set] = useState<string[]>([]),
    [cols, columns] = useState(3);
  useEffect(() => {
    Promise.all(codes.map((x) => QR.toDataURL(x))).then(set);
  }, [codes]);
  function save(blob: Blob, name: string) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  return (
    <section>
      <div className="controls">
        <p>احفظ الأرقام قبل مغادرة الصفحة. لن تظهر مجددًا.</p>
        <select onChange={(e) => columns(+e.target.value)} defaultValue="3">
          {[1, 2, 3, 4].map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
        <button
          disabled={images.length !== codes.length}
          onClick={() => window.print()}
        >
          طباعة / PDF
        </button>
        <button onClick={() => save(new Blob([codes.join("\n")]), "cards.txt")}>
          TXT
        </button>
        <button onClick={() => navigator.clipboard.writeText(codes.join("\n"))}>
          نسخ
        </button>
        <button
          onClick={async () => {
            const { default: write } = await import("write-excel-file/browser");
            await write(codes.map((x) => [x])).toFile("cards.xlsx");
          }}
        >
          Excel
        </button>
      </div>
      <div
        className="grid"
        style={{ gridTemplateColumns: "repeat(" + cols + ",1fr)" }}
      >
        {codes.map((x, i) => (
          <article key={x}>
            ◈ Unifiedcard
            <img src={images[i]} />
            <b>{x}</b>
          </article>
        ))}
      </div>
    </section>
  );
}
function App() {
  const [ready, setReady] = useState(false),
    [msg, message] = useState("جارٍ الاتصال…"),
    [busy, wait] = useState(false),
    [roles, setRoles] = useState<string[]>([]),
    [province, choose] = useState(Object.keys(areas)[0]),
    [tab, open] = useState(path === "pos" ? "sales_transactions" : "summary"),
    [rows, list] = useState<any[]>([]),
    [codes, print] = useState<string[]>([]),
    [q, search] = useState(""),
    [page, go] = useState(0),
    [sort, order] = useState(""),
    [rev, refresh] = useState(0);
  const [span, period] = useState("day");
  const [resetRequested, setResetRequested] = useState(false);
  const [recoveryVerified, setRecoveryVerified] = useState(false);
  const admin = roles.some((x) => ["admin", "super_admin"].includes(x)),
    pay = roles.some((x) => ["accountant", "super_admin"].includes(x));
  const dashboard =
    ready && roles.length > 0 && ["owner", "admin", "pos"].includes(path);
  useEffect(() => {
    (async () => {
      const r = await fetch(apiOrigin + "/api/config");
      const cfg = await r.json();
      if (!r.ok) return message(cfg.error);
      db = createClient(cfg.url, cfg.key, {
        auth: { persistSession: false, detectSessionInUrl: path !== "recover" },
      });
      if (path === "recover") {
        const tokenHash = new URLSearchParams(location.search).get("token_hash");
        history.replaceState(null, "", "/recover");
        if (!tokenHash) return message("افتح رابط الاستعادة من بريدك الإلكتروني");
        const { error } = await db.auth.verifyOtp({ token_hash: tokenHash, type: "recovery" });
        if (error) return message("رابط الاستعادة غير صالح أو منتهي الصلاحية");
        setRecoveryVerified(true);
      }
      setReady(true);
      message("");
    })().catch(() => message("تعذر الاتصال بالخدمة"));
  }, []);
  useEffect(() => {
    if (!dashboard) return;
    let active = true;
    list([]);
    wait(true);
    (async () => {
      if (tab === "health") return [await api("health", {})];
      if (tab === "summary") {
        const { data, error } = await db.rpc("summary_report", { span });
        if (error) throw error;
        return [data];
      }
      let request =
        tab === "inventory"
          ? db.rpc("card_inventory")
          : db.from(tab).select("*");
      if (sort) request = request.order(sort, { ascending: false });
      const { data, error } = await request.range(page * 20, page * 20 + 19);
      if (error) throw error;
      return data;
    })()
      .then((d) => {
        if (active) list(d);
      })
      .catch(() => {
        if (active) message("تعذّر تحميل البيانات");
      })
      .finally(() => {
        if (active) wait(false);
      });
    return () => {
      active = false;
    };
  }, [tab, dashboard, page, sort, rev, span]);
  async function run(op: string, d: Record<string, any>) {
    wait(true);
    message("");
    try {
      if (op === "reset_request") {
        const { error } = await db.auth.resetPasswordForEmail(d.email, {
          redirectTo: location.origin + "/recover",
        });
        if (error) throw error;
        return message("إذا كان البريد مسجلاً فستصلك رسالة لاستعادة كلمة المرور");
      }
      if (op === "reset_password") {
        if (!recoveryVerified) return;
        if (d.password !== d.password_confirmation) {
          return message("كلمة المرور وتأكيدها غير متطابقين");
        }
        const { error } = await db.auth.updateUser({ password: d.password });
        if (error) throw error;
        setRecoveryVerified(false);
        await db.auth.signOut();
        return message("تم تحديث كلمة المرور. سجّل الدخول بكلمة المرور الجديدة");
      }
      if (op === "login") {
        const { error } = await db.auth.signInWithPassword({
          email: d.email,
          password: d.password,
        });
        if (error) throw error;
        const { data } = await db
          .from("user_roles")
          .select("role_name")
          .eq("user_id", (await db.auth.getUser()).data.user!.id);
        const rs = data?.map((x) => x.role_name) || [];
        if (
          !rs.some((x) =>
            (path === "admin"
              ? ["admin", "super_admin", "accountant", "support"]
              : path === "pos"
                ? ["pos", "distributor"]
                : ["owner"]
            ).includes(x),
          )
        ) {
          await db.auth.signOut();
          throw Error();
        }
        if (
          path === "admin" &&
          !rs.some((x) => ["admin", "super_admin"].includes(x))
        )
          open(
            rs.includes("accountant")
              ? "withdrawal_requests"
              : "support_tickets",
          );
        setRoles(rs);
        return;
      }
      if (op === "register") {
        const { email, password, password_confirmation, ...meta } = d;
        if (password !== password_confirmation) {
          return message("كلمة المرور وتأكيدها غير متطابقين");
        }
        const { error } = await db.auth.signUp({
          email,
          password,
          options: {
            data: { ...meta, terms: true },
            emailRedirectTo: location.origin + "/owner",
          },
        });
        if (error) throw error;
        return message("راجع بريدك لتأكيد الحساب");
      }
      if (op === "lookup") {
        const { data } = await api(op, d);
        return message(
          "المستهلك بالبايت " +
            data.used +
            " • المتبقي " +
            (data.remaining ?? "غير محدود") +
            " • الصلاحية " +
            (data.expiry ?? "تبدأ عند الدخول") +
            " • الشبكات " +
            (data.networks || []).join("، "),
        );
      }
      if (op === "plan" && !d.id) delete d.id;
      if (op === "manage_catalog") {
        const { error } = await db.rpc("manage_catalog", d);
        if (error) throw error;
      } else if (op === "change") {
        const { error } = await db.rpc("change_card", d);
        if (error) throw error;
      } else if (op === "issue") {
        print(
          (await api(op, { ...d, count: +d.count, length: +d.length })).codes,
        );
      } else if (op === "sell") await api(op, d);
      else {
        if (op === "withdraw") d.id = crypto.randomUUID();
        const { error } = await db.rpc("perform_action", { op, d });
        if (error) throw error;
      }
      message("تمت العملية بنجاح");
      refresh((x) => x + 1);
    } catch {
      message("تعذرت العملية. تحقق من البيانات والصلاحيات والاتصال.");
    } finally {
      wait(false);
    }
  }
  const allowed =
    path === "pos"
      ? ["sales_transactions", "sales_points", "inventory"]
      : path === "owner"
        ? [
            "summary",
            "networks",
            "branches",
            "network_routers",
            "radacct",
            "usage_ledger",
            "wallets",
            "wallet_transactions",
            "withdrawal_requests",
            "invoices",
            "settlements",
            "notifications",
            "support_tickets",
            "profiles",
          ]
        : admin
          ? Object.keys(tables)
          : pay
            ? ["withdrawal_requests"]
            : ["support_tickets"];
  const [op, ...names] = dashboard
    ? forms[tab] || []
    : path === "register"
      ? ["register", "full_name", "network", "phone", "email", "password"]
      : path === "customer"
        ? ["lookup", "code"]
        : path === "recover"
          ? ["reset_password", "password", "password_confirmation"]
          : resetRequested
            ? ["reset_request", "email"]
            : ["login", "email", "password"];
  const show =
    (!dashboard && (path !== "recover" || recoveryVerified)) ||
    (op &&
      ((path === "owner" &&
        ["network", "router", "branch", "ticket", "withdraw"].includes(op)) ||
        (admin && ["issue", "plan", "point"].includes(op)) ||
        (path === "pos" && op === "sell")));
  return (
    <>
      <header>
        <b dir="ltr">◈ Unifiedcard</b>
        <button onClick={() => document.body.classList.toggle("dark")}>
          ☾ / ☀
        </button>
        {dashboard && (
          <button
            onClick={async () => {
              await db.auth.signOut();
              location.reload();
            }}
          >
            خروج
          </button>
        )}
      </header>
      <main>
        <aside>
          {dashboard
            ? allowed.map((t) => (
                <button
                  className={t === tab ? "active" : ""}
                  key={t}
                  onClick={() => {
                    open(t);
                    go(0);
                    order("");
                    search("");
                    message("");
                  }}
                >
                  {tables[t]}
                </button>
              ))
            : Object.entries(routes).map(([k, v]) => (
                <a
                  className={path === k ? "active" : ""}
                  href={"/" + k}
                  key={k}
                >
                  {v}
                </a>
              ))}
        </aside>
        <div className="min-w-0 flex-1">
          <h1>{dashboard ? tables[tab] : path === "recover" || resetRequested ? "استعادة كلمة المرور" : routes[path]}</h1>
          {msg && <p role="status">{msg}</p>}
          {busy && <progress />}
          {(op === "login" || op === "reset_request") && (
            <button type="button" disabled={busy} onClick={() => {
              setResetRequested(!resetRequested);
              message("");
            }}>
              {resetRequested ? "العودة إلى تسجيل الدخول" : "نسيت كلمة المرور"}
            </button>
          )}
          {show && (
            <form
              key={op + tab}
              onSubmit={(e) => {
                e.preventDefault();
                if (ready)
                  run(op, Object.fromEntries(new FormData(e.currentTarget)));
              }}
            >
              {names.map(input)}
              {op === "register" && (
                <>
                  <label>
                    تأكيد كلمة المرور
                    <input name="password_confirmation" type="password" autoComplete="new-password" required />
                  </label>
                  <label>
                    المحافظة
                    <select
                      name="province"
                      onChange={(e) => choose(e.target.value)}
                    >
                      {Object.keys(areas).map((g) => (
                        <option key={g}>{g}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    المديرية
                    <select name="district">
                      {areas[province].map((g) => (
                        <option key={g}>{g}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    المنطقة
                    <input name="area" required maxLength={120} />
                  </label>
                  <label>
                    <input type="checkbox" required /> أوافق على تقديم بيانات
                    صحيحة وإدارة الشبكات المصرح لي بها فقط.
                  </label>
                </>
              )}
              {op === "router" && (
                <select name="version">
                  <option value="7">RouterOS 7 · WireGuard</option>
                  <option value="6">RouterOS 6 · L2TP/IPsec</option>
                </select>
              )}
              {op === "plan" && (
                <>
                  <select name="direction">
                    <option value="both">رفع وتنزيل</option>
                    <option value="up">رفع</option>
                    <option value="down">تنزيل</option>
                  </select>
                  <select name="first_login">
                    <option value="true">أول اتصال</option>
                    <option value="false">عند الإصدار</option>
                  </select>
                </>
              )}
              <button disabled={!ready || busy}>
                {(
                  {
                    login: "دخول",
                    reset_request: "إرسال رابط الاستعادة",
                    reset_password: "حفظ كلمة المرور الجديدة",
                    register: "تسجيل",
                    lookup: "استعلام",
                    issue: "إصدار الكروت",
                    sell: "تسجيل البيع",
                    withdraw: "طلب صرف",
                  } as Record<string, string>
                )[op] || "إضافة"}
              </button>
            </form>
          )}
          {tab === "card_batches" && codes.length > 0 && (
            <Print codes={codes} />
          )}
          {dashboard && tab === "summary" && (
            <>
              <select value={span} onChange={(e) => period(e.target.value)}>
                <option value="day">اليوم</option>
                <option value="week">هذا الأسبوع</option>
                <option value="month">هذا الشهر</option>
                <option value="year">هذا العام</option>
              </select>
              <div className="grid gap-3 my-5 grid-cols-2 lg:grid-cols-3">
                {Object.entries(rows[0] || {})
                  .filter(([, v]) => v !== null)
                  .map(([k, v]) => (
                    <section key={k}>
                      {fields[k]}
                      <div dir="ltr" className="text-2xl font-bold break-all">
                        {String(v)}
                      </div>
                    </section>
                  ))}
              </div>
            </>
          )}
          {dashboard && tab !== "summary" && (
            <section className="data">
              <input
                placeholder="بحث في الصفحة"
                value={q}
                onChange={(e) => search(e.target.value)}
              />
              <table>
                <thead>
                  <tr>
                    {Object.keys(rows[0] || {}).map((k) => (
                      <th key={k} onClick={() => order(k)}>
                        {fields[k] || k}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows
                    .filter((r) => JSON.stringify(r).includes(q))
                    .map((r, i) => (
                      <tr key={i}>
                        {Object.entries(r).map(([k, v]) => (
                          <td key={k}>
                            {v === true
                              ? "نعم"
                              : v === false
                                ? "لا"
                                : String(v ?? "—")}
                          </td>
                        ))}
                        <td>
                          {admin &&
                            tab === "inventory" &&
                            Object.entries({
                              toggle: "تغيير التفعيل",
                              reset: "تصفير",
                              archive: "أرشفة",
                              bonus: "إضافة بايت",
                              extend: "تمديد بالثواني",
                            }).map(([operation, title]) => (
                              <button
                                key={operation}
                                disabled={busy}
                                onClick={() => {
                                  const quantity = ["bonus", "extend"].includes(
                                    operation,
                                  )
                                    ? prompt(title)
                                    : "0";
                                  if (quantity && confirm(title + "؟"))
                                    run("change", {
                                      target: r.id,
                                      operation,
                                      quantity,
                                    });
                                }}
                              >
                                {title}
                              </button>
                            ))}
                          {pay &&
                            tab === "withdrawal_requests" &&
                            r.state === "pending" &&
                            ["paid", "rejected"].map((a) => (
                              <button
                                disabled={busy}
                                key={a}
                                onClick={() =>
                                  confirm("تأكيد القرار؟") &&
                                  run(a, { id: r.id })
                                }
                              >
                                {a === "paid" ? "تأكيد الصرف" : "رفض"}
                              </button>
                            ))}
                          {(admin || path === "owner") &&
                            ["plans", "networks", "network_routers"].includes(
                              tab,
                            ) && (
                              <button
                                disabled={busy}
                                onClick={() => {
                                  const name = prompt(
                                    "الاسم الجديد",
                                    r.name,
                                  )?.trim();
                                  const actions: Record<string, string> = {
                                    plans: "plan_name",
                                    networks: "network_name",
                                    network_routers: "router_name",
                                  };
                                  if (name && name !== r.name)
                                    run("manage_catalog", {
                                      action: actions[tab],
                                      target: r.id,
                                      details: { name },
                                    });
                                }}
                              >
                                تعديل الاسم
                              </button>
                            )}
                          {((admin &&
                            ["plans", "sales_points"].includes(tab)) ||
                            (roles.includes("super_admin") &&
                              path === "admin" &&
                              tab === "profiles")) && (
                            <button
                              disabled={busy}
                              onClick={() => {
                                const actions: Record<string, string> = {
                                  plans: "plan_enabled",
                                  sales_points: "point_enabled",
                                  profiles: "user_enabled",
                                };
                                if (
                                  confirm(
                                    r.enabled
                                      ? "إيقاف التفعيل؟"
                                      : "تفعيل السجل؟",
                                  )
                                ) {
                                  run("manage_catalog", {
                                    action: actions[tab],
                                    target: r.id,
                                    details: { enabled: !r.enabled },
                                  });
                                }
                              }}
                            >
                              {r.enabled ? "إيقاف التفعيل" : "تفعيل"}
                            </button>
                          )}
                          {admin && tab === "networks" && (
                            <button
                              disabled={busy}
                              onClick={() => run("activate", { id: r.id })}
                            >
                              تغيير التفعيل
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
              {!busy && !rows.length && <p>لا توجد سجلات</p>}
              <button disabled={!page || busy} onClick={() => go(page - 1)}>
                السابق
              </button>{" "}
              {page + 1}{" "}
              <button
                disabled={rows.length < 20 || busy}
                onClick={() => go(page + 1)}
              >
                التالي
              </button>
            </section>
          )}
        </div>
      </main>
    </>
  );
}
function Home() {
  return (
    <>
      <header><b dir="ltr">◈ Unifiedcard</b></header>
      <main className="landing">
        <section className="landing-hero">
          <h1>الكرت الموحد للشبكات</h1>
          <p>استخدم كرتًا واحدًا عبر الشبكات المشاركة والمفعّلة، مع الاحتفاظ بالرصيد ومدة الصلاحية عند الانتقال بينها.</p>
          <nav aria-label="خدمات الكرت الموحد" className="landing-links">
            <a href="/customer">تحقق من رصيد كرتك</a>
            <a href="/register">سجّل شبكتك</a>
            <a href="/owner">تسجيل الدخول</a>
          </nav>
        </section>
        <div className="landing-details">
          <section>
            <h2>كيف تستخدم الكرت؟</h2>
            <ol>
              <li>اشترِ كرتًا موحدًا من نقطة بيع معتمدة.</li>
              <li>اتصل بشبكة مشاركة وأدخل بيانات الكرت في بوابة الشبكة.</li>
              <li>راجع الرصيد والصلاحية من بوابة العميل.</li>
            </ol>
          </section>
          <section>
            <h2>لأصحاب الشبكات</h2>
            <p>أنشئ حسابًا وأكّد بريدك الإلكتروني. بعد اعتماد الشبكة وتجهيز الربط، تابع الجلسات والاستهلاك ومستحقات شبكتك من لوحة التحكم.</p>
            <a href="/owner">الدخول إلى لوحة الشبكة والدعم</a>
          </section>
        </div>
        <nav aria-label="لوحات العمل" className="landing-links">
          <a href="/pos">نقاط البيع والموزعون</a>
          <a href="/admin">لوحة الإدارة</a>
        </nav>
      </main>
    </>
  );
}

createRoot(document.getElementById("root")!).render(
  window.location.pathname === "/" ? <Home /> : <App />,
);

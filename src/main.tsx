import { apiOrigin } from "./api-origin";
import { createRoot } from "react-dom/client";
import { useState, useEffect } from "react";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import QR from "qrcode";
import regions from "./regions.json";
import { OwnerLocation, OwnerOverview, OwnerRouters, type OwnerSnapshot } from "./owner-portal";
import "./style.css";
const path = location.pathname.replace(/^\/+|\/+$/g, "") || "customer";
const areas: Record<string, string[]> = regions;
const routes: Record<string, string> = {
  customer: "بوابة العميل",
  login: "تسجيل الدخول",
  register: "تسجيل شبكة",
  owner: "صاحب الشبكة",
  pos: "نقطة البيع",
  admin: "الإدارة",
};

const ownerSections = [
  { name: "حسابي", tabs: ["summary", "networks", "branches", "profiles"] },
  { name: "الراوترات", tabs: ["network_routers", "radacct"] },
  { name: "التقارير", tabs: ["usage_report", "usage_ledger"] },
  { name: "المحفظة والمستحقات", tabs: ["wallets", "wallet_transactions", "withdrawal_requests", "invoices", "settlements"] },
  { name: "الدعم والإشعارات", tabs: ["support_tickets", "notifications"] },
];

function ownerTabFromUrl() {
  const tab = new URLSearchParams(location.search).get("view");
  return ownerSections.some((section) => tab && section.tabs.includes(tab)) ? tab! : "summary";
}
const tables: Record<string, string> = {
  summary: "نظرة عامة",
  usage_report: "تقارير الاستهلاك اليومية",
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
  gb: "الاستهلاك بالجيجا",
  day: "اليوم",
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

function PasswordField({ name, visible }: { name: string; visible: boolean }) {
  return (
    <label>
      {fields[name]}
      <input name={name} type={visible ? "text" : "password"} required
        autoComplete={path === "register" || path === "recover" ? "new-password" : "current-password"} />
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
    [tab, open] = useState(() => path === "owner" ? ownerTabFromUrl() : path === "pos" ? "sales_transactions" : "summary"),
    [rows, list] = useState<any[]>([]),
    [codes, print] = useState<string[]>([]),
    [q, search] = useState(""),
    [page, go] = useState(0),
    [sort, order] = useState(""),
    [rev, refresh] = useState(0);
  const [span, period] = useState("day");
  const [ownerSnapshot, setOwnerSnapshot] = useState<OwnerSnapshot>();
  const [routerFormOpen, setRouterFormOpen] = useState(false);
  const [resetRequested, setResetRequested] = useState(false);
  const [recoveryVerified, setRecoveryVerified] = useState(false);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [remember, setRemember] = useState(() => localStorage.getItem("unifiedcard-remember") === "yes");
  const [destination, setDestination] = useState("owner");
  const [authConfig, setAuthConfig] = useState<{ url: string; key: string }>();
  const admin = roles.some((x) => ["admin", "super_admin"].includes(x)),
    pay = roles.some((x) => ["accountant", "super_admin"].includes(x));
  const dashboard =
    ready && roles.length > 0 && ["owner", "admin", "pos"].includes(path);
  useEffect(() => {
    if (path !== "owner") return;
    function restoreOwnerView() {
      open(ownerTabFromUrl());
      setRouterFormOpen(false);
      go(0);
      order("");
      search("");
      message("");
    }
    window.addEventListener("popstate", restoreOwnerView);
    return () => window.removeEventListener("popstate", restoreOwnerView);
  }, []);
  useEffect(() => {
    (async () => {
      const r = await fetch(apiOrigin + "/api/config");
      const cfg = await r.json();
      if (!r.ok) return message(cfg.error);
      setAuthConfig(cfg);
      db = createClient(cfg.url, cfg.key, {
        auth: {
          persistSession: path !== "recover" && (localStorage.getItem("unifiedcard-remember") === "yes" || sessionStorage.getItem("unifiedcard-session") === "yes"),
          storage: localStorage.getItem("unifiedcard-remember") === "yes" ? localStorage : sessionStorage,
          detectSessionInUrl: path !== "recover",
        },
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
      if (["owner", "pos", "admin"].includes(path)) {
        const { data } = await db.auth.getSession();
        if (data.session) await loadRoles(path, data.session.user.id);
      }
    })().catch(() => message("تعذر الاتصال بالخدمة"));
  }, []);
  useEffect(() => {
    if (!dashboard) return;
    let active = true;
    list([]);
    wait(true);
    (async () => {
      if (path === "owner" && ["summary", "network_routers"].includes(tab)) {
        const { data, error } = await db.rpc("owner_portal");
        if (error) throw error;
        if (active) setOwnerSnapshot(data);
        return [];
      }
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
      else if (tab === "usage_report") request = request.order("day", { ascending: false });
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
  async function loadRoles(portal: string, userId: string) {
    const [{ data, error }, profile] = await Promise.all([
      db.from("user_roles").select("role_name").eq("user_id", userId),
      db.from("profiles").select("enabled").eq("id", userId).single(),
    ]);
    if (error || profile.error || !profile.data.enabled) throw Error("Account unavailable");
    const rs = data?.map((row) => row.role_name) || [];
    const eligible = portal === "admin" ? ["admin", "super_admin", "accountant", "support"]
      : portal === "pos" ? ["pos", "distributor"] : ["owner"];
    if (!rs.some((role) => eligible.includes(role))) throw Error("Insufficient role");
    if (portal === "admin" && !rs.some((role) => role === "admin" || role === "super_admin")) {
      open(rs.includes("accountant") ? "withdrawal_requests" : "support_tickets");
    }
    setRoles(rs);
  }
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
        if (!authConfig) return;
        const portal = path === "login" ? destination : path;
        await db.auth.signOut({ scope: "local" });
        await db.auth.stopAutoRefresh();
        localStorage.setItem("unifiedcard-remember", remember ? "yes" : "no");
        sessionStorage.setItem("unifiedcard-session", "yes");
        db = createClient(authConfig.url, authConfig.key, {
          auth: { persistSession: true, storage: remember ? localStorage : sessionStorage, detectSessionInUrl: false },
        });
        const { data, error } = await db.auth.signInWithPassword({
          email: d.email,
          password: d.password,
        });
        if (error) throw error;
        try {
          await loadRoles(portal, data.user.id);
        } catch (error) {
          await db.auth.signOut({ scope: "local" });
          throw error;
        }
        if (path === "login") location.assign("/" + portal);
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
      if (op === "router_state") {
        const { error } = await db.rpc("owner_router_action", d);
        if (error) throw error;
      } else if (op === "network_location") {
        const { error } = await db.rpc("save_network_location", d);
        if (error) throw error;
      } else if (op === "manage_catalog") {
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
  const ownerDashboard = dashboard && path === "owner";
  const ownerSection = ownerDashboard ? ownerSections.find((section) => section.tabs.includes(tab)) : undefined;
  function selectTab(section: string) {
    if (ownerDashboard && section !== tab) {
      const url = new URL(location.href);
      if (section === "summary") url.searchParams.delete("view");
      else url.searchParams.set("view", section);
      history.pushState(null, "", url);
    }
    if (section !== "network_routers") setRouterFormOpen(false);
    open(section);
    go(0);
    order("");
    search("");
    message("");
  }
  const allowed =
    path === "pos"
      ? ["sales_transactions", "sales_points", "inventory"]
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
        (["network", "branch", "ticket", "withdraw"].includes(op) || (op === "router" && routerFormOpen))) ||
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
      <main className={ownerDashboard ? "owner-layout" : ["register", "login", "recover"].includes(path) ? "auth-layout" : undefined}>
        {ownerDashboard ? <nav className="owner-nav" aria-label="أقسام لوحة المالك">
          {ownerSections.map((section) => <button key={section.name} type="button"
            aria-current={section === ownerSection ? "true" : undefined}
            onClick={() => selectTab(section.tabs[0])}>{section.name}</button>)}
        </nav> : <aside>
          {dashboard
            ? allowed.map((t) => (
                <button
                  className={t === tab ? "active" : ""}
                  key={t}
                  onClick={() => selectTab(t)}
                >
                  {path === "owner" && t === "summary" ? "حسابي" : tables[t]}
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
        </aside>}
        <div className="min-w-0 flex-1">
          {ownerSection && <nav className="owner-subnav" aria-label={ownerSection.name}>
            {ownerSection.tabs.map((item) => <button key={item} type="button"
              aria-current={tab === item ? "page" : undefined}
              onClick={() => selectTab(item)}>{item === "summary" ? "ملخص الحساب" : tables[item]}</button>)}
          </nav>}
          <div className={path === "register" ? "registration-grid" : undefined}>
          {path === "register" && <section className="brand-banner">
            <h2>شبكتك ضمن الكرت الموحد</h2>
            <p>استقبل حاملي الكرت الموحد في شبكتك، وتابع الجلسات والاستهلاك من لوحة المالك.</p>
            <details><summary>كيف يُحسب الاستهلاك؟</summary><p>تسجل الجلسات بايتات الاستخدام. الميجابايت المحاسبية تساوي مليون بايت.</p></details>
            <details><summary>كيف أتابع مستحقاتي؟</summary><p>تعرض المحفظة صافي المستحقات بعد العمولة، ويمكنك إرسال طلب صرف من لوحة المالك.</p></details>
          </section>}
          <div className={path === "register" ? "registration-card" : undefined}>
          <h1>{dashboard ? tables[tab] : path === "recover" || resetRequested ? "استعادة كلمة المرور" : routes[path]}</h1>
          {msg && <p role="status">{msg}</p>}
          {busy && <progress />}
          {ownerDashboard && tab === "network_routers" && <button type="button"
            aria-expanded={routerFormOpen} onClick={() => setRouterFormOpen(!routerFormOpen)}>
            {routerFormOpen ? "إغلاق نموذج الإضافة" : "إضافة راوتر"}
          </button>}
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
              {names.map((name) => path === "owner" && name === "network_id" && ownerSnapshot
                ? <label key={name}>الشبكة<select name={name} required>
                  {ownerSnapshot.networks.map((network) => <option key={network.id} value={network.id}>{network.name}</option>)}
                </select></label>
                : ["password", "password_confirmation"].includes(name)
                ? <PasswordField key={name} name={name} visible={passwordVisible} />
                : input(name))}
              {names.includes("password") && <button type="button" aria-pressed={passwordVisible}
                onClick={() => setPasswordVisible(!passwordVisible)}>
                {passwordVisible ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
              </button>}
              {op === "login" && <label>
                <input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} />
                تذكر تسجيل الدخول على هذا الجهاز
              </label>}
              {op === "login" && path === "login" && <label>البوابة
                <select value={destination} onChange={(event) => setDestination(event.target.value)}>
                  <option value="owner">صاحب الشبكة</option>
                  <option value="pos">نقطة البيع</option>
                  <option value="admin">الإدارة</option>
                </select>
              </label>}
              {op === "register" && (
                <>
                  <label>
                    تأكيد كلمة المرور
                    <input name="password_confirmation" type={passwordVisible ? "text" : "password"} autoComplete="new-password" required />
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
              <button type="submit" disabled={!ready || busy}>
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
              {op === "register" && <a href="/login">لدي حساب</a>}
              {op === "login" && <a href="/register">إنشاء حساب جديد</a>}
            </form>
          )}
          </div>
          </div>
          {tab === "card_batches" && codes.length > 0 && (
            <Print codes={codes} />
          )}
          {dashboard && path === "owner" && tab === "summary" && ownerSnapshot &&
            <>
              <OwnerOverview data={ownerSnapshot} openRouters={() => {
                selectTab("network_routers");
                setRouterFormOpen(true);
              }} />
              {ownerSnapshot.networks.map((network) =>
                <OwnerLocation key={network.id + JSON.stringify(network.location)} network={network} busy={busy}
                  save={(target, location) => run("network_location", { target, location })} />)}
            </>}
          {dashboard && path === "owner" && tab === "network_routers" && ownerSnapshot &&
            <OwnerRouters data={ownerSnapshot} busy={busy} refresh={() => refresh((value) => value + 1)}
              rename={(target, name) => run("manage_catalog", { action: "router_name", target, details: { name } })}
              change={(target, operation) => run("router_state", { target, operation })} />}
          {dashboard && tab === "summary" && path !== "owner" && (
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
          {dashboard && tab !== "summary" && !(path === "owner" && tab === "network_routers") && (
            <section className="data">
              {tab === "usage_report" && rows.length > 0 && <button type="button" onClick={() => {
                const csv = ["اليوم,ميجابايت,جيجابايت,الإجمالي,العمولة,الصافي",
                  ...rows.map((row) => [row.day, row.mb, row.gb, row.gross, row.fee, row.net].join(","))].join("\r\n");
                const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
                const download = document.createElement("a");
                download.href = url;
                download.download = "unifiedcard-usage.csv";
                download.click();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
              }}>تصدير الصفحة الحالية</button>}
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
            <a href="/login">تسجيل الدخول</a>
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

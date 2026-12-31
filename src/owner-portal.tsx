import { useState } from "react";

export type OwnerSnapshot = {
  owner: string;
  networks: { id: string; name: string; location: NetworkLocation | null }[];
  routers: {
    id: string;
    name: string;
    version: 6 | 7;
    network: string;
    suspended: boolean;
    provisioning: string;
    verified_at: string | null;
    last_accounting: string | null;
    bytes: string;
    accounting_recent: boolean;
  }[];
  day: { mb: string; online: number };
  month: { mb: string; gross: string; fee: string; net: string };
  wallet: string;
};

const format = new Intl.NumberFormat("ar", { maximumFractionDigits: 2 });

type NetworkLocation = { latitude: number; longitude: number; description: string };

export function OwnerLocation({ network, busy, save }: {
  network: OwnerSnapshot["networks"][number];
  busy: boolean;
  save: (id: string, location: (NetworkLocation & { consent: true }) | null) => void;
}) {
  const [latitude, setLatitude] = useState(String(network.location?.latitude ?? ""));
  const [longitude, setLongitude] = useState(String(network.location?.longitude ?? ""));
  const [notice, setNotice] = useState("");
  return <details className="location-panel">
    <summary>الموقع الاختياري · {network.name}</summary>
    <form onSubmit={(event) => {
      event.preventDefault();
      const values = new FormData(event.currentTarget);
      save(network.id, { latitude: Number(latitude), longitude: Number(longitude),
        description: String(values.get("description")), consent: true });
    }}>
      <label>خط العرض<input type="number" required min="-90" max="90" step="0.000001"
        value={latitude} onChange={(event) => setLatitude(event.target.value)} /></label>
      <label>خط الطول<input type="number" required min="-180" max="180" step="0.000001"
        value={longitude} onChange={(event) => setLongitude(event.target.value)} /></label>
      <label>وصف الموقع<input name="description" maxLength={500} defaultValue={network.location?.description} /></label>
      <label><input type="checkbox" required /> أوافق على حفظ الإحداثيات ضمن حساب شبكتي.</label>
      {navigator.geolocation && <button type="button" onClick={() => {
        setNotice("جارٍ طلب الموقع من الجهاز");
        navigator.geolocation.getCurrentPosition(({ coords }) => {
          setLatitude(coords.latitude.toFixed(6));
          setLongitude(coords.longitude.toFixed(6));
          setNotice("");
        }, () => setNotice("تعذر الحصول على الموقع. يمكنك إدخال الإحداثيات يدويًا."), { timeout: 10000 });
      }}>تحديد موقعي</button>}
      {notice && <span role="status">{notice}</span>}
      <button disabled={busy}>حفظ الموقع</button>
      {network.location && <button type="button" disabled={busy} onClick={() => {
        if (confirm("حذف موقع الشبكة المحفوظ؟")) save(network.id, null);
      }}>حذف الموقع</button>}
    </form>
  </details>;
}

export function OwnerOverview({ data, openRouters }: {
  data: OwnerSnapshot;
  openRouters: () => void;
}) {
  const metrics = [
    ["الراوترات", data.routers.length],
    ["راوترات بمحاسبة حديثة", data.routers.filter((r) => !r.suspended && r.accounting_recent).length],
    ["الجلسات النشطة", data.day.online],
    ["استهلاك اليوم · ميجابايت", data.day.mb],
    ["استهلاك الشهر · ميجابايت", data.month.mb],
    ["إجمالي مستحقات الشهر · ر.ي", data.month.gross],
    ["عمولة الشهر · ر.ي", data.month.fee],
    ["صافي الشهر · ر.ي", data.month.net],
    ["رصيد المحفظة المتاح · ر.ي", data.wallet],
  ] as const;
  return <>
    <section className="brand-banner">
      <div>{data.networks.map((network) => network.name).join("، ")}</div>
      <h2>مرحبًا، {data.owner}</h2>
      <button type="button" onClick={openRouters}>إضافة راوتر</button>
    </section>
    <section className="owner-metrics" aria-label="إحصائيات الشبكة">
      {metrics.map(([label, value]) => <div key={label}>
        <span>{label}</span><strong>{value == null ? "—" : format.format(Number(value))}</strong>
      </div>)}
    </section>
  </>;
}

export function OwnerRouters({ data, busy, refresh, rename, change }: {
  data: OwnerSnapshot;
  busy: boolean;
  refresh: () => void;
  rename: (id: string, name: string) => void;
  change: (id: string, operation: "suspend" | "resume" | "archive") => void;
}) {
  const [selected, select] = useState<string>();
  const current = data.routers.find((router) => router.id === selected);
  return <>
    <div className="portal-actions">
      {current && <button onClick={() => select(undefined)}>كل الراوترات</button>}
      <button disabled={busy} onClick={refresh}>تحديث الحالة</button>
    </div>
    {!data.routers.length && <p>لا توجد راوترات مضافة إلى شبكتك.</p>}
    {(current ? [current] : data.routers).map((router) => {
      const state = router.suspended ? "معطل"
        : router.accounting_recent ? "محاسبة RADIUS حديثة"
        : router.verified_at ? "تم التحقق سابقًا، لا توجد محاسبة حديثة"
        : "بانتظار التجهيز والتحقق";
      return <section className="router-card" key={router.id}>
        <h2>{router.name}</h2>
        <div>{router.network} · <span dir="ltr">RouterOS v{router.version}</span></div>
        <dl>
          <div><dt>الحالة</dt><dd>{state}</dd></div>
          <div><dt>آخر محاسبة RADIUS</dt><dd>{router.last_accounting
            ? new Date(router.last_accounting).toLocaleString("ar") : "لا توجد قراءة"}</dd></div>
          <div><dt>عدادات الجلسات · ميجابايت</dt><dd>{format.format(Number(router.bytes) / 1_000_000)}</dd></div>
        </dl>
        <div className="portal-actions">
          {!current && <button onClick={() => select(router.id)}>تفاصيل الربط</button>}
          <button disabled={busy} onClick={() => {
            const name = prompt("اسم الراوتر الجديد", router.name)?.trim();
            if (name && name !== router.name) rename(router.id, name);
          }}>تعديل الاسم</button>
          {(!router.suspended || router.verified_at) && <button disabled={busy} onClick={() =>
            change(router.id, router.suspended ? "resume" : "suspend")
          }>{router.suspended ? "طلب إعادة التفعيل" : "تعطيل"}</button>}
          <button disabled={busy} onClick={() => {
            if (confirm("أرشفة الراوتر وإيقاف الجلسات الجديدة عليه؟")) change(router.id, "archive");
          }}>أرشفة</button>
        </div>
        {current && <div className="router-instructions">
          <h3>تعليمات الربط</h3>
          <p>تحقّق من إصدار RouterOS. الربط المعتمد للإصدار {router.version} يستخدم {router.version === 7 ? "WireGuard" : "L2TP/IPsec"}.
            يُتاح ملف تركيب الجهاز بعد تجهيز هويته واعتماد الاختبار.</p>
        </div>}
      </section>;
    })}
  </>;
}

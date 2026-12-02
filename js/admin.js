// Romana Pizza · panel del negocio (pedidos, cocina, caja, menú, ingredientes, ofertas, ajustes)
import { getDB } from "./db.js";
import { DEMO, DEMO_ADMIN } from "./config.js";
import {
  $, $$, esc, imgSrc, usd, bs, bsRaw, icon, brandHTML, fill, waLink, toast, copyText, dateTime, ago, priceCart,
  PAY_METHODS, DELIVERY, STATUS, BUILD_ID, ingById, sizeName, unitPrice, lineDetail, openState
} from "./util.js";

const root = $("#root");
let db, user = null, settings = null, products = [], orders = [], coupons = [], users = [];
let view = "", unsub = [];
const known = new Set(); let ordersLoaded = false, unseen = 0, freshSet = new Set();
const of = { status: "activos", q: "" };
const mf = { cat: "", sorting: false };

const VIEWS = {
  inicio: { label: "Inicio", icon: "chart", roles: ["admin"] },
  cocina: { label: "Cocina", icon: "flame", roles: ["admin", "cajero", "cocina"] },
  pedidos: { label: "Pedidos", icon: "receipt", roles: ["admin", "cajero"] },
  caja: { label: "Caja", icon: "cash", roles: ["admin", "cajero"] },
  menu: { label: "Menú", icon: "pizza", roles: ["admin", "cajero"] },
  ingredientes: { label: "Ingredientes", icon: "layers", roles: ["admin", "cajero"] },
  clientes: { label: "Clientes", icon: "user", roles: ["admin"] },
  ofertas: { label: "Ofertas", icon: "tag", roles: ["admin"] },
  ajustes: { label: "Ajustes", icon: "settings", roles: ["admin"] }
};
const ROLES = { admin: "Administrador", cajero: "Cajero", cocina: "Cocina" };
const role = () => (ROLES[user?.role] ? user.role : "admin");
const allowed = () => Object.entries(VIEWS).filter(([, v]) => v.roles.includes(role()));
const isOwner = () => role() === "admin";
const catName = (id) => settings?.categories?.find((c) => c.id === id)?.name || "Sin categoría";
const waPhone = (ph = "") => { const d = ph.replace(/\D/g, ""); return d.startsWith("58") ? d : "58" + d.replace(/^0/, ""); };
const sizes = () => settings?.sizes || [];
const ACTIVE = (o) => !["entregado", "cancelado"].includes(o.status);
const NEEDS = (o) => o.status === "por_verificar" || o.status === "pendiente";
const PAID = new Set(["confirmado", "preparando", "listo", "en_camino", "entregado"]);
const srcLabel = (o) => o.source === "mesa" || o.delivery?.type === "mesa" ? `Mesa ${o.delivery?.table || ""}` : o.source === "caja" ? "Caja" : "Web";
const srcClass = (o) => o.source === "mesa" || o.delivery?.type === "mesa" ? "mesa" : o.source === "caja" ? "caja" : "web";
const slug = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
function nextStatus(o) {
  if (NEEDS(o)) return { s: "confirmado", label: "Confirmar" };
  if (o.status === "confirmado") return { s: "preparando", label: "Al horno" };
  if (o.status === "preparando") return o.delivery?.type === "delivery" ? { s: "en_camino", label: "Enviar" } : { s: "listo", label: "Listo" };
  if (o.status === "listo" || o.status === "en_camino") return { s: "entregado", label: "Entregado" };
  return null;
}

// Solo las claves de primer nivel que cambiaron: así un guardado nunca pisa lo que otro equipo cambió en otra sección
function changedKeys(before, after) {
  const out = {};
  for (const k of Object.keys(after)) if (JSON.stringify(after[k]) !== JSON.stringify(before[k])) out[k] = after[k];
  return out;
}

// ───────── Arranque y sesión ─────────
(async function boot() {
  db = await getDB();
  db.onAuth((u) => {
    user = u;
    unsub.forEach((f) => f && f()); unsub = [];
    if (!u) return renderLogin();
    if (!u.admin) return renderLogin("Esta cuenta no tiene permisos para el panel.");
    startSession();
  });
})();

function renderLogin(msg = "") {
  root.innerHTML = `<div class="login"><form class="login-card" id="lf" novalidate>
    <a class="brand" href="#/" aria-label="Ver el menú">${brandHTML()}</a>
    <h1>Panel del negocio</h1>
    ${DEMO ? `<div class="login-hint">Modo demo. Entra con <b>${DEMO_ADMIN.email}</b> y la clave <b>${DEMO_ADMIN.password}</b>.</div>` : ""}
    <label class="field"><span>Correo</span><input class="input" name="email" type="email" autocomplete="username" required value="${DEMO ? DEMO_ADMIN.email : ""}"></label>
    <label class="field"><span>Contraseña</span><input class="input" name="password" type="password" autocomplete="current-password" required></label>
    <div class="login-err" id="lerr">${esc(msg)}</div>
    <button class="btn red block">Entrar</button>
    <button type="button" class="linkbtn" id="forgot" style="justify-self:center">¿Olvidaste tu contraseña?</button>
  </form></div>`;
  $("#lf").onsubmit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target)), b = e.target.querySelector(".btn");
    b.classList.add("is-loading"); $("#lerr").textContent = "";
    try { if (user && !user.admin) await db.logout(); await db.login(f.email, f.password); }
    catch (err) { $("#lerr").textContent = err.message; b.classList.remove("is-loading"); }
  };
  $("#forgot").onclick = async () => {
    const email = $("#lf").email.value.trim(); if (!email) return ($("#lerr").textContent = "Escribe tu correo arriba y vuelve a tocar el enlace.");
    try { await db.resetPassword(email); toast("Te enviamos un correo para crear una contraseña nueva"); } catch (err) { $("#lerr").textContent = err.message || "No se pudo enviar el correo."; }
  };
}

function startSession() {
  const tabs = allowed().length > 5 ? allowed().slice(0, 4) : allowed();
  root.innerHTML = `<div class="shell">
    <nav class="side" aria-label="Secciones">
      <a class="brand" href="#/" title="Ver el menú">${brandHTML()}</a>
      ${allowed().map(([k, v]) => `<a class="nav" href="#panel-${k}" data-v="${k}">${icon(v.icon)}${v.label}<span class="pill" data-pill="${k}" hidden></span></a>`).join("")}
      <div class="side-foot">
        <span class="nav conn" id="conn">${icon("refresh")}<span>Conectado</span></span>
        <a class="nav" href="#/">${icon("external")}Ver el menú</a>
        <a class="nav" href="#" data-logout>${icon("logout")}Salir</a>
        <small>${esc(user.name || user.email || "")} · ${ROLES[role()]}</small>
      </div>
    </nav>
    <div class="main">
      <header class="bar"><h1 id="vtitle"></h1>
        <span class="net-pill" id="netPill" hidden>Sin internet · guardando en este equipo</span>
        <button class="btn soft sm" id="storeSt" title="Abrir o cerrar la tienda"></button>
        <button class="icon-btn bell" id="bell" title="Activar avisos de pedidos nuevos" aria-label="Avisos de pedidos nuevos">${icon("bell")}<span class="dot"></span></button>
        <a class="icon-btn" href="#/" title="Ver el menú" aria-label="Ver el menú">${icon("external")}</a>
        <button class="icon-btn" data-logout title="Salir" aria-label="Salir">${icon("logout")}</button>
      </header>
      <div id="view"></div>
    </div>
    <nav class="tabs" aria-label="Secciones" style="grid-template-columns:repeat(${Math.min(5, allowed().length)},1fr)">${tabs.map(([k, v]) => `<a class="tab" href="#panel-${k}" data-v="${k}">${icon(v.icon)}${v.short || v.label}<span class="pill" data-pill="${k}" hidden></span></a>`).join("")}${allowed().length > 5 ? `<button class="tab" id="moreTab">${icon("menu")}Más</button>` : ""}</nav>
  </div>
  <div class="sheet-scrim" id="scrim"></div>
  <aside class="sheet" id="sheet" aria-hidden="true"></aside>`;
  if (DEMO) { const f = document.createElement("div"); f.className = "demo-flag"; f.textContent = "Modo demo"; document.body.append(f); }
  $$("[data-logout]").forEach((a) => (a.onclick = async (e) => { e.preventDefault(); await db.logout(); }));
  $("#bell").onclick = async () => {
    unseen = 0; paintBadges(); chime();
    if ("Notification" in window && Notification.permission === "default") {
      const p = await Notification.requestPermission();
      toast(p === "granted" ? "Avisos activados: deja el panel abierto" : "No se activaron los avisos del navegador");
    } else toast("Sonido de pedidos activado. Deja el panel abierto.");
    navigate("cocina");
  };
  $("#storeSt").onclick = async () => {
    if (!isOwner()) return toast("Solo el administrador puede abrir o cerrar la tienda", "error");
    const cur = settings.storeStatus || "auto", next = { auto: "cerrado", cerrado: "abierto", abierto: "auto" }[cur];
    await db.saveSettings({ storeStatus: next });
    toast({ auto: "Horario automático", cerrado: "Tienda cerrada: los clientes solo pueden programar", abierto: "Tienda abierta" }[next]);
  };
  $("#scrim").onclick = closeSheet;
  $("#moreTab")?.addEventListener("click", () => {
    const sh = $("#sheet");
    sh.innerHTML = `<div class="sheet-head"><h2>Más</h2><button class="icon-btn" data-close aria-label="Cerrar">${icon("x")}</button></div><div class="sheet-body more-menu">${allowed().slice(4).map(([k, v]) => `<a class="orow" href="#panel-${k}" style="grid-template-columns:auto 1fr">${icon(v.icon)}<b>${v.label}</b></a>`).join("")}<a class="orow" href="#/" style="grid-template-columns:auto 1fr">${icon("external")}<b>Ver el menú</b></a></div>`;
    sh.onclick = (e) => { if (e.target.closest("[data-close]") || e.target.closest("a")) closeSheet(); };
    openSheet();
  });
  db.onConnection((on) => { $("#netPill").hidden = on; $("#conn")?.classList.toggle("off", !on); const c = $("#conn span"); if (c) c.textContent = on ? "Conectado" : "Sin internet"; });
  window.addEventListener("rp:write-error", (ev) => toast(ev.detail?.code === "permission-denied" ? "La nube rechazó un cambio: tu usuario no tiene permiso para eso." : "Un cambio no se pudo guardar en la nube. Revisa la conexión.", "error"));
  addEventListener("keydown", (e) => { if (e.key === "Escape") closeSheet(); });

  if (db.seedIfEmpty && isOwner()) db.seedIfEmpty().catch((e) => console.warn(e));
  let gotS = false, gotP = false, gotO = false;
  const first = () => { if (gotS && gotP && gotO && !view) { route(); housekeeping(); } };
  unsub.push(db.watchSettings((s) => { settings = s; gotS = true; paintStore(); first(); refresh("settings"); }));
  unsub.push(db.watchProducts((ps) => { products = ps; gotP = true; first(); refresh("products"); }, { all: true }));
  unsub.push(db.watchOrders((os) => { onOrders(os); gotO = true; first(); refresh("orders"); }));
  if (isOwner()) {
    unsub.push(db.watch("admins", {}, (x) => { users = x; refresh("users"); }));
    db.listCoupons().then((c) => { coupons = c; refresh("coupons"); });
  }
  addEventListener("hashchange", route);
  const hk = setInterval(housekeeping, 5 * 60 * 1000); unsub.push(() => clearInterval(hk));
  const tick = setInterval(() => { if (view === "cocina") paintTimers(); paintStore(); }, 30 * 1000); unsub.push(() => clearInterval(tick));
}
function paintStore() {
  const b = $("#storeSt"); if (!b || !settings) return;
  const st = openState(settings), m = settings.storeStatus || "auto";
  b.innerHTML = `<span class="status ${st.open ? "ok" : "done"}" style="height:auto;padding:0;background:none">${st.open ? "Abierta" : "Cerrada"}</span>${m === "auto" ? "" : `<small class="muted">· manual</small>`}`;
  b.title = `${st.label}. Toca para cambiar (automático → cerrada → abierta).`;
}

async function fetchBcvRate() {
  const r = await fetch("https://ve.dolarapi.com/v1/dolares/oficial", { cache: "no-store" });
  if (!r.ok) throw new Error("No se pudo consultar la tasa");
  const j = await r.json(), v = +j.promedio;
  if (!(v > 0)) throw new Error("La tasa recibida no es válida");
  return { rate: Math.round(v * 100) / 100, date: j.fechaActualizacion || "" };
}
async function housekeeping() {
  if (isOwner() && settings?.rateAuto !== false && Date.now() - (settings?.rateUpdatedAt || 0) > 4 * 3600e3) {
    try { const r = await fetchBcvRate(); if (r.rate && Math.abs(r.rate - (settings.bcvRate || 0)) > 0.001) { await db.saveSettings({ bcvRate: r.rate, rateUpdatedAt: Date.now(), rateSource: "BCV (DolarAPI) " + r.date.slice(0, 10) }); toast(`Tasa BCV actualizada: ${bsRaw(r.rate)}`); } else await db.saveSettings({ rateUpdatedAt: Date.now() }); } catch {}
  }
}

function navigate(v) { if (location.hash !== "#panel-" + v) location.hash = "panel-" + v; else route(); }
function route() {
  const def = role() === "cocina" ? "cocina" : role() === "cajero" ? "cocina" : "inicio";
  const v = location.hash.replace(/^#panel-?/, "") || def;
  view = VIEWS[v] && VIEWS[v].roles.includes(role()) ? v : allowed()[0][0];
  $$("[data-v]").forEach((a) => a.classList.toggle("on", a.dataset.v === view));
  $("#vtitle").textContent = VIEWS[view].label;
  document.title = `${VIEWS[view].label} · Panel Romana Pizza`;
  closeSheet(); render(); scrollTo({ top: 0 });
}
const VIEWFN = () => ({ inicio: viewHome, cocina: viewKitchen, pedidos: viewOrders, caja: viewPOS, menu: viewMenu, ingredientes: viewIngredients, clientes: viewCustomers, ofertas: viewOffers, ajustes: viewSettings });
let lastRendered = "";
function render() { const old = $("#view"), el = old.cloneNode(false); el.classList.toggle("same", lastRendered === view); lastRendered = view; old.replaceWith(el); VIEWFN()[view](el); }
function refresh(kind) {
  if (!view) return;
  paintBadges();
  if (view === "ajustes" && (kind === "settings" && dirty)) return;
  if (view === "ajustes" && kind === "users" && !dirty) return render();
  if (view === "caja" && kind === "orders") return;
  if (view === "ingredientes" && kind === "settings" && ingDirty) return;
  if (view === "menu" && (kind === "orders" || mf.sorting)) return;
  if (["inicio", "cocina", "pedidos", "clientes"].includes(view) && !["orders", "products", "settings"].includes(kind)) return;
  if (view === "ofertas" && kind === "orders") return;
  if (editing && kind !== "orders") return;
  render();
  if (openOrderNo && kind === "orders") { const o = orders.find((x) => x.number === openOrderNo); if (o) paintOrder(o); }
}

// ───────── Aviso de pedidos nuevos ─────────
function onOrders(os) {
  const fresh = [];
  os.forEach((o) => { if (!known.has(o.number)) { known.add(o.number); if (ordersLoaded) fresh.push(o); } });
  orders = os; ordersLoaded = true;
  if (!fresh.length) return;
  const outside = fresh.filter((o) => o.source !== "caja");
  if (!outside.length) return;
  unseen += outside.length; freshSet = new Set(outside.map((o) => o.number));
  const o = outside[0];
  chime(); toast(`Nuevo pedido ${o.number} · ${srcLabel(o)} · ${usd(o.pricing.total)}`);
  $("#bell")?.classList.remove("ring"); void $("#bell")?.offsetWidth; $("#bell")?.classList.add("ring");
  document.title = `(${unseen}) Nuevo pedido · Romana Pizza`;
  if (navigator.vibrate) try { navigator.vibrate([180, 80, 180]); } catch {}
  if ("Notification" in window && Notification.permission === "granted" && document.visibilityState !== "visible") {
    const n = new Notification(`Nuevo pedido ${o.number}`, { body: `${o.customer?.name || srcLabel(o)} · ${usd(o.pricing.total)}`, icon: "img/favicon.svg", tag: o.number });
    n.onclick = () => { focus(); navigate("cocina"); };
  }
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && view) setTimeout(() => (document.title = `${VIEWS[view].label} · Panel Romana Pizza`), 3000); });
function chime() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [[880, 0], [1318.5, .16], [1760, .32]].forEach(([f, t]) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = "sine"; o.frequency.value = f; o.connect(g); g.connect(ctx.destination);
      g.gain.setValueAtTime(0, ctx.currentTime + t); g.gain.linearRampToValueAtTime(.2, ctx.currentTime + t + .02);
      g.gain.exponentialRampToValueAtTime(.001, ctx.currentTime + t + .6);
      o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + .65);
    });
  } catch {}
}
function paintBadges() {
  const pend = orders.filter(NEEDS).length, kitchen = orders.filter((o) => ["por_verificar", "pendiente", "confirmado"].includes(o.status)).length;
  $$("[data-pill='pedidos']").forEach((p) => { p.hidden = !pend; p.textContent = pend; });
  $$("[data-pill='cocina']").forEach((p) => { p.hidden = !kitchen; p.textContent = kitchen; });
  $("#bell")?.classList.toggle("on", unseen > 0);
}

// ───────── Estados ─────────
async function setStatus(o, ns, patch = {}) {
  if (ns === "confirmado" && NEEDS(o)) await db.approvePayment(o.number);
  else await db.updateOrder(o.number, patch, ns);
  if (Object.keys(patch).length && ns === o.status) await db.updateOrder(o.number, patch);
}
function itemLines(o) {
  return o.items.map((i) => `<li><b>${i.qty}</b><div>${esc(i.name)}${i.detail ? `<small>${esc(i.detail).replace(/(sin [^·]+)/, '<span class="rm">$1</span>')}</small>` : ""}</div></li>`).join("");
}

// ───────── Inicio ─────────
function viewHome(el) {
  const now = new Date(), day0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime(), month0 = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const paid = orders.filter((o) => PAID.has(o.status));
  const sum = (a) => a.reduce((s, o) => s + o.pricing.total, 0);
  const today = paid.filter((o) => o.createdAt >= day0), month = paid.filter((o) => o.createdAt >= month0);
  const local = (o) => o.source === "caja" || o.source === "mesa";
  const days = Array.from({ length: 14 }, (_, i) => { const d = day0 - (13 - i) * 864e5; const xs = paid.filter((o) => o.createdAt >= d && o.createdAt < d + 864e5); return { d, t: sum(xs.filter(local)), w: sum(xs.filter((x) => !local(x))) }; });
  const max = Math.max(10, ...days.map((x) => x.t + x.w)), W = 560, H = 200, bw = W / 14;
  const cnt = {}; month.forEach((o) => o.items.forEach((i) => (cnt[i.name] = (cnt[i.name] || 0) + i.qty)));
  const top = Object.entries(cnt).sort((a, b) => b[1] - a[1]).slice(0, 6), tmax = top[0]?.[1] || 1;
  const offProducts = products.filter((p) => p.visible !== false && p.available === false), offIng = (settings.ingredients || []).filter((i) => i.available === false);
  const alerts = [
    orders.filter(NEEDS).length && `<a class="alert-row" href="#panel-pedidos">${icon("receipt", "sm")}<span><b>${orders.filter(NEEDS).length} pedido(s) por confirmar</b> · revisa el pago y pásalos a cocina</span>${icon("chevron", "sm")}</a>`,
    offProducts.length && `<a class="alert-row" href="#panel-menu">${icon("pizza", "sm")}<span><b>${offProducts.length} producto(s) agotado(s) hoy</b> · ${esc(offProducts.slice(0, 3).map((p) => p.name).join(", "))}</span>${icon("chevron", "sm")}</a>`,
    offIng.length && `<a class="alert-row" href="#panel-ingredientes">${icon("layers", "sm")}<span><b>${offIng.length} ingrediente(s) agotado(s)</b> · ${esc(offIng.slice(0, 3).map((p) => p.name).join(", "))}</span>${icon("chevron", "sm")}</a>`,
    Date.now() - (settings.rateUpdatedAt || 0) > 24 * 3600e3 && `<a class="alert-row" href="#panel-ajustes">${icon("coin", "sm")}<span><b>Revisa la tasa BCV</b> · tiene más de un día sin actualizarse</span>${icon("chevron", "sm")}</a>`
  ].filter(Boolean);
  el.innerHTML = `<div class="content">
    <div class="kpis">
      <div class="kpi" style="--i:0"><span>Ventas de hoy</span><b class="num">${usd(sum(today))}</b><small>${today.length} pedidos · ${today.filter(local).length} en el local</small></div>
      <div class="kpi" style="--i:1"><span>Ventas del mes</span><b class="num">${usd(sum(month))}</b><small>${month.length} pedidos · prom. ${usd(month.length ? sum(month) / month.length : 0)}</small></div>
      <a class="kpi" style="--i:2" href="#panel-cocina"><span>En cocina ahora</span><b class="num">${orders.filter((o) => ["confirmado", "preparando"].includes(o.status)).length}</b><small>${orders.filter(NEEDS).length} por confirmar</small></a>
      <div class="kpi" style="--i:3"><span>Tasa BCV</span><b class="num">${bsRaw(settings.bcvRate)}</b><small>${settings.rateUpdatedAt ? "Revisada " + ago(settings.rateUpdatedAt) : "Sin actualizar"}</small></div>
    </div>
    ${alerts.length ? `<section class="alerts">${alerts.join("")}</section>` : ""}
    <div class="two">
      <section class="card-a"><h2>Ventas de los últimos 14 días</h2><p class="sub"><span class="lg t"></span>Local (caja y mesas) <span class="lg w"></span>Web · en USD</p>
        <svg class="chart" viewBox="0 0 ${W} ${H + 22}" preserveAspectRatio="none" role="img" aria-label="Ventas por día">
          ${days.map((x, i) => { const ht = (x.t / max) * H, hw = (x.w / max) * H; return `<g><title>${new Date(x.d).toLocaleDateString("es-VE", { day: "2-digit", month: "short" })}: local ${usd(x.t)} · web ${usd(x.w)}</title><rect class="b bar-grow ${i === 13 ? "today" : ""}" style="--i:${i}" x="${i * bw + 4}" y="${H - ht}" width="${bw - 8}" height="${Math.max(ht, 2)}" rx="4"/><rect class="b web bar-grow" style="--i:${i}" x="${i * bw + 4}" y="${H - ht - hw}" width="${bw - 8}" height="${hw}" rx="4"/>${i % 2 === 1 || i === 13 ? `<text x="${i * bw + bw / 2}" y="${H + 16}" text-anchor="middle">${new Date(x.d).getDate()}</text>` : ""}</g>`; }).join("")}
        </svg></section>
      <section class="card-a"><h2>Lo más pedido del mes</h2><p class="sub">Unidades vendidas.</p>
        <div class="hbar">${top.map(([n, q]) => `<div class="hbar-row"><div><span>${esc(n)}</span><b class="num">${q}</b></div><i style="--w:${(q / tmax) * 100}%"></i></div>`).join("") || `<p class="muted">Aún no hay ventas este mes.</p>`}</div></section>
    </div>
    <section class="card-a"><h2>Pedidos recientes</h2><p class="sub">Toca uno para ver el detalle.</p><div class="olist">${orders.slice(0, 6).map(orderRow).join("") || `<p class="muted">Todavía no hay pedidos.</p>`}</div></section>
  </div>`;
  bindOrderRows(el);
}

// ───────── Cocina ─────────
const COLS = [
  { k: "nuevos", label: "Nuevos", test: (o) => ["por_verificar", "pendiente", "confirmado"].includes(o.status) },
  { k: "horno", label: "En el horno", test: (o) => o.status === "preparando" },
  { k: "listos", label: "Listos y en camino", test: (o) => o.status === "listo" || o.status === "en_camino" }
];
const mins = (o) => Math.floor((Date.now() - o.createdAt) / 60000);
function kcard(o) {
  const n = nextStatus(o), m = mins(o), d = o.delivery || {};
  const late = m >= 40 && o.status !== "listo" && o.status !== "en_camino";
  return `<article class="kcard ${freshSet.has(o.number) ? "fresh" : ""} ${late ? "late" : ""}" data-k="${esc(o.number)}">
    <header><span class="kno num">${esc(o.number.replace("RP-", "#"))}</span><span class="ktag ${srcClass(o)}">${icon(DELIVERY[d.type]?.icon || "store")}${esc(srcLabel(o))}</span>
      <span class="ktimer num ${m >= 40 ? "bad" : m >= 25 ? "warn" : ""}" data-t="${o.createdAt}">${icon("timer")}${m} min</span></header>
    ${NEEDS(o) ? `<span class="status ${STATUS[o.status].tone}">${STATUS[o.status].label}</span>` : ""}
    <ul class="kitems">${itemLines(o)}</ul>
    ${o.notes ? `<div class="knote">${esc(o.notes)}</div>` : ""}
    <div class="kmeta"><span>${esc(o.customer?.name || "")}${o.when ? ` · para las ${esc(o.when)}` : ""}</span>${d.type === "delivery" ? `<span>${esc(d.zone || "")} · ${esc(d.address || "")}</span>` : ""}<span>${esc(o.payment?.label || "")} · ${usd(o.pricing.total)}</span></div>
    <div class="kact">${n ? `<button class="btn ${n.s === "confirmado" ? "green" : "red"}" data-adv="${esc(o.number)}" data-s="${n.s}">${icon(n.s === "preparando" ? "flame" : "check", "sm")}${n.label}</button>` : ""}
      <button class="icon-btn" data-print="${esc(o.number)}" aria-label="Imprimir ticket" title="Imprimir ticket">${icon("printer")}</button>
      <button class="icon-btn" data-order="${esc(o.number)}" aria-label="Ver detalle" title="Ver detalle">${icon("list")}</button></div>
  </article>`;
}
function viewKitchen(el) {
  const act = orders.filter(ACTIVE).sort((a, b) => a.createdAt - b.createdAt);
  el.innerHTML = `<div class="content" style="max-width:none">
    <div class="toolbar"><p class="muted" style="margin:0;flex:1">Los pedidos nuevos suenan y aparecen aquí solos. Toca el botón rojo para pasar cada pedido al siguiente paso.</p><button class="btn soft sm" id="sound">${icon("bell", "sm")}Probar sonido</button></div>
    <div class="kboard">${COLS.map((c) => { const xs = act.filter(c.test); return `<section class="kcol"><div class="kcol-h"><b>${c.label}</b><span class="num">${xs.length}</span></div>${xs.map(kcard).join("") || `<div class="kempty">Nada por aquí.</div>`}</section>`; }).join("")}</div>
  </div>`;
  freshSet = new Set(); unseen = 0; paintBadges();
  $("#sound", el).onclick = chime;
  el.onclick = async (e) => {
    const a = e.target.closest("[data-adv]");
    if (a) { const o = orders.find((x) => x.number === a.dataset.adv); a.classList.add("is-loading"); try { await setStatus(o, a.dataset.s); maybeNotify(o, a.dataset.s); } catch (err) { console.error(err); toast("No se pudo actualizar", "error"); a.classList.remove("is-loading"); } return; }
    const p = e.target.closest("[data-print]"); if (p) return printTicket(orders.find((x) => x.number === p.dataset.print));
    const r = e.target.closest("[data-order]"); if (r) openOrder(r.dataset.order);
  };
}
function paintTimers() { $$(".ktimer[data-t]").forEach((t) => { const m = Math.floor((Date.now() - +t.dataset.t) / 60000); t.innerHTML = `${icon("timer")}${m} min`; t.classList.toggle("warn", m >= 25 && m < 40); t.classList.toggle("bad", m >= 40); }); }
function maybeNotify(o, ns) {
  const k = { confirmado: "aprobado", en_camino: "en_camino", listo: o.delivery?.type === "retiro" ? "listo" : "", entregado: "" }[ns];
  const t = k && settings.templates?.[k];
  if (!t || !o.customer?.phone || o.source === "caja") return;
  toast(`Pedido ${o.number}: ${STATUS[ns].label}. Avísale al cliente desde el detalle.`);
}
function printTicket(o) {
  if (!o) return;
  const d = o.delivery || {};
  $("#printArea").innerHTML = `<h1>${esc(settings.storeName)}</h1><div class="c">${esc(o.number)} · ${esc(srcLabel(o))}</div><div class="c">${dateTime(o.createdAt)}</div><hr>
    ${o.items.map((i) => `<div class="it"><span>${i.qty}×</span><div>${esc(i.name)}${i.detail ? `<small>${esc(i.detail)}</small>` : ""}</div></div>`).join("")}<hr>
    ${o.notes ? `<div>Nota: ${esc(o.notes)}</div><hr>` : ""}
    <div>${esc(o.customer?.name || "")} ${esc(o.customer?.phone || "")}</div>${d.type === "delivery" ? `<div>${esc(d.zone || "")} · ${esc(d.address || "")}</div>` : ""}
    <div>Pago: ${esc(o.payment?.label || "")}</div><div><b>Total ${usd(o.pricing.total)} · ${bsRaw(o.pricing.totalBs)}</b></div><hr><div class="c">${esc(settings.tagline || "")}</div>`;
  try { window.print(); } catch { toast("Este navegador no permite imprimir", "error"); }
}

// ───────── Pedidos ─────────
const FILTERS = {
  activos: { label: "Activos", test: ACTIVE },
  verificar: { label: "Por confirmar", test: NEEDS },
  cocina: { label: "En cocina", test: (o) => o.status === "confirmado" || o.status === "preparando" },
  despacho: { label: "Listos / en camino", test: (o) => o.status === "listo" || o.status === "en_camino" },
  entregados: { label: "Entregados", test: (o) => o.status === "entregado" },
  cancelados: { label: "Cancelados", test: (o) => o.status === "cancelado" },
  todos: { label: "Todos", test: () => true }
};
function orderRow(o, i = 0) {
  const st = STATUS[o.status] || {};
  return `<button class="orow ${freshSet.has(o.number) ? "fresh" : ""}" data-order="${esc(o.number)}" style="--i:${Math.min(i, 12)}">
    <span class="no num">${esc(o.number)}<small>${ago(o.createdAt)}</small></span>
    <span class="amt num">${usd(o.pricing.total)}</span>
    <span class="who">${esc(o.customer?.name || srcLabel(o))}</span>
    <span class="meta"><span>${icon(DELIVERY[o.delivery?.type]?.icon || "store")}${esc(srcLabel(o) === "Web" ? o.delivery?.label || "" : srcLabel(o))}</span><span>${icon(PAY_METHODS[o.payment?.method]?.icon || "cash")}${esc(o.payment?.label || "")}</span><span><span class="status ${st.tone}">${st.label || o.status}</span></span></span></button>`;
}
function bindOrderRows(el) { el.onclick = (e) => { const r = e.target.closest("[data-order]"); if (r) openOrder(r.dataset.order); }; }
function viewOrders(el) {
  const q = of.q.trim().toLowerCase();
  const list = orders.filter(FILTERS[of.status].test).filter((o) => !q || `${o.number} ${o.customer?.name || ""} ${o.customer?.phone || ""} ${o.payment?.reference || ""}`.toLowerCase().includes(q));
  el.innerHTML = `<div class="content">
    <div class="toolbar"><label class="search">${icon("search")}<span class="sr">Buscar pedidos</span><input class="input" id="oq" placeholder="Buscar por número, cliente, teléfono o referencia" value="${esc(of.q)}"></label></div>
    <div class="chips">${Object.entries(FILTERS).map(([k, f]) => `<button class="chip ${of.status === k ? "on" : ""}" data-f="${k}">${f.label}<b>${orders.filter(f.test).length}</b></button>`).join("")}</div>
    <div class="olist" id="olist">${list.map(orderRow).join("") || `<div class="empty-a">${icon("receipt")}<b>No hay pedidos aquí</b><span>Cuando entren pedidos nuevos te avisamos con sonido.</span></div>`}</div>
  </div>`;
  $("#oq", el).oninput = (e) => { of.q = e.target.value; const pos = e.target.selectionStart; viewOrders(el); const i = $("#oq", el); i.focus(); i.setSelectionRange(pos, pos); };
  el.querySelector(".chips").onclick = (e) => { const c = e.target.closest("[data-f]"); if (c) { of.status = c.dataset.f; viewOrders(el); } };
  bindOrderRows($("#olist", el));
}

let openOrderNo = null, editing = null;
function openSheet() { $("#sheet").classList.add("on"); $("#scrim").classList.add("on"); $("#sheet").setAttribute("aria-hidden", "false"); document.body.style.overflow = "hidden"; }
function closeSheet() { const s = $("#sheet"); if (!s) return; s.classList.remove("on"); $("#scrim").classList.remove("on"); s.setAttribute("aria-hidden", "true"); document.body.style.overflow = ""; openOrderNo = null; editing = null; }
function openOrder(number) { const o = orders.find((x) => x.number === number); if (!o) return; openOrderNo = number; paintOrder(o); openSheet(); }
const tplData = (o) => ({ cliente: (o.customer?.name || "").split(" ")[0], numero: o.number, total: usd(o.pricing.total) });
async function paintOrder(o) {
  const sh = $("#sheet"), st = STATUS[o.status] || {}, d = o.delivery || {}, pm = o.payment || {};
  const tpls = settings.templates || {}, phone = o.customer?.phone;
  const waBtn = (k, label) => tpls[k] && phone ? `<a class="wa-chip" target="_blank" rel="noopener" href="${waLink(waPhone(phone), fill(tpls[k], tplData(o)))}">${icon("whatsapp")}${label}</a>` : "";
  const scroll = $(".sheet-body", sh)?.scrollTop || 0, n = nextStatus(o);
  const expected = o.items.reduce((sum, i) => { if (i.productId === BUILD_ID) return sum + unitPrice(settings, null, i) * i.qty; const p = products.find((x) => x.id === i.productId); if (!p) return NaN; return sum + unitPrice(settings, p, { ...i, halfProduct: i.half ? products.find((x) => x.id === i.half) : null }) * i.qty; }, 0);
  const mismatch = o.source !== "caja" && Number.isFinite(expected) && Math.abs(expected - o.pricing.subtotal) > 0.01;
  sh.innerHTML = `
    <div class="sheet-head"><h2 class="num">${esc(o.number)}</h2><span class="status ${st.tone}">${st.label}</span><button class="icon-btn" data-close aria-label="Cerrar">${icon("x")}</button></div>
    <div class="sheet-body">
      ${mismatch ? `<div class="knote">Ojo: con los precios actuales del menú este pedido sumaría ${usd(expected)} y llegó con ${usd(o.pricing.subtotal)}. Puede ser un cambio de precio reciente; revísalo antes de confirmar.</div>` : ""}
      <p class="muted" style="margin:0">${esc(srcLabel(o))} · recibido ${dateTime(o.createdAt)} · ${ago(o.createdAt)}${o.when ? ` · <b>para las ${esc(o.when)}</b>` : ""}</p>
      <div class="block-a"><h3>Productos</h3><ul class="kitems">${itemLines(o)}</ul>
        <div class="sum num" style="border-top:1px solid var(--line);padding-top:10px;display:grid;gap:4px;font-size:14px">
          <div style="display:flex;justify-content:space-between"><span class="muted">Subtotal</span><span>${usd(o.pricing.subtotal)}</span></div>
          ${o.pricing.offerDiscount ? `<div style="display:flex;justify-content:space-between"><span class="muted">Ofertas</span><span>−${usd(o.pricing.offerDiscount)}</span></div>` : ""}
          ${o.pricing.couponDiscount ? `<div style="display:flex;justify-content:space-between"><span class="muted">Cupón ${esc(o.coupon)}</span><span>−${usd(o.pricing.couponDiscount)}</span></div>` : ""}
          ${o.pricing.shipping ? `<div style="display:flex;justify-content:space-between"><span class="muted">Delivery</span><span>${usd(o.pricing.shipping)}</span></div>` : ""}
          <div style="display:flex;justify-content:space-between;font-weight:720;font-size:16px"><span>Total</span><span>${usd(o.pricing.total)} · ${bsRaw(o.pricing.totalBs)}</span></div>
        </div></div>
      ${o.notes ? `<div class="knote">${esc(o.notes)}</div>` : ""}
      <div class="block-a"><h3>Pago</h3>
        <div class="kv-a"><span>Método</span><b>${esc(pm.label || "")}</b></div>
        <div class="kv-a"><span>Monto</span><b class="num">${pm.currency === "bs" ? `${bsRaw(o.pricing.totalBs)} <span class="muted">(tasa ${bsRaw(o.pricing.rate)})</span>` : usd(o.pricing.total)}</b></div>
        ${pm.cash ? `<div class="kv-a"><span>Paga con</span><b class="num">${usd(pm.cash)} · vuelto ${usd(Math.max(0, pm.cash - o.pricing.total))}</b></div>` : ""}
        ${pm.reference ? `<div class="kv-a"><span>Referencia</span><b class="num">${esc(pm.reference)} <button class="copy" data-copy="${esc(pm.reference)}" style="vertical-align:middle">${icon("copy", "xs")}Copiar</button></b></div>` : ""}
        ${pm.payer ? `<div class="kv-a"><span>Pagador</span><b>${esc(pm.payer)}</b></div>` : ""}
        <div id="proofSlot">${pm.proofUrl || pm.proofId ? `<div class="skel" style="height:180px"></div>` : ""}</div></div>
      ${o.customer?.name || phone ? `<div class="block-a"><h3>Cliente</h3>
        <div class="kv-a"><span>Nombre</span><b>${esc(o.customer?.name || "")}</b></div>
        ${phone ? `<div class="kv-a"><span>Teléfono</span><b><a href="${waLink(waPhone(phone), `Hola ${tplData(o).cliente}, te escribimos de ${settings.storeName} por tu pedido ${o.number}.`)}" target="_blank" rel="noopener">${esc(phone)}</a></b></div>` : ""}
        ${o.customer?.idDoc ? `<div class="kv-a"><span>Cédula</span><b>${esc(o.customer.idDoc)}</b></div>` : ""}</div>` : ""}
      <div class="block-a"><h3>Entrega · ${esc(d.label || "")}</h3>
        ${d.type === "delivery" ? `<div class="kv-a"><span>Zona</span><b>${esc(d.zone)} · ${usd(d.cost || 0)}</b></div><div class="kv-a"><span>Dirección</span><b>${esc(d.address)}</b></div>` : d.type === "mesa" ? `<div class="kv-a"><span>Mesa</span><b>${esc(d.table)}</b></div>` : `<p class="muted" style="margin:0">Retira en el local.</p>`}</div>
      ${phone ? `<div class="block-a"><h3>Avisar por WhatsApp</h3><div class="wa-row">${waBtn("aprobado", "Confirmado")}${waBtn("rechazado", "Pago no verificado")}${d.type === "delivery" ? waBtn("en_camino", "En camino") : waBtn("listo", "Listo")}${waBtn("entregado", "Gracias")}</div></div>` : ""}
      <div class="block-a"><h3>Estado</h3>
        <label class="field"><span>Cambiar estado</span><select class="select" id="stSel">${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${k === o.status ? "selected" : ""}>${v.label}</option>`).join("")}</select></label>
        <div class="muted">${(o.history || []).map((h) => `${STATUS[h.status]?.label || h.status} · ${dateTime(h.at)}`).join("<br>")}</div></div>
    </div>
    <div class="sheet-foot">
      ${NEEDS(o) ? `<button class="btn badb" data-act="cancel">Cancelar</button>` : `<button class="btn soft" data-act="print">${icon("printer", "sm")}Ticket</button>`}
      ${n ? `<button class="btn ${n.s === "confirmado" ? "okb" : "red"}" data-act="adv">${icon("check", "sm")}${n.label}</button>` : `<button class="btn" data-act="save">Guardar estado</button>`}
    </div>`;
  $(".sheet-body", sh).scrollTop = scroll;
  if (pm.proofUrl || pm.proofId) db.proofURL(o).then((url) => { const s = $("#proofSlot"); if (!s || openOrderNo !== o.number) return; s.innerHTML = url ? `<img class="proof" ${imgSrc(url)} alt="Comprobante de pago" data-zoom>` : `<p class="muted">No se pudo cargar el comprobante.</p>`; });
  sh.onclick = async (e) => {
    if (e.target.closest("[data-close]")) return closeSheet();
    const cp = e.target.closest("[data-copy]"); if (cp) return copyText(cp.dataset.copy);
    const z = e.target.closest("[data-zoom]"); if (z) { const lb = document.createElement("div"); lb.className = "lightbox"; lb.innerHTML = `<img src="${z.src}" alt="Comprobante">`; lb.onclick = () => lb.remove(); document.body.append(lb); return; }
    const a = e.target.closest("[data-act]"); if (!a) return;
    if (a.dataset.act === "print") return printTicket(o);
    a.classList.add("is-loading");
    try {
      if (a.dataset.act === "adv") { await setStatus(o, n.s); maybeNotify(o, n.s); toast(`Pedido ${o.number}: ${STATUS[n.s].label}`); }
      else if (a.dataset.act === "cancel") { if (!confirm(`¿Cancelar el pedido ${o.number}?`)) return a.classList.remove("is-loading"); await db.updateOrder(o.number, {}, "cancelado"); toast("Pedido cancelado"); }
      else { const ns = $("#stSel").value; await setStatus(o, ns); toast("Pedido actualizado"); }
    } catch (err) { console.error(err); toast("No se pudo guardar. Revisa tu conexión.", "error"); }
    a.classList.remove("is-loading");
  };
  sh.onchange = (e) => { if (e.target.id === "stSel") { const f = $(".sheet-foot"); f.innerHTML = `<button class="btn" data-act="save">Guardar estado</button>`; } };
}

// ───────── Caja (pedidos en el mostrador) ─────────
const pos = { cat: "", lines: [], type: "retiro", table: "", name: "", method: "efectivo", open: false };
function posPrice(l) { const p = products.find((x) => x.id === l.productId); return unitPrice(settings, p, { ...l, halfProduct: l.half ? products.find((x) => x.id === l.half) : null }); }
function viewPOS(el) {
  const cats = (settings.categories || []).filter((c) => products.some((p) => p.category === c.id && p.visible !== false));
  if (!pos.cat) pos.cat = cats[0]?.id || "";
  const list = products.filter((p) => p.category === pos.cat && p.visible !== false);
  const t = priceCart(pos.lines.map((l) => ({ price: posPrice(l), qty: l.qty })), {});
  const methods = Object.entries(settings.payments || {}).filter(([, v]) => v.enabled).map(([k]) => k);
  el.innerHTML = `<div class="content pos-wrap"><div class="pos">
    <div class="pos-cat">
      <div class="chips">${cats.map((c) => `<button class="chip ${pos.cat === c.id ? "on" : ""}" data-pc="${esc(c.id)}">${esc(c.name)}</button>`).join("")}</div>
      <div class="pos-grid">${list.map((p, i) => `<button class="pos-tile ${p.available === false ? "out" : ""}" data-pp="${esc(p.id)}" style="animation-delay:${i * 25}ms"><img ${imgSrc(p.images?.[0] || "")} alt=""><span class="nm">${esc(p.name)}</span><span class="pr num">${p.type === "pizza" ? "desde " : ""}${usd(p.type === "pizza" ? Math.min(...sizes().map((z) => +p.prices?.[z.id] || Infinity)) : p.price)}</span>${p.available === false ? `<span class="av">Agotado</span>` : ""}</button>`).join("")}</div>
    </div>
    <aside class="pos-ticket ${pos.open ? "open" : ""}" id="tk">
      <div class="tk-head" id="tkH"><b>Pedido en caja</b><span class="muted num">${pos.lines.reduce((s, l) => s + l.qty, 0)} productos</span>${icon("chevronDown", "sm tk-toggle")}</div>
      <div class="tk-cust" style="display:grid;gap:8px">
        <div class="chips">${[["retiro", "Para llevar"], ["mesa", "Mesa"], ["delivery", "Delivery"]].map(([k, l]) => `<button class="chip ${pos.type === k ? "on" : ""}" data-pt="${k}">${l}</button>`).join("")}</div>
        <div class="grid-f c2"><input class="input" id="pName" placeholder="Nombre (opcional)" value="${esc(pos.name)}">${pos.type === "mesa" ? `<input class="input" id="pTable" placeholder="N° de mesa" inputmode="numeric" value="${esc(pos.table)}">` : ""}</div>
      </div>
      <div class="tk-lines">${pos.lines.map((l, i) => { const p = products.find((x) => x.id === l.productId); return `<div class="tline"><img ${imgSrc(p?.images?.[0] || "")} alt=""><div class="tl-main"><b>${esc(p?.name || "")}</b><small>${esc(lineDetail(settings, l, l.half ? products.find((x) => x.id === l.half)?.name : ""))}</small>
        <div class="qty sm"><button data-tq="${i}" data-d="-1" aria-label="Quitar uno">${icon("minus", "xs")}</button><output>${l.qty}</output><button data-tq="${i}" data-d="1" aria-label="Agregar uno">${icon("plus", "xs")}</button></div></div><div class="tl-side"><b class="num">${usd(posPrice(l) * l.qty)}</b></div></div>`; }).join("") || `<div class="empty-a tk-empty">${icon("pizza")}<b>Toca productos para agregarlos</b></div>`}</div>
      <div class="tk-foot">
        <div class="sum num"><div class="sum-row total"><span>Total</span><span>${usd(t.total)}<small>${bs(t.total, settings.bcvRate)}</small></span></div></div>
        <select class="select" id="pMethod" aria-label="Forma de pago">${methods.map((k) => `<option value="${k}" ${pos.method === k ? "selected" : ""}>${PAY_METHODS[k].label}</option>`).join("")}<option value="al_final" ${pos.method === "al_final" ? "selected" : ""}>Cobrar al final (cuenta abierta)</option></select>
        <div class="tk-actions"><button class="btn soft" id="pClear" ${pos.lines.length ? "" : "disabled"}>Vaciar</button><button class="btn red pay-btn" id="pSend" ${pos.lines.length ? "" : "disabled"}>Enviar a cocina</button></div>
      </div>
    </aside></div></div>`;
  el.onclick = async (e) => {
    const c = e.target.closest("[data-pc]"); if (c) { pos.cat = c.dataset.pc; el.classList.add("same"); return viewPOS(el); }
    if (e.target.closest("#tkH")) { pos.open = !pos.open; $("#tk").classList.toggle("open", pos.open); return; }
    el.classList.add("same");
    const pt = e.target.closest("[data-pt]"); if (pt) { pos.type = pt.dataset.pt; return viewPOS(el); }
    const tq = e.target.closest("[data-tq]"); if (tq) { const l = pos.lines[+tq.dataset.tq]; l.qty += +tq.dataset.d; if (l.qty < 1) pos.lines.splice(+tq.dataset.tq, 1); return viewPOS(el); }
    const pp = e.target.closest("[data-pp]"); if (pp) { const p = products.find((x) => x.id === pp.dataset.pp); if (p.available === false) return toast("Producto agotado hoy", "error"); if (p.type === "pizza") return posPizza(p, el); pos.lines.push({ productId: p.id, qty: 1, note: "" }); return viewPOS(el); }
    if (e.target.closest("#pClear")) { pos.lines = []; return viewPOS(el); }
    const send = e.target.closest("#pSend"); if (send) {
      if (pos.type === "mesa" && !pos.table) return toast("Escribe el número de mesa", "error");
      send.classList.add("is-loading");
      const items = pos.lines.map((l) => { const p = products.find((x) => x.id === l.productId), half = l.half ? products.find((x) => x.id === l.half) : null; return { productId: l.productId, name: p.name, image: p.images?.[0] || "", size: l.size || "", half: l.half || "", removed: l.removed || [], extras: l.extras || [], ingredients: [], note: l.note || "", detail: lineDetail(settings, l, half?.name || ""), qty: l.qty, price: posPrice(l), category: p.category }; });
      const tt = priceCart(items, {}), meta = pos.method === "al_final" ? { label: "Cobrar al final", currency: "usd" } : PAY_METHODS[pos.method];
      const order = { status: "confirmado", source: pos.type === "mesa" ? "mesa" : "caja", customer: { name: pos.name || (pos.type === "mesa" ? `Mesa ${pos.table}` : "Cliente en caja"), phone: "" },
        delivery: { type: pos.type, label: pos.type === "mesa" ? `Mesa ${pos.table}` : DELIVERY[pos.type].label, table: pos.type === "mesa" ? pos.table : "", cost: 0 }, when: "", items,
        pricing: { ...tt, rate: settings.bcvRate, totalBs: Math.round(tt.total * settings.bcvRate * 100) / 100 }, coupon: "", payment: { method: pos.method, label: meta.label, currency: meta.currency, reference: "" }, notes: "", cashier: user.email };
      try { const no = await db.createOrder(order); toast(`Pedido ${no} enviado a cocina`); Object.assign(pos, { lines: [], name: "", table: "", open: false }); viewPOS(el); }
      catch (err) { console.error(err); toast("No se pudo registrar el pedido", "error"); send.classList.remove("is-loading"); }
    }
  };
  el.oninput = (e) => { if (e.target.id === "pName") pos.name = e.target.value; if (e.target.id === "pTable") pos.table = e.target.value.replace(/\D/g, ""); };
  el.onchange = (e) => { if (e.target.id === "pMethod") pos.method = e.target.value; };
}
function posPizza(p, el) {
  const st = { size: sizes().some((z) => z.id === "m") ? "m" : sizes()[0]?.id, half: "", removed: [], extras: [], note: "" };
  const sh = $("#sheet");
  const paint = () => {
    const unit = unitPrice(settings, p, { ...st, halfProduct: st.half ? products.find((x) => x.id === st.half) : null });
    sh.innerHTML = `<div class="sheet-head"><h2>${esc(p.name)}</h2><button class="icon-btn" data-close aria-label="Cerrar">${icon("x")}</button></div>
      <div class="sheet-body">
        <div class="block-a"><h3>Tamaño</h3><div class="var-grid">${sizes().map((z) => `<button class="var-btn ${st.size === z.id ? "on" : ""}" data-sz="${z.id}" style="${st.size === z.id ? "box-shadow:inset 0 0 0 2px var(--red);background:var(--gold-wash)" : ""}"><span>${esc(z.name)}</span><b class="num" style="color:var(--ink)">${usd(p.prices?.[z.id] || 0)}</b></button>`).join("")}</div></div>
        ${p.halfHalf !== false && st.size !== sizes()[0]?.id ? `<div class="block-a"><h3>Mitad y mitad</h3><select class="select" id="ph"><option value="">Toda de ${esc(p.name)}</option>${products.filter((x) => x.type === "pizza" && x.id !== p.id && x.available !== false).map((x) => `<option value="${x.id}" ${st.half === x.id ? "selected" : ""}>Mitad ${esc(x.name)}</option>`).join("")}</select></div>` : ""}
        ${(p.ingredients || []).length ? `<div class="block-a"><h3>Quitar</h3><div class="pick">${p.ingredients.map((id) => ingById(settings, id)).filter(Boolean).map((g) => `<button data-rm="${g.id}" aria-pressed="${st.removed.includes(g.id)}"><i style="background:${esc(g.color)}"></i>Sin ${esc(g.name.toLowerCase())}</button>`).join("")}</div></div>` : ""}
        <div class="block-a"><h3>Extras</h3><div class="pick">${(p.extras || []).map((id) => ingById(settings, id)).filter((g) => g && g.available !== false).map((g) => `<button data-ex="${g.id}" aria-pressed="${st.extras.includes(g.id)}"><i style="background:${esc(g.color)}"></i>${esc(g.name)} +${usd(g.price?.[st.size] || 0)}</button>`).join("")}</div></div>
        <label class="field"><span>Nota</span><input class="input" id="pn" value="${esc(st.note)}"></label>
      </div>
      <div class="sheet-foot"><button class="btn red" data-add>Agregar · ${usd(unit)}</button></div>`;
  };
  paint(); openSheet(); editing = "pos";
  sh.onclick = (e) => {
    if (e.target.closest("[data-close]")) return closeSheet();
    st.note = $("#pn")?.value || "";
    const z = e.target.closest("[data-sz]"); if (z) { st.size = z.dataset.sz; if (st.size === sizes()[0]?.id) st.half = ""; return paint(); }
    const r = e.target.closest("[data-rm]"); if (r) { const id = r.dataset.rm; st.removed = st.removed.includes(id) ? st.removed.filter((x) => x !== id) : [...st.removed, id]; return paint(); }
    const x = e.target.closest("[data-ex]"); if (x) { const id = x.dataset.ex; st.extras = st.extras.includes(id) ? st.extras.filter((y) => y !== id) : [...st.extras, id]; return paint(); }
    if (e.target.closest("[data-add]")) { pos.lines.push({ productId: p.id, size: st.size, half: st.half, removed: st.removed, extras: st.extras, note: st.note, qty: 1 }); closeSheet(); viewPOS($("#view")); }
  };
  sh.onchange = (e) => { if (e.target.id === "ph") { st.half = e.target.value; paint(); } };
}

// ───────── Menú (productos) ─────────
function viewMenu(el) {
  if (mf.sorting) return viewSort(el);
  const list = products.filter((p) => !mf.cat || p.category === mf.cat);
  el.innerHTML = `<div class="content">
    <div class="toolbar"><p class="muted" style="margin:0;flex:1">El interruptor rojo marca lo que hay <b>hoy</b>. Lo agotado sigue en el menú pero no se puede pedir.</p>
      ${isOwner() ? `<button class="btn soft sm" id="sortBtn">${icon("drag", "sm")}Ordenar</button><button class="btn red sm" id="newP">${icon("plus", "sm")}Nuevo producto</button>` : ""}</div>
    <div class="chips"><button class="chip ${!mf.cat ? "on" : ""}" data-c="">Todos<b>${products.length}</b></button>${(settings.categories || []).map((c) => `<button class="chip ${mf.cat === c.id ? "on" : ""}" data-c="${esc(c.id)}">${esc(c.name)}<b>${products.filter((p) => p.category === c.id).length}</b></button>`).join("")}</div>
    <div class="plist">${list.map((p, i) => `<div class="prow ${p.visible === false ? "hidden-p" : ""}" style="--i:${Math.min(i, 14)}">
      <img ${imgSrc(p.images?.[0] || "")} alt="">
      <div><div class="nm">${esc(p.name)}</div><div class="sb"><span>${esc(catName(p.category))}</span><span class="num">${p.type === "pizza" ? sizes().map((z) => usd(p.prices?.[z.id] || 0)).join(" · ") : usd(p.price)}</span>${p.available === false ? `<span class="low">Agotado hoy</span>` : ""}${p.visible === false ? "<span>Oculto</span>" : ""}</div></div>
      <div class="act"><label class="switch" title="Disponible hoy"><input type="checkbox" data-av="${esc(p.id)}" ${p.available !== false ? "checked" : ""} aria-label="Disponible hoy"><span class="tr"></span></label>
        ${isOwner() ? `<button class="icon-btn" data-edit="${esc(p.id)}" aria-label="Editar ${esc(p.name)}">${icon("edit")}</button>` : ""}</div></div>`).join("") || `<div class="empty-a">${icon("pizza")}<b>No hay productos</b></div>`}</div>
  </div>`;
  $("#newP", el) && ($("#newP", el).onclick = () => editProduct(null));
  $("#sortBtn", el) && ($("#sortBtn", el).onclick = () => { mf.sorting = true; viewMenu(el); });
  el.onclick = (e) => { const c = e.target.closest("[data-c]"); if (c) { mf.cat = c.dataset.c; return viewMenu(el); } const b = e.target.closest("[data-edit]"); if (b) editProduct(b.dataset.edit); };
  el.onchange = async (e) => { const v = e.target.closest("[data-av]"); if (!v) return; await db.write([{ col: "products", id: v.dataset.av, data: { available: v.checked, updatedAt: Date.now() }, merge: true }]); toast(v.checked ? "Disponible de nuevo" : "Marcado como agotado hoy"); };
}
function viewSort(el) {
  el.innerHTML = `<div class="content"><div class="card-a"><h2>Ordenar el menú</h2><p class="sub">Arrastra los productos al orden en que quieres que salgan dentro de cada categoría.</p>
    <div class="sortgrid" id="sg">${products.map((p, i) => `<div class="sortitem" data-id="${esc(p.id)}"><b class="num">${i + 1}</b><img ${imgSrc(p.images?.[0] || "")} alt=""><span>${esc(p.name)}</span></div>`).join("")}</div></div>
    <div class="toolbar" style="justify-content:flex-end"><button class="btn soft" id="sCancel">Cancelar</button><button class="btn red" id="sSave">Guardar orden</button></div></div>`;
  const renum = () => $$("#sg .sortitem b").forEach((b, i) => (b.textContent = i + 1));
  if (window.Sortable) Sortable.create($("#sg"), { animation: 220, delay: 120, delayOnTouchOnly: true, onEnd: renum });
  $("#sCancel").onclick = () => { mf.sorting = false; render(); };
  $("#sSave").onclick = async (e) => { e.target.classList.add("is-loading"); await db.reorderProducts($$("#sg .sortitem").map((x) => x.dataset.id)); mf.sorting = false; toast("Orden guardado"); render(); };
}
function editProduct(id) {
  const base = id ? products.find((p) => p.id === id) : null;
  const e = editing = base ? JSON.parse(JSON.stringify(base)) : { name: "", category: "pizzas", type: "pizza", prices: Object.fromEntries(sizes().map((z) => [z.id, ""])), price: "", description: "", images: [], ingredients: [], extras: (settings.ingredients || []).filter((i) => i.group !== "Especiales" || i.id === "borde").map((i) => i.id), halfHalf: true, badge: "", visible: true, available: true };
  e.ingredients ??= []; e.extras ??= []; e.prices ??= {};
  const sh = $("#sheet"), ings = settings.ingredients || [];
  const pick = (attr, sel) => `<div class="pick">${ings.map((g) => `<button type="button" data-${attr}="${esc(g.id)}" aria-pressed="${sel.includes(g.id)}"><i style="background:${esc(g.color)}"></i>${esc(g.name)}</button>`).join("")}</div>`;
  const paint = () => {
    const sc = $(".sheet-body", sh)?.scrollTop || 0;
    sh.innerHTML = `<div class="sheet-head"><h2>${base ? "Editar producto" : "Nuevo producto"}</h2><button class="icon-btn" data-close aria-label="Cerrar">${icon("x")}</button></div>
    <form class="sheet-body" id="pe" novalidate>
      <div class="block-a"><h3>Fotos</h3><p class="muted" style="margin:0">La primera es la que sale en el menú. Usa fotos cuadradas, con el mismo fondo y luz.</p><div class="imgs" id="imgs">${e.images.map((src, i) => `<div class="im" data-i="${i}"><img ${imgSrc(src)} alt=""><button type="button" data-rmimg="${i}" aria-label="Quitar foto">${icon("x", "xs")}</button></div>`).join("")}<label class="add">${icon("image")}<span>Agregar fotos</span><input type="file" accept="image/*" multiple hidden id="imgIn"></label></div></div>
      <div class="block-a"><h3>Información</h3>
        <label class="field"><span>Nombre</span><input class="input" name="name" value="${esc(e.name)}"></label>
        <div class="grid-f c2">
          <label class="field"><span>Categoría</span><select class="select" name="category">${(settings.categories || []).map((c) => `<option value="${esc(c.id)}" ${c.id === e.category ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></label>
          <label class="field"><span>Tipo</span><select class="select" name="type"><option value="pizza" ${e.type === "pizza" ? "selected" : ""}>Pizza (con tamaños e ingredientes)</option><option value="simple" ${e.type !== "pizza" ? "selected" : ""}>Producto con precio único</option></select></label>
        </div>
        <label class="field"><span>Descripción</span><textarea class="textarea" name="description">${esc(e.description || "")}</textarea></label>
        ${e.type === "pizza" ? `<div class="price3">${sizes().map((z) => `<label class="field"><span>${esc(z.name)} (USD)</span><input class="input" name="pr_${z.id}" type="number" step="0.5" min="0" inputmode="decimal" value="${esc(e.prices[z.id] ?? "")}"></label>`).join("")}</div>`
          : `<label class="field"><span>Precio (USD)</span><input class="input" name="price" type="number" step="0.5" min="0" inputmode="decimal" value="${esc(e.price ?? "")}"></label>`}
        <div class="grid-f c2"><label class="field"><span>Etiqueta (opcional)</span><input class="input" name="badge" value="${esc(e.badge || "")}" placeholder="La más pedida"></label>
          <div class="field"><span>Visibilidad</span><label class="switch" style="min-height:48px"><input type="checkbox" name="visible" ${e.visible !== false ? "checked" : ""}><span class="tr"></span>Visible en el menú</label></div></div>
      </div>
      ${e.type === "pizza" ? `<div class="block-a"><h3>Ingredientes que trae</h3><p class="muted" style="margin:0">El cliente los ve marcados y puede quitarlos.</p>${pick("ing", e.ingredients)}</div>
      <div class="block-a"><h3>Extras que puede agregar</h3><p class="muted" style="margin:0">Solo estos aparecen en “Agrégale”, con su precio según el tamaño.</p>
        <div class="toolbar"><button type="button" class="btn soft sm" data-all="1">Todos</button><button type="button" class="btn soft sm" data-all="0">Ninguno</button></div>${pick("ext", e.extras)}
        <label class="switch"><input type="checkbox" name="halfHalf" ${e.halfHalf !== false ? "checked" : ""}><span class="tr"></span>Permite mitad y mitad</label></div>` : ""}
    </form>
    <div class="sheet-foot">${base ? `<button class="btn badb" data-del>Eliminar</button>` : ""}<button class="btn red" data-save>Guardar producto</button></div>`;
    $(".sheet-body", sh).scrollTop = sc;
    $("#imgIn").onchange = async (ev) => { grab(); for (const f of ev.target.files) { try { e.images.push(await db.uploadImage(f)); } catch (err) { toast(err.message || "No se pudo subir la foto", "error"); } } paint(); };
  };
  const grab = () => {
    const f = $("#pe"); if (!f) return; const v = Object.fromEntries(new FormData(f));
    Object.assign(e, { name: v.name ?? e.name, category: v.category ?? e.category, description: v.description ?? e.description, badge: v.badge ?? e.badge, visible: !!v.visible });
    if ("type" in v) e.type = v.type;
    if ("price" in v) e.price = v.price;
    sizes().forEach((z) => { if (`pr_${z.id}` in v) e.prices[z.id] = v[`pr_${z.id}`]; });
    if (f.halfHalf) e.halfHalf = f.halfHalf.checked;
  };
  paint(); openSheet();
  sh.onchange = (ev) => { if (ev.target.name === "type") { grab(); paint(); } };
  sh.onclick = async (ev) => {
    if (ev.target.closest("[data-close]")) return closeSheet();
    const ri = ev.target.closest("[data-rmimg]"); if (ri) { grab(); e.images.splice(+ri.dataset.rmimg, 1); return paint(); }
    const ig = ev.target.closest("[data-ing]"); if (ig) { const k = ig.dataset.ing; e.ingredients = e.ingredients.includes(k) ? e.ingredients.filter((x) => x !== k) : [...e.ingredients, k]; ig.setAttribute("aria-pressed", e.ingredients.includes(k)); return; }
    const ex = ev.target.closest("[data-ext]"); if (ex) { const k = ex.dataset.ext; e.extras = e.extras.includes(k) ? e.extras.filter((x) => x !== k) : [...e.extras, k]; ex.setAttribute("aria-pressed", e.extras.includes(k)); return; }
    const al = ev.target.closest("[data-all]"); if (al) { grab(); e.extras = al.dataset.all === "1" ? ings.map((g) => g.id) : []; return paint(); }
    if (ev.target.closest("[data-del]")) { if (!confirm(`¿Eliminar “${base.name}”? No se puede deshacer.`)) return; await db.deleteProduct(base.id); toast("Producto eliminado"); return closeSheet(); }
    const sv = ev.target.closest("[data-save]"); if (!sv) return;
    grab();
    if (!e.name.trim()) return toast("Escribe el nombre", "error");
    if (e.type === "pizza" && sizes().some((z) => !(+e.prices[z.id] > 0))) return toast("Escribe el precio de cada tamaño", "error");
    if (e.type !== "pizza" && !(+e.price > 0)) return toast("Escribe un precio válido", "error");
    if (!e.images.length) return toast("Agrega al menos una foto", "error");
    const data = { name: e.name.trim(), category: e.category, type: e.type, description: (e.description || "").trim(), badge: (e.badge || "").trim(), visible: e.visible, available: e.available !== false, images: e.images, updatedAt: Date.now() };
    if (e.type === "pizza") Object.assign(data, { prices: Object.fromEntries(sizes().map((z) => [z.id, +e.prices[z.id]])), ingredients: e.ingredients, extras: e.extras, halfHalf: e.halfHalf !== false, price: 0 });
    else Object.assign(data, { price: +e.price, prices: {}, ingredients: [], extras: [] });
    sv.classList.add("is-loading");
    try {
      const pid = base?.id || "p-" + db.newId();
      if (!base) Object.assign(data, { order: Math.max(0, ...products.map((p) => p.order || 0)) + 1, createdAt: Date.now() });
      const r = await db.write([{ col: "products", id: pid, data, merge: !!base }]);
      toast(r?.pending ? "Guardado en este equipo: se enviará apenas haya conexión" : base ? "Producto actualizado" : "Producto creado"); closeSheet();
    } catch (err) { console.error(err); sv.classList.remove("is-loading"); toast(err.message || "No se pudo guardar", "error"); }
  };
}

// ───────── Ingredientes y Arma tu pizza ─────────
let ingDirty = false, ingDraft = null;
function viewIngredients(el) {
  ingDraft = JSON.parse(JSON.stringify({ ingredients: settings.ingredients || [], ingredientGroups: settings.ingredientGroups || [], builder: settings.builder || {} })); ingDirty = false; const ingOrig = JSON.parse(JSON.stringify(ingDraft));
  const d = ingDraft, owner = isOwner();
  const used = (id) => products.filter((p) => (p.ingredients || []).includes(id)).length;
  el.innerHTML = `<div class="content">
    <section class="card-a"><h2>Ingredientes</h2><p class="sub">Apágalos cuando se acaben: desaparecen de “Agrégale” y de “Arma tu pizza” al instante. Los precios son por tamaño.</p>
      ${d.ingredientGroups.map((g) => `<h3 class="sec-h" style="margin-top:14px">${esc(g)}</h3>
        <div class="ing-row ing-head"><span></span><span>Nombre</span><span class="pz">${sizes().map((z) => `<span>${esc(z.name)}</span>`).join("")}</span><span>Hay</span><span></span></div>
        ${d.ingredients.map((x, i) => x.group !== g ? "" : `<div class="ing-row" data-i="${i}">
          <input type="color" value="${esc(x.color || "#cccccc")}" data-f="color" aria-label="Color de ${esc(x.name)}" ${owner ? "" : "disabled"}>
          <input class="input" value="${esc(x.name)}" data-f="name" aria-label="Nombre" ${owner ? "" : "disabled"}>
          <span class="pz">${sizes().map((z) => `<input class="input num" type="number" step="0.05" min="0" inputmode="decimal" value="${esc(x.price?.[z.id] ?? 0)}" data-f="price.${z.id}" aria-label="Precio ${esc(z.name)}" ${owner ? "" : "disabled"}>`).join("")}</span>
          <label class="switch" title="Disponible"><input type="checkbox" data-av="${i}" ${x.available !== false ? "checked" : ""} aria-label="Disponible"><span class="tr"></span></label>
          ${owner ? `<button class="icon-btn" data-rmi="${i}" aria-label="Eliminar ${esc(x.name)}" title="${used(x.id) ? `Lo usan ${used(x.id)} pizza(s)` : "Eliminar"}">${icon("trash", "sm")}</button>` : "<span></span>"}</div>`).join("")}`).join("")}
      ${owner ? `<form class="grid-f c3" id="newIng" style="margin-top:18px;align-items:end">
        <label class="field"><span>Nuevo ingrediente</span><input class="input" name="name" placeholder="Ej. Salami"></label>
        <label class="field"><span>Grupo</span><select class="select" name="group">${d.ingredientGroups.map((g) => `<option>${esc(g)}</option>`).join("")}</select></label>
        <button class="btn soft sm">${icon("plus", "sm")}Agregar</button></form>` : ""}
    </section>
    ${owner ? `<section class="card-a"><h2>Arma tu pizza</h2><p class="sub">El cliente elige tamaño y los ingredientes que quiera de la lista de arriba. Paga la base más cada ingrediente.</p>
      <label class="switch"><input type="checkbox" data-b="enabled" ${d.builder.enabled !== false ? "checked" : ""}><span class="tr"></span>Mostrar “Arma tu pizza” en el menú</label>
      <div class="grid-f c2" style="margin-top:12px"><label class="field"><span>Nombre</span><input class="input" data-b="name" value="${esc(d.builder.name || "Arma tu pizza")}"></label><label class="field"><span>Máximo de ingredientes</span><input class="input" type="number" min="1" max="20" data-b="max" value="${esc(d.builder.max ?? 8)}"></label></div>
      <label class="field"><span>Descripción</span><input class="input" data-b="description" value="${esc(d.builder.description || "")}"></label>
      <h3 class="sec-h" style="margin-top:14px">Precio de la base (masa, salsa y mozzarella)</h3>
      <div class="price3">${sizes().map((z) => `<label class="field"><span>${esc(z.name)} (USD)</span><input class="input" type="number" step="0.5" min="0" data-b="base.${z.id}" value="${esc(d.builder.base?.[z.id] ?? 0)}"></label>`).join("")}</div></section>` : ""}
    <div class="save-bar" id="saveBar"><span>Tienes cambios sin guardar</span><div style="display:flex;gap:8px"><button class="btn soft sm" id="discard">Descartar</button><button class="btn red sm" id="saveI">Guardar</button></div></div>
  </div>`;
  const mark = () => { ingDirty = true; $("#saveBar").classList.add("on"); };
  const save = async (msg = "Cambios guardados") => { const b = $("#saveI"); b?.classList.add("is-loading"); try { const patch = changedKeys(ingOrig, ingDraft); if (Object.keys(patch).length) await db.saveSettings(patch); ingDirty = false; toast(msg); render(); } catch (err) { console.error(err); toast("No se pudo guardar", "error"); b?.classList.remove("is-loading"); } };
  el.oninput = (e) => {
    const t = e.target, row = t.closest("[data-i]");
    if (row && t.dataset.f) { const x = d.ingredients[+row.dataset.i]; if (t.dataset.f.startsWith("price.")) (x.price ??= {})[t.dataset.f.slice(6)] = +t.value || 0; else x[t.dataset.f] = t.value; mark(); }
    if (t.dataset.b) { const k = t.dataset.b; if (k.startsWith("base.")) (d.builder.base ??= {})[k.slice(5)] = +t.value || 0; else d.builder[k] = t.type === "checkbox" ? t.checked : t.type === "number" ? +t.value : t.value; mark(); }
  };
  el.onchange = async (e) => {
    const av = e.target.closest("[data-av]");
    if (av) { d.ingredients[+av.dataset.av].available = av.checked; if (!ingDirty) await save(av.checked ? "Ingrediente disponible" : "Ingrediente agotado: ya no se puede pedir"); else mark(); return; }
    el.oninput(e);
  };
  el.onclick = async (e) => {
    const rm = e.target.closest("[data-rmi]");
    if (rm) { const x = d.ingredients[+rm.dataset.rmi]; const n = used(x.id); if (!confirm(n ? `${x.name} lo usan ${n} pizza(s). Si lo eliminas, se quita de esas pizzas. ¿Eliminar?` : `¿Eliminar ${x.name}?`)) return; d.ingredients.splice(+rm.dataset.rmi, 1); await save("Ingrediente eliminado"); const ops = products.filter((p) => (p.ingredients || []).includes(x.id) || (p.extras || []).includes(x.id)).map((p) => ({ col: "products", id: p.id, data: { ingredients: (p.ingredients || []).filter((y) => y !== x.id), extras: (p.extras || []).filter((y) => y !== x.id), updatedAt: Date.now() }, merge: true })); if (ops.length) await db.write(ops); return; }
    if (e.target.closest("#discard")) { ingDirty = false; return render(); }
    if (e.target.closest("#saveI")) return save();
  };
  const ni = $("#newIng"); if (ni) ni.onsubmit = async (e) => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(ni)); if (!f.name.trim()) return toast("Escribe el nombre", "error");
    let id = slug(f.name) || "ing"; while (d.ingredients.some((x) => x.id === id)) id += "-2";
    d.ingredients.push({ id, name: f.name.trim(), group: f.group, price: Object.fromEntries(sizes().map((z, i) => [z.id, [1, 1.5, 2][i] ?? 1])), available: true, color: "#D7192A" });
    await save("Ingrediente agregado. Revisa sus precios.");
  };
}

// ───────── Clientes ─────────
function viewCustomers(el) {
  const map = new Map();
  orders.filter((o) => o.customer?.phone && o.status !== "cancelado").forEach((o) => {
    const k = o.customer.phone.replace(/\D/g, ""); const c = map.get(k) || { name: o.customer.name, phone: o.customer.phone, n: 0, total: 0, last: 0, fav: {} };
    c.n++; c.total += o.pricing.total; c.last = Math.max(c.last, o.createdAt); o.items.forEach((i) => (c.fav[i.name] = (c.fav[i.name] || 0) + i.qty)); map.set(k, c);
  });
  const list = [...map.values()].sort((a, b) => b.last - a.last);
  el.innerHTML = `<div class="content">
    <section class="card-a"><h2>Clientes</h2><p class="sub">Todos los que han pedido por la web, con lo que más piden. Úsalo para promos por WhatsApp.</p>
      <div class="olist">${list.map((c) => { const fav = Object.entries(c.fav).sort((a, b) => b[1] - a[1])[0]; return `<a class="orow" href="${waLink(waPhone(c.phone), `Hola ${c.name.split(" ")[0]}, te escribimos de ${settings.storeName} 🍕`)}" target="_blank" rel="noopener">
        <span class="no">${esc(c.name)}<small>${esc(c.phone)}</small></span><span class="amt num">${usd(c.total)}</span><span class="who">${c.n} pedido${c.n > 1 ? "s" : ""}</span>
        <span class="meta"><span>${icon("heart")}${esc(fav?.[0] || "")}</span><span>${icon("clock")}${ago(c.last)}</span></span></a>`; }).join("") || `<div class="empty-a">${icon("user")}<b>Aún no hay clientes</b><span>Aparecen aquí al hacer su primer pedido.</span></div>`}</div></section>
  </div>`;
}

// ───────── Ofertas, cupones y banners ─────────
function viewOffers(el) {
  const offers = settings.offers || [], banners = settings.banners || [];
  el.innerHTML = `<div class="content">
    <section class="card-a"><h2>Combos automáticos</h2><p class="sub">Precio especial al llevar varias unidades de una categoría, por ejemplo 2 entradas por $6. Se aplica solo en el pedido.</p>
      <div class="set-list">${offers.map((o, i) => `<div class="offer-item"><div><b>${esc(o.name)}</b><small>${o.qty} de ${esc(o.categoryId ? catName(o.categoryId) : "cualquier categoría")} por ${usd(o.price)}</small></div>
        <div class="act"><label class="switch"><input type="checkbox" data-of-on="${i}" ${o.active ? "checked" : ""} aria-label="Activo"><span class="tr"></span></label><button class="icon-btn" data-of-rm="${i}" aria-label="Eliminar combo">${icon("trash", "sm")}</button></div></div>`).join("") || `<p class="muted">No hay combos.</p>`}</div>
      <form class="grid-f c3" id="ofF" style="margin-top:14px;align-items:end">
        <label class="field"><span>Nombre</span><input class="input" name="name" placeholder="2 entradas por $6"></label>
        <label class="field"><span>Categoría</span><select class="select" name="categoryId"><option value="">Cualquiera</option>${(settings.categories || []).map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join("")}</select></label>
        <div class="grid-f c2"><label class="field"><span>Unidades</span><input class="input" name="qty" type="number" min="2" value="2"></label><label class="field"><span>Precio total</span><input class="input" name="price" type="number" min="0" step="0.5"></label></div>
        <button class="btn sm red" style="grid-column:1/-1;justify-self:start">${icon("plus", "sm")}Agregar combo</button></form></section>
    <section class="card-a"><h2>Cupones</h2><p class="sub">Códigos que el cliente escribe en su pedido. Compártelos en historias o con clientes frecuentes.</p>
      <div class="set-list">${coupons.map((c) => `<div class="offer-item"><div><b class="num">${esc(c.code)}</b><small>${c.type === "percent" ? `${c.value}%` : usd(c.value)} de descuento${c.min ? ` · desde ${usd(c.min)}` : ""} · usado ${c.uses || 0} ${c.uses === 1 ? "vez" : "veces"}</small></div>
        <div class="act"><label class="switch"><input type="checkbox" data-cp-on="${esc(c.code)}" ${c.active ? "checked" : ""} aria-label="Activo"><span class="tr"></span></label><button class="icon-btn" data-cp-rm="${esc(c.code)}" aria-label="Eliminar cupón">${icon("trash", "sm")}</button></div></div>`).join("") || `<p class="muted">No hay cupones.</p>`}</div>
      <form class="grid-f c3" id="cpF" style="margin-top:14px;align-items:end">
        <label class="field"><span>Código</span><input class="input" name="code" placeholder="ROMANA10" style="text-transform:uppercase"></label>
        <div class="grid-f c2"><label class="field"><span>Tipo</span><select class="select" name="type"><option value="percent">%</option><option value="fixed">USD</option></select></label><label class="field"><span>Valor</span><input class="input" name="value" type="number" min="0" step="0.5"></label></div>
        <label class="field"><span>Pedido mínimo (USD)</span><input class="input" name="min" type="number" min="0" step="0.5" value="0"></label>
        <button class="btn sm red" style="grid-column:1/-1;justify-self:start">${icon("plus", "sm")}Crear cupón</button></form></section>
    <section class="card-a"><h2>Banners del menú</h2><p class="sub">Salen arriba del menú. Si hay varios activos, rotan cada día.</p>
      <div class="set-list">${banners.map((b, i) => `<div class="offer-item banner-prev"><img ${imgSrc(b.image)} alt=""><div><b>${esc(b.title)}</b><small>${esc(b.subtitle || "")} · ${esc(b.category ? catName(b.category) : "Todo")}</small></div>
        <div class="act"><label class="switch"><input type="checkbox" data-bn-on="${i}" ${b.active ? "checked" : ""} aria-label="Activo"><span class="tr"></span></label><button class="icon-btn" data-bn-rm="${i}" aria-label="Eliminar banner">${icon("trash", "sm")}</button></div></div>`).join("") || `<p class="muted">No hay banners.</p>`}</div>
      <form class="grid-f c2" id="bnF" style="margin-top:14px;align-items:end">
        <label class="field"><span>Título</span><input class="input" name="title" placeholder="Promo Loca"></label>
        <label class="field"><span>Texto</span><input class="input" name="subtitle" placeholder="2 pizzas medianas por $18"></label>
        <label class="field"><span>Lleva a la categoría</span><select class="select" name="category"><option value="">Todo el menú</option>${(settings.categories || []).map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join("")}</select></label>
        <label class="field"><span>Imagen</span><input class="input" name="image" type="file" accept="image/*" style="padding:10px"></label>
        <button class="btn sm red" style="grid-column:1/-1;justify-self:start">${icon("plus", "sm")}Agregar banner</button></form></section>
  </div>`;
  const saveOffers = (a) => db.saveSettings({ offers: a }), saveBanners = (a) => db.saveSettings({ banners: a });
  $("#ofF").onsubmit = async (ev) => { ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target)); if (!f.name.trim() || !(+f.price > 0) || !(+f.qty >= 2)) return toast("Completa nombre, unidades (2 o más) y precio", "error"); await saveOffers([...offers, { id: "o" + Date.now(), name: f.name.trim(), type: "bundle", qty: +f.qty, price: +f.price, categoryId: f.categoryId, active: true }]); toast("Combo creado"); };
  $("#cpF").onsubmit = async (ev) => { ev.preventDefault(); const f = Object.fromEntries(new FormData(ev.target)); if (!f.code.trim() || !(+f.value > 0)) return toast("Completa código y valor", "error"); if (f.type === "percent" && +f.value > 90) return toast("El porcentaje no puede pasar de 90%", "error"); await db.saveCoupon({ code: f.code, type: f.type, value: +f.value, min: +f.min || 0, active: true }); coupons = await db.listCoupons(); toast("Cupón creado"); render(); };
  $("#bnF").onsubmit = async (ev) => {
    ev.preventDefault(); const fd = new FormData(ev.target), file = fd.get("image");
    if (!fd.get("title").trim()) return toast("Escribe un título", "error"); if (!file || !file.size) return toast("Elige una imagen", "error");
    const b = ev.target.querySelector(".btn"); b.classList.add("is-loading");
    try { const image = await db.uploadImage(file); await saveBanners([...banners, { id: "b" + Date.now(), image, title: fd.get("title").trim(), subtitle: fd.get("subtitle").trim(), category: fd.get("category"), active: true }]); toast("Banner agregado"); } catch (err) { toast(err.message || "No se pudo subir la imagen", "error"); b.classList.remove("is-loading"); }
  };
  el.onchange = async (ev) => {
    const t = ev.target;
    if (t.dataset.ofOn) { const a = [...offers]; a[+t.dataset.ofOn] = { ...a[+t.dataset.ofOn], active: t.checked }; await saveOffers(a); }
    if (t.dataset.bnOn) { const a = [...banners]; a[+t.dataset.bnOn] = { ...a[+t.dataset.bnOn], active: t.checked }; await saveBanners(a); }
    if (t.dataset.cpOn) { const c = coupons.find((x) => x.code === t.dataset.cpOn); await db.saveCoupon({ ...c, active: t.checked }); coupons = await db.listCoupons(); }
  };
  el.onclick = async (ev) => {
    const o = ev.target.closest("[data-of-rm]"); if (o && confirm("¿Eliminar este combo?")) { await saveOffers(offers.filter((_, i) => i !== +o.dataset.ofRm)); toast("Combo eliminado"); }
    const b = ev.target.closest("[data-bn-rm]"); if (b && confirm("¿Eliminar este banner?")) { await saveBanners(banners.filter((_, i) => i !== +b.dataset.bnRm)); toast("Banner eliminado"); }
    const c = ev.target.closest("[data-cp-rm]"); if (c && confirm(`¿Eliminar el cupón ${c.dataset.cpRm}?`)) { await db.deleteCoupon(c.dataset.cpRm); coupons = await db.listCoupons(); toast("Cupón eliminado"); render(); }
  };
}

// ───────── Ajustes ─────────
let dirty = false, draft = null;
const aj = { section: "general" };
const SECTIONS = { general: "General", horario: "Horario", pagos: "Pagos y entregas", mesas: "Mesas y QR", mensajes: "Mensajes", usuarios: "Usuarios" };
function viewSettings(el) {
  draft = JSON.parse(JSON.stringify(settings)); dirty = false; const orig = JSON.parse(JSON.stringify(settings));
  const s = draft, pay = s.payments || {}, sh = s.shipping || {};
  sh.delivery ??= { enabled: true, zones: [] }; sh.retiro ??= { enabled: true }; sh.mesa ??= { enabled: true, tables: 10 };
  const sec = (k, html) => `<div class="sec" data-sec="${k}" ${aj.section === k ? "" : "hidden"}>${html}</div>`;
  const inp = (path, label, val, type = "text", extra = "") => `<label class="field"><span>${label}</span><input class="input" data-p="${path}" type="${type}" value="${esc(val ?? "")}" ${extra}></label>`;
  const payFields = { pagomovil: [["bank", "Banco"], ["phone", "Teléfono"], ["id", "Cédula / RIF"], ["holder", "Titular"]], transferencia: [["bank", "Banco"], ["account", "Número de cuenta"], ["holder", "Titular"], ["id", "Cédula / RIF"]], zelle: [["email", "Correo Zelle"], ["holder", "Titular"]], binance: [["payId", "Binance Pay ID"], ["email", "Correo"]], punto: [["note", "Mensaje para el cliente"]], efectivo: [["note", "Mensaje para el cliente"]] };
  const tplNames = { order: "Mensaje del cliente al hacer el pedido", aprobado: "Pedido confirmado", rechazado: "Pago no verificado", en_camino: "En camino", listo: "Listo para retirar", entregado: "Agradecimiento" };
  const PH = ["cliente", "numero", "total", "totalBs", "productos", "metodo", "referencia", "entrega"];
  const base = location.href.split("#")[0].replace(/admin\.html$/, "index.html");
  el.innerHTML = `<div class="content">
    <div class="subnav">${Object.entries(SECTIONS).map(([k, v]) => `<button class="chip ${aj.section === k ? "on" : ""}" data-sec-tab="${k}">${v}</button>`).join("")}</div>
    ${sec("general", `
    <section class="card-a"><h2>Tasa BCV</h2><p class="sub">Los precios en bolívares del menú, la caja y los mensajes se calculan con esta tasa.</p>
      <div class="rate-box">${inp("bcvRate", "Bs. por dólar", s.bcvRate, "number", 'step="0.01" min="0" inputmode="decimal"')}<span class="muted" style="padding-bottom:14px">Revisada ${s.rateUpdatedAt ? ago(s.rateUpdatedAt) : "—"}${s.rateSource ? " · " + esc(s.rateSource) : ""}</span></div>
      <div class="toolbar"><label class="switch"><input type="checkbox" data-p="rateAuto" ${s.rateAuto !== false ? "checked" : ""}><span class="tr"></span>Actualizar sola con la tasa oficial (cada 4 horas, con el panel abierto)</label><button class="btn soft sm" id="rateNow">${icon("refresh", "sm")}Consultar ahora</button></div></section>
    <section class="card-a"><h2>Negocio</h2><p class="sub">Datos que aparecen en el menú y en los mensajes.</p>
      <div class="grid-f c2">${inp("storeName", "Nombre", s.storeName)}${inp("tagline", "Frase", s.tagline)}
        ${inp("whatsapp", "WhatsApp que recibe los pedidos (con código de país)", s.whatsapp, "tel", 'placeholder="584121234567"')}${inp("instagram", "Instagram", s.instagram)}
        ${inp("address", "Dirección", s.address)}${inp("prepTime", "Tiempo de preparación", s.prepTime)}
        ${inp("mapsUrl", "Enlace de Google Maps", s.mapsUrl, "url")}${inp("reviewsUrl", "Enlace para dejar reseña en Google", s.reviewsUrl, "url")}</div></section>
    <section class="card-a"><h2>Tamaños</h2><p class="sub">Los mismos para todas las pizzas.</p>
      <div class="grid-f c3">${(s.sizes || []).map((z, i) => `<div class="set-row">${inp(`sizes.${i}.name`, "Nombre", z.name)}${inp(`sizes.${i}.detail`, "Detalle", z.detail)}</div>`).join("")}</div></section>
    <section class="card-a"><h2>Categorías</h2><p class="sub">Arrastra para cambiar el orden del menú.</p>
      <div class="set-list" id="catList">${(s.categories || []).map((c, i) => `<div class="cat-row" data-ci="${i}"><span class="h">${icon("drag", "sm")}</span><input class="input" data-cat="${i}" value="${esc(c.name)}" aria-label="Nombre de la categoría"><button class="icon-btn" data-rmcat="${i}" aria-label="Eliminar categoría">${icon("trash", "sm")}</button></div>`).join("")}</div>
      <button class="btn soft sm" id="addCat" style="margin-top:12px">${icon("plus", "sm")}Agregar categoría</button></section>
    <section class="card-a"><h2>Copia de seguridad</h2><p class="sub">Descarga un archivo con el menú, los ajustes, los cupones y los pedidos. Guárdalo en tu computadora o Drive una vez por semana.</p><button class="btn soft sm" id="backup">${icon("download", "sm")}Descargar copia</button></section>
    ${DEMO ? `<section class="card-a"><h2>Modo demo</h2><p class="sub">Borra los pedidos y vuelve al menú de ejemplo en este navegador.</p><button class="btn badb sm" id="resetDemo">Reiniciar datos de prueba</button></section>` : ""}`)}
    ${sec("horario", `
    <section class="card-a"><h2>Horario de atención</h2><p class="sub">Fuera de este horario el menú se ve, y los clientes pueden dejar su pedido programado. Con el botón de arriba puedes abrir o cerrar a mano.</p>
      <div class="set-list">${(s.schedule || []).slice().sort((a, b) => ((a.day + 6) % 7) - ((b.day + 6) % 7)).map((d) => { const i = s.schedule.indexOf(d); return `<div class="mini-row" style="grid-template-columns:110px auto 1fr 1fr;align-items:center"><b>${esc(d.name)}</b><label class="switch"><input type="checkbox" data-p="schedule.${i}.open" ${d.open ? "checked" : ""} aria-label="Abre el ${esc(d.name)}"><span class="tr"></span></label><input class="input" type="time" data-p="schedule.${i}.from" value="${esc(d.from)}" aria-label="Abre"><input class="input" type="time" data-p="schedule.${i}.to" value="${esc(d.to)}" aria-label="Cierra"></div>`; }).join("")}</div></section>`)}
    ${sec("pagos", `
    <section class="card-a"><h2>Métodos de pago</h2><p class="sub">Activa los que aceptas y escribe los datos que verá el cliente.</p>
      <div class="set-list">${Object.entries(payFields).map(([k, fs]) => `<div class="set-row">
        <div class="set-row-h"><span class="left">${icon(PAY_METHODS[k].icon)}${PAY_METHODS[k].label}</span><label class="switch"><input type="checkbox" data-p="payments.${k}.enabled" ${pay[k]?.enabled ? "checked" : ""} aria-label="Activar ${PAY_METHODS[k].label}"><span class="tr"></span></label></div>
        <div class="grid-f c2">${fs.map(([f, l]) => inp(`payments.${k}.${f}`, l, pay[k]?.[f])).join("")}</div></div>`).join("")}</div></section>
    <section class="card-a"><h2>Delivery</h2><p class="sub">Zonas con su costo, pedido mínimo y desde cuánto es gratis.</p>
      <label class="switch"><input type="checkbox" data-p="shipping.delivery.enabled" ${sh.delivery.enabled ? "checked" : ""}><span class="tr"></span>Ofrecer delivery</label>
      <div class="grid-f c2" style="margin:12px 0">${inp("shipping.delivery.min", "Pedido mínimo (USD)", sh.delivery.min ?? 0, "number", 'step="0.5" min="0"')}${inp("shipping.delivery.freeFrom", "Delivery gratis desde (USD, 0 = nunca)", sh.delivery.freeFrom ?? 0, "number", 'step="0.5" min="0"')}</div>
      <div class="set-list" id="zones">${(sh.delivery.zones || []).map((z, i) => `<div class="mini-row"><input class="input" data-z="${i}" data-zf="name" value="${esc(z.name)}" aria-label="Zona"><input class="input" data-z="${i}" data-zf="cost" type="number" step="0.5" min="0" value="${esc(z.cost)}" aria-label="Costo USD"><button class="icon-btn" data-rmz="${i}" aria-label="Quitar zona">${icon("trash", "sm")}</button></div>`).join("")}</div>
      <button class="btn soft sm" id="addZone" style="margin-top:10px">${icon("plus", "sm")}Agregar zona</button></section>
    <section class="card-a"><h2>Retiro en el local</h2><label class="switch"><input type="checkbox" data-p="shipping.retiro.enabled" ${sh.retiro.enabled ? "checked" : ""}><span class="tr"></span>Permitir retiro</label>${inp("shipping.retiro.note", "Mensaje", sh.retiro.note)}</section>`)}
    ${sec("mesas", `
    <section class="card-a"><h2>Pedidos desde la mesa</h2><p class="sub">Imprime un QR por mesa con su enlace. El pedido llega a Cocina marcado con el número de mesa y se cobra al final.</p>
      <label class="switch"><input type="checkbox" data-p="shipping.mesa.enabled" ${sh.mesa.enabled ? "checked" : ""}><span class="tr"></span>Activar pedidos en el local</label>
      <div class="grid-f c2" style="margin:12px 0">${inp("shipping.mesa.tables", "Cantidad de mesas", sh.mesa.tables ?? 10, "number", 'min="1" max="99"')}${inp("shipping.mesa.note", "Mensaje", sh.mesa.note)}</div>
      <div class="qrs">${Array.from({ length: Math.min(99, +sh.mesa.tables || 0) }, (_, i) => `<div class="offer-item"><div><b>Mesa ${i + 1}</b><small>${esc(base)}#/mesa/${i + 1}</small></div><button class="copy" data-copy="${esc(base)}#/mesa/${i + 1}">${icon("copy")}Copiar</button></div>`).join("")}</div>
      <p class="muted">Pega cada enlace en un generador de códigos QR para imprimirlo.</p></section>`)}
    ${sec("mensajes", `
    <section class="card-a"><h2>Mensajes de WhatsApp</h2><p class="sub">Toca una variable para copiarla. Se reemplaza sola al enviar.</p>
      <div class="ph" style="margin-bottom:14px">${PH.map((p) => `<code data-ph="{${p}}">{${p}}</code>`).join("")}</div>
      <div class="grid-f">${Object.entries(tplNames).map(([k, l]) => `<label class="field"><span>${l}</span><textarea class="textarea" data-p="templates.${k}" rows="${k === "order" ? 7 : 3}">${esc(s.templates?.[k] || "")}</textarea></label>`).join("")}</div></section>`)}
    ${sec("usuarios", `
    <section class="card-a"><h2>Usuarios</h2><p class="sub"><b>Administrador</b>: todo. <b>Cajero</b>: cocina, pedidos, caja, menú e ingredientes (no ve ventas ni ajustes). <b>Cocina</b>: solo la pantalla de cocina.</p>
      <div class="set-list">${users.map((u) => `<div class="offer-item"><div><b>${esc(u.name || u.email)}</b><small>${esc(u.email || "")}${u.id === user.uid ? " · tú" : ""}</small></div>
        <div class="act"><select class="select" data-urole="${esc(u.id)}" style="min-height:38px" ${u.id === user.uid ? "disabled" : ""}>${Object.entries(ROLES).map(([r, l]) => `<option value="${r}" ${(u.role || "admin") === r ? "selected" : ""}>${l}</option>`).join("")}</select>
        ${u.id === user.uid ? "" : `<label class="switch" title="Acceso activo"><input type="checkbox" data-uon="${esc(u.id)}" ${u.disabled ? "" : "checked"}><span class="tr"></span></label>`}</div></div>`).join("")}</div>
      <form class="grid-f c2" id="uF" style="margin-top:14px;align-items:end">
        <label class="field"><span>Nombre</span><input class="input" name="name" required></label>
        <label class="field"><span>Correo</span><input class="input" name="email" type="email" required autocomplete="off"></label>
        <label class="field"><span>Contraseña (mín. 6)</span><input class="input" name="password" type="password" minlength="6" required autocomplete="new-password"></label>
        <label class="field"><span>Rol</span><select class="select" name="role"><option value="cajero">Cajero</option><option value="cocina">Cocina</option><option value="admin">Administrador</option></select></label>
        <button class="btn sm red" style="grid-column:1/-1;justify-self:start">${icon("plus", "sm")}Crear usuario</button></form></section>`)}
    <div class="save-bar" id="saveBar"><span>Tienes cambios sin guardar</span><div style="display:flex;gap:8px"><button class="btn soft sm" id="discard">Descartar</button><button class="btn red sm" id="saveS">Guardar</button></div></div>
  </div>`;
  const mark = () => { dirty = true; $("#saveBar").classList.add("on"); };
  const setPath = (path, val) => { const ks = path.split("."); let o = draft; ks.slice(0, -1).forEach((k) => (o = o[k] ??= {})); o[ks.at(-1)] = val; };
  el.oninput = (ev) => {
    const t = ev.target;
    if (t.dataset.p) { setPath(t.dataset.p, t.type === "checkbox" ? t.checked : t.type === "number" ? +t.value : t.value); if (t.dataset.p === "bcvRate") draft.rateUpdatedAt = Date.now(); mark(); }
    if (t.dataset.cat !== undefined) { draft.categories[+t.dataset.cat].name = t.value; mark(); }
    if (t.dataset.z !== undefined) { draft.shipping.delivery.zones[+t.dataset.z][t.dataset.zf] = t.dataset.zf === "cost" ? +t.value : t.value; mark(); }
  };
  el.onchange = el.oninput;
  el.onclick = async (ev) => {
    const ph = ev.target.closest("[data-ph]"); if (ph) return copyText(ph.dataset.ph, `${ph.dataset.ph} copiado`);
    const cp = ev.target.closest("[data-copy]"); if (cp) return copyText(cp.dataset.copy, "Enlace copiado");
    if (ev.target.closest("#addCat")) { const name = prompt("Nombre de la nueva categoría"); if (name?.trim()) { let id = slug(name) || "cat"; while (draft.categories.some((c) => c.id === id)) id += "-2"; draft.categories.push({ id, name: name.trim() }); await commit("Categoría agregada"); } return; }
    const rc = ev.target.closest("[data-rmcat]"); if (rc) { const c = draft.categories[+rc.dataset.rmcat]; const n = products.filter((p) => p.category === c.id).length; if (n) return toast(`“${c.name}” tiene ${n} productos. Muévelos a otra categoría primero.`, "error"); if (confirm(`¿Eliminar la categoría “${c.name}”?`)) { draft.categories.splice(+rc.dataset.rmcat, 1); await commit("Categoría eliminada"); } return; }
    if (ev.target.closest("#addZone")) { draft.shipping.delivery.zones.push({ name: "Nueva zona", cost: 0 }); await commit(); return; }
    const rz = ev.target.closest("[data-rmz]"); if (rz) { draft.shipping.delivery.zones.splice(+rz.dataset.rmz, 1); await commit("Zona eliminada"); return; }
    if (ev.target.closest("#discard")) { dirty = false; render(); return; }
    if (ev.target.closest("#saveS")) { await commit("Ajustes guardados"); return; }
    if (ev.target.closest("#backup")) {
      const b = ev.target.closest("#backup"); b.classList.add("is-loading");
      try {
        const data = { app: "romana-pizza", exportedAt: new Date().toISOString(), settings, products, coupons: await db.listCoupons(), orders };
        const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: "application/json" }));
        const a = Object.assign(document.createElement("a"), { href: url, download: `romana-pizza-respaldo-${new Date().toISOString().slice(0, 10)}.json` });
        document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
        toast("Copia descargada");
      } catch (err) { console.error(err); toast("No se pudo crear la copia", "error"); }
      b.classList.remove("is-loading"); return;
    }
    if (ev.target.closest("#resetDemo") && confirm("¿Borrar todos los pedidos y volver al menú de ejemplo en este navegador?")) db.resetDemo();
    const tab = ev.target.closest("[data-sec-tab]"); if (tab) { aj.section = tab.dataset.secTab; $$(".sec", el).forEach((x) => (x.hidden = x.dataset.sec !== aj.section)); $$("[data-sec-tab]", el).forEach((x) => x.classList.toggle("on", x === tab)); return; }
    if (ev.target.closest("#rateNow")) { const b = ev.target.closest("#rateNow"); b.classList.add("is-loading"); try { const r = await fetchBcvRate(); await db.saveSettings({ bcvRate: r.rate, rateUpdatedAt: Date.now(), rateSource: "BCV (DolarAPI) " + r.date.slice(0, 10) }); toast(`Tasa actualizada: ${bsRaw(r.rate)}`); } catch { toast("No se pudo consultar la tasa. Escríbela a mano.", "error"); } b.classList.remove("is-loading"); return; }
  };
  el.addEventListener("change", async (ev) => {
    const r = ev.target.closest("[data-urole]"); if (r) { await db.write([{ col: "admins", id: r.dataset.urole, data: { role: r.value }, merge: true }]); toast("Rol actualizado"); }
    const on = ev.target.closest("[data-uon]"); if (on) { await db.write([{ col: "admins", id: on.dataset.uon, data: { disabled: !on.checked }, merge: true }]); toast(on.checked ? "Acceso activado" : "Acceso desactivado"); }
  });
  const uf = $("#uF");
  if (uf) uf.onsubmit = async (ev) => { ev.preventDefault(); const f = Object.fromEntries(new FormData(uf)); const b = uf.querySelector(".btn"); b.classList.add("is-loading"); try { await db.createUser(f); toast(`Usuario ${f.email} creado`); uf.reset(); } catch (err) { toast(err.message, "error"); } b.classList.remove("is-loading"); };
  async function commit(msg) {
    const b = $("#saveS"); b?.classList.add("is-loading");
    try { const patch = changedKeys(orig, draft); if (Object.keys(patch).length) await db.saveSettings(patch); dirty = false; if (msg) toast(msg); render(); }
    catch (err) { console.error(err); toast("No se pudieron guardar los ajustes", "error"); b?.classList.remove("is-loading"); }
  }
  if (window.Sortable && $("#catList")) Sortable.create($("#catList"), { handle: ".h", animation: 200, onEnd: () => { draft.categories = $$("#catList .cat-row").map((r) => draft.categories[+r.dataset.ci]); commit("Orden de categorías guardado"); } });
}

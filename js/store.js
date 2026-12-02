// Romana Pizza · menú y pedidos
import { getDB } from "./db.js";
import { DEMO } from "./config.js";
import { seedUpsell } from "./seed.js";
import {
  $, $$, esc, imgSrc, usd, bs, bsRaw, icon, brandHTML, fill, waLink, priceCart, toast, copyText, reduceMotion, dateTime,
  PAY_METHODS, DELIVERY, STATUS, flowFor, BUILD_ID, ingById, sizeName, unitPrice, lineDetail, openState
} from "./util.js";

const app = $("#app");
let db, settings = null, products = [], ready = false;
const S = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
};
let cart = S.get("rp_cart", []);
let couponCode = S.get("rp_coupon", ""), coupon = null;
let mode = S.get("rp_mode", "delivery"), table = S.get("rp_table", "");
let lastRoute = "", catalogScroll = 0, sheetPushed = false;
const co = { step: 1, customer: S.get("rp_customer", { name: "", phone: "", idDoc: "" }), delivery: { type: "" }, payment: { method: "" }, notes: "", when: "" };
const AL_FINAL = { label: "Pagar al final", icon: "cash", currency: "usd", needsRef: false };
const payMeta = (k) => (k === "al_final" ? AL_FINAL : PAY_METHODS[k]);

// ───────── Shell ─────────
$$("[data-icon]").forEach((el) => (el.outerHTML = icon(el.dataset.icon)));
$$("[data-clear]").forEach((b) => (b.innerHTML = icon("x", "sm")));
$("#brand").innerHTML = brandHTML();

// ───────── Datos de la carta ─────────
const rate = () => +settings?.bcvRate || 0;
const byId = (id) => products.find((p) => p.id === id);
const catName = (id) => settings?.categories?.find((c) => c.id === id)?.name || "";
const sizes = () => settings?.sizes || [];
const ingOk = (id) => { const g = ingById(settings, id); return !!g && g.available !== false; };
const fromPrice = (p) => (p.type === "pizza" ? Math.min(...sizes().map((z) => +p.prices?.[z.id] || Infinity)) : +p.price || 0);
const builder = () => settings?.builder || {};
const builderName = () => builder().name || "Arma tu pizza";

function cartLines() {
  return cart.map((l) => {
    if (l.productId === BUILD_ID) {
      const ok = builder().enabled !== false && (l.ingredients || []).every(ingOk);
      return { ...l, name: builderName(), image: builder().image || "img/arma-tu-pizza.svg", category: "pizzas", price: unitPrice(settings, null, l), detail: lineDetail(settings, l), ok };
    }
    const p = byId(l.productId);
    if (!p) return null;
    const half = l.half ? byId(l.half) : null;
    const ok = p.visible !== false && p.available !== false && (l.extras || []).every(ingOk) && (!l.half || (half && half.available !== false));
    return { ...l, p, name: p.name, image: p.images?.[0] || "", category: p.category, price: unitPrice(settings, p, { ...l, halfProduct: half }), detail: lineDetail(settings, l, half?.name || ""), ok };
  }).filter(Boolean);
}
const saveCart = () => { S.set("rp_cart", cart); paintBagCount(); };
const lineKey = (l) => JSON.stringify([l.productId, l.size || "", l.half || "", [...(l.removed || [])].sort(), [...(l.extras || [])].sort(), [...(l.ingredients || [])].sort(), l.note || ""]);

// ───────── Navegación ─────────
function navigate(hash, opts = {}) {
  if (location.hash === hash) return route(opts);
  history.pushState(null, "", hash);
  route(opts);
}
window.addEventListener("popstate", () => route({ pop: true }));
window.addEventListener("hashchange", () => { if (location.hash !== lastHash) route({ pop: true }); });
document.addEventListener("click", (e) => {
  const a = e.target.closest("a[href^='#/']");
  if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault();
  const h = a.getAttribute("href");
  if (/^#\/(p\/|arma)/.test(h)) sheetPushed = true;
  navigate(h);
});
function parse() {
  const h = location.hash.replace(/^#/, "") || "/";
  const [path, qs] = h.split("?");
  return { parts: path.split("/").filter(Boolean), q: new URLSearchParams(qs || "") };
}

let lastHash = "";
function route(opts = {}) {
  if (!ready) return;
  lastHash = location.hash;
  const { parts, q } = parse();
  const [a, b] = parts;
  if (a === "mesa" && b) { setMode("mesa", b.replace(/\D/g, "").slice(0, 3)); history.replaceState(null, "", "#/"); return route(); }
  const onCatalog = lastRoute === "catalog";
  if (!a || a === "p" || a === "arma") {
    if (!onCatalog) { renderCatalog(q); window.scrollTo({ top: opts.pop ? catalogScroll : 0, behavior: "instant" }); }
    lastRoute = "catalog";
    if (a === "p" && b) openProduct(decodeURIComponent(b));
    else if (a === "arma") openBuilder();
    else closeSheet(true);
    closeCart(true); paintCartBar();
    return;
  }
  if (onCatalog) catalogScroll = scrollY;
  closeSheet(true); closeCart(true);
  if (a === "checkout") { lastRoute = "checkout"; renderCheckout(); }
  else if (a === "orden" && b) { lastRoute = "done"; renderDone(decodeURIComponent(b)); }
  else if (a === "seguimiento") { lastRoute = "track"; renderTrack(b ? decodeURIComponent(b) : ""); }
  else { lastRoute = "catalog"; renderCatalog(new URLSearchParams()); }
  window.scrollTo({ top: 0, behavior: "instant" });
  paintCartBar();
}

// ───────── Cabecera y pie ─────────
addEventListener("scroll", () => {
  $("#top").classList.toggle("scrolled", scrollY > 8);
  const mb = $("#menuBar"); if (mb) mb.classList.toggle("stuck", mb.getBoundingClientRect().top <= ($("#top").offsetHeight + 1));
}, { passive: true });
function paintChrome() {
  $("#whereD").innerHTML = `${icon("pin")}<span>${esc(settings.address || "")}</span>`;
  const ig = settings.instagram ? `https://instagram.com/${settings.instagram.replace(/^@/, "")}` : "#";
  $("#foot").innerHTML = `
    <div class="wrap">
      <div class="foot-grid">
        <div><a class="brand" href="#/">${brandHTML()}</a><p>Pizzas artesanales hechas con amor en ${esc(settings.address || "Maracay")}.</p></div>
        <div><h3>Pide</h3><ul>
          <li><a href="#/">Menú</a></li>
          ${builder().enabled !== false ? `<li><a href="#/arma">${esc(builderName())}</a></li>` : ""}
          <li><a href="#/seguimiento">Seguir mi pedido</a></li></ul></div>
        <div><h3>Contacto</h3><ul>
          <li><a href="${waLink(settings.whatsapp, `Hola ${settings.storeName} 🍕`)}" target="_blank" rel="noopener">${icon("whatsapp")}WhatsApp</a></li>
          <li><a href="${ig}" target="_blank" rel="noopener">${icon("instagram")}@${esc((settings.instagram || "").replace(/^@/, ""))}</a></li></ul></div>
        <div><h3>Visítanos</h3><ul>
          <li><a href="${esc(settings.mapsUrl || "#")}" target="_blank" rel="noopener">${icon("pin")}${esc(settings.address || "")}</a></li>
          <li><span class="foot-plain">${icon("clock")}${esc(openState(settings).label)}</span></li></ul></div>
      </div>
      <div class="foot-legal"><span>© ${new Date().getFullYear()} ${esc(settings.storeName)}</span><span>Precios en USD · Bs. a tasa BCV ${bsRaw(rate())}</span><a href="#panel">Panel del negocio</a></div>
    </div>`;
}
function setMode(m, t) {
  mode = m; S.set("rp_mode", m);
  if (t !== undefined) { table = t; S.set("rp_table", t); }
  $$(".modes button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.mode === mode));
  paintNotice();
}

// ───────── Menú ─────────
function renderCatalog(q) {
  document.title = `${settings.storeName} · Pide aquí`;
  const term = q.get("q") || "";
  const st = openState(settings), ship = settings.shipping || {};
  const banners = (settings.banners || []).filter((b) => b.active);
  const bn = banners.length ? banners[Math.floor(Date.now() / 86400000) % banners.length] : null;
  const last = S.get("rp_last_items", []);
  const zones = ship.delivery?.zones || [];
  app.innerHTML = `<div class="view">
    <div class="cover" role="img" aria-label="Toldo de ${esc(settings.storeName)}"></div>
    <div class="wrap">
      <div class="store-card">
        <img class="store-logo" src="img/logo.svg" alt="Logo de ${esc(settings.storeName)}">
        <div><h1>${esc(settings.storeName)}</h1><p class="tag">${esc(settings.tagline || "")} · ${esc(settings.address || "")}</p></div>
        <div class="chips-s">
          <span class="chip-s ${st.open ? "open" : "closed"}">${esc(st.label)}</span>
          <span class="chip-s">${icon("clock")}${esc(settings.prepTime || "")}</span>
          ${ship.delivery?.enabled && zones.length ? `<span class="chip-s">${icon("truck")}Delivery desde ${usd(Math.min(...zones.map((z) => +z.cost)))}</span>` : ""}
          <span class="chip-s num">Tasa BCV ${bsRaw(rate())}</span>
        </div>
        <div class="modes" role="group" aria-label="Cómo quieres tu pedido">
          ${ship.delivery?.enabled ? `<button data-mode="delivery" aria-pressed="${mode === "delivery"}">${icon("truck")}Delivery</button>` : ""}
          ${ship.retiro?.enabled ? `<button data-mode="retiro" aria-pressed="${mode === "retiro"}">${icon("store")}Retiro</button>` : ""}
          ${ship.mesa?.enabled ? `<button data-mode="mesa" aria-pressed="${mode === "mesa"}">${icon("table")}En el local</button>` : ""}
        </div>
      </div>
      <p class="notice" id="notice" hidden></p>
      ${bn && !term ? `<a class="promo" href="#/?c=${encodeURIComponent(bn.category || "")}" data-jump="${esc(bn.category || "")}" style="margin-top:18px">
        <div class="promo-txt"><div class="promo-title">${esc(bn.title)}</div><div class="promo-sub">${esc(bn.subtitle || "")}</div>
        <span class="promo-cta">Ver ${esc(catName(bn.category) || "el menú").toLowerCase()}${icon("chevron")}</span></div>
        <div class="promo-img"><img ${imgSrc(bn.image)} alt="" loading="eager"></div></a>` : ""}
      ${!term && (builder().enabled !== false || last.length) ? `<div class="feature-row">
        ${builder().enabled !== false ? `<a class="build-cta" href="#/arma"><div><h2>${esc(builderName())}</h2><p>${esc(builder().description || "")}</p><span class="go">Empezar desde ${usd(Math.min(...sizes().map((z) => +builder().base?.[z.id] || Infinity)))}${icon("chevron")}</span></div><img ${imgSrc(builder().image || "img/arma-tu-pizza.svg")} alt=""></a>` : ""}
        ${last.length ? `<div class="again"><b>¿Lo mismo de la última vez?</b><p>${esc(last.map((i) => `${i.qty}× ${i.name}`).join(", "))}</p><button class="btn soft sm" id="repeat">${icon("refresh", "sm")}Repetir pedido</button></div>` : ""}
      </div>` : ""}
    </div>
    <div class="menu-bar" id="menuBar"><div class="wrap">
      <label class="search msearch ${term ? "has-q" : ""}"><span class="sr">Buscar en el menú</span>${icon("search")}
        <input type="search" placeholder="Buscar pizzas, combos, bebidas…" autocomplete="off" data-search value="${esc(term)}">
        <button type="button" class="clear" data-clear aria-label="Borrar búsqueda">${icon("x", "sm")}</button></label>
      <nav class="cats" id="cats" aria-label="Categorías"><span class="cat-ink" id="catInk"></span></nav>
    </div></div>
    <div class="wrap" id="menu"></div>
    <div class="wrap">${infoHTML()}${faqHTML()}</div>
  </div>`;
  $$("[data-search]").forEach((i) => (i.value = term));
  paintMenu(term);
  paintNotice();
  bindInfo();
}

function paintNotice() {
  const n = $("#notice"); if (!n) return;
  const st = openState(settings);
  let t = "";
  if (mode === "mesa") t = table ? `Estás en la mesa ${table}. Pide desde aquí y te lo llevamos.` : "Pide desde tu mesa: te preguntaremos el número al final.";
  else if (!st.open) t = "Ahora estamos cerrados. Puedes dejar tu pedido programado para cuando abramos.";
  n.hidden = !t; n.innerHTML = t ? `${icon(mode === "mesa" ? "table" : "clock")}<span>${esc(t)}</span>` : "";
}

function filteredProducts(term) {
  const norm = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const t = norm(term.trim());
  return products.filter((p) => p.visible !== false && (!t || norm(`${p.name} ${catName(p.category)} ${p.description || ""}`).includes(t)));
}
function itemHTML(p, i) {
  const off = p.available === false;
  const badge = off ? `<span class="mbadge">Agotado hoy</span>` : p.badge ? `<span class="mbadge ${p.category === "promos" ? "" : "green"}">${esc(p.badge)}</span>` : "";
  const price = fromPrice(p);
  return `<a class="mitem ${off ? "off" : ""}" href="#/p/${encodeURIComponent(p.id)}" style="--i:${Math.min(i, 12)}" ${off ? 'aria-disabled="true"' : ""}>
    <div>${badge}<h3>${esc(p.name)}</h3><p>${esc(p.description || "")}</p>
      <div class="pr num"><b>${p.type === "pizza" ? "Desde " : ""}${usd(price)}</b><small>${bs(price, rate())}</small></div></div>
    <div class="ph"><img ${imgSrc(p.images?.[0] || "")} alt="${esc(p.name)}" loading="${i < 6 ? "eager" : "lazy"}" decoding="async"><span class="add" aria-hidden="true">${icon("plus")}</span></div></a>`;
}
function paintMenu(term = "") {
  const box = $("#menu"); if (!box) return;
  const list = filteredProducts(term);
  const cats = (settings.categories || []).filter((c) => list.some((p) => p.category === c.id));
  $("#cats").innerHTML = `<span class="cat-ink" id="catInk"></span>` + cats.map((c, i) => `<a class="cat ${i === 0 ? "on" : ""}" href="#c-${esc(c.id)}" data-cat="${esc(c.id)}">${esc(c.name)}</a>`).join("");
  let n = 0;
  box.innerHTML = cats.map((c) => `<section class="msec" id="c-${esc(c.id)}" data-sec="${esc(c.id)}"><h2>${esc(c.name)}</h2><div class="mgrid">${list.filter((p) => p.category === c.id).map((p) => itemHTML(p, n++)).join("")}</div></section>`).join("")
    || (term ? `<div class="empty">${icon("search")}<h2>No encontramos “${esc(term)}”</h2><p>Prueba con pizza, combo o tequeños.</p></div>` : `<div class="empty">${icon("pizza")}<h2>El menú se está preparando</h2><p>Vuelve en un momento o escríbenos por WhatsApp.</p></div>`);
  requestAnimationFrame(() => moveInk(false));
  spy.disconnect(); $$(".msec").forEach((s) => spy.observe(s));
}
let spyLock = 0;
const spy = new IntersectionObserver((es) => {
  if (Date.now() < spyLock) return;
  es.forEach((e) => { if (e.isIntersecting) { $$(".cat").forEach((c) => c.classList.toggle("on", c.dataset.cat === e.target.dataset.sec)); moveInk(); } });
}, { rootMargin: "-160px 0px -62% 0px" });
function moveInk(anim = true) {
  const ink = $("#catInk"), on = $(".cat.on"), wrap = $("#cats");
  if (!ink || !on) return;
  if (!anim) ink.style.transition = "none";
  ink.style.width = on.offsetWidth + "px"; ink.style.transform = `translateX(${on.offsetLeft}px)`;
  if (!anim) { ink.offsetWidth; ink.style.transition = ""; }
  wrap.scrollTo({ left: on.offsetLeft - wrap.clientWidth / 2 + on.offsetWidth / 2, behavior: anim && !reduceMotion() ? "smooth" : "instant" });
}
function jumpTo(id) {
  const sec = $(`#c-${CSS.escape(id)}`); if (!sec) return;
  $$(".cat").forEach((c) => c.classList.toggle("on", c.dataset.cat === id)); moveInk();
  spyLock = Date.now() + 900;
  window.scrollTo({ top: sec.getBoundingClientRect().top + scrollY - ($("#top").offsetHeight + $("#menuBar").offsetHeight) + 6, behavior: reduceMotion() ? "instant" : "smooth" });
}
document.addEventListener("click", (e) => {
  const c = e.target.closest(".cat[data-cat]"); if (c) { e.preventDefault(); return jumpTo(c.dataset.cat); }
  const j = e.target.closest("[data-jump]"); if (j) { e.preventDefault(); e.stopPropagation(); return jumpTo(j.dataset.jump); }
  const m = e.target.closest(".modes [data-mode]"); if (m) { setMode(m.dataset.mode); return; }
  if (e.target.closest("[data-clear]")) { $$("[data-search]").forEach((i) => (i.value = "")); $$(".search").forEach((s) => s.classList.remove("has-q")); paintMenu(""); return; }
  if (e.target.closest("#repeat")) {
    S.get("rp_last_items", []).forEach((i) => { const l = { productId: i.productId, size: i.size || "", half: i.half || "", removed: i.removed || [], extras: i.extras || [], ingredients: i.ingredients || [], note: i.note || "", qty: i.qty }; const k = lineKey(l); const ex = cart.find((x) => lineKey(x) === k); ex ? (ex.qty += l.qty) : cart.push(l); });
    saveCart(); openCart(); return;
  }
}, true);
let qTimer;
document.addEventListener("input", (e) => {
  if (!e.target.matches("[data-search]")) return;
  const v = e.target.value;
  $$("[data-search]").forEach((i) => i !== e.target && (i.value = v));
  $$(".search").forEach((s) => s.classList.toggle("has-q", !!v));
  clearTimeout(qTimer);
  qTimer = setTimeout(() => { if (lastRoute !== "catalog") { navigate("#/"); } paintMenu(v); if (v) $("#menuBar")?.scrollIntoView({ behavior: "instant" }); }, 160);
});

// ───────── Info: horario, eventos, opiniones ─────────
function faqHTML() {
  const sh = settings.shipping || {}, dl = sh.delivery || {}, zones = dl.zones || [];
  const pays = Object.entries(settings.payments || {}).filter(([, v]) => v.enabled).map(([k]) => PAY_METHODS[k]?.label).filter(Boolean);
  const list = (a) => a.length > 1 ? a.slice(0, -1).join(", ") + " y " + a.at(-1) : a[0] || "";
  const Q = [
    ["¿Cómo hago mi pedido?", "Toca lo que quieras, elige el tamaño y toca “Agregar”. Cuando termines toca “Ver mi pedido”, escribe tus datos, elige cómo lo recibes y cómo pagas, y al final toca “Enviar pedido por WhatsApp”. No necesitas crear una cuenta."],
    ["¿Cómo sé que recibieron mi pedido?", "Al terminar te damos un número, por ejemplo RP-0012, y se abre WhatsApp con tu pedido escrito: solo toca enviar. Con ese número puedes ver en “Seguir mi pedido” si ya está en el horno o en camino."],
    ["¿Cuánto tarda?", `Normalmente ${settings.prepTime || "entre 25 y 40 minutos"}. En horas de mucha demanda puede tardar un poco más; te avisamos por WhatsApp.`],
    ...(dl.enabled ? [["¿Llegan a mi zona? ¿Cuánto cuesta el delivery?", `Llevamos a ${list(zones.map((z) => `${z.name} (${usd(z.cost)})`))}.${dl.freeFrom ? ` Si tu pedido pasa de ${usd(dl.freeFrom)}, el delivery es gratis.` : ""}${dl.min ? ` El pedido mínimo para delivery es ${usd(dl.min)}.` : ""} Si tu zona no aparece, escríbenos y te decimos.`]] : []),
    ["¿Cómo puedo pagar?", `Aceptamos ${list(pays)}. Al elegir el método te mostramos los datos para pagar y el monto exacto.`],
    ["¿Puedo pagar en bolívares?", `Sí. Todos los precios salen en dólares y en bolívares a la tasa BCV del día (hoy ${bsRaw(rate())} por dólar).`],
    ["¿Qué es “mitad y mitad”?", "Desde la mediana puedes pedir una pizza con dos sabores, una mitad de cada uno. Se cobra el precio del sabor más caro."],
    ["¿Puedo quitarle o agregarle ingredientes?", "Sí. Al abrir una pizza toca un ingrediente para quitarlo, o elige extras en “Agrégale”. También puedes armar la tuya desde cero en “Arma tu pizza”."],
    ["Me equivoqué en el pedido, ¿qué hago?", "Escríbenos por WhatsApp con tu número de pedido y lo corregimos antes de que entre al horno."],
    ["¿Puedo pedir si están cerrados?", "Sí. Haz tu pedido y elige la hora: lo preparamos apenas abramos."],
    ["¿Hacen pizzas para eventos?", "Sí. Más arriba, en “Romana en tu evento”, nos dices la fecha y cuántas personas son, y te enviamos el presupuesto."]
  ];
  return `<section class="faq"><h2>Preguntas frecuentes</h2>${Q.map(([q, a]) => `<details><summary>${esc(q)}${icon("chevronDown", "sm")}</summary><p>${esc(a)}</p></details>`).join("")}</section>`;
}
function infoHTML() {
  const today = new Date().getDay();
  const fmt = (t) => { const [h, m] = t.split(":").map(Number); return `${(h % 12) || 12}:${String(m).padStart(2, "0")} ${h >= 12 ? "pm" : "am"}`; };
  return `<div class="info-grid">
    <div class="ibox"><h2>Horario</h2><div class="hours">${(settings.schedule || []).slice().sort((a, b) => ((a.day + 6) % 7) - ((b.day + 6) % 7)).map((d) => `<div class="${d.day === today ? "today" : ""}"><span>${esc(d.name)}</span><span class="num">${d.open ? `${fmt(d.from)} – ${fmt(d.to)}` : "Cerrado"}</span></div>`).join("")}</div>
      <a class="btn soft sm" href="${esc(settings.mapsUrl || "#")}" target="_blank" rel="noopener">${icon("pin", "sm")}Cómo llegar</a></div>
    <form class="ibox" id="evForm"><h2>Romana en tu evento</h2><p>Llevamos el horno y el equipo a cumpleaños, empresas y fiestas. Te enviamos el presupuesto por WhatsApp.</p>
      <div class="row2"><label class="field"><span>Fecha</span><input class="input" type="date" name="d"></label><label class="field"><span>Personas</span><input class="input" type="number" name="n" min="10" value="30" inputmode="numeric"></label></div>
      <label class="field"><span>Lugar</span><input class="input" name="l" placeholder="Ej. Urb. El Limón"></label>
      <a class="btn wa" id="evBtn" target="_blank" rel="noopener">${icon("whatsapp", "sm")}Pedir presupuesto</a></form>
    <div class="ibox"><h2>¿Cómo estuvo tu pizza?</h2><p>Tu opinión le llega directo al dueño.</p><div class="stars" id="stars">${[1, 2, 3, 4, 5].map((i) => `<button type="button" data-star="${i}" aria-label="${i} de 5">${icon("star")}</button>`).join("")}</div><div id="fbOut"></div></div>
  </div>`;
}
function bindInfo() {
  const f = $("#evForm"); if (!f) return;
  const link = () => { const v = Object.fromEntries(new FormData(f)); $("#evBtn").href = waLink(settings.whatsapp, `Hola ${settings.storeName}, quiero presupuesto para un evento.\nFecha: ${v.d || "por definir"}\nPersonas: ${v.n}\nLugar: ${v.l || "por definir"}`); };
  f.oninput = link; link();
  $("#stars").onclick = (e) => {
    const b = e.target.closest("[data-star]"); if (!b) return; const n = +b.dataset.star;
    $$("#stars button").forEach((x, i) => x.classList.toggle("on", i < n));
    $("#fbOut").innerHTML = n >= 4 ? `<p>¡Gracias! ¿Nos dejas tu reseña en Google? Nos ayuda muchísimo.</p><a class="btn sm red" href="${esc(settings.reviewsUrl || "#")}" target="_blank" rel="noopener">Dejar reseña</a>`
      : `<label class="field"><span>¿Qué podemos mejorar?</span><textarea class="textarea" id="fbT" maxlength="400"></textarea></label><a class="btn sm wa" id="fbWa" target="_blank" rel="noopener" href="${waLink(settings.whatsapp, "")}">${icon("whatsapp", "sm")}Enviar al dueño</a>`;
    const t = $("#fbT"); if (t) t.oninput = () => ($("#fbWa").href = waLink(settings.whatsapp, `Comentario para ${settings.storeName} (${n}/5): ${t.value}`));
  };
}

// ───────── Hoja de producto ─────────
const ps = $("#psheet");
function showSheet(html) {
  ps.innerHTML = html; ps.classList.add("on"); $("#psScrim").classList.add("on"); ps.setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";
  $(".ps-body", ps).scrollTop = 0;
  setTimeout(() => $("[data-psclose]", ps)?.focus({ preventScroll: true }), 60);
}
function closeSheet(silent) {
  if (!ps.classList.contains("on")) return;
  ps.classList.remove("on"); $("#psScrim").classList.remove("on"); ps.setAttribute("aria-hidden", "true");
  if (!$("#drawer").classList.contains("on")) document.body.style.overflow = "";
  if (silent) { sheetPushed = false; return; }
  if (sheetPushed) { sheetPushed = false; history.back(); } else { history.replaceState(null, "", "#/"); }
}
$("#psScrim").onclick = () => closeSheet();
ps.addEventListener("click", (e) => { if (e.target.closest("[data-psclose]")) closeSheet(); });

const chip = (ing, { pressed, base = false, price = null, disabled = false } = {}) =>
  `<button type="button" class="ichip ${base ? "base" : ""}" data-ing="${esc(ing.id)}" aria-pressed="${pressed}" ${disabled ? "disabled" : ""}><span class="dotc" style="background:${esc(ing.color || "#ddd")}"></span>${esc(ing.name)}${price !== null ? `<small>+${usd(price)}</small>` : ""}${disabled ? "<small>agotado</small>" : ""}</button>`;

function openProduct(id) {
  const p = byId(id);
  if (!p || p.visible === false) { toast("Ese producto ya no está en el menú", "error"); sheetPushed = false; closeSheet(true); history.replaceState(null, "", "#/"); lastHash = location.hash; return; }
  document.title = `${p.name} · ${settings.storeName}`;
  const isPizza = p.type === "pizza";
  const st = { size: sizes().some((z) => z.id === "m") ? "m" : sizes()[0]?.id, half: "", removed: (p.ingredients || []).filter((x) => !ingOk(x)), extras: [], note: "", qty: 1 };
  const halves = products.filter((x) => x.type === "pizza" && x.id !== p.id && x.visible !== false && x.available !== false);
  const extras = (p.extras || []).map((x) => ingById(settings, x)).filter(Boolean);
  const off = p.available === false;
  const paint = () => {
    const half = st.half ? byId(st.half) : null;
    const unit = unitPrice(settings, p, { ...st, halfProduct: half });
    showSheet(`<div class="ps-body">
      <div class="ps-hero"><img ${imgSrc(p.images?.[0] || "")} alt="${esc(p.name)}"><button class="icon-btn" data-psclose aria-label="Cerrar">${icon("x")}</button></div>
      <div class="ps-in">${p.badge ? `<span class="mbadge green">${esc(p.badge)}</span>` : ""}<h2>${esc(p.name)}</h2><p class="desc">${esc(p.description || "")}</p>
        <div class="from num">${usd(unit)}<small>${bs(unit, rate())}</small></div></div>
      ${isPizza ? `
      <div class="grp"><div class="grp-h"><b>Tamaño</b><small class="req">Elige 1</small></div>
        <div class="seg">${sizes().map((z) => `<button type="button" data-size="${esc(z.id)}" aria-pressed="${st.size === z.id}">${esc(z.name)}<small>${esc((z.detail || "").split(" · ")[0])}</small><em class="num">${usd(p.prices?.[z.id] || 0)}</em></button>`).join("")}</div></div>
      ${p.halfHalf !== false && halves.length && st.size !== sizes()[0]?.id ? `<div class="grp"><div class="grp-h"><b>Mitad y mitad</b><small>Opcional</small></div>
        <select class="select" id="halfSel" aria-label="Mitad y mitad"><option value="">Toda de ${esc(p.name)}</option>${halves.map((x) => `<option value="${esc(x.id)}" ${st.half === x.id ? "selected" : ""}>Mitad ${esc(x.name)}</option>`).join("")}</select>
        <p class="hint">Se cobra el precio de la mitad más cara.</p></div>` : p.halfHalf !== false && halves.length ? `<div class="grp"><div class="grp-h"><b>Mitad y mitad</b><small>Desde mediana</small></div><p class="hint" style="margin:0">Elige mediana o familiar para combinar dos sabores.</p></div>` : ""}
      ${(p.ingredients || []).length ? `<div class="grp"><div class="grp-h"><b>Ingredientes</b><small>Toca para quitar</small></div>
        <div class="ichips" data-group="base">${(p.ingredients || []).map((x) => ingById(settings, x)).filter(Boolean).map((ing) => chip(ing, { pressed: !st.removed.includes(ing.id), base: true, disabled: ing.available === false })).join("")}</div></div>` : ""}
      ${extras.length ? `<div class="grp"><div class="grp-h"><b>Agrégale</b><small class="${st.extras.length ? "ok" : ""}">${st.extras.length ? `${st.extras.length} extra${st.extras.length > 1 ? "s" : ""}` : "Opcional"}</small></div>
        <div class="ichips" data-group="extra">${extras.map((ing) => chip(ing, { pressed: st.extras.includes(ing.id), price: +ing.price?.[st.size] || 0, disabled: ing.available === false })).join("")}</div></div>` : ""}` : ""}
      <div class="grp" style="padding-bottom:16px"><div class="grp-h"><b>Indicaciones</b><small>Opcional</small></div><textarea class="textarea" id="note" maxlength="140" placeholder="Ej. bien cocida, cortada en cuadritos">${esc(st.note)}</textarea></div>
    </div>
    <div class="ps-foot"><div class="qty"><button data-q="-1" aria-label="Quitar uno" ${st.qty <= 1 ? "disabled" : ""}>${icon("minus", "sm")}</button><output class="num">${st.qty}</output><button data-q="1" aria-label="Agregar uno">${icon("plus", "sm")}</button></div>
      <button class="btn red" id="addBtn" ${off ? "disabled" : ""}>${off ? "Agotado hoy" : `Agregar · <span class="num">${usd(unit * st.qty)}</span>`}</button></div>`);
  };
  paint();
  const keep = (fn) => { const sc = $(".ps-body", ps).scrollTop; st.note = $("#note")?.value || st.note; fn(); paint(); $(".ps-body", ps).scrollTop = sc; };
  ps.onclick = (e) => {
    const z = e.target.closest("[data-size]"); if (z) return keep(() => { st.size = z.dataset.size; if (st.size === sizes()[0]?.id) st.half = ""; });
    const ch = e.target.closest("[data-ing]");
    if (ch && !ch.disabled) {
      const id = ch.dataset.ing, g = ch.closest("[data-group]").dataset.group;
      return keep(() => {
        if (g === "base") st.removed = st.removed.includes(id) ? st.removed.filter((x) => x !== id) : [...st.removed, id];
        else st.extras = st.extras.includes(id) ? st.extras.filter((x) => x !== id) : [...st.extras, id];
      });
    }
    const q = e.target.closest("[data-q]"); if (q) return keep(() => (st.qty = Math.max(1, st.qty + +q.dataset.q)));
    if (e.target.closest("#addBtn")) {
      st.note = ($("#note")?.value || "").trim();
      const line = isPizza ? { productId: p.id, size: st.size, half: st.half, removed: st.removed, extras: st.extras, note: st.note, qty: st.qty } : { productId: p.id, note: st.note, qty: st.qty };
      addLine(line, $(".ps-hero img", ps));
    }
  };
  ps.onchange = (e) => { if (e.target.id === "halfSel") keep(() => (st.half = e.target.value)); };
}

// ───────── Arma tu pizza ─────────
function pizzaPreview(ids) {
  let g = `<defs><radialGradient id="pcr" cx=".4" cy=".35" r=".7"><stop offset=".6" stop-color="#e9b26a"/><stop offset="1" stop-color="#b8702c"/></radialGradient><radialGradient id="pch" cx=".4" cy=".35" r=".75"><stop offset="0" stop-color="#ffe9a8"/><stop offset="1" stop-color="#f0c766"/></radialGradient></defs>
    <ellipse cx="50" cy="54" rx="44" ry="42" fill="#3a1a0a" opacity=".14"/><circle cx="50" cy="50" r="43" fill="url(#pcr)"/><circle cx="50" cy="50" r="37" fill="#c8361f"/><circle cx="50" cy="50" r="35" fill="url(#pch)"/>`;
  ids.forEach((id, k) => {
    const ing = ingById(settings, id); if (!ing) return;
    let s = 0; for (const c of id) s = (s * 31 + c.charCodeAt(0)) % 9973;
    const r = () => (s = (s * 9301 + 49297) % 233280) / 233280;
    const n = ing.group === "Especiales" ? 0 : ing.group === "Quesos" ? 10 : 7;
    for (let i = 0; i < n; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * 29, x = 50 + Math.cos(a) * d, y = 50 + Math.sin(a) * d; g += `<circle class="topping" style="animation-delay:${i * 25}ms" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${ing.group === "Quesos" ? 2.2 : 3.6}" fill="${esc(ing.color || "#999")}" stroke="rgba(0,0,0,.12)" stroke-width=".4"/>`; }
    if (id === "borde") g = g.replace('<circle cx="50" cy="50" r="43" fill="url(#pcr)"/>', '<circle cx="50" cy="50" r="43" fill="url(#pcr)"/><circle cx="50" cy="50" r="40" fill="none" stroke="#f4d58a" stroke-width="3" stroke-dasharray="2 2"/>');
  });
  return `<svg viewBox="0 0 100 100" role="img" aria-label="Vista previa de tu pizza">${g}</svg>`;
}
function openBuilder() {
  const B = builder();
  if (B.enabled === false) { toast("Arma tu pizza no está disponible ahora", "error"); sheetPushed = false; closeSheet(true); history.replaceState(null, "", "#/"); lastHash = location.hash; return; }
  document.title = `${builderName()} · ${settings.storeName}`;
  const st = { size: sizes().some((z) => z.id === "m") ? "m" : sizes()[0]?.id, ingredients: [], note: "", qty: 1 };
  const groups = settings.ingredientGroups || [...new Set((settings.ingredients || []).map((i) => i.group))];
  const max = +B.max || 8;
  const paint = () => {
    const unit = unitPrice(settings, null, { productId: BUILD_ID, ...st });
    showSheet(`<div class="ps-body">
      <div class="build-prev">${pizzaPreview(st.ingredients)}<span class="build-count num">${st.ingredients.length} de ${max} ingredientes</span><button class="icon-btn" data-psclose aria-label="Cerrar">${icon("x")}</button></div>
      <div class="ps-in"><h2>${esc(builderName())}</h2><p class="desc">${esc(B.description || "")}</p><div class="from num">${usd(unit)}<small>${bs(unit, rate())}</small></div></div>
      <div class="grp"><div class="grp-h"><b>Tamaño</b><small class="req">Elige 1</small></div>
        <div class="seg">${sizes().map((z) => `<button type="button" data-size="${esc(z.id)}" aria-pressed="${st.size === z.id}">${esc(z.name)}<small>${esc((z.detail || "").split(" · ")[0])}</small><em class="num">${usd(B.base?.[z.id] || 0)}</em></button>`).join("")}</div></div>
      ${groups.map((g) => { const list = (settings.ingredients || []).filter((i) => i.group === g); return list.length ? `<div class="grp"><div class="grp-h"><b>${esc(g)}</b><small>Opcional</small></div>
        <div class="ichips">${list.map((ing) => chip(ing, { pressed: st.ingredients.includes(ing.id), price: +ing.price?.[st.size] || 0, disabled: ing.available === false || (!st.ingredients.includes(ing.id) && st.ingredients.length >= max) })).join("")}</div></div>` : ""; }).join("")}
      <div class="grp" style="padding-bottom:16px"><div class="grp-h"><b>Indicaciones</b><small>Opcional</small></div><textarea class="textarea" id="note" maxlength="140" placeholder="Ej. poca salsa">${esc(st.note)}</textarea></div>
    </div>
    <div class="ps-foot"><div class="qty"><button data-q="-1" aria-label="Quitar una" ${st.qty <= 1 ? "disabled" : ""}>${icon("minus", "sm")}</button><output class="num">${st.qty}</output><button data-q="1" aria-label="Agregar una">${icon("plus", "sm")}</button></div>
      <button class="btn red" id="addBtn">Agregar · <span class="num">${usd(unit * st.qty)}</span></button></div>`);
  };
  paint();
  const keep = (fn) => { const sc = $(".ps-body", ps).scrollTop; st.note = $("#note")?.value || st.note; fn(); paint(); $(".ps-body", ps).scrollTop = sc; };
  ps.onchange = null;
  ps.onclick = (e) => {
    const z = e.target.closest("[data-size]"); if (z) return keep(() => (st.size = z.dataset.size));
    const ch = e.target.closest("[data-ing]");
    if (ch && !ch.disabled) { const id = ch.dataset.ing; return keep(() => (st.ingredients = st.ingredients.includes(id) ? st.ingredients.filter((x) => x !== id) : [...st.ingredients, id])); }
    const q = e.target.closest("[data-q]"); if (q) return keep(() => (st.qty = Math.max(1, st.qty + +q.dataset.q)));
    if (e.target.closest("#addBtn")) {
      st.note = ($("#note")?.value || "").trim();
      addLine({ productId: BUILD_ID, size: st.size, ingredients: st.ingredients, note: st.note, qty: st.qty }, $(".build-prev svg", ps));
    }
  };
}

// ───────── Bolsa ─────────
function addLine(line, imgEl) {
  const k = lineKey(line);
  const ex = cart.find((l) => lineKey(l) === k);
  ex ? (ex.qty += line.qty) : cart.push(line);
  saveCart();
  const name = line.productId === BUILD_ID ? builderName() : byId(line.productId)?.name || "";
  flyToBag(imgEl, () => { $("#bagBtn").classList.remove("bump"); void $("#bagBtn").offsetWidth; $("#bagBtn").classList.add("bump"); toast(`${name} agregado a tu pedido`); });
  closeSheet();
}
function quickAdd(id) {
  const p = byId(id); if (!p || p.available === false) return;
  if (p.type === "pizza") { sheetPushed = true; closeCart(true); return navigate(`#/p/${encodeURIComponent(id)}`); }
  const l = { productId: id, note: "", qty: 1 }; const k = lineKey(l);
  const ex = cart.find((x) => lineKey(x) === k); ex ? ex.qty++ : cart.push(l);
  saveCart(); renderCart(); toast(`${p.name} agregado`);
}
function flyToBag(img, done) {
  const target = (innerWidth < 900 && !$("#cartbar").hidden ? $("#cartbar") : $("#bagBtn")).getBoundingClientRect();
  if (!img || reduceMotion()) return done();
  const r = img.getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight) return done();
  const f = img.tagName === "IMG" ? Object.assign(document.createElement("img"), { src: img.currentSrc || img.src }) : img.cloneNode(true);
  f.classList.add("fly"); const w = Math.min(r.width, 200), h = w;
  Object.assign(f.style, { position: "fixed", zIndex: 120, left: r.left + (r.width - w) / 2 + "px", top: r.top + (r.height - h) / 2 + "px", width: w + "px", height: h + "px", borderRadius: "50%", objectFit: "contain", pointerEvents: "none" });
  document.body.append(f);
  const dx = target.left + target.width / 2 - (r.left + r.width / 2), dy = target.top + target.height / 2 - (r.top + r.height / 2);
  const anim = f.animate([{ transform: "translate(0,0) scale(1) rotate(0)", opacity: 1 }, { transform: `translate(${dx * .5}px, ${dy * .3 - 70}px) scale(.5) rotate(120deg)`, opacity: 1, offset: .55 }, { transform: `translate(${dx}px, ${dy}px) scale(.1) rotate(260deg)`, opacity: .3 }], { duration: 760, easing: "cubic-bezier(.5,0,.25,1)" });
  anim.onfinish = () => { f.remove(); done(); };
}
function paintBagCount() {
  const n = cart.reduce((s, l) => s + l.qty, 0);
  const c = $("#bagCount"); c.textContent = n; c.classList.toggle("on", n > 0);
  $("#bagBtn").setAttribute("aria-label", n ? `Abrir mi pedido, ${n} ${n === 1 ? "producto" : "productos"}` : "Abrir mi pedido");
  paintCartBar();
}
function paintCartBar() {
  const n = cart.reduce((s, l) => s + l.qty, 0), show = n > 0 && lastRoute === "catalog";
  $("#cartbar").hidden = !show; document.body.classList.toggle("has-cart", show);
  if (show && settings) { $("#cbN").textContent = n; $("#cbT").textContent = usd(totals().total); }
}
async function loadCoupon() {
  coupon = couponCode ? await db.getCoupon(couponCode) : null;
  if (couponCode && !coupon) { couponCode = ""; S.set("rp_coupon", ""); }
}
const totals = (shipping = 0) => priceCart(cartLines(), { offers: settings.offers || [], coupon, shipping });
function shipCost() {
  if (co.delivery.type !== "delivery") return 0;
  const d = settings.shipping?.delivery || {}, z = (d.zones || []).find((x) => x.name === co.delivery.zone);
  if (!z) return 0;
  const t = totals(); const base = t.subtotal - t.offerDiscount - t.couponDiscount;
  return d.freeFrom && base >= d.freeFrom ? 0 : +z.cost || 0;
}
function sumHTML(t, { showShip = false } = {}) {
  return `<div class="sum num">
    <div class="sum-row"><span>Subtotal</span><span>${usd(t.subtotal)}</span></div>
    ${t.offers.map((o) => `<div class="sum-row disc"><span>${esc(o.name)}${o.times > 1 ? ` ×${o.times}` : ""}</span><span>−${usd(o.amount)}</span></div>`).join("")}
    ${t.couponDiscount ? `<div class="sum-row disc"><span>Cupón ${esc(couponCode)}</span><span>−${usd(t.couponDiscount)}</span></div>` : ""}
    ${showShip && co.delivery.type === "delivery" ? `<div class="sum-row"><span>Delivery</span><span>${co.delivery.zone ? (t.shipping ? usd(t.shipping) : "Gratis") : "Elige tu zona"}</span></div>` : ""}
    <div class="sum-row total"><span>Total</span><span>${usd(t.total)}<small>${bs(t.total, rate())}</small></span></div>
  </div>`;
}
function renderCart() {
  const lines = cartLines();
  const n = lines.reduce((s, l) => s + l.qty, 0);
  $("#bagN").textContent = n ? `(${n})` : "";
  if (!lines.length) {
    $("#bagBody").innerHTML = `<div class="empty">${icon("pizza")}<h2>Tu pedido está vacío</h2><p>Elige tu pizza favorita o arma la tuya.</p><button class="btn sm red" id="bagShop">Ver el menú</button></div>`;
    $("#bagFoot").hidden = true;
    $("#bagShop").onclick = () => { closeCart(); navigate("#/"); };
    return;
  }
  $("#bagFoot").hidden = false;
  const t = totals(), dl = settings.shipping?.delivery || {};
  const base = t.subtotal - t.offerDiscount - t.couponDiscount;
  const inCart = new Set(cart.map((l) => l.productId));
  const ups = (settings.upsell || seedUpsell).map(byId).filter((p) => p && !inCart.has(p.id) && p.visible !== false && p.available !== false).slice(0, 6);
  $("#bagBody").innerHTML = `${mode === "delivery" && dl.enabled && dl.freeFrom ? `<div class="ship-prog" style="padding:12px 0 6px">${base >= dl.freeFrom ? "¡Tu delivery es gratis!" : `Te faltan ${usd(dl.freeFrom - base)} para el delivery gratis`}<span class="bar"><i style="--w:${Math.min(100, (base / dl.freeFrom) * 100)}%"></i></span></div>` : ""}` +
    lines.map((l, i) => `<div class="line" style="--i:${i}" data-i="${i}">
      <img ${imgSrc(l.image)} alt="">
      <div>
        <div class="line-top"><div><span class="line-name">${esc(l.name)}</span><div class="line-var">${esc(l.detail)}</div></div>
          <button class="line-rm" data-rm="${i}" aria-label="Quitar ${esc(l.name)}">${icon("trash", "sm")}</button></div>
        <div class="line-bottom">
          <div class="qty"><button data-lq="${i}" data-d="-1" aria-label="Quitar uno" ${l.qty <= 1 ? "disabled" : ""}>${icon("minus", "xs")}</button><output>${l.qty}</output><button data-lq="${i}" data-d="1" aria-label="Agregar uno">${icon("plus", "xs")}</button></div>
          <div class="line-price num">${usd(l.price * l.qty)}<small>${bs(l.price * l.qty, rate())}</small></div>
        </div>
      </div>
      ${l.ok ? "" : `<div class="line-warn">Algo de este producto se agotó hoy. Quítalo o cámbialo para continuar.</div>`}
    </div>`).join("") +
    (ups.length ? `<div class="ups-h">¿Le sumas algo?</div><div class="ups">${ups.map((p) => `<button class="up" data-up="${esc(p.id)}"><img ${imgSrc(p.images?.[0] || "")} alt=""><b>${esc(p.name)}</b><span class="num">+ ${usd(fromPrice(p))}</span></button>`).join("")}</div>` : "");
  const bad = lines.some((l) => !l.ok);
  $("#bagFoot").innerHTML = `
    ${coupon ? `<div class="coupon-on"><span>${icon("tag", "xs")} Cupón ${esc(couponCode)} aplicado</span><button id="cpOff">Quitar</button></div>`
      : `<form class="coupon" id="cpForm"><input class="input" name="c" placeholder="Código de cupón" aria-label="Código de cupón" autocomplete="off"><button class="btn soft sm">Aplicar</button></form>`}
    ${t.couponError ? `<div class="coupon-err">${esc(t.couponError)}</div>` : ""}
    ${sumHTML(t)}
    <button class="btn red block" id="toCheckout" ${bad ? "disabled" : ""}>Continuar · ${usd(t.total)}</button>`;
  $("#toCheckout").onclick = () => { closeCart(); navigate("#/checkout"); };
  $("#cpOff") && ($("#cpOff").onclick = () => { couponCode = ""; coupon = null; S.set("rp_coupon", ""); renderCart(); paintCartBar(); });
  $("#cpForm") && ($("#cpForm").onsubmit = async (e) => {
    e.preventDefault();
    const code = e.target.c.value.trim().toUpperCase(); if (!code) return;
    const btn = e.target.querySelector("button"); btn.classList.add("is-loading");
    const c = await db.getCoupon(code); btn.classList.remove("is-loading");
    if (!c) return toast("Ese cupón no existe o ya no está activo", "error");
    couponCode = code; coupon = c; S.set("rp_coupon", code); renderCart(); paintCartBar(); toast("Cupón aplicado");
  });
}
$("#bagBody").addEventListener("click", (e) => {
  const rm = e.target.closest("[data-rm]");
  if (rm) {
    const i = +rm.dataset.rm, row = rm.closest(".line");
    const go = () => { cart.splice(i, 1); saveCart(); renderCart(); };
    if (reduceMotion()) return go();
    row.style.height = row.offsetHeight + "px"; row.classList.add("leaving"); row.addEventListener("animationend", go, { once: true });
    return;
  }
  const q = e.target.closest("[data-lq]");
  if (q) { const l = cart[+q.dataset.lq]; l.qty = Math.max(1, l.qty + +q.dataset.d); saveCart(); renderCart(); return; }
  const up = e.target.closest("[data-up]"); if (up) quickAdd(up.dataset.up);
});
function openCart() {
  renderCart();
  $("#drawer").classList.add("on"); $("#scrim").classList.add("on"); $("#drawer").setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";
  setTimeout(() => $("#bagClose").focus(), 50);
}
function closeCart(silent) {
  if (!$("#drawer").classList.contains("on")) return;
  $("#drawer").classList.remove("on"); $("#scrim").classList.remove("on"); $("#drawer").setAttribute("aria-hidden", "true");
  if (!ps.classList.contains("on")) document.body.style.overflow = "";
  if (!silent) $("#bagBtn").focus();
}
$("#bagBtn").onclick = openCart;
$("#cartbar").onclick = openCart;
$("#bagClose").onclick = () => closeCart();
$("#scrim").onclick = () => closeCart();
addEventListener("keydown", (e) => { if (e.key !== "Escape") return; if (ps.classList.contains("on")) closeSheet(); else closeCart(); });

// ───────── Checkout ─────────
const enabled = (group) => Object.entries(settings[group] || {}).filter(([, v]) => v.enabled).map(([k]) => k);
function slots() {
  const st = openState(settings), out = [], now = new Date();
  const d = (settings.schedule || []).find((x) => x.day === now.getDay());
  if (!d?.open) return out;
  const [fh, fm] = d.from.split(":").map(Number), [th, tm] = d.to.split(":").map(Number);
  let t = new Date(now); t.setSeconds(0, 0);
  const start = new Date(now); start.setHours(fh, fm, 0, 0);
  if (t < start) t = start; t.setMinutes(Math.ceil((t.getMinutes() + (st.open ? 45 : 0)) / 30) * 30);
  const end = new Date(now); end.setHours(th, tm, 0, 0);
  if (end <= start) end.setDate(end.getDate() + 1);
  while (t <= end && out.length < 10) { out.push(`${String(t.getHours()).padStart(2, "0")}:${String(t.getMinutes()).padStart(2, "0")}`); t = new Date(t.getTime() + 30 * 60000); }
  return out;
}
function renderCheckout() {
  document.title = `Finalizar pedido · ${settings.storeName}`;
  if (!cartLines().length) { app.innerHTML = `<div class="view wrap"><div class="empty">${icon("pizza")}<h2>Tu pedido está vacío</h2><p>Agrega algo del menú para continuar.</p><a class="btn red" href="#/">Ver el menú</a></div></div>`; return; }
  if (!co.delivery.type) co.delivery.type = enabled("shipping").includes(mode) ? mode : enabled("shipping")[0] || "";
  if (co.delivery.type === "mesa" && table && !co.delivery.table) co.delivery.table = table;
  app.innerHTML = `<div class="view wrap co">
    <div class="co-head" style="display:grid;gap:14px">
      <a class="pd-back" href="#/">${icon("back", "sm")}Seguir pidiendo</a>
      <h1>Finalizar pedido</h1>
      <div class="steps" id="steps">${["Tus datos", "Entrega", "Pago"].map((s, i) => `<div class="step" data-s="${i + 1}"><i></i>${s}</div>`).join("")}</div>
    </div>
    <section class="panel" id="coPanel" aria-live="polite"></section>
    <aside class="panel co-sum" id="coSum"></aside>
  </div>`;
  paintStep();
}
function paintSummary() {
  const t = totals(shipCost()), lines = cartLines(), n = lines.reduce((s, l) => s + l.qty, 0);
  const open = $("#coSum").classList.contains("open");
  $("#coSum").innerHTML = `
    <button class="co-sum-toggle" id="sumT" aria-expanded="${open}"><span>Resumen · ${n} ${n === 1 ? "producto" : "productos"}</span><span style="display:flex;align-items:center;gap:6px" class="num">${usd(t.total)}${icon("chevronDown", "sm")}</span></button>
    <div class="co-sum-body"><div>
      <div class="mini-list">${lines.map((l) => `<div class="mini"><img ${imgSrc(l.image)} alt=""><div>${l.qty}× ${esc(l.name)}<small>${esc(l.detail)}</small></div><b class="num">${usd(l.price * l.qty)}</b></div>`).join("")}</div>
      ${sumHTML(t, { showShip: true })}
    </div></div>`;
  $("#sumT").onclick = () => { $("#coSum").classList.toggle("open"); $("#sumT").setAttribute("aria-expanded", $("#coSum").classList.contains("open")); };
}
function paintStep(dir = 1) {
  $$("#steps .step").forEach((s) => { const n = +s.dataset.s; s.classList.toggle("on", n === co.step); s.classList.toggle("done", n < co.step); });
  paintSummary();
  const P = $("#coPanel"), c = co.customer, d = co.delivery, pm = co.payment;
  const err = (k) => `<span class="err" data-err="${k}"></span>`;
  if (co.step === 1) {
    P.innerHTML = `<form class="co-step ${dir < 0 ? "back" : ""}" id="f1" novalidate>
      <div><h2>Tus datos</h2><p class="lead">Te escribimos por WhatsApp para confirmar tu pedido.</p></div>
      <label class="field"><span>Nombre</span><input class="input" name="name" autocomplete="name" maxlength="60" value="${esc(c.name)}" required>${err("name")}</label>
      <div class="row2">
        <label class="field"><span>Teléfono (WhatsApp)</span><input class="input" name="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="0412 123 4567" maxlength="20" value="${esc(c.phone)}" required>${err("phone")}</label>
        <label class="field"><span>Cédula (opcional)</span><input class="input" name="idDoc" inputmode="numeric" placeholder="V-12345678" maxlength="15" value="${esc(c.idDoc || "")}"></label>
      </div>
      <div class="co-nav"><button class="btn red">Continuar a la entrega</button></div>
    </form>`;
    $("#f1").onsubmit = (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target)), errs = {};
      if (f.name.trim().length < 2) errs.name = "Escribe tu nombre.";
      const ph = f.phone.replace(/\D/g, "").replace(/^58/, "0");
      const ph0 = ph.startsWith("0") ? ph : "0" + ph;
      if (!/^0(2\d{2}|4(1[246]|2[246]))\d{7}$/.test(ph0)) errs.phone = "Revisa el número: debe ser venezolano, por ejemplo 0412 123 4567 o 0243 123 4567.";
      if (showErrs(errs)) return;
      co.customer = { name: f.name.trim(), phone: ph.startsWith("0") ? ph : "0" + ph, idDoc: f.idDoc.trim() };
      S.set("rp_customer", co.customer);
      co.step = 2; paintStep();
    };
  }
  if (co.step === 2) {
    const sh = settings.shipping || {}, opts = enabled("shipping"), st = openState(settings), times = slots();
    const zones = sh.delivery?.zones || [];
    const sub = { delivery: zones.length ? `Desde ${usd(Math.min(...zones.map((z) => +z.cost)))}${sh.delivery.freeFrom ? ` · gratis desde ${usd(sh.delivery.freeFrom)}` : ""}` : "", retiro: `Gratis · ${settings.address || ""}`, mesa: "Te lo llevamos a la mesa" };
    P.innerHTML = `<form class="co-step ${dir < 0 ? "back" : ""}" id="f2" novalidate>
      <div><h2>¿Cómo lo quieres?</h2><p class="lead">${st.open ? `Tiempo estimado: ${esc(settings.prepTime || "")}.` : esc(st.label) + ". Tu pedido queda programado."}</p></div>
      <div class="tiles" role="radiogroup" style="grid-template-columns:repeat(${Math.min(3, opts.length)},minmax(0,1fr))">${opts.map((k) => `<button type="button" class="tile ${d.type === k ? "on" : ""}" data-del="${k}" role="radio" aria-checked="${d.type === k}">${icon(DELIVERY[k].icon)}<b>${DELIVERY[k].label}</b><small>${esc(sub[k])}</small></button>`).join("")}</div>
      ${err("type")}
      <div id="delFields"></div>
      ${d.type !== "mesa" ? `<label class="field"><span>¿Para cuándo?</span><select class="select" name="when"><option value="">${st.open ? "Lo antes posible" : "Apenas abran"}</option>${times.map((t) => `<option ${co.when === t ? "selected" : ""}>${t}</option>`).join("")}</select></label>` : ""}
      <label class="field"><span>Nota para el pedido (opcional)</span><textarea class="textarea" name="notes" maxlength="200" placeholder="Ej.: tocar el timbre, es para un cumpleaños">${esc(co.notes)}</textarea></label>
      <div class="co-nav"><button type="button" class="btn soft" data-back>Atrás</button><button class="btn red">Continuar al pago</button></div>
    </form>`;
    const fields = () => {
      const box = $("#delFields");
      if (d.type === "retiro") box.innerHTML = `<div class="paybox"><p class="note">${esc(sh.retiro?.note || "")}</p><div class="kv"><span>Dirección</span><b>${esc(settings.address)}</b></div></div>`;
      else if (d.type === "delivery") box.innerHTML = `<div class="co-step">
        <label class="field"><span>Zona</span><select class="select" name="zone"><option value="">Elige tu zona</option>${zones.map((z) => `<option ${d.zone === z.name ? "selected" : ""} value="${esc(z.name)}">${esc(z.name)} · ${usd(z.cost)}</option>`).join("")}</select>${err("zone")}</label>
        <label class="field"><span>Dirección y punto de referencia</span><textarea class="textarea" name="address" maxlength="220" placeholder="Urbanización, calle, casa o edificio, al lado de…">${esc(d.address || "")}</textarea>${err("address")}</label></div>`;
      else if (d.type === "mesa") box.innerHTML = `<div class="co-step"><p class="note">${esc(sh.mesa?.note || "")}</p><label class="field"><span>Número de mesa</span><input class="input" name="table" inputmode="numeric" maxlength="3" value="${esc(d.table || table || "")}" placeholder="Ej. 4">${err("table")}</label></div>`;
      else box.innerHTML = "";
    };
    fields();
    function saveDel() { const f = $("#f2"); if (!f) return; const v = Object.fromEntries(new FormData(f)); co.notes = v.notes || ""; co.when = v.when || ""; delete v.notes; delete v.when; Object.assign(d, v); }
    P.onclick = (e) => {
      const t = e.target.closest("[data-del]");
      if (t) { saveDel(); d.type = t.dataset.del; setMode(d.type); paintStep(); return; }
      if (e.target.closest("[data-back]")) { saveDel(); co.step = 1; paintStep(-1); }
    };
    P.onchange = (e) => { if (e.target.name === "zone") { d.zone = e.target.value; paintSummary(); } };
    $("#f2").onsubmit = (e) => {
      e.preventDefault(); saveDel();
      const errs = {};
      if (!d.type) errs.type = "Elige cómo quieres tu pedido.";
      if (d.type === "delivery") {
        if (!d.zone) errs.zone = "Elige tu zona.";
        if ((d.address || "").trim().length < 8) errs.address = "Escribe la dirección completa con un punto de referencia.";
        const t = totals(), min = +sh.delivery?.min || 0;
        if (min && t.subtotal - t.offerDiscount - t.couponDiscount < min) errs.zone = `El pedido mínimo para delivery es ${usd(min)}.`;
      }
      const nt = +(d.table || "").trim(), maxT = +sh.mesa?.tables || 99;
      if (d.type === "mesa" && !(/^\d{1,3}$/.test((d.table || "").trim()) && nt >= 1 && nt <= maxT)) errs.table = `Escribe el número de tu mesa (del 1 al ${maxT}).`;
      if (showErrs(errs)) return;
      if (d.type === "mesa") { table = d.table.trim(); S.set("rp_table", table); }
      co.step = 3; paintStep();
    };
  }
  if (co.step === 3) {
    const methods = enabled("payments").concat(d.type === "mesa" ? ["al_final"] : []);
    if (pm.method && !methods.includes(pm.method)) pm.method = "";
    P.innerHTML = `<form class="co-step ${dir < 0 ? "back" : ""}" id="f3" novalidate>
      <div><h2>Pago</h2><p class="lead">Elige cómo pagar. Verificamos tu pago y te confirmamos por WhatsApp.</p></div>
      <div class="tiles" role="radiogroup">${methods.map((k) => { const m = payMeta(k); return `<button type="button" class="tile ${pm.method === k ? "on" : ""}" data-pay="${k}" role="radio" aria-checked="${pm.method === k}">${icon(m.icon)}<b>${m.label}</b><small>${k === "al_final" ? "En caja, cuando termines" : m.currency === "bs" ? "En bolívares" : "En dólares"}</small></button>`; }).join("")}</div>
      ${err("method")}
      <div id="payFields"></div>
      <div class="co-nav"><button type="button" class="btn soft" data-back>Atrás</button><button class="btn red" id="place">Confirmar pedido</button></div>
    </form>`;
    const payFields = () => {
      const box = $("#payFields"), m = pm.method; if (!m) return (box.innerHTML = "");
      const cfg = settings.payments[m] || {}, meta = payMeta(m), t = totals(shipCost());
      const amount = meta.currency === "bs" ? bs(t.total, rate()) : usd(t.total);
      const amountRaw = meta.currency === "bs" ? (t.total * rate()).toFixed(2) : t.total.toFixed(2);
      const kv = (label, val) => val ? `<div class="kv"><div><span>${label}</span><br><b>${esc(val)}</b></div><button type="button" class="copy" data-copy="${esc(val)}">${icon("copy")}Copiar</button></div>` : "";
      const rows = {
        pagomovil: kv("Banco", cfg.bank) + kv("Teléfono", cfg.phone) + kv("Cédula / RIF", cfg.id),
        transferencia: kv("Banco", cfg.bank) + kv("Cuenta", cfg.account) + kv("Titular", cfg.holder) + kv("Cédula / RIF", cfg.id),
        zelle: kv("Correo Zelle", cfg.email) + kv("Titular", cfg.holder),
        binance: kv("Binance Pay ID", cfg.payId) + kv("Correo", cfg.email),
        punto: `<p class="note">${esc(cfg.note || "")}</p>`,
        efectivo: `<p class="note">${esc(cfg.note || "")}</p><label class="field"><span>¿Con cuánto pagas? (USD)</span><input class="input" name="cash" type="number" min="0" step="1" inputmode="decimal" value="${esc(pm.cash || "")}" placeholder="Ej. 20">${err("cash")}</label><div class="note" id="vuelto"></div>`,
        al_final: `<p class="note">Pide tranquilo: pagas en caja al terminar, con el método que prefieras.</p>`
      }[m];
      box.innerHTML = `<div class="paybox">
        <div class="paybox-amount"><div><span>Monto a pagar</span><b class="num">${amount}</b>${meta.currency === "bs" ? `<span class="num">${usd(t.total)} · tasa BCV ${bsRaw(rate())}</span>` : `<span class="num">${bs(t.total, rate())}</span>`}</div>
        ${meta.needsRef ? `<button type="button" class="copy" data-copy="${amountRaw}">${icon("copy")}Copiar</button>` : ""}</div>
        ${rows}
      </div>
      ${meta.needsRef ? `<div class="co-step">
        <div class="row2">
          <label class="field"><span>Número de referencia</span><input class="input" name="reference" inputmode="numeric" maxlength="30" value="${esc(pm.reference || "")}" placeholder="Últimos 6 dígitos o más">${err("reference")}</label>
          <label class="field"><span>${m === "zelle" ? "Nombre del titular Zelle" : m === "binance" ? "Usuario o correo de Binance" : "Teléfono o banco de origen"}</span><input class="input" name="payer" maxlength="60" value="${esc(pm.payer || "")}"></label>
        </div>
        <div class="field"><span>Comprobante (captura del pago, opcional pero agiliza la verificación)</span>
          <div id="proofBox">${pm.proof ? proofPrev() : `<label class="drop" id="drop"><input type="file" accept="image/*" hidden id="proofIn">${icon("upload")}<b>Sube la captura</b><span>Toca para elegirla o arrástrala aquí</span></label>`}</div></div>
      </div>` : ""}`;
      bindProof(); paintVuelto();
    };
    const paintVuelto = () => { const v = $("#vuelto"); if (!v) return; const t = totals(shipCost()).total, c = +pm.cash || 0; v.textContent = c ? (c >= t ? `Te llevamos ${usd(c - t)} de vuelto.` : `Faltan ${usd(t - c)} para cubrir el total.`) : ""; };
    const proofPrev = () => `<div class="drop-prev"><img src="${URL.createObjectURL(pm.proof)}" alt="Comprobante"><div><b>${esc(pm.proof.name)}</b><span class="note">${(pm.proof.size / 1024 / 1024).toFixed(1)} MB</span></div><button type="button" class="line-rm" id="proofRm" aria-label="Quitar comprobante">${icon("trash", "sm")}</button></div>`;
    function bindProof() {
      const inp = $("#proofIn"), drop = $("#drop");
      const take = (file) => {
        if (!file) return;
        if (!file.type.startsWith("image/")) return toast("El comprobante debe ser una imagen", "error");
        if (file.size > 12 * 1024 * 1024) return toast("La imagen pesa más de 12 MB", "error");
        pm.proof = file; $("#proofBox").innerHTML = proofPrev(); bindProof();
      };
      if (inp) inp.onchange = () => take(inp.files[0]);
      if (drop) { drop.ondragover = (e) => { e.preventDefault(); drop.classList.add("over"); }; drop.ondragleave = () => drop.classList.remove("over"); drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove("over"); take(e.dataTransfer.files[0]); }; }
      const rm = $("#proofRm"); if (rm) rm.onclick = () => { pm.proof = null; payFields(); };
    }
    payFields();
    const savePay = () => { const f = $("#f3"); if (!f) return; const v = Object.fromEntries(new FormData(f)); ["reference", "payer", "cash"].forEach((k) => k in v && (pm[k] = v[k])); };
    P.oninput = (e) => { if (e.target.name === "cash") { pm.cash = e.target.value; paintVuelto(); } };
    P.onclick = (e) => {
      const t = e.target.closest("[data-pay]");
      if (t) { savePay(); pm.method = t.dataset.pay; $$("[data-pay]").forEach((x) => { x.classList.toggle("on", x === t); x.setAttribute("aria-checked", x === t); }); showErrs({}); payFields(); }
      const cp = e.target.closest("[data-copy]"); if (cp) copyText(cp.dataset.copy);
      if (e.target.closest("[data-back]")) { savePay(); co.step = 2; paintStep(-1); }
    };
    P.onchange = null;
    $("#f3").onsubmit = async (e) => {
      e.preventDefault(); savePay();
      const errs = {};
      if (!pm.method) errs.method = "Elige un método de pago.";
      else if (payMeta(pm.method).needsRef && !/^\d{4,}$/.test((pm.reference || "").replace(/\D/g, ""))) errs.reference = "Escribe la referencia del pago (al menos 4 dígitos).";
      if (pm.method === "efectivo" && pm.cash !== "" && pm.cash != null && +pm.cash > 0 && +pm.cash < totals(shipCost()).total) errs.cash = `Con ${usd(+pm.cash)} no alcanza: el total es ${usd(totals(shipCost()).total)}. Deja el campo vacío si pagas exacto.`;
      if (showErrs(errs)) return;
      await placeOrder($("#place"));
    };
  }
}
function showErrs(errs) {
  $$("[data-err]").forEach((el) => { el.textContent = errs[el.dataset.err] || ""; el.closest(".field")?.classList.toggle("has-error", !!errs[el.dataset.err]); });
  const first = Object.keys(errs)[0];
  if (first) {
    const el = $(`[name="${first}"]`) || $(`[data-err="${first}"]`);
    el?.scrollIntoView({ behavior: "smooth", block: "center" }); el?.focus?.({ preventScroll: true });
    if (first === "type" || first === "method") toast(errs[first], "error");
  }
  return !!first;
}

let placing = false;
async function placeOrder(btn) {
  if (placing) return; placing = true;
  try { await placeOrderInner(btn); } finally { placing = false; }
}
async function placeOrderInner(btn) {
  const fresh = await db.listProducts(); products = fresh;
  const bad = cartLines().filter((l) => !l.ok);
  if (bad.length) { toast(`${bad[0].name}: algo se agotó hoy. Revisa tu pedido.`, "error"); openCart(); return; }
  btn.classList.add("is-loading");
  const lines = cartLines(), t = totals(shipCost()), m = co.payment.method, meta = payMeta(m), d = { ...co.delivery };
  d.label = d.type === "mesa" ? `Mesa ${d.table}` : DELIVERY[d.type].label; d.cost = shipCost();
  if (d.type !== "delivery") { delete d.zone; delete d.address; }
  if (d.type !== "mesa") delete d.table;
  const order = {
    status: meta.needsRef ? "por_verificar" : "pendiente",
    source: d.type === "mesa" ? "mesa" : "web",
    customer: co.customer, delivery: d, when: d.type === "mesa" ? "" : co.when || "",
    items: lines.map((l) => ({ productId: l.productId, name: l.name, image: l.image, size: l.size || "", half: l.half || "", removed: l.removed || [], extras: l.extras || [], ingredients: l.ingredients || [], note: l.note || "", detail: l.detail, qty: l.qty, price: l.price, category: l.category || "" })),
    pricing: { ...t, rate: rate(), totalBs: Math.round(t.total * rate() * 100) / 100 },
    coupon: coupon ? couponCode : "",
    payment: { method: m, label: meta.label, currency: meta.currency, reference: (co.payment.reference || "").trim(), payer: (co.payment.payer || "").trim(), cash: m === "efectivo" ? +co.payment.cash || 0 : 0 },
    notes: co.notes || ""
  };
  try {
    const number = await db.createOrder(order, co.payment.proof || null);
    const full = { ...order, number, createdAt: Date.now() };
    try { sessionStorage.setItem("rp_last", JSON.stringify(full)); } catch {}
    S.set("rp_last_items", order.items.map(({ productId, name, size, half, removed, extras, ingredients, note, qty }) => ({ productId, name, size, half, removed, extras, ingredients, note, qty })));
    const mine = S.get("rp_my_orders", []); S.set("rp_my_orders", [number, ...mine.filter((x) => x !== number)].slice(0, 10));
    cart = []; saveCart(); couponCode = ""; coupon = null; S.set("rp_coupon", "");
    co.step = 1; co.delivery = { type: "" }; co.payment = { method: "" }; co.notes = ""; co.when = "";
    navigate(`#/orden/${number}`);
  } catch (err) {
    console.error(err); btn.classList.remove("is-loading");
    toast("No pudimos registrar tu pedido. Revisa tu conexión e inténtalo de nuevo.", "error");
  }
}
function waMessage(o) {
  const prods = o.items.map((i) => `• ${i.qty}× ${i.name}${i.detail ? ` (${i.detail})` : ""} — ${usd(i.price * i.qty)}`).join("\n");
  const d = o.delivery;
  const entrega = (d.type === "delivery" ? `Delivery · ${d.zone} · ${d.address}` : d.type === "mesa" ? `En el local · mesa ${d.table}` : "Retiro en el local") + (o.when ? ` · para las ${o.when}` : "");
  const metodo = o.payment.label + (o.payment.cash ? ` (paga con ${usd(o.payment.cash)}, vuelto ${usd(Math.max(0, o.payment.cash - o.pricing.total))})` : "");
  return fill(settings.templates?.order, { numero: o.number, productos: prods, total: usd(o.pricing.total), totalBs: bsRaw(o.pricing.totalBs), metodo, referencia: o.payment.reference || "—", entrega, cliente: o.customer.name }) + (o.notes ? `\nNota: ${o.notes}` : "");
}

// ───────── Confirmación ─────────
function renderDone(number) {
  let o = null; try { o = JSON.parse(sessionStorage.getItem("rp_last") || "null"); } catch {}
  if (!o || o.number !== number) return renderTrack(number);
  document.title = `Pedido ${number} · ${settings.storeName}`;
  const needsRef = payMeta(o.payment.method)?.needsRef;
  app.innerHTML = `<div class="view wrap"><div class="thanks">
    <svg class="thanks-check" viewBox="0 0 84 84" aria-hidden="true"><circle cx="42" cy="42" r="38"/><path d="M27 43.5 37.5 54 58 32"/></svg>
    <h1>¡Pedido recibido, ${esc(o.customer.name.split(" ")[0])}!</h1>
    <p>Tu número de pedido es</p>
    <div class="order-no"><b class="num">${esc(number)}</b><button class="copy" data-copy="${esc(number)}">${icon("copy")}Copiar</button></div>
    <p>${o.delivery.type === "mesa" ? "Ya lo tenemos en cocina. Te lo llevamos a tu mesa." : needsRef ? "Envíanos el mensaje por WhatsApp para agilizar la verificación del pago. Apenas lo confirmemos entra al horno." : "Envíanos el mensaje por WhatsApp y te confirmamos el pedido enseguida."}</p>
    <div class="thanks-actions">
      ${o.delivery.type === "mesa" ? "" : `<a class="btn wa block" href="${waLink(settings.whatsapp, waMessage(o))}" target="_blank" rel="noopener">${icon("whatsapp")}Enviar pedido por WhatsApp</a>`}
      <a class="btn soft block" href="#/seguimiento/${encodeURIComponent(number)}">Ver el estado de mi pedido</a>
    </div>
    <div class="panel">
      <div class="mini-list" style="padding:0 0 14px">${o.items.map((l) => `<div class="mini"><img ${imgSrc(l.image)} alt=""><div>${l.qty}× ${esc(l.name)}<small>${esc(l.detail || "")}</small></div><b class="num">${usd(l.price * l.qty)}</b></div>`).join("")}</div>
      <div class="sum num">
        <div class="sum-row"><span>Pago</span><span>${esc(o.payment.label)}${o.payment.reference ? ` · Ref. ${esc(o.payment.reference)}` : ""}</span></div>
        <div class="sum-row"><span>Entrega</span><span>${esc(o.delivery.label)}${o.when ? ` · ${esc(o.when)}` : ""}</span></div>
        <div class="sum-row total"><span>Total</span><span>${usd(o.pricing.total)}<small>${bsRaw(o.pricing.totalBs)}</small></span></div>
      </div>
    </div>
  </div></div>`;
  app.querySelector("[data-copy]").onclick = (e) => copyText(e.currentTarget.dataset.copy, "Número de pedido copiado");
}

// ───────── Seguimiento ─────────
let trackTimer;
async function renderTrack(number = "") {
  clearInterval(trackTimer);
  document.title = `Seguir mi pedido · ${settings.storeName}`;
  const mine = S.get("rp_my_orders", []);
  app.innerHTML = `<div class="view wrap track">
    <a class="pd-back" href="#/">${icon("back", "sm")}Volver al menú</a>
    <div><h1>Seguir mi pedido</h1><p class="note">Escribe tu número de pedido, por ejemplo RP-0012.</p></div>
    <form id="tf"><label class="sr" for="tn">Número de pedido</label><input class="input" id="tn" name="n" value="${esc(number)}" placeholder="RP-0000" autocomplete="off"><button class="btn red">Buscar</button></form>
    ${!number && mine.length ? `<div class="chips-s">${mine.map((n) => `<a class="chip-s" href="#/seguimiento/${esc(n)}">${esc(n)}</a>`).join("")}</div>` : ""}
    <div id="tres"></div>
  </div>`;
  $("#tf").onsubmit = (e) => { e.preventDefault(); const n = normalizeNo(e.target.n.value); if (n) navigate(`#/seguimiento/${n}`); else $("#tres").innerHTML = `<div class="panel"><p class="lead" style="margin:0">Escribe el número que te dimos al pedir, por ejemplo <b>RP-0012</b>. También lo tienes en el mensaje de WhatsApp.</p></div>`; };
  if (!number) return;
  const res = $("#tres");
  res.innerHTML = `<div class="skel" style="height:220px"></div>`;
  const paint = async () => {
    const tr = await db.getTracking(normalizeNo(number)).catch(() => null);
    if (!$("#tres")) return clearInterval(trackTimer);
    if (!tr) { res.innerHTML = `<div class="panel"><h2>No encontramos ese pedido</h2><p class="lead" style="margin:0">Revisa el número o escríbenos por <a href="${waLink(settings.whatsapp, `Hola, quiero consultar mi pedido ${number}`)}" target="_blank" rel="noopener">WhatsApp</a>.</p></div>`; return clearInterval(trackTimer); }
    const first = (tr.history || [])[0]?.status || tr.status;
    const flow = flowFor(tr.deliveryType, first === "pendiente" ? "pendiente" : "por_verificar");
    const reached = new Map((tr.history || []).map((h) => [h.status, h.at]));
    const cur = flow.indexOf(tr.status);
    res.innerHTML = `<div class="panel" style="display:grid;gap:18px">
      <div style="display:flex;justify-content:space-between;gap:12px;align-items:center;flex-wrap:wrap">
        <div><span class="note">Pedido</span><div style="font-variation-settings:'wdth' 66;font-weight:800;font-size:32px;line-height:1" class="num">${esc(tr.number)}</div></div>
        <span class="status ${STATUS[tr.status]?.tone}">${STATUS[tr.status]?.label || tr.status}</span>
      </div>
      ${tr.status === "cancelado" ? `<p class="note">Este pedido fue cancelado. Si tienes dudas, escríbenos por WhatsApp.</p>` : `
      <ol class="timeline">${flow.map((s, i) => `<li class="${i < cur ? "done" : i === cur ? "now" : "todo"}" style="--i:${i}"><span class="dot">${i <= cur ? icon(s === "preparando" ? "flame" : "check") : ""}</span><div><b>${STATUS[s].label}${s === "listo" && tr.deliveryType === "mesa" ? " para servir" : s === "listo" ? " para retirar" : ""}</b>${reached.get(s) ? `<small>${dateTime(reached.get(s))}</small>` : ""}</div></li>`).join("")}</ol>`}
      <div class="sum num" style="border-top:1px solid var(--line);padding-top:14px">
        ${tr.items.map((i) => `<div class="trow"><b>${i.qty}× ${esc(i.name)}</b>${i.detail ? `<small>${esc(i.detail)}</small>` : ""}</div>`).join("")}
        <div class="sum-row total"><span>Total</span><span>${usd(tr.total)}</span></div>
      </div>
      <p class="note">Esta página se actualiza sola.</p>
    </div>`;
    if (["entregado", "cancelado"].includes(tr.status)) clearInterval(trackTimer);
  };
  await paint();
  trackTimer = setInterval(paint, 20000);
}
const normalizeNo = (v) => { const d = String(v).replace(/\D/g, ""); return d ? "RP-" + d.padStart(4, "0") : ""; };

// ───────── Arranque ─────────
(async function boot() {
  app.innerHTML = `<div class="wrap" style="padding-top:20px;display:grid;gap:14px"><div class="skel" style="height:200px"></div>${Array.from({ length: 4 }, () => `<div class="skel" style="height:120px"></div>`).join("")}</div>`;
  try { db = await getDB(); }
  catch (e) { app.innerHTML = `<div class="wrap empty">${icon("x")}<h2>No pudimos conectar con el menú</h2><p>Revisa tu conexión y recarga la página.</p></div>`; return; }
  if (DEMO) { const f = document.createElement("div"); f.className = "demo-flag"; f.textContent = "Modo demo"; f.title = "Los datos se guardan solo en este navegador hasta conectar Firebase"; document.body.append(f); }
  let gotS = false, gotP = false;
  const start = () => { if (ready || !gotS || !gotP) return; ready = true; loadCoupon().then(() => { paintBagCount(); route(); }); };
  const repaint = () => {
    if (!ready) return;
    if (lastRoute === "catalog" && !ps.classList.contains("on")) { const st = scrollY; renderCatalog(parse().q); window.scrollTo({ top: st, behavior: "instant" }); }
    if ($("#drawer").classList.contains("on")) renderCart();
    paintCartBar();
  };
  db.watchSettings((s) => { settings = s; gotS = true; paintChrome(); repaint(); start(); });
  db.watchProducts((ps_) => { products = ps_; gotP = true; if (!ready) return start(); repaint(); });
  setInterval(() => { if (ready && lastRoute === "catalog") { paintNotice(); paintChrome(); } }, 60000);
})();

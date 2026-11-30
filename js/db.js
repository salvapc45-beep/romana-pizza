// Capa de datos de Romana Pizza (proyecto propio, independiente de cualquier otra tienda).
// Con claves de Firebase en config.js usa Firestore + Auth (plan gratuito Spark).
// Sin claves usa localStorage (MODO DEMO) con la misma interfaz.
import { firebaseConfig, DEMO, DEMO_ADMIN, FIREBASE_VERSION } from "./config.js";
import { seedSettings, seedProducts } from "./seed.js";

const clone = (o) => JSON.parse(JSON.stringify(o));
export const pad = (n) => "RP-" + String(n).padStart(4, "0");
export const stockKey = (color, size) => `${color || "-"}|${size || "-"}`;

// ───────────────────────── Imágenes ─────────────────────────
// Reduce y comprime antes de subir (máx. 1400 px, WebP o JPEG).
export async function compressImage(file, max = 1400, quality = 0.82) {
  if (!file.type.startsWith("image/")) throw new Error("El archivo debe ser una imagen.");
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) return file;
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  const type = c.toDataURL("image/webp").startsWith("data:image/webp") ? "image/webp" : "image/jpeg";
  return await new Promise((res) => c.toBlob((b) => res(b), type, quality));
}
const blobToDataURL = (b) => new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(b); });


// ───────────────────── Escritura genérica (ambos modos) ─────────────────────
// Operaciones: { col, id, data, merge }  o  { col, id, del: true }
// Marcadores dentro de data: { __inc: n } suma, { __del: true } borra el campo.
export const inc = (n) => ({ __inc: n });
export const delField = () => ({ __del: true });
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const isPlain = (v) => v && typeof v === "object" && !Array.isArray(v);
function applyMarkers(target, src) {
  const out = isPlain(target) ? { ...target } : {};
  for (const [k, v] of Object.entries(src)) {
    if (isPlain(v) && "__inc" in v) out[k] = (+out[k] || 0) + v.__inc;
    else if (isPlain(v) && v.__del) delete out[k];
    else if (isPlain(v)) out[k] = applyMarkers(out[k], v);
    else out[k] = v;
  }
  return out;
}
const stripMarkers = (v) => isPlain(v) ? Object.fromEntries(Object.entries(v).filter(([, x]) => !(isPlain(x) && x.__del)).map(([k, x]) => [k, isPlain(x) && "__inc" in x ? x.__inc : stripMarkers(x)])) : Array.isArray(v) ? v.map(stripMarkers) : v;
function matches(d, where = []) {
  return where.every(([f, op, val]) => {
    const x = f.split(".").reduce((o, k) => o?.[k], d);
    switch (op) {
      case "==": return x === val; case "!=": return x !== val; case "in": return val.includes(x);
      case ">=": return x >= val; case "<=": return x <= val; case ">": return x > val; case "<": return x < val;
      case "array-contains": return Array.isArray(x) && x.includes(val);
      default: return true;
    }
  });
}
function shape(list, { where, orderBy: ob, desc, limit: lim } = {}) {
  let r = list.filter((d) => matches(d, where));
  if (ob) r.sort((a, b) => ((a[ob] ?? 0) > (b[ob] ?? 0) ? 1 : (a[ob] ?? 0) < (b[ob] ?? 0) ? -1 : 0) * (desc ? -1 : 1));
  return lim ? r.slice(0, lim) : r;
}

// ───────────────────────── MODO DEMO ─────────────────────────
function makeLocal() {
  const K = { s: "rp_settings", p: "rp_products", o: "rp_orders", c: "rp_counter", cp: "rp_coupons", a: "rp_admin" };
  const mem = {};
  const get = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return k in mem ? mem[k] : d; } };
  const set = (k, v) => {
    try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { mem[k] = v; if (e.name === "QuotaExceededError") throw new Error("El navegador se quedó sin espacio para el modo demo. Usa imágenes más livianas o conecta Firebase."); }
    window.dispatchEvent(new CustomEvent("rp:change", { detail: k }));
  };
  if (!get(K.s)) set(K.s, seedSettings);
  if (!get(K.p)) set(K.p, seedProducts.map((p) => ({ ...p, createdAt: Date.now() })));
  if (!get(K.cp)) set(K.cp, { ROMANA10: { code: "ROMANA10", type: "percent", value: 10, min: 15, active: true, uses: 0 } });

  // Colecciones genéricas. products, orders y settings reutilizan las claves de arriba.
  const SPECIAL = { products: { key: K.p, idf: "id" }, orders: { key: K.o, idf: "number" }, settings: { key: K.s, single: "store" } };
  const colKey = (col) => SPECIAL[col]?.key || "rp_c_" + col;
  function readCol(col) {
    const c = SPECIAL[col];
    if (!c) return get(colKey(col), {});
    if (c.single) return { [c.single]: get(c.key, seedSettings) };
    const m = {}; get(c.key, []).forEach((d) => (m[d[c.idf]] = d)); return m;
  }
  function writeCol(col, map) {
    const c = SPECIAL[col];
    if (!c) return set(colKey(col), map);
    if (c.single) return set(c.key, map[c.single]);
    set(c.key, Object.entries(map).map(([id, d]) => ({ ...d, [c.idf]: id })));
  }
  if (!get("rp_c_admins")) set("rp_c_admins", { demo: { email: DEMO_ADMIN.email, role: "admin", name: "Administrador", password: DEMO_ADMIN.password } });

  const listeners = (key, fn) => {
    const h = (e) => { if (!e.detail || e.detail === key || e.key === key) fn(); };
    window.addEventListener("rp:change", h); window.addEventListener("storage", h);
    fn();
    return () => { window.removeEventListener("rp:change", h); window.removeEventListener("storage", h); };
  };

  return {
    mode: "demo",
    // ── genérico ──
    newId,
    async get(col, id) { const d = readCol(col)[id]; return d ? { id, ...d } : null; },
    async list(col, opts = {}) { return shape(Object.entries(readCol(col)).map(([id, d]) => ({ id, ...d })), opts); },
    watch(col, opts, cb) { return listeners(colKey(col), () => cb(shape(Object.entries(readCol(col)).map(([id, d]) => ({ id, ...d })), opts))); },
    watchDoc(col, id, cb) { return listeners(colKey(col), () => { const d = readCol(col)[id]; cb(d ? { id, ...d } : null); }); },
    async write(ops) {
      const maps = {};
      for (const op of ops) {
        const m = (maps[op.col] ??= readCol(op.col));
        if (op.del) delete m[op.id];
        else m[op.id] = op.merge ? applyMarkers(m[op.id], op.data) : stripMarkers(op.data);
      }
      Object.entries(maps).forEach(([col, m]) => writeCol(col, m));
      return { pending: false };
    },
    async writeIf(guard, ops) {
      const d = readCol(guard.col)[guard.id] || null;
      if (!guard.test(d)) return false;
      await this.write(ops); return true;
    },
    online() { return true },
    onConnection(cb) { cb(true); return () => {}; },
    async createUser({ email, password, name, role }) {
      const all = get("rp_c_admins", {});
      if (Object.values(all).some((u) => u.email === email.trim().toLowerCase())) throw new Error("Ya existe un usuario con ese correo.");
      const id = newId(); all[id] = { email: email.trim().toLowerCase(), password, name, role, createdAt: Date.now() }; set("rp_c_admins", all); return id;
    },

    async getSettings() { return get(K.s, seedSettings); },
    watchSettings(cb) { return listeners(K.s, () => cb(get(K.s, seedSettings))); },
    async saveSettings(patch) { set(K.s, { ...get(K.s, seedSettings), ...patch }); },

    async listProducts({ all = false } = {}) {
      const ps = get(K.p, []).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      return all ? ps : ps.filter((p) => p.visible);
    },
    watchProducts(cb, { all = false } = {}) { return listeners(K.p, async () => cb(await this.listProducts({ all }))); },
    async saveProduct(p) {
      const ps = get(K.p, []);
      if (!p.id) { p.id = "p-" + Math.random().toString(36).slice(2, 9); p.createdAt = Date.now(); p.order = (Math.max(0, ...ps.map((x) => x.order || 0))) + 1; }
      const i = ps.findIndex((x) => x.id === p.id);
      i >= 0 ? (ps[i] = p) : ps.push(p);
      set(K.p, ps); return p.id;
    },
    async deleteProduct(id) { set(K.p, get(K.p, []).filter((p) => p.id !== id)); },
    async reorderProducts(ids) { const ps = get(K.p, []); ids.forEach((id, i) => { const p = ps.find((x) => x.id === id); if (p) p.order = i + 1; }); set(K.p, ps); },

    async uploadImage(file) { return blobToDataURL(await compressImage(file)); },

    async getCoupon(code) { const c = get(K.cp, {})[code.trim().toUpperCase()]; return c && c.active ? c : null; },
    async listCoupons() { return Object.values(get(K.cp, {})); },
    async saveCoupon(c) { const all = get(K.cp, {}); c.code = c.code.trim().toUpperCase(); all[c.code] = { uses: 0, ...all[c.code], ...c }; set(K.cp, all); },
    async deleteCoupon(code) { const all = get(K.cp, {}); delete all[code]; set(K.cp, all); },

    async createOrder(order, proofFile) {
      if (proofFile) order.payment.proofUrl = await blobToDataURL(await compressImage(proofFile, 1200, 0.7));
      const n = get(K.c, 0) + 1; set(K.c, n);
      const number = pad(n);
      const now = Date.now();
      const full = { ...order, number, n, createdAt: now, updatedAt: now, history: [{ status: order.status, at: now }] };
      const os = get(K.o, []); os.unshift(full); set(K.o, os);
      if (order.coupon) { const all = get(K.cp, {}); if (all[order.coupon]) { all[order.coupon].uses = (all[order.coupon].uses || 0) + 1; set(K.cp, all); } }
      return number;
    },
    async getTracking(number) {
      const o = get(K.o, []).find((x) => x.number === number.trim().toUpperCase());
      return o ? trackingOf(o) : null;
    },
    watchOrders(cb) { return listeners(K.o, () => cb(get(K.o, []))); },
    async updateOrder(number, patch, newStatus) {
      const os = get(K.o, []); const o = os.find((x) => x.number === number); if (!o) return;
      Object.assign(o, patch, { updatedAt: Date.now() });
      if (newStatus && newStatus !== o.status) { o.status = newStatus; o.history = [...(o.history || []), { status: newStatus, at: Date.now() }]; }
      set(K.o, os);
    },
    async approvePayment(number) { return this.updateOrder(number, { confirmedAt: Date.now() }, "confirmado"); },
    async proofURL(o) { return o.payment?.proofUrl || null; },

    async login(email, password) {
      const users = get("rp_c_admins", {});
      const hit = Object.entries(users).find(([, u]) => u.email === email.trim().toLowerCase() && u.password === password && !u.disabled);
      if (hit) { set(K.a, { uid: hit[0], email: hit[1].email, at: Date.now() }); return true; }
      throw new Error("Correo o contraseña incorrectos.");
    },
    async logout() { set(K.a, null); },
    async resetPassword() { throw new Error("En modo demo no se envían correos."); },
    onAuth(cb) { return listeners(K.a, () => { const s = get(K.a, null); if (!s) return cb(null); const u = get("rp_c_admins", {})[s.uid || "demo"] || { role: "admin" }; cb({ uid: s.uid || "demo", email: s.email, admin: !u.disabled, role: u.role || "admin", name: u.name || "" }); }); },
    async resetDemo() { try { Object.keys(localStorage).filter((k) => k.startsWith("rp_")).forEach((k) => localStorage.removeItem(k)); } catch {} location.reload(); }
  };
}

export function trackingOf(o) {
  return {
    number: o.number, status: o.status, createdAt: o.createdAt, updatedAt: o.updatedAt || o.createdAt,
    total: o.pricing.total, deliveryType: o.delivery.type, table: o.delivery.table || "", history: o.history || [],
    items: o.items.map((i) => ({ name: i.name, qty: i.qty, detail: i.detail || "" })),
    eta: o.eta || ""
  };
}

// ───────────────────────── FIREBASE ─────────────────────────
// Plan gratuito (Spark): sin Cloud Storage. Las fotos y comprobantes se comprimen
// y se guardan en Firestore (colecciones "media" y "proofs").
const MEDIA_MAX = 900000; // bytes de texto por documento (Firestore admite 1 MiB)
async function toDataURLUnder(file, max, q, limit = MEDIA_MAX) {
  let size = max, quality = q, url = "";
  for (let i = 0; i < 5; i++) {
    url = await blobToDataURL(await compressImage(file, size, quality));
    if (url.length < limit) return url;
    size = Math.round(size * 0.8); quality = Math.max(0.5, quality - 0.08);
  }
  throw new Error("La imagen es demasiado pesada. Prueba con otra foto.");
}

async function makeFirebase() {
  const v = FIREBASE_VERSION;
  const [{ initializeApp }, fs, au] = await Promise.all([
    import(`https://www.gstatic.com/firebasejs/${v}/firebase-app.js`),
    import(`https://www.gstatic.com/firebasejs/${v}/firebase-firestore.js`),
    import(`https://www.gstatic.com/firebasejs/${v}/firebase-auth.js`)
  ]);
  const app = initializeApp(firebaseConfig);
  // Caché local persistente: la caja sigue funcionando sin internet y sincroniza al volver
  let db;
  try { db = fs.initializeFirestore(app, { localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }) }); }
  catch { db = fs.getFirestore(app); }
  const auth = au.getAuth(app);
  const { doc, getDoc, setDoc, deleteDoc, collection, query, where, getDocs, onSnapshot, runTransaction, writeBatch, orderBy, limit, increment } = fs;
  const conv = (v) => {
    if (isPlain(v)) { if ("__inc" in v) return increment(v.__inc); if (v.__del) return fs.deleteField(); return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, conv(x)])); }
    return Array.isArray(v) ? v.map(conv) : v;
  };
  // En escrituras con merge, un mapa vacío significa "sin cambios en sus campos".
  // Firestore lo interpreta como "dejar el mapa vacío" y borraba el stock al editar un producto.
  const convMerge = (v) => {
    if (!isPlain(v)) return conv(v);
    if ("__inc" in v || v.__del) return conv(v);
    const out = {};
    for (const [k, x] of Object.entries(v)) {
      if (x === undefined) continue;
      if (isPlain(x) && !("__inc" in x) && !x.__del) { const c = convMerge(x); if (Object.keys(c).length) out[k] = c; }
      else out[k] = conv(x);
    }
    return out;
  };
  const setOp = (b, op) => { const ref = doc(db, op.col, op.id); if (op.del) b.delete(ref); else if (op.merge) b.set(ref, convMerge(op.data), { merge: true }); else b.set(ref, conv(op.data)); };
  const buildQ = (col, { where: w = [], orderBy: ob, desc, limit: lim } = {}) => {
    const parts = w.map(([f, op, val]) => where(f, op, val));
    if (ob) parts.push(orderBy(ob, desc ? "desc" : "asc"));
    if (lim) parts.push(limit(lim));
    return query(collection(db, col), ...parts);
  };
  const withId = (d) => ({ id: d.id, ...d.data(), _pending: d.metadata?.hasPendingWrites || false });
  const settingsRef = doc(db, "settings", "store");
  const byOrder = (a, b) => (a.order ?? 0) - (b.order ?? 0);
  const productsQ = (all) => all ? collection(db, "products") : query(collection(db, "products"), where("visible", "==", true));
  const rid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  // Caché de fotos: memoria + Cache Storage del navegador (las fotos no cambian)
  const memo = new Map();
  async function media(id) {
    if (memo.has(id)) return memo.get(id);
    const p = (async () => {
      let cache = null;
      try { cache = await caches.open("rp-media-v1"); const hit = await cache.match("/media/" + id); if (hit) return await hit.text(); } catch {}
      const s = await getDoc(doc(db, "media", id));
      const data = s.exists() ? s.data().data : "";
      if (data && cache) cache.put("/media/" + id, new Response(data)).catch(() => {});
      return data;
    })();
    memo.set(id, p);
    return p;
  }
  const hydrate = (img) => {
    const id = img.dataset.media; if (!id || img.dataset.mediaDone) return;
    img.dataset.mediaDone = "1";
    media(id).then((d) => { if (d) img.src = d; }).catch(() => {});
  };
  const mo = new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => {
    if (n.nodeType !== 1) return;
    if (n.matches?.("img[data-media]")) hydrate(n);
    n.querySelectorAll?.("img[data-media]").forEach(hydrate);
  })));
  mo.observe(document.documentElement, { childList: true, subtree: true });

  return {
    mode: "firebase",
    // ── genérico ──
    newId,
    async get(col, id) { const s = await getDoc(doc(db, col, id)); return s.exists() ? { id: s.id, ...s.data() } : null; },
    async list(col, opts = {}) { const s = await getDocs(buildQ(col, opts)); return s.docs.map(withId); },
    watch(col, opts, cb) { return onSnapshot(buildQ(col, opts), { includeMetadataChanges: true }, (s) => cb(s.docs.map(withId)), (e) => { console.error(col, e); cb([]); }); },
    watchDoc(col, id, cb) { return onSnapshot(doc(db, col, id), (s) => cb(s.exists() ? { id: s.id, ...s.data() } : null), (e) => console.error(e)); },
    async write(ops, { wait = 6000 } = {}) {
      const b = writeBatch(db);
      for (const op of ops) setOp(b, op);
      const p = b.commit();
      let done = false;
      p.then(() => (done = true)).catch((e) => { console.error(e); window.dispatchEvent(new CustomEvent("rp:write-error", { detail: e })); });
      // Sin internet el lote queda guardado en el dispositivo y se envía al reconectar
      await Promise.race([p, new Promise((r) => setTimeout(r, navigator.onLine ? wait : 300))]);
      if (done) await p; // si ya respondió la nube, que un rechazo llegue como error a quien guarda
      return { pending: !done };
    },
    // Escribe solo si el documento guardián cumple la condición (en una transacción).
    // Evita, por ejemplo, descontar dos veces el stock de un pedido aprobado dos veces.
    async writeIf(guard, ops) {
      return await runTransaction(db, async (tx) => {
        const s = await tx.get(doc(db, guard.col, guard.id));
        if (!guard.test(s.exists() ? s.data() : null)) return false;
        for (const op of ops) setOp(tx, op);
        return true;
      });
    },
    online() { return navigator.onLine; },
    onConnection(cb) { const f = () => cb(navigator.onLine); addEventListener("online", f); addEventListener("offline", f); f(); return () => { removeEventListener("online", f); removeEventListener("offline", f); }; },
    // Crea un usuario de Auth sin cerrar la sesión del admin (app secundaria)
    async createUser({ email, password, name, role }) {
      const sec = initializeApp(firebaseConfig, "sec-" + newId());
      const a2 = au.getAuth(sec);
      try {
        const cred = await au.createUserWithEmailAndPassword(a2, email.trim(), password);
        await setDoc(doc(db, "admins", cred.user.uid), { email: email.trim().toLowerCase(), name, role, createdAt: Date.now() });
        await au.signOut(a2);
        return cred.user.uid;
      } catch (e) {
        throw new Error(e.code === "auth/email-already-in-use" ? "Ya existe un usuario con ese correo." : e.code === "auth/weak-password" ? "La contraseña debe tener al menos 6 caracteres." : "No se pudo crear el usuario.");
      }
    },

    async getSettings() { const s = await getDoc(settingsRef); return s.exists() ? s.data() : seedSettings; },
    watchSettings(cb) { return onSnapshot(settingsRef, (s) => cb(s.exists() ? s.data() : seedSettings), (e) => console.error(e)); },
    async saveSettings(patch) { await setDoc(settingsRef, clone(patch), { merge: true }); },

    async listProducts({ all = false } = {}) { const s = await getDocs(productsQ(all)); return s.docs.map((d) => ({ id: d.id, ...d.data() })).sort(byOrder); },
    watchProducts(cb, { all = false } = {}) { return onSnapshot(productsQ(all), (s) => cb(s.docs.map((d) => ({ id: d.id, ...d.data() })).sort(byOrder)), (e) => console.error(e)); },
    async saveProduct(p) {
      const data = clone(p);
      if (!data.id) {
        const s = await getDocs(query(collection(db, "products"), orderBy("order", "desc"), limit(1)));
        data.order = (s.docs[0]?.data().order || 0) + 1; data.createdAt = Date.now();
        data.id = "p-" + rid();
      }
      const id = data.id; delete data.id;
      await setDoc(doc(db, "products", id), data); return id;
    },
    async deleteProduct(id) { await deleteDoc(doc(db, "products", id)); },
    async reorderProducts(ids) { const b = writeBatch(db); ids.forEach((id, i) => b.update(doc(db, "products", id), { order: i + 1 })); await b.commit(); },

    async uploadImage(file) {
      const data = await toDataURLUnder(file, 1200, 0.8);
      const id = rid();
      await setDoc(doc(db, "media", id), { data, createdAt: Date.now() });
      memo.set(id, Promise.resolve(data));
      return "media:" + id;
    },

    async getCoupon(code) { try { const s = await getDoc(doc(db, "coupons", code.trim().toUpperCase())); return s.exists() && s.data().active ? s.data() : null; } catch { return null; } },
    async listCoupons() { const s = await getDocs(collection(db, "coupons")); return s.docs.map((d) => d.data()); },
    async saveCoupon(c) { c.code = c.code.trim().toUpperCase(); await setDoc(doc(db, "coupons", c.code), { uses: 0, ...c }, { merge: true }); },
    async deleteCoupon(code) { await deleteDoc(doc(db, "coupons", code)); },

    async createOrder(order, proofFile) {
      if (proofFile) {
        const data = await toDataURLUnder(proofFile, 1400, 0.72);
        const pid = rid();
        await setDoc(doc(db, "proofs", pid), { data, createdAt: Date.now() });
        order.payment.proofId = pid;
      }
      const counterRef = doc(db, "meta", "counter");
      return await runTransaction(db, async (tx) => {
        const c = await tx.get(counterRef);
        const n = (c.exists() ? c.data().n : 0) + 1;
        const number = pad(n);
        const now = Date.now();
        const full = { ...clone(order), number, n, createdAt: now, updatedAt: now, history: [{ status: order.status, at: now }] };
        tx.set(counterRef, { n });
        tx.set(doc(db, "orders", number), full);
        tx.set(doc(db, "tracking", number), trackingOf(full));
        if (order.coupon) tx.update(doc(db, "coupons", order.coupon), { uses: increment(1) });
        return number;
      });
    },
    async getTracking(number) { const s = await getDoc(doc(db, "tracking", number.trim().toUpperCase())); return s.exists() ? s.data() : null; },
    watchOrders(cb) { return onSnapshot(query(collection(db, "orders"), orderBy("n", "desc"), limit(500)), (s) => cb(s.docs.map((d) => d.data())), (e) => console.error(e)); },
    async updateOrder(number, patch, newStatus) {
      const ref = doc(db, "orders", number);
      await runTransaction(db, async (tx) => {
        const s = await tx.get(ref); if (!s.exists()) return;
        const o = { ...s.data(), ...clone(patch), updatedAt: Date.now() };
        if (newStatus && newStatus !== o.status) { o.status = newStatus; o.history = [...(o.history || []), { status: newStatus, at: Date.now() }]; }
        tx.set(ref, o); tx.set(doc(db, "tracking", number), trackingOf(o));
      });
    },
    async approvePayment(number) { return this.updateOrder(number, { confirmedAt: Date.now() }, "confirmado"); },
    async proofURL(o) {
      if (o.payment?.proofUrl) return o.payment.proofUrl;
      if (!o.payment?.proofId) return null;
      try { const s = await getDoc(doc(db, "proofs", o.payment.proofId)); return s.exists() ? s.data().data : null; } catch { return null; }
    },

    async login(email, password) {
      try { await au.signInWithEmailAndPassword(auth, email.trim(), password); }
      catch (e) { throw new Error(e.code === "auth/too-many-requests" ? "Demasiados intentos. Espera unos minutos." : "Correo o contraseña incorrectos."); }
    },
    async logout() { await au.signOut(auth); },
    async resetPassword(email) { await au.sendPasswordResetEmail(auth, email.trim()); },
    onAuth(cb) {
      return au.onAuthStateChanged(auth, async (u) => {
        if (!u) return cb(null);
        let prof = null;
        try { const s = await getDoc(doc(db, "admins", u.uid)); prof = s.exists() ? s.data() : null; } catch {}
        cb({ email: u.email, uid: u.uid, admin: !!prof && !prof.disabled, role: prof?.role || "admin", name: prof?.name || "" });
      });
    },
    // Carga los datos de ejemplo la primera vez (solo admin)
    async seedIfEmpty() {
      // Solo en un proyecto nuevo de verdad: se consulta al servidor, nunca a la caché,
      // y nunca si la tienda ya tiene ajustes guardados.
      if (!navigator.onLine) return;
      const s = await fs.getDocFromServer(settingsRef);
      if (s.exists()) return;
      await setDoc(settingsRef, seedSettings);
      const p = await fs.getDocsFromServer(query(collection(db, "products"), limit(1)));
      if (p.empty) { const b = writeBatch(db); seedProducts.forEach(({ id, ...d }) => b.set(doc(db, "products", id), { ...d, createdAt: Date.now() })); await b.commit(); }
    }
  };
}

let _db;
export async function getDB() {
  if (_db) return _db;
  _db = DEMO ? makeLocal() : await makeFirebase();
  return _db;
}

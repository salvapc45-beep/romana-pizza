// ─────────────────────────────────────────────────────────────
//  Romana Pizza · Configuración
//  Pega aquí las claves del proyecto de Firebase DE ROMANA PIZZA
//  (Consola de Firebase → Configuración del proyecto → Tus apps → Web).
//  Mientras apiKey esté vacío, el menú funciona en MODO DEMO:
//  los datos se guardan solo en este navegador.
// ─────────────────────────────────────────────────────────────
// Proyecto propio de Romana Pizza: romana-pizza-ab68d (no comparte nada con otros proyectos).
// Estas claves de la web son públicas por diseño: la seguridad la dan las reglas de Firestore.
export const firebaseConfig = {
  apiKey: "AIzaSyBKpldpR6K6lH0qRSfHg6EEZCVFg6pD22c",
  authDomain: "romana-pizza-ab68d.firebaseapp.com",
  projectId: "romana-pizza-ab68d",
  storageBucket: "romana-pizza-ab68d.firebasestorage.app",
  messagingSenderId: "721821021899",
  appId: "1:721821021899:web:903d185998992f733f0d4e"
};

// Modo demo: sin claves, o forzado con ?demo en localhost (solo para pruebas)
const forceDemo = typeof location !== "undefined" && /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && new URLSearchParams(location.search).has("demo");
export const DEMO = !firebaseConfig.apiKey || forceDemo;

// Credenciales del panel en modo demo (no se usan con Firebase)
export const DEMO_ADMIN = { email: "admin@romanapizza.demo", password: "romana2026" };

// Versión del SDK de Firebase que se carga desde la CDN de Google
export const FIREBASE_VERSION = "11.0.2";

// Datos iniciales de Romana Pizza (MODO DEMO y primera carga de Firebase).
// Todo se edita desde el panel: menú, precios, ingredientes, horario, zonas y pagos.
// Menú, precios y datos de pago son de ejemplo: cámbialos por los reales antes de publicar.

const P = (p, m, f) => ({ p, m, f });

export const seedSettings = {
  storeName: "Romana Pizza",
  tagline: "Amor en cada slice",
  whatsapp: "584120000000",
  instagram: "romanapizza_a",
  address: "Guasimal, Maracay",
  mapsUrl: "https://maps.google.com/?q=Guasimal+Maracay",
  reviewsUrl: "https://www.google.com/maps/search/Romana+Pizza+Guasimal",
  prepTime: "25–40 min",
  bcvRate: 950,
  rateUpdatedAt: Date.now(),
  storeStatus: "auto", // auto · abierto · cerrado
  schedule: [
    { day: 0, name: "Domingo", open: true, from: "18:00", to: "23:30" },
    { day: 1, name: "Lunes", open: false, from: "18:00", to: "23:00" },
    { day: 2, name: "Martes", open: true, from: "18:00", to: "23:00" },
    { day: 3, name: "Miércoles", open: true, from: "18:00", to: "23:00" },
    { day: 4, name: "Jueves", open: true, from: "18:00", to: "23:00" },
    { day: 5, name: "Viernes", open: true, from: "18:00", to: "23:59" },
    { day: 6, name: "Sábado", open: true, from: "18:00", to: "23:59" }
  ],
  sizes: [
    { id: "p", name: "Personal", detail: "25 cm · 4 porciones" },
    { id: "m", name: "Mediana", detail: "30 cm · 6 porciones" },
    { id: "f", name: "Familiar", detail: "36 cm · 8 porciones" }
  ],
  categories: [
    { id: "promos", name: "Promos" },
    { id: "pizzas", name: "Pizzas" },
    { id: "entradas", name: "Entradas" },
    { id: "bebidas", name: "Bebidas" },
    { id: "postres", name: "Postres" }
  ],
  // Ingredientes que el admin asigna a cada pizza y que se usan en "Arma tu pizza"
  ingredientGroups: ["Quesos", "Carnes", "Vegetales", "Especiales"],
  ingredients: [
    { id: "mozzarella", name: "Mozzarella extra", group: "Quesos", price: P(1, 1.5, 2), available: true, color: "#F4D58A" },
    { id: "parmesano", name: "Parmesano", group: "Quesos", price: P(1, 1.5, 2), available: true, color: "#EAD9A4" },
    { id: "cheddar", name: "Cheddar", group: "Quesos", price: P(1, 1.5, 2), available: true, color: "#F2A93B" },
    { id: "pepperoni", name: "Pepperoni", group: "Carnes", price: P(1, 1.5, 2), available: true, color: "#B3261E" },
    { id: "jamon", name: "Jamón", group: "Carnes", price: P(1, 1.5, 2), available: true, color: "#F2A6A0" },
    { id: "tocineta", name: "Tocineta", group: "Carnes", price: P(1.2, 1.8, 2.4), available: true, color: "#A8402C" },
    { id: "chorizo", name: "Chorizo", group: "Carnes", price: P(1.2, 1.8, 2.4), available: true, color: "#8E2A1E" },
    { id: "pollo", name: "Pollo desmechado", group: "Carnes", price: P(1.2, 1.8, 2.4), available: true, color: "#E8C79A" },
    { id: "champinones", name: "Champiñones", group: "Vegetales", price: P(.8, 1.2, 1.6), available: true, color: "#E8DCC6" },
    { id: "pimenton", name: "Pimentón", group: "Vegetales", price: P(.6, .9, 1.2), available: true, color: "#2F9A45" },
    { id: "cebolla", name: "Cebolla", group: "Vegetales", price: P(.5, .75, 1), available: true, color: "#C9A3D6" },
    { id: "aceitunas", name: "Aceitunas negras", group: "Vegetales", price: P(.6, .9, 1.2), available: true, color: "#1E1A1A" },
    { id: "maiz", name: "Maíz", group: "Vegetales", price: P(.6, .9, 1.2), available: true, color: "#F6C33A" },
    { id: "pina", name: "Piña", group: "Vegetales", price: P(.8, 1.2, 1.6), available: true, color: "#F7D154" },
    { id: "tomate", name: "Tomate", group: "Vegetales", price: P(.5, .75, 1), available: true, color: "#D93A2B" },
    { id: "albahaca", name: "Albahaca", group: "Vegetales", price: P(.4, .6, .8), available: true, color: "#2F8A3C" },
    { id: "borde", name: "Borde relleno de queso", group: "Especiales", price: P(1.5, 2.25, 3), available: true, color: "#E9B26A" },
    { id: "salsa-ajo", name: "Salsa de ajo", group: "Especiales", price: P(.5, .5, .5), available: true, color: "#F7F0DC" }
  ],
  builder: {
    enabled: true,
    name: "Arma tu pizza",
    description: "Masa artesanal, salsa de la casa y mozzarella. Tú eliges el resto.",
    base: P(3, 5.5, 8),
    max: 8,
    image: "img/arma-tu-pizza.svg"
  },
  payments: {
    pagomovil: { enabled: true, bank: "Banco de Venezuela (0102)", phone: "0412-000-0000", id: "V-12.345.678", holder: "Romana Pizza" },
    transferencia: { enabled: false, bank: "Banesco", account: "0134-0000-00-0000000000", id: "V-12.345.678", holder: "Romana Pizza" },
    zelle: { enabled: true, email: "pagos@romanapizza.com", holder: "Romana Pizza" },
    binance: { enabled: true, payId: "000000000", email: "" },
    punto: { enabled: true, note: "Pagas con tarjeta de débito al recibir tu pedido o en el local." },
    efectivo: { enabled: true, note: "Pagas en efectivo al recibir. Dinos con cuánto pagas y llevamos el vuelto." }
  },
  shipping: {
    delivery: { enabled: true, min: 5, freeFrom: 20, zones: [
      { name: "Guasimal", cost: 1 },
      { name: "San Jacinto", cost: 2 },
      { name: "Centro de Maracay", cost: 2 },
      { name: "Las Delicias", cost: 2.5 },
      { name: "El Limón", cost: 3.5 }
    ] },
    retiro: { enabled: true, note: "Retira en nuestro local de Guasimal. Te avisamos por WhatsApp cuando esté lista." },
    mesa: { enabled: true, tables: 12, note: "Pide desde tu mesa y te lo llevamos. Pagas al final." }
  },
  templates: {
    order: "Hola Romana Pizza 🍕 Acabo de hacer el pedido *{numero}*.\n\n{productos}\n\nTotal: *{total}* ({totalBs})\nPago: {metodo} · Ref. {referencia}\nEntrega: {entrega}\n\nA nombre de {cliente}.",
    aprobado: "¡Hola {cliente}! Confirmamos tu pedido *{numero}*. Ya entra al horno 🔥",
    rechazado: "Hola {cliente}, no pudimos verificar el pago del pedido *{numero}*. ¿Nos envías de nuevo la referencia o la captura?",
    en_camino: "¡Tu pedido *{numero}* va en camino! 🛵 Llega en unos minutos.",
    listo: "¡Hola {cliente}! Tu pedido *{numero}* está listo para retirar en Guasimal. Te esperamos.",
    entregado: "¡Gracias por pedir en Romana, {cliente}! Si te gustó, déjanos tu reseña 🙏"
  },
  banners: [
    { id: "b1", image: "img/banner-promo-loca.svg", title: "Promo Loca", subtitle: "2 pizzas medianas de pepperoni y un refresco de 1,5 L por $18", category: "promos", active: true }
  ],
  offers: [],
  upsell: ["refresco-15", "tequenos", "lata", "pan-ajo", "brownie", "pizza-nutella"],
  info: [
    { title: "Horario", body: "De martes a domingo, desde las 6:00 pm. Los lunes descansamos." },
    { title: "Métodos de pago", body: "Pago Móvil, Zelle, Binance, punto de venta y efectivo. Los precios en bolívares se calculan a tasa BCV del día." },
    { title: "Delivery", body: "Llevamos tu pedido en Guasimal y Maracay. El costo depende de tu zona y es gratis desde $20." }
  ]
};

const pizza = (id, name, description, prices, ingredients, extras, badge = "", order = 0) => ({
  id, name, category: "pizzas", type: "pizza", description, prices, ingredients, extras, halfHalf: true,
  images: [`img/${id}.svg`], badge, visible: true, available: true, order
});
const simple = (id, category, name, description, price, badge = "", order = 0) => ({
  id, category, type: "simple", name, description, price, images: [`img/${id}.svg`], badge, visible: true, available: true, order
});
const EXTRAS = ["mozzarella", "parmesano", "cheddar", "pepperoni", "jamon", "tocineta", "chorizo", "pollo", "champinones", "pimenton", "cebolla", "aceitunas", "maiz", "pina", "borde"];

export const seedProducts = [
  simple("promo-loca", "promos", "Promo Loca", "2 pizzas medianas de pepperoni y un refresco de 1,5 L.", 18, "Ahorras $2,50", 1),
  simple("combo-bcv", "promos", "Combo 10$ a BCV", "Pizza mediana de jamón y queso con refresco de 1,5 L. Pagas en bolívares a tasa BCV.", 10, "Favorito", 2),
  simple("combo-personal", "promos", "Combo Personal", "Pizza personal de la casa, 6 tequeños y una lata.", 7, "", 3),
  pizza("margarita", "Margarita", "Salsa de la casa, mozzarella y albahaca fresca.", P(4, 7, 10), ["tomate", "albahaca"], EXTRAS, "", 4),
  pizza("jamon-queso", "Jamón y Queso", "La clásica: jamón ahumado y bastante mozzarella.", P(4.5, 8, 11), ["jamon"], EXTRAS, "", 5),
  pizza("pepperoni", "Pepperoni", "Pepperoni que se dora en el horno y mozzarella.", P(5, 9, 12), ["pepperoni"], EXTRAS, "La más pedida", 6),
  pizza("romana-especial", "Romana Especial", "Pepperoni, jamón, champiñones, pimentón y aceitunas negras.", P(6, 10.5, 14), ["pepperoni", "jamon", "champinones", "pimenton", "aceitunas"], EXTRAS, "De la casa", 7),
  pizza("hawaiana", "Hawaiana", "Jamón y piña dulce.", P(5, 9, 12), ["jamon", "pina"], EXTRAS, "", 8),
  pizza("maiz-tocineta", "Maíz y Tocineta", "Maíz tierno, tocineta crujiente y mozzarella.", P(5.5, 9.5, 13), ["maiz", "tocineta"], EXTRAS, "", 9),
  pizza("vegetariana", "Vegetariana", "Champiñones, pimentón, cebolla, maíz y aceitunas.", P(5, 9, 12), ["champinones", "pimenton", "cebolla", "maiz", "aceitunas"], EXTRAS, "", 10),
  simple("tequenos", "entradas", "Tequeños (6)", "Con salsa de ajo de la casa.", 3.5, "", 11),
  simple("pan-ajo", "entradas", "Pan de ajo", "4 piezas gratinadas con queso.", 2.5, "", 12),
  simple("papas", "entradas", "Papas fritas", "Porción mediana con salsa.", 2.5, "", 13),
  simple("refresco-15", "bebidas", "Refresco 1,5 L", "Cola, naranja o limón.", 2.5, "", 14),
  simple("lata", "bebidas", "Refresco en lata", "355 ml, bien frío.", 1.2, "", 15),
  simple("malta", "bebidas", "Malta", "Botella de 250 ml.", 1.5, "", 16),
  simple("agua", "bebidas", "Agua mineral", "600 ml.", 1, "", 17),
  simple("pizza-nutella", "postres", "Pizza de Nutella", "Personal, con fresas y azúcar glas.", 4.5, "", 18),
  simple("brownie", "postres", "Brownie con helado", "Tibio, con una bola de helado de vainilla.", 2.5, "", 19)
];

// Sugerencias que aparecen en la bolsa ("¿Le sumas algo?")
export const seedUpsell = ["refresco-15", "tequenos", "lata", "pan-ajo", "brownie", "pizza-nutella"];

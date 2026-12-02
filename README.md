# Romana Pizza · Menú digital con pedidos

Web de pedidos de **Romana Pizza** (Guasimal, Maracay) con su propio panel del negocio.
Proyecto independiente: su propio repositorio y su propio proyecto de Firebase.

HTML + CSS + JavaScript sin frameworks. Base de datos en **Firebase (plan gratuito Spark)**. Se publica en **GitHub Pages**.

## Qué tiene

**Menú (index.html)**
- Portada del local con estado abierto/cerrado según el horario, tiempo de preparación y tasa BCV.
- Delivery, retiro o pedido desde la mesa (QR por mesa: `index.html#/mesa/4`).
- Carta por categorías con barra fija, buscador y precios en $ y Bs.
- Ficha de cada pizza: tamaño, mitad y mitad, quitar ingredientes y agregar extras (los que el admin asigna).
- **Arma tu pizza**: base por tamaño + los ingredientes que el cliente elija, con vista previa.
- Pedido con sugerencias, barra de delivery gratis, cupones y combos.
- Pago en 3 pasos: datos, entrega (zona, dirección, hora), pago (Pago Móvil, Zelle, Binance, punto, efectivo con vuelto, pagar al final en mesa) con captura del comprobante.
- Número de pedido RP-0001, mensaje de WhatsApp listo y seguimiento en vivo.
- Repetir el último pedido, horario, presupuesto de eventos y reseñas.

**Panel (admin.html)**
- Inicio: ventas del día y del mes, gráfico de 14 días, lo más pedido, alertas.
- Cocina: pedidos en columnas (nuevos, en el horno, listos) con sonido, cronómetro e impresión de ticket de 80 mm.
- Pedidos: detalle, comprobante, mensajes de WhatsApp por estado.
- Caja: pedidos del mostrador o de mesa que entran a la misma cocina.
- Menú: productos con precio por tamaño, ingredientes que trae y extras permitidos; agotado hoy.
- Ingredientes: precios por tamaño, disponible/agotado, y ajustes de Arma tu pizza.
- Clientes, ofertas (combos, cupones, banners) y ajustes (tasa BCV automática, horario, pagos, zonas, mesas, mensajes, usuarios por rol).

## Probar en modo demo

Sin claves en `js/config.js` todo funciona en el navegador. Ábrelo desde un servidor:

```
npx serve .
```

Panel demo: `admin.html` → `admin@romanapizza.demo` / `romana2026`.

## Firebase de Romana (ya conectado: romana-pizza-ab68d)

1. https://console.firebase.google.com → crear proyecto **romana-pizza** (sin Analytics).
2. Firestore Database → crear → modo producción.
3. Firestore → Reglas: pegar `firestore.rules` y publicar.
4. Authentication → Correo/contraseña → agregar el usuario administrador y copiar su UID.
5. Firestore → colección `admins` → documento con ese UID (campo `role`: `admin`).
6. Configuración del proyecto → Tus apps → Web → copiar `firebaseConfig` en `js/config.js`.
7. Authentication → Configuración → Dominios autorizados → agregar el dominio de GitHub Pages.
8. Abrir `admin.html` y entrar: la primera vez se carga el menú de ejemplo.

Las fotos se guardan comprimidas en Firestore (plan gratuito, sin Storage).

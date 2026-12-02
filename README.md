# Portal de Rastreo Lavluj — paquete portable para hospedaje propio

Página pública de **LAVLUJ LOGISTICS** donde el cliente escribe su número de
**Manifiesto / Orden** y ve el estatus de su embarque en una **línea de
tiempo** (tipo rastreo de paquetería), con los datos leídos **en vivo** de
Airtable (tabla Shipments del Shipment Tracker). Sin login (v1).

## Qué hace

- **Búsqueda por coincidencia exacta** del texto tecleado contra el campo
  «Shipment ID» de Airtable (insensible a mayúsculas y espacios). También
  acepta el manifiesto en el enlace — `/?id=41126` o `/r/41126` — para
  mandar el **enlace directo por WhatsApp** y que el embarque abra solo.
- **Tarjeta del embarque**: Manifiesto/Orden, Cliente, No. Eco (si el valor
  empieza con «Jaula», la etiqueta dice **Jaula** y muestra solo el número),
  estatus actual destacado, fecha de carga, y **Destination / Notas solo
  cuando su casilla «Enviar Destination» / «Enviar Delay Notes» está
  marcada** en Airtable (el mismo criterio de los avisos de WhatsApp).
  La Rampa se muestra cuando el registro la trae.
- **Línea de tiempo vertical** con el flujo estándar de estatus (empaque →
  cargando → tránsito → frontera → báscula → filas/verde de la mexicana →
  filas/verde de la americana → rumbo a bodega → rayos → 100% → rampa →
  entregado): pasos anteriores completados, el actual resaltado y los
  demás pendientes. Los estatus de **detención** se muestran como alerta en
  la tarjeta sin romper la línea; un estatus fuera de la lista se muestra en
  la tarjeta y se ubica en el paso más cercano razonable.
- **Privacidad**: no hay listado general de embarques ni se exponen
  documentos adjuntos ni datos de otros clientes; solo se devuelve el
  embarque buscado. Si el número no existe, el mensaje es genérico
  («No encontramos ese embarque…») y no revela nada más. Un freno simple
  (30 búsquedas por IP cada 10 min) desalienta la enumeración de números.
- **Sin disco ni base de datos**: el portal no guarda nada; cada búsqueda
  consulta Airtable en el momento.

## El token de Airtable

La app lee el token **solo** de la variable de entorno **`AIRTABLE_TOKEN`**.
Nunca va en el código ni en el repo. Sin token, la portada carga y cada
búsqueda responde con un error claro de configuración (no se cae el sitio).

El token debe ser de **solo lectura** y limitado a la base del Shipment
Tracker:

1. En Airtable: avatar → **Developer hub** → **Personal access tokens** →
   *Create token*.
2. Scope: **`data.records:read`** (solo ese).
3. Access: solo la base **Shipment Tracker** (`appSaONHFOSa7VCWV`).
4. Copiar el token y pegarlo en Render como `AIRTABLE_TOKEN` (paso 3 del
   despliegue). No compartirlo por chat ni guardarlo en archivos del repo.

## Correr localmente

```bash
cp .env.example .env   # y capturar AIRTABLE_TOKEN ahí (solo local)
npm install
npm start              # http://localhost:3000
```

Sin `AIRTABLE_TOKEN` también arranca: sirve para ver la portada y el error
de configuración de la búsqueda.

## Despliegue (Render)

Servicio sugerido: **`portal-rastreo-lavluj`** (queda como
`https://portal-rastreo-lavluj.onrender.com`, salvo que el nombre esté
tomado).

1. En Render: **New → Web Service** → conectar el repo de GitHub
   **`lavlujlogistics/portal-rastreo-lavluj`** (rama `main`). Render detecta
   el `render.yaml` incluido y propone: entorno **Docker**, plan
   **Starter**, health check en `/`. (Sin el blueprint: crear el Web Service
   en modo Docker manualmente con el mismo nombre y plan.)
2. **Sin disco persistente**: no agregues ningún disk; el portal no guarda
   datos.
3. En **Environment → Environment Variables**, capturar
   **`AIRTABLE_TOKEN`** con el token de solo lectura de Airtable (ver la
   sección anterior). `NODE_ENV=production` ya viene en el `render.yaml`.
4. **Create Web Service** y esperar el primer despliegue. Abrir la URL,
   buscar un manifiesto real y verificar que la línea de tiempo ubique el
   estatus correcto.
5. Opcional: dominio propio (p. ej. `rastreo.lavlujlogistics.com`) en
   **Settings → Custom Domains** cuando se quiera.

## Variables de entorno

| Variable | Uso |
|---|---|
| `PORT` | Puerto (Render lo inyecta). |
| `AIRTABLE_TOKEN` | Token de Airtable de solo lectura (solo en el servidor). |

## Estructura

| Pieza | Detalle |
|---|---|
| `server/` | Node.js + Express: `index.js` (rutas: portada, `GET /api/rastreo`, `GET /r/:id` para el enlace directo) y `airtable.js` (cliente de solo lectura de Airtable: búsqueda exacta en Shipments + nombre en Customers, con caché en memoria). |
| `public/` | Página en HTML/CSS/JS sin frameworks, con el logo y la marca Lavluj: buscador, tarjeta del embarque y línea de tiempo. |

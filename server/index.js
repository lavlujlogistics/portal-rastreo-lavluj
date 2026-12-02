'use strict';
/**
 * Portal de Rastreo Lavluj Logistics — servidor.
 *
 * Página pública (sin login, v1) donde el cliente escribe su número de
 * Manifiesto/Orden y ve el estatus de SU embarque en una línea de tiempo,
 * leyendo los datos EN VIVO de Airtable (solo lectura).
 *
 * - Sin base de datos ni disco: no guarda nada.
 * - El token de Airtable vive SOLO en la variable de entorno AIRTABLE_TOKEN.
 * - No hay ningún listado general de embarques: solo se devuelve el embarque
 *   buscado por coincidencia exacta, sin adjuntos ni datos de otros clientes.
 */
const express = require('express');
const path = require('path');
const { buscarEmbarque, ErrorConfig, ErrorAirtable } = require('./airtable');

const app = express();
app.use(express.json({ limit: '16kb' }));
app.use(express.static(path.join(__dirname, '..', 'public')));

const PORT = parseInt(process.env.PORT || '3000', 10);

const ok = (res, data) => res.json({ ok: true, ...data });
const falla = (res, error, status = 400) => res.status(status).json({ ok: false, error });

// ---------- Freno simple contra enumeración de manifiestos ----------
// Máx. 30 búsquedas por IP cada 10 minutos (en memoria; el portal no guarda nada).
const LIMITE = 30;
const VENTANA_MS = 10 * 60 * 1000;
const conteo = new Map(); // ip -> { n, desde }
function freno(req, res, next) {
  const ahora = Date.now();
  const ip = req.ip || 'desconocida';
  const entrada = conteo.get(ip);
  if (!entrada || ahora - entrada.desde > VENTANA_MS) {
    conteo.set(ip, { n: 1, desde: ahora });
    return next();
  }
  entrada.n += 1;
  if (entrada.n > LIMITE) {
    return falla(res, 'Demasiadas búsquedas seguidas. Espera unos minutos e inténtalo de nuevo.', 429);
  }
  next();
}

// ---------- API de rastreo ----------
app.get('/api/rastreo', freno, async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (!q) return falla(res, 'Escribe el número de Manifiesto / Orden de tu embarque.');
  if (q.length > 80) return falla(res, 'Ese número es demasiado largo; verifícalo e inténtalo de nuevo.');
  try {
    const embarque = await buscarEmbarque(q);
    if (!embarque) {
      return falla(
        res,
        'No encontramos ese embarque; verifica el número o contacta a Lavluj Logistics.',
        404
      );
    }
    return ok(res, { embarque });
  } catch (e) {
    if (e instanceof ErrorConfig) {
      console.error('[config]', e.message);
      return falla(res, e.message, 503);
    }
    if (e instanceof ErrorAirtable) {
      console.error('[airtable]', e.message);
      return falla(res, e.message, 502);
    }
    console.error('[error]', e);
    return falla(res, 'Ocurrió un error al buscar tu embarque. Intenta de nuevo.', 500);
  }
});

// ---------- Enlace directo (para mandarlo por WhatsApp) ----------
// /r/41126  ->  /?id=41126  (la portada lee el parámetro y busca sola)
app.get('/r/:id', (req, res) => {
  res.redirect(302, `/?id=${encodeURIComponent(req.params.id)}`);
});

app.listen(PORT, () => {
  console.log(`Portal de Rastreo Lavluj escuchando en el puerto ${PORT}`);
  if (!process.env.AIRTABLE_TOKEN) {
    console.warn('AVISO: falta AIRTABLE_TOKEN — las búsquedas mostrarán el error de configuración.');
  }
});

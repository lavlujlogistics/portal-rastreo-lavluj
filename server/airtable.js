'use strict';
/**
 * Cliente de SOLO LECTURA de Airtable para el Portal de Rastreo Lavluj.
 *
 * Lee la tabla Shipments de la base del Shipment Tracker y resuelve el nombre
 * del cliente desde la tabla Customers. El token vive SOLO en la variable de
 * entorno AIRTABLE_TOKEN (en Render); nunca en el código ni en el repo.
 * Debe ser un token de solo lectura limitado a esa base.
 */
const BASE_ID = 'appSaONHFOSa7VCWV';          // Shipment Tracker
const TABLA_SHIPMENTS = 'tblEjvAJC6Ube0kll';   // Shipments
const TABLA_CUSTOMERS = 'tblSD64zS0K7quvvs';   // Customers
const API = 'https://api.airtable.com/v0';

const CAMPOS_EMBARQUE = [
  'Shipment ID', 'Customer', 'No. Eco', 'Status', 'Fecha de carga',
  'Destination', 'Rampa', 'Notas', 'Enviar Destination', 'Enviar Delay Notes',
];

class ErrorConfig extends Error {}
class ErrorAirtable extends Error {}

function token() {
  return process.env.AIRTABLE_TOKEN || '';
}

/** Normaliza un texto para comparar: sin espacios extremos, minúsculas. */
function normalizar(texto) {
  return String(texto == null ? '' : texto).trim().replace(/\s+/g, ' ').toLowerCase();
}

/** Escapa un valor para meterlo seguro entre comillas en una fórmula de Airtable. */
function escaparFormula(texto) {
  return String(texto).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

/**
 * Fórmula de coincidencia EXACTA (insensible a mayúsculas y espacios) del
 * texto tecleado contra el campo «Shipment ID».
 */
function formulaBusqueda(texto) {
  return `LOWER(TRIM({Shipment ID})) = "${escaparFormula(normalizar(texto))}"`;
}

async function airtableGet(path) {
  const t = token();
  if (!t) {
    throw new ErrorConfig(
      'El portal no está configurado: falta la variable de entorno AIRTABLE_TOKEN en el servidor.'
    );
  }
  let resp;
  try {
    resp = await fetch(`${API}/${BASE_ID}/${path}`, {
      headers: { Authorization: `Bearer ${t}` },
    });
  } catch (e) {
    throw new ErrorAirtable('No se pudo contactar Airtable. Intenta de nuevo en unos momentos.');
  }
  if (resp.status === 401 || resp.status === 403) {
    throw new ErrorConfig(
      'El token de Airtable configurado no es válido o no tiene acceso de lectura a la base del Shipment Tracker (revisar AIRTABLE_TOKEN).'
    );
  }
  if (!resp.ok) {
    throw new ErrorAirtable(`Airtable respondió con un error (${resp.status}). Intenta de nuevo.`);
  }
  return resp.json();
}

// Caché en memoria de nombres de clientes (el portal no guarda nada en disco).
const cacheClientes = new Map(); // recordId -> { nombre, ts }
const CACHE_MS = 5 * 60 * 1000;

async function nombreCliente(recordId) {
  if (!recordId) return '';
  const hit = cacheClientes.get(recordId);
  if (hit && Date.now() - hit.ts < CACHE_MS) return hit.nombre;
  const data = await airtableGet(`${TABLA_CUSTOMERS}/${recordId}`);
  const nombre = (data && data.fields && data.fields['Customer Name']) || '';
  cacheClientes.set(recordId, { nombre, ts: Date.now() });
  return nombre;
}

/**
 * Busca un embarque por su «Shipment ID» (Manifiesto/Orden).
 * Devuelve null si no existe coincidencia exacta.
 * Solo expone los campos que el cliente puede ver: Destination y Notas
 * únicamente cuando su casilla «Enviar…» está marcada en Airtable (igual
 * que en los avisos de WhatsApp). Nunca devuelve adjuntos.
 */
async function buscarEmbarque(texto) {
  const params = new URLSearchParams();
  params.set('filterByFormula', formulaBusqueda(texto));
  params.set('maxRecords', '5');
  params.append('sort[0][field]', 'Fecha de carga');
  params.append('sort[0][direction]', 'desc');
  for (const c of CAMPOS_EMBARQUE) params.append('fields[]', c);

  const data = await airtableGet(`${TABLA_SHIPMENTS}?${params.toString()}`);
  const records = (data && data.records) || [];
  // Doble verificación en el servidor: coincidencia exacta normalizada.
  const buscado = normalizar(texto);
  const rec = records.find((r) => normalizar(r.fields && r.fields['Shipment ID']) === buscado);
  if (!rec) return null;

  const f = rec.fields || {};
  const idsCliente = Array.isArray(f['Customer']) ? f['Customer'] : [];
  let cliente = '';
  if (idsCliente.length) {
    try { cliente = await nombreCliente(idsCliente[0]); } catch (e) { cliente = ''; }
  }

  return {
    manifiesto: f['Shipment ID'] || '',
    cliente,
    noEco: f['No. Eco'] || '',
    status: f['Status'] || '',
    fechaCarga: f['Fecha de carga'] || rec.createdTime || '',
    // Solo si la casilla está marcada (mismo criterio que los avisos):
    destination: f['Enviar Destination'] ? (f['Destination'] || '') : '',
    notas: f['Enviar Delay Notes'] ? (f['Notas'] || '') : '',
    rampa: f['Rampa'] || '',
  };
}

module.exports = { buscarEmbarque, ErrorConfig, ErrorAirtable, _test: { normalizar, escaparFormula, formulaBusqueda } };

'use strict';
/* Portal de Rastreo Lavluj — lógica de la página (sin frameworks). */

// Flujo estándar de estatus, en orden (igual que los estatus de Airtable).
const FLUJO = [
  'Unidad reportada en empaque',
  'Unidad cargando',
  'Unidad en transito',
  'Unidad en frontera',
  'Unidad en bascula',
  'Fila de la mexicana',
  'Verde la mexicana',
  'Saliendo de la mexicana',
  'Fila de la americana',
  'Verde la americana',
  'Rumbo a bodega',
  'Rayos en la americana',
  '100% en la americana',
  'En espera de rampa',
  'En rampa',
  'Producto entregado',
];

/** Normaliza para comparar estatus: minúsculas, sin acentos, espacios simples. */
function norm(s) {
  return String(s == null ? '' : s)
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .trim().replace(/\s+/g, ' ').toLowerCase();
}

const FLUJO_NORM = FLUJO.map(norm);

/**
 * Ubica el estatus actual dentro del flujo.
 * Devuelve { indice, esDetencion, aproximado }.
 * - Detención («⚠️ Unidad detenida…»): no rompe la línea; como Airtable solo
 *   guarda el estatus actual y no el historial, se marca el primer paso y la
 *   tarjeta muestra la alerta de detención.
 * - Estatus fuera de la lista (p. ej. «Impo en epera de Despacho»): se ubica
 *   en el paso más cercano razonable y se avisa que es aproximado.
 */
function ubicarEstatus(status) {
  const n = norm(status);
  if (n.includes('detenida')) return { indice: 0, esDetencion: true, aproximado: true };
  const exacto = FLUJO_NORM.indexOf(n);
  if (exacto >= 0) return { indice: exacto, esDetencion: false, aproximado: false };
  // Aproximaciones conocidas:
  if (n.includes('despacho')) {
    // «Impo en epera de Despacho»: importación esperando despacho aduanal.
    return { indice: FLUJO_NORM.indexOf('fila de la mexicana'), esDetencion: false, aproximado: true };
  }
  if (n.includes('entregado')) {
    return { indice: FLUJO.length - 1, esDetencion: false, aproximado: true };
  }
  return { indice: 0, esDetencion: false, aproximado: true };
}

/** «Jaula 54UM7P» -> { etiqueta: 'Jaula', valor: '54UM7P' }; otro caso -> No. Eco / Caja. */
function ecoOEtiqueta(noEco) {
  const v = String(noEco || '').trim();
  const m = v.match(/^jaula:?\s*(.+)$/i);
  if (m) return { etiqueta: 'Jaula', valor: m[1].trim() };
  return { etiqueta: 'No. Eco / Caja', valor: v };
}

function formatearFecha(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  try {
    return new Intl.DateTimeFormat('es-MX', {
      dateStyle: 'long', timeStyle: 'short', timeZone: 'America/Phoenix',
    }).format(d);
  } catch (e) {
    return d.toLocaleString('es-MX');
  }
}

// ---------- DOM ----------
const $ = (id) => document.getElementById(id);
const form = $('form-buscar');
const input = $('input-manifiesto');
const errorEl = $('error-buscar');
const buscandoEl = $('buscando');
const resultadoEl = $('resultado');

function mostrarError(msg) {
  errorEl.textContent = msg || '';
  errorEl.hidden = !msg;
}

function fila(idFila, idValor, valor) {
  const filaEl = $(idFila);
  if (valor) {
    $(idValor).textContent = valor;
    filaEl.hidden = false;
  } else {
    filaEl.hidden = true;
  }
}

function pintarLineaTiempo(indiceActual) {
  const ol = $('linea-tiempo');
  ol.textContent = '';
  FLUJO.forEach((paso, i) => {
    const li = document.createElement('li');
    const nombre = document.createElement('span');
    nombre.className = 'paso-nombre';
    nombre.textContent = paso;
    const estado = document.createElement('span');
    estado.className = 'paso-estado';
    if (i < indiceActual) {
      li.className = 'completado';
      estado.textContent = 'Completado';
    } else if (i === indiceActual) {
      li.className = 'actual';
      estado.textContent = 'Aquí va tu embarque';
    } else {
      estado.textContent = 'Pendiente';
    }
    li.append(nombre, estado);
    ol.appendChild(li);
  });
}

function pintarResultado(emb) {
  const ub = ubicarEstatus(emb.status);

  // Alerta de detención
  const alerta = $('alerta-detencion');
  if (ub.esDetencion) {
    $('alerta-detencion-texto').textContent =
      'Tu embarque está temporalmente detenido. En cuanto se reanude, esta página mostrará el avance.';
    alerta.hidden = false;
  } else {
    alerta.hidden = true;
  }

  $('res-manifiesto').textContent = emb.manifiesto || '';
  $('res-cliente').textContent = emb.cliente || '—';
  $('res-fecha').textContent = formatearFecha(emb.fechaCarga) || '—';

  const eco = ecoOEtiqueta(emb.noEco);
  $('res-eco-etiqueta').textContent = eco.etiqueta;
  fila('fila-eco', 'res-eco', eco.valor);
  fila('fila-destino', 'res-destino', emb.destination);
  fila('fila-rampa', 'res-rampa', emb.rampa);
  fila('fila-notas', 'res-notas', emb.notas);

  const estatusEl = $('res-estatus');
  estatusEl.textContent = emb.status || 'Sin estatus registrado';
  const caja = estatusEl.closest('.estatus-actual');
  caja.classList.toggle('entregado', ub.indice === FLUJO.length - 1 && !ub.esDetencion);
  caja.classList.toggle('detenido', ub.esDetencion);

  pintarLineaTiempo(ub.indice);
  $('nota-aprox').hidden = !ub.aproximado;

  resultadoEl.hidden = false;
  resultadoEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function buscar(q) {
  mostrarError('');
  resultadoEl.hidden = true;
  buscandoEl.hidden = false;
  form.querySelector('button').disabled = true;
  try {
    const resp = await fetch(`/api/rastreo?q=${encodeURIComponent(q)}`);
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data.ok) {
      mostrarError(data.error || 'No encontramos ese embarque; verifica el número o contacta a Lavluj Logistics.');
      return;
    }
    pintarResultado(data.embarque);
  } catch (e) {
    mostrarError('No se pudo hacer la búsqueda. Revisa tu conexión e inténtalo de nuevo.');
  } finally {
    buscandoEl.hidden = true;
    form.querySelector('button').disabled = false;
  }
}

form.addEventListener('submit', (ev) => {
  ev.preventDefault();
  const q = input.value.trim();
  if (q) buscar(q);
});

// Enlace directo: /?id=41126 o /r/41126 (redirige a /?id=…) busca solo.
const idUrl = new URLSearchParams(window.location.search).get('id');
if (idUrl) {
  input.value = idUrl;
  buscar(idUrl.trim());
}

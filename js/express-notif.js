// ─── Categoría según el tipo ────────────────────────────────────────────────

/** ¿Esta categoría sirve para este tipo? TAM sirve para los dos: gasto si lo pagas, ingreso si te lo devuelven. */
function categoriaSirvePara(cat, tipo) {
  return cat === 'TAM' || cat.startsWith('Ingreso ·') === (tipo === 'ingreso');
}

/** Al cambiar entre Gasto e Ingreso, una categoría del otro tipo se reemplaza por la última que usaste de este. */
function ajustarCategoriaAlTipo(selId, tipo) {
  const sel = document.getElementById(selId);
  if (!sel || (categoriaSirvePara(sel.value, tipo) && !categoriaOculta(sel.value))) return;
  const validas = [...sel.options].map(o => o.value).filter(v => v !== 'TAM' && categoriaSirvePara(v, tipo) && !categoriaOculta(v));
  const ultima = entries.find(e => e.txType === tipo && validas.includes(e.cat));
  sel.value = ultima ? ultima.cat : validas[0];
  actualizarBtnCat(selId);
}

// ─── Category picker ────────────────────────────────────────────────────────

let _catPickerTargetId = null;

/** Categorías más usadas en tus movimientos (las que existen en este selector), para la fila "Más usadas". */
function categoriasMasUsadas(sel, max = 6) {
  const validas = new Set([...sel.querySelectorAll('option')].map(o => o.value).filter(v => !categoriaOculta(v)));
  const cuenta = {};
  for (const e of entries) {
    if (!validas.has(e.cat) || e.cat === 'Transferencia' || e.cat === '[Ajuste de saldo]') continue;
    cuenta[e.cat] = (cuenta[e.cat] || 0) + 1;
  }
  return Object.keys(cuenta).sort((a, b) => cuenta[b] - cuenta[a]).slice(0, max);
}

/** Etiqueta de grupo sin el emoji que traen los <optgroup>: queda el texto y, si hay, su ícono de línea. */
function encabezadoGrupoCategoria(label) {
  const texto = label.replace(/^[^\p{L}\p{N}]+/u, '').trim();
  const familia = texto === 'Ingresos' ? 'Ingreso' : texto;
  const icono = ICONO_CATEGORIA[familia] ? iconoCategoria(familia, '#fff') : '';
  return `<div class="cp-grupo">${icono}${esc(texto)}</div>`;
}

function chipElegible(valor, actual) {
  const c = col(valor);
  const activo = valor === actual;
  return `<button type="button" class="cp-chip${activo ? ' activo' : ''}" data-val="${esc(valor)}" onclick="seleccionarCatPicker(this.dataset.val)" aria-pressed="${activo}">
    <span class="cp-punto" style="background:${c}"></span>${esc(scat(valor))}${activo ? '<span class="cp-check">✓</span>' : ''}</button>`;
}

/** Gasto o ingreso, según el formulario que abrió el selector. */
function tipoDelSelector(targetId) {
  if (targetId === 'inp-cat') return document.getElementById('inp-type').value;
  if (targetId === 'pend-cat') return _pendTipo;
  if (targetId === 'pf-cat') return document.getElementById('pf-tipo').value;
  const movido = targetId === 'mover-cat-select' && entries.find(e => e.id === _moverCatId);
  return movido ? movido.txType : 'gasto';
}

const _gruposAbiertos = new Set();

function abrirCatPicker(targetId) {
  _catPickerTargetId = targetId;
  const sel = document.getElementById(targetId);
  if (!sel) return;
  _gruposAbiertos.clear();
  const elegida = sel.querySelector(`option[value="${CSS.escape(sel.value)}"]`);
  if (elegida && elegida.parentElement.label) _gruposAbiertos.add(elegida.parentElement.label);
  document.getElementById('cat-picker-buscar').value = '';
  pintarCatPicker();
  const titulo = document.getElementById('cat-picker-titulo');
  if (titulo) titulo.textContent = 'Categoría';
  document.getElementById('cat-picker-modal').style.display = 'flex';
}

/** Las más usadas arriba y el resto plegado por familia; al buscar se ven las coincidencias de todas. */
function pintarCatPicker() {
  const sel = document.getElementById(_catPickerTargetId);
  if (!sel) return;
  const actual = sel.value, tipo = tipoDelSelector(_catPickerTargetId);
  const plano = t => String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const q = plano(document.getElementById('cat-picker-buscar').value.trim());
  const sirve = v => v === actual || (categoriaSirvePara(v, tipo) && !categoriaOculta(v));
  const grupos = [...sel.querySelectorAll('optgroup')].map(g => ({ label: g.label,
    cats: [...g.querySelectorAll('option')].map(o => o.value).filter(v => sirve(v) && (!q || plano(v + ' ' + g.label).includes(q))) }))
    .filter(g => g.cats.length);
  const chips = lista => '<div class="cp-chips">' + lista.map(v => chipElegible(v, actual)).join('') + '</div>';
  let html = '';
  if (!q) {
    const usadas = categoriasMasUsadas(sel, 24).filter(sirve).slice(0, 6);
    if (usadas.length >= 3) html += '<div class="cp-grupo">Más usadas</div>' + chips(usadas) + '<div class="cp-grupo">Todas</div>';
  }
  // Con una sola familia (los ingresos) no hay nada que plegar
  html += grupos.map(g => {
    const abierto = !!q || grupos.length === 1 || _gruposAbiertos.has(g.label);
    return `<button type="button" class="cp-familia" data-familia="${esc(g.label)}" aria-expanded="${abierto}">${encabezadoGrupoCategoria(g.label)}<span aria-hidden="true">${abierto ? '▾' : '›'}</span></button>` + (abierto ? chips(g.cats) : '');
  }).join('');
  document.getElementById('cat-picker-list').innerHTML = html || '<p class="ajuste-nota">Nada coincide</p>';
}

function clickGrupoCategoria(ev) {
  const b = ev.target.closest('[data-familia]');
  if (!b) return;
  const g = b.dataset.familia;
  _gruposAbiertos.has(g) ? _gruposAbiertos.delete(g) : _gruposAbiertos.add(g);
  pintarCatPicker();
}

function seleccionarCatPicker(value) {
  const sel = document.getElementById(_catPickerTargetId);
  if (sel) { sel.value = value; sel.dispatchEvent(new Event('change')); }
  actualizarBtnCat(_catPickerTargetId);
  cerrarCatPicker();
}

function cerrarCatPicker() {
  document.getElementById('cat-picker-modal').style.display = 'none';
  _catPickerTargetId = null;
}

function actualizarBtnCat(selectId) {
  const btn  = document.getElementById('cat-btn-' + selectId);
  const dot  = document.getElementById('cat-dot-' + selectId);
  const lbl  = document.getElementById('cat-label-' + selectId);
  if (!btn) return;
  const sel = document.getElementById(selectId);
  if (!sel) return;
  const c = col(sel.value);
  if (dot) { dot.style.background = c; }
  if (lbl) { lbl.textContent = scat(sel.value) || 'Categoría'; }
  btn.style.borderColor = c + '55';
}

// ─── Badge pendientes próximos ───────────────────────────────────────────────

function actualizarBadgePendientes() {
  const badge = document.getElementById('pendientes-badge');
  if (!badge) return;
  const limite = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const urgentes = pendientes.filter(p => {
    if (!p.date || p.isIncome) return false;
    return new Date(p.date + 'T00:00:00') <= limite;
  });
  badge.style.display = urgentes.length > 0 ? 'inline-block' : 'none';
}

// ─── Notificaciones ──────────────────────────────────────────────────────────

function actualizarBtnNotif() {
  const btn = document.getElementById('notif-btn');
  if (!btn || !('Notification' in window)) { if (btn) btn.style.display = 'none'; return; }
  if (Notification.permission === 'granted') {
    btn.textContent = 'Notificaciones activas';
    btn.disabled = true; btn.style.opacity = '.45';
  } else if (Notification.permission === 'denied') {
    btn.textContent = 'Notificaciones bloqueadas';
    btn.disabled = true; btn.style.opacity = '.45';
  }
}

// ─── Alertas de tope por categoría ───────────────────────────────────────────
// Avisa cuando una categoría llega al 80% de su tope y cuando lo pasa. Solo avisa al SUBIR de
// nivel (una vez por ciclo y categoría), así no se repite con cada movimiento. Corre cuando la app
// está abierta o al registrar algo; con la app cerrada no puede avisar (haría falta un servidor).
const CLAVE_UMBRALES = 'cf_umbrales';
function _leerUmbrales() {
  try { const o = JSON.parse(localStorage.getItem(claveUsuario(CLAVE_UMBRALES)) || '{}'); return o && typeof o === 'object' ? o : {}; }
  catch (e) { return {}; }
}
/** inicializar=true: guarda el estado de hoy sin avisar (primera vez del ciclo en este dispositivo). */
function revisarUmbrales(inicializar = false) {
  try {
    const ciclo = cicloActual();
    const todo = _leerUmbrales();
    const previo = todo[ciclo];
    if (!previo && !inicializar) return;
    const { bycat } = calcularResumenMes(ciclo);
    const { alertas, nuevo } = calcularAlertasUmbral(bycat, CAPS, previo || {});
    // Solo se conserva el ciclo actual: el resto ya no sirve
    localStorage.setItem(claveUsuario(CLAVE_UMBRALES), JSON.stringify({ [ciclo]: nuevo }));
    if (!previo) return; // primera vez: solo registrar, no avisar de lo que ya estaba
    alertas.forEach(a => {
      const pasado = a.nivel === 2;
      const nombre = a.cat.split(' · ').pop();
      const texto = pasado
        ? `Te pasaste del tope de ${nombre} por ${fmtCOP(a.gastado - a.tope)}`
        : `${nombre}: vas en ${Math.round(a.gastado / a.tope * 100)}% del tope (te quedan ${fmtCOP(a.tope - a.gastado)})`;
      avisarTope(texto, pasado);
    });
  } catch (e) { /* un aviso nunca debe romper el registro */ }
}
async function avisarTope(texto, pasado) {
  if (pasado) toastError('⚠ ' + texto); else avisarGuardado('⚠ ' + texto);
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const opciones = { body: texto, icon: 'icon-192-v2.png', badge: 'icon-192-v2.png', tag: 'tope-' + texto.slice(0, 24) };
  try {
    // En el celular (app instalada) las notificaciones deben salir por el service worker
    const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.ready : null;
    if (reg && reg.showNotification) await reg.showNotification(pasado ? 'Te pasaste de un tope' : 'Cerca de un tope', opciones);
    else new Notification('Centro Financiero', opciones);
  } catch (e) { /* sin permiso real: ya se vio el aviso dentro de la app */ }
}

async function pedirPermisoNotificaciones() {
  if (!('Notification' in window)) { alert('Tu navegador no soporta notificaciones.'); return; }
  const permiso = await Notification.requestPermission();
  actualizarBtnNotif();
  if (permiso === 'granted') mostrarNotificacionPendientes(true);
}

function mostrarNotificacionPendientes(forzar = false) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  if (!forzar) {
    if (localStorage.getItem(claveUsuario('cf_notif_fecha')) === todayStr()) return;
  }
  const limite3 = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
  const urgentes = pendientes.filter(p => {
    if (!p.date || p.isIncome) return false;
    return new Date(p.date + 'T00:00:00') <= limite3;
  });
  if (urgentes.length === 0) return;
  localStorage.setItem(claveUsuario('cf_notif_fecha'), todayStr());
  const nombres = urgentes.slice(0, 2).map(p => p.name).join(', ');
  const body = urgentes.length === 1
    ? `"${nombres}" vence en los próximos 3 días`
    : `${urgentes.length} pendientes por vencer: ${nombres}${urgentes.length > 2 ? '…' : ''}`;
  new Notification('Centro Financiero', { body });
}

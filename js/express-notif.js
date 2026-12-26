// ─── Modal Express ──────────────────────────────────────────────────────────

let _expressTipo = 'gasto';

function onExpressAccountChange(){
  const acc=document.getElementById('express-account').value;
  const meta=ACCOUNTS_META[acc]||(typeof dynamicAccounts!=='undefined'&&dynamicAccounts[acc]);
  if(!meta) return;
  const amtInp=document.getElementById('express-amount');
  const isUSD=meta.currency==='USD';
  setAmountInputMode(amtInp,isUSD,'0');
  const hint=document.getElementById('express-currency-hint');
  if(hint){
    hint.textContent=isUSD?'USD — escribe con decimales, ej: 10.40':'';
    hint.style.display=isUSD?'block':'none';
  }
}

function abrirModalExpress() {
  const ultimo = entries.find(e => e.txType === 'gasto') || entries[0];

  document.getElementById('express-amount').value = '';
  document.getElementById('express-name').value = '';
  document.getElementById('express-suggest').style.display = 'none';

  // Heredar opciones de categoría del modal completo (siempre actualizadas)
  document.getElementById('express-category').innerHTML =
    document.getElementById('inp-cat').innerHTML;

  if (ultimo) {
    const accOpt = document.querySelector(`#express-account option[value="${ultimo.acc}"]`);
    if (accOpt) document.getElementById('express-account').value = ultimo.acc;
    const catOpt = document.querySelector(`#express-category option[value="${ultimo.cat}"]`);
    if (catOpt) document.getElementById('express-category').value = ultimo.cat;
  }
  actualizarBtnCat('express-category');
  onExpressAccountChange();

  setTipoExpress('gasto');
  document.getElementById('express-modal').style.display = 'flex';
  document.body.style.overflow = 'hidden';
  setTimeout(() => document.getElementById('express-amount').focus(), 80);
}

function cerrarModalExpress() {
  document.getElementById('express-modal').style.display = 'none';
  document.body.style.overflow = '';
}

function setTipoExpress(tipo) {
  _expressTipo = tipo;
  document.getElementById('express-tab-gasto').classList.toggle('active', tipo === 'gasto');
  document.getElementById('express-tab-ingreso').classList.toggle('active', tipo === 'ingreso');
  ajustarCategoriaAlTipo('express-category', tipo);
}

/** ¿Esta categoría sirve para este tipo? TAM sirve para los dos: gasto si lo pagas, ingreso si te lo devuelven. */
function categoriaSirvePara(cat, tipo) {
  return cat === 'TAM' || cat.startsWith('Ingreso ·') === (tipo === 'ingreso');
}

/** Al cambiar entre Gasto e Ingreso, una categoría del otro tipo se reemplaza por la última que usaste de este. */
function ajustarCategoriaAlTipo(selId, tipo) {
  const sel = document.getElementById(selId);
  if (!sel || categoriaSirvePara(sel.value, tipo)) return;
  const validas = [...sel.options].map(o => o.value).filter(v => v !== 'TAM' && categoriaSirvePara(v, tipo));
  const ultima = entries.find(e => e.txType === tipo && validas.includes(e.cat));
  sel.value = ultima ? ultima.cat : validas[0];
  actualizarBtnCat(selId);
}

/** Elegir la categoría también acomoda el tipo: "Ingreso · Salario" no puede quedar como gasto. */
function onExpressCategoryChange() {
  const cat = document.getElementById('express-category').value;
  if (!categoriaSirvePara(cat, _expressTipo)) setTipoExpress(_expressTipo === 'gasto' ? 'ingreso' : 'gasto');
}

function suggestCategoryExpress() {
  const text = document.getElementById('express-name').value
    .toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
  if (text.length < 3) { document.getElementById('express-suggest').style.display = 'none'; return; }
  const cat = document.getElementById('express-category');
  // Primero lo que tú ya elegiste para ese mismo nombre; la regla general es el respaldo
  const plano = t => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  const previo = entries.find(e => plano(e.name) === text && e.txType === _expressTipo && [...cat.options].some(o => o.value === e.cat));
  if (previo) {
    cat.value = previo.cat;
    actualizarBtnCat('express-category');
    document.getElementById('express-suggest').style.display = 'block';
    return;
  }
  const rule = reglaSugerida(text); // misma lógica de coincidencia que el modal completo
  if (rule) {
    const catFinal = rule.special === 'comida'
      ? ([0, 6].includes(new Date().getDay())
        ? 'Alimentación · Comidas afuera · Fin de semana'
        : 'Alimentación · Comidas afuera · Entre semana')
      : rule.cat;
    const opts = [...cat.options].map(o => o.value);
    if (opts.includes(catFinal)) {
      cat.value = catFinal;
      // El <select> está oculto: lo que se ve es el botón con el punto de color y la
      // etiqueta. Sin esto el valor cambiaba pero el botón seguía mostrando la categoría
      // anterior — al abrir el picker aparecía la correcta marcada, pero la pantalla no.
      actualizarBtnCat('express-category');
      document.getElementById('express-suggest').style.display = 'block';
    }
    return;
  }
  document.getElementById('express-suggest').style.display = 'none';
}

function expandirAModalCompleto() {
  const amount = document.getElementById('express-amount').value;
  const name   = document.getElementById('express-name').value;
  const acc    = document.getElementById('express-account').value;
  const cat    = document.getElementById('express-category').value;
  const tipo   = _expressTipo;
  cerrarModalExpress();
  abrirModalNuevoMovimiento();
  document.getElementById('inp-name').value    = name;
  document.getElementById('inp-account').value = acc;
  document.getElementById('inp-cat').value     = cat;
  // abrirModalNuevoMovimiento() ya pintó el botón de categoría, pero con el valor anterior:
  // la categoría que traemos del express se asigna aquí, después. Sin este refresco el modal
  // se abría mostrando una categoría y guardaba otra.
  actualizarBtnCat('inp-cat');
  setTipoMovimiento(tipo);
  onAccountChange(); // configura el tipo de input (number vs text) según la cuenta
  document.getElementById('inp-amount').value  = amount; // después de configurar el modo
}

async function addEntryExpress() {
  const name   = document.getElementById('express-name').value.trim();
  const amount = redondear3(parseMontoFormateado(document.getElementById('express-amount').value));
  if (!name) { toastError('⚠ Escribe una descripción'); marcarInvalido(document.getElementById('express-name')); return; }
  if (isNaN(amount) || amount <= 0) { toastError('⚠ El monto debe ser mayor a 0'); marcarInvalido(document.getElementById('express-amount')); return; }
  // Popula el formulario principal en silencio y delega a addEntry()
  document.getElementById('inp-name').value    = name;
  document.getElementById('inp-account').value = document.getElementById('express-account').value;
  document.getElementById('inp-cat').value     = document.getElementById('express-category').value;
  document.getElementById('inp-date').value    = todayStr();
  document.getElementById('inp-type').value    = _expressTipo;
  setTipoMovimiento(_expressTipo);
  onAccountChange(); // configura tipo de input antes de asignar el monto
  document.getElementById('inp-amount').value  = document.getElementById('express-amount').value;
  // La ventana se cierra cuando la base lo acepta: si falla, lo escrito sigue ahí para reintentar
  await addEntry(false, cerrarModalExpress);
}

// ─── Category picker ────────────────────────────────────────────────────────

let _catPickerTargetId = null;

/** Categorías más usadas en tus movimientos (las que existen en este selector), para la fila "Más usadas". */
function categoriasMasUsadas(sel, max = 6) {
  const validas = new Set([...sel.querySelectorAll('option')].map(o => o.value));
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

function chipCategoria(valor, actual) {
  const c = col(valor);
  const activo = valor === actual;
  return `<button type="button" class="cp-chip${activo ? ' activo' : ''}" data-val="${esc(valor)}" onclick="seleccionarCatPicker(this.dataset.val)" aria-pressed="${activo}">
    <span class="cp-punto" style="background:${c}"></span>${esc(scat(valor))}${activo ? '<span class="cp-check">✓</span>' : ''}</button>`;
}

function abrirCatPicker(targetId) {
  _catPickerTargetId = targetId;
  const sel = document.getElementById(targetId);
  if (!sel) return;
  const currentVal = sel.value;

  let html = '';
  const usadas = categoriasMasUsadas(sel);
  if (usadas.length >= 3) {
    html += '<div class="cp-grupo">Más usadas</div><div class="cp-chips">' + usadas.map(v => chipCategoria(v, currentVal)).join('') + '</div>';
  }
  for (const group of sel.querySelectorAll('optgroup')) {
    html += encabezadoGrupoCategoria(group.label);
    html += '<div class="cp-chips">';
    for (const opt of group.querySelectorAll('option')) html += chipCategoria(opt.value, currentVal);
    html += '</div>';
  }
  document.getElementById('cat-picker-list').innerHTML = html;
  const titulo = document.getElementById('cat-picker-titulo');
  if (titulo) titulo.textContent = 'Categoría';
  document.getElementById('cat-picker-modal').style.display = 'flex';
  // Abrir ya posicionado en la categoría elegida (si no, "Otro" quedaba al final de una lista larga)
  const marcadas = document.querySelectorAll('#cat-picker-list .cp-chip.activo');
  const marcada = marcadas[marcadas.length - 1];
  if (marcada) marcada.scrollIntoView({ block: 'center' });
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

// accesibilidad.js — nombres accesibles para los controles que no tienen <label>.
// Muchos campos se identifican solo por el texto de al lado (un div): un lector de pantalla
// los anuncia como "campo de edición" sin decir de qué. Aquí se les pone aria-label, también a los
// que se crean dinámicamente (saldos de cuentas nuevas, topes del presupuesto, metas).

const ETIQUETAS_CAMPOS = {
  'filtro-sheet-buscar': 'Buscar en la lista',
  'express-amount': 'Monto',
  'express-name': 'Descripción',
  'express-account': 'Cuenta',
  'inp-name': 'Descripción',
  'inp-amount': 'Monto',
  'inp-date': 'Fecha',
  'inp-currency': 'Moneda',
  'inp-account': 'Cuenta',
  'inp-type': 'Tipo de movimiento',
  'inp-vehiculo': 'Vehículo',
  'inp-vehiculo-nuevo': 'Nombre del vehículo',
  'export-fallback-text': 'Texto del respaldo',
  'edit-pendiente-amount': 'Nuevo monto del pendiente',
  'renombrar-cuenta-nombre': 'Nuevo nombre de la cuenta',
  'month-select': 'Ciclo de pago',
  'tr-origen': 'Cuenta de origen',
  'tr-destino': 'Cuenta de destino',
  'tr-monto': 'Monto a transferir',
  'tr-trm': 'TRM',
  'tr-recibido': 'Monto recibido',
  'pend-account': 'Cuenta del pendiente',
  'pend-date': 'Fecha del pendiente',
  'pend-cat': 'Categoría del pendiente',
  'goal-type': 'Tipo de meta',
  'goal-account': 'Cuenta vinculada a la meta',
  'goal-newacc-currency': 'Moneda de la cuenta nueva',
  'inp-cat': 'Categoría',
  'express-category': 'Categoría',
};

function tieneNombreAccesible(el){
  return (el.labels && el.labels.length) || el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || el.title;
}

function nombreAccesibleDe(el){
  if(ETIQUETAS_CAMPOS[el.id]) return ETIQUETAS_CAMPOS[el.id];
  // Saldo de una cuenta: el nombre está en la etiqueta de su tarjeta
  if(el.id && el.id.startsWith('acc-')){
    const tarjeta = el.closest('.acc-card');
    const nombre = tarjeta && tarjeta.querySelector('.acc-label > span:nth-child(2)');
    if(nombre) return (el.id === 'acc-trm' ? '' : 'Saldo de ') + nombre.textContent.trim();
  }
  if(el.classList.contains('cap-edit-input') && el.dataset.cat) return 'Tope mensual de ' + el.dataset.cat;
  // Último recurso: el texto del bloque anterior (título del grupo de campos)
  const previo = el.previousElementSibling;
  if(previo && !/^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(previo.tagName)){
    const t = previo.textContent.trim().replace(/\s+/g, ' ');
    if(t && t.length <= 60) return t;
  }
  return el.placeholder || '';
}

function etiquetarCampos(raiz){
  (raiz || document).querySelectorAll('input:not([type=hidden]),select,textarea').forEach(el => {
    if(tieneNombreAccesible(el)) return;
    const nombre = nombreAccesibleDe(el);
    if(nombre) el.setAttribute('aria-label', nombre);
  });
}

function iniciarAccesibilidad(){
  etiquetarCampos();
  let pendiente = false;
  new MutationObserver(() => {
    if(pendiente) return;
    pendiente = true;
    requestAnimationFrame(() => { pendiente = false; etiquetarCampos(); });
  }).observe(document.body, { childList: true, subtree: true });
}

let pendingAdjustment=null;
// Tema: 'auto' (sigue al sistema), 'claro' u 'oscuro'. Se guarda en localStorage 'tema'.
// Migración: quien ya había activado el modo oscuro a mano ('darkMode'='true') queda en 'oscuro';
// el resto pasa a 'auto'.
const TEMAS=['auto','claro','oscuro'];
function leerTema(){
  try{
    const t=localStorage.getItem('tema');
    if(TEMAS.includes(t))return t;
    return localStorage.getItem('darkMode')==='true'?'oscuro':'auto';
  }catch(e){ return 'auto'; }
}
let temaActual=leerTema();
let darkModeEnabled=false; // refleja si el tema aplicado es oscuro (lo usan el menú y los gráficos)
const mediaOscuro=window.matchMedia?window.matchMedia('(prefers-color-scheme: dark)'):null;

function aplicarTema(){
  darkModeEnabled=temaActual==='oscuro'||(temaActual==='auto'&&!!(mediaOscuro&&mediaOscuro.matches));
  document.documentElement.classList.toggle('dark',darkModeEnabled);
  const meta=document.querySelector('meta[name=theme-color]');
  if(meta)meta.content=darkModeEnabled?'#0B1020':'#0B1B4D';
  updateUserMenuButton();
}

function initDarkMode(){
  aplicarTema();
  // En automático, si el sistema cambia de tema (p. ej. al anochecer) la app lo sigue al instante
  if(mediaOscuro&&mediaOscuro.addEventListener)mediaOscuro.addEventListener('change',()=>{ if(temaActual==='auto')aplicarTema(); });
}

const ETIQUETA_TEMA={auto:'Automático',claro:'Claro',oscuro:'Oscuro'};
function toggleDarkMode(){
  temaActual=TEMAS[(TEMAS.indexOf(temaActual)+1)%TEMAS.length];
  try{ localStorage.setItem('tema',temaActual); }catch(e){}
  aplicarTema();
  if(typeof render==='function'&&typeof entries!=='undefined')try{ render(); }catch(e){}
}

// El botón muestra la inicial de tu correo (lo pone poblarMenuUsuario al iniciar sesión).
// Antes esta función le escribía encima un 🌙/👤 según el modo oscuro, así que el contenido
// dependía de cuál de las dos corriera de última. El estado del tema va solo en el title.
function updateUserMenuButton(){
  const btn=document.getElementById('user-menu-btn');
  if(!btn)return;
  btn.title='Menú de cuenta · tema '+ETIQUETA_TEMA[temaActual].toLowerCase();
  const item=document.getElementById('tema-menu-item');
  if(item)item.lastChild.textContent=' Tema: '+ETIQUETA_TEMA[temaActual];
}

// Inicializar dark mode al cargar
initDarkMode();
updateUserMenuButton();

async function handleAccountFieldBlur(key){
  const el=document.getElementById(FIELD_TO_ID[key]||('acc-'+key));
  const newVal=redondear3(parseNum(el.value));
  const oldVal=accounts[key];

  if(newVal!==oldVal&&!exigirInternet(key==='trm'?'cambiar la TRM':'ajustar un saldo')){ fillAccountInputs(); return; }
  if(key==='trm'){
    if(newVal===oldVal){ fillAccountInputs(); return; }
    // La TRM no es un saldo — se aplica de inmediato y recalcula todo lo que dependa de ella
    accounts.trm=newVal;
    fillAccountInputs();
    render();
    try{ await saveConfiguracion(); }catch(e){}
    const statusEl=document.getElementById('sync-status');
    statusEl.style.display='block';
    statusEl.textContent=`✓ TRM actualizada: $${newVal.toLocaleString('es-CO')}`;
    statusEl.className='sync-status ok';
    setTimeout(()=>{statusEl.style.display='none'},3000);
    return;
  }

  if(newVal===oldVal){ fillAccountInputs(); return; } // sin cambio real, solo reformatea

  const meta=ACCOUNTS_META[key];
  const delta=newVal-oldVal;
  const esCredito=meta.type==='credito';
  // Para cuentas líquidas: delta negativo = Faltante, positivo = Ingreso
  // Para tarjetas de crédito: delta positivo = más deuda (Gasto), negativo = menos deuda (Pago)
  const tipoMovimiento=esCredito?(delta>0?'gasto':'ingreso'):(delta>0?'ingreso':'gasto');
  const etiqueta=esCredito?(delta>0?'nuevo cargo detectado':'pago/reducción detectada'):(delta>0?'Ingreso':'Faltante');
  const deltaAbsStr=meta.currency==='USD'?fmtUSD(Math.abs(delta)):fmtCOP(Math.abs(delta));

  pendingAdjustment={key,oldVal,newVal,tipoMovimiento};
  document.getElementById('adjust-banner-text').innerHTML=
    `<strong>${esc(meta.label)}:</strong> cambiaste <strong>${deltaAbsStr}</strong> (${etiqueta}).<br>Antes: ${meta.currency==='USD'?fmtUSD(oldVal):fmtCOP(oldVal)} → ahora: ${meta.currency==='USD'?fmtUSD(newVal):fmtCOP(newVal)}.<br>¿Registramos la diferencia como un movimiento?`;
  document.getElementById('adjust-banner').style.display='block';
}

async function confirmAdjustment(){
  if(!pendingAdjustment)return;
  const {key,oldVal,newVal,tipoMovimiento}=pendingAdjustment;
  const meta=ACCOUNTS_META[key];
  const delta=Math.abs(newVal-oldVal);
  const nombre=meta.type==='credito'
    ?(tipoMovimiento==='gasto'?`Ajuste ${meta.label}: cargo no registrado`:`Ajuste ${meta.label}: pago no registrado`)
    :(tipoMovimiento==='ingreso'?`Ajuste ${meta.label}: Ingreso`:`Ajuste ${meta.label}: Faltante`);

  let nuevoId;
  try{
    const {data:fila,error}=await sb.from('fin_movimientos').insert({
      user_id:currentUserId,
      fecha:todayStr(),
      nombre,
      monto:delta,
      categoria:'[Ajuste de saldo]',
      account_id:accountIdBySlug[key],
      tx_type:tipoMovimiento,
    }).select().single();
    if(error)throw error;
    nuevoId=fila.id;
  }catch(e){
    registrarErrorDiagnostico('fin_movimientos (ajuste)',e);
    const statusEl=document.getElementById('sync-status');
    statusEl.style.display='block'; statusEl.style.opacity='1';
    statusEl.textContent='No se guardó el ajuste. El saldo sigue como estaba.';
    statusEl.className='sync-status error';
    return;
  }

  entries.unshift({id:nuevoId,date:todayStr(),name:nombre,amount:delta,cat:'[Ajuste de saldo]',acc:key,txType:tipoMovimiento});
  accounts[key]=newVal;

  document.getElementById('adjust-banner').style.display='none';
  pendingAdjustment=null;
  fillAccountInputs();
  populateMonthSelector();
  currentMonth=cicloActual();
  document.getElementById('month-select').value=currentMonth;
  render();
  try{
    await saveAccountsData();
  }catch(e){}
}

function cancelAdjustment(){
  pendingAdjustment=null;
  document.getElementById('adjust-banner').style.display='none';
  fillAccountInputs(); // revierte el input al valor guardado real
}

/**
 * Reconstruye el saldo de las cuentas de gasto al CIERRE del mes dado, deshaciendo
 * (en memoria, sin tocar nada real) todos los movimientos posteriores a ese mes.
 * Límites conocidos, comunicados en la interfaz:
 *  - Las transferencias solo tienen registro en la cuenta de ORIGEN (no en la que recibe),
 *    así que el saldo reconstruido de la cuenta receptora puede desviarse cerca de esas fechas.
 *  - Las cuentas en dólares se convierten con la TRM de HOY, no la del mes reconstruido (no se guarda TRM histórica).
 */
function calcularSaldoHistorico(mesSeleccionado){
  const hoy=cicloActual();
  const sinDatos=cargaConFallos&&!(typeof datosDeCopia!=='undefined'&&datosDeCopia);
  if(mesSeleccionado>=hoy||sinDatos){
    // Si el mes es el actual (o futuro), O si la carga de datos falló y "entries" podría ser
    // el seed de ejemplo (no tus movimientos reales), mostramos el saldo de hoy sin reconstruir —
    // reconstruir con datos que no son de fiar produciría un número sin sentido.
    return {bruto:calcularSaldoDisponible(),esHistorico:false,fallo:sinDatos&&mesSeleccionado<hoy};
  }
  const cuentas=cuentasDeGastoDiario();
  const saldos={};
  cuentas.forEach(acc=>{ saldos[acc]=accounts[acc]; });
  entries.forEach(e=>{
    if(cicloDe(e.date)<=mesSeleccionado)return; // solo deshacemos lo que pasó DESPUÉS del mes seleccionado
    if(!cuentas.includes(e.acc))return;
    const sign=e.txType==='gasto'?1:-1;
    saldos[e.acc]+=sign*montoNativo(e,ACCOUNTS_META[e.acc]); // reversa exacta de la operación que hizo addEntry/deleteEntry en su momento
  });
  // Suma sobre las cuentas de gasto reales (no cuatro slugs fijos), convirtiendo las de dólares
  const bruto=cuentas.reduce((t,a)=>t+(ACCOUNTS_META[a].currency==='USD'?saldos[a]*accounts.trm:saldos[a]),0);
  return {bruto,esHistorico:true,fallo:false};
}

/**
 * Versión generalizada de calcularSaldoHistorico(): reconstruye el patrimonio neto
 * (líquido − deuda) al CIERRE del mes dado, deshaciendo en memoria los movimientos
 * posteriores. A diferencia de calcularSaldoHistorico (solo cuentas de gasto,
 * pensada para el hero de Cuentas), esta también reconstruye el ahorro y las tarjetas
 * de crédito, para poder graficar la serie completa de patrimonio en Métricas.
 * Incluye las cuentas creadas por el usuario (en pesos o dólares). Limitación: las cuentas en
 * dólares se convierten con la TRM de HOY, no la histórica.
 */
function calcularPatrimonioMes(mesISO){
  const hoy=cicloActual();
  if(mesISO>=hoy||(cargaConFallos&&!(typeof datosDeCopia!=='undefined'&&datosDeCopia)))return null; // mes actual/futuro, o datos no confiables: no reconstruir
  // Salen de ACCOUNTS_META en vez de listas fijas: con listas fijas, el dinero de una cuenta
  // nueva (ej. en dólares) no aparecía en ningún mes pasado del patrimonio.
  const todas=todasLasCuentas();
  const debtAccs=todas.filter(k=>ACCOUNTS_META[k].type==='credito');
  const liquidAccs=todas.filter(k=>ACCOUNTS_META[k].type!=='credito'&&ACCOUNTS_META[k].currency!=='USD');
  const usdAccs=todas.filter(k=>ACCOUNTS_META[k].type!=='credito'&&ACCOUNTS_META[k].currency==='USD');
  const saldos={};
  [...liquidAccs,...usdAccs,...debtAccs].forEach(a=>{ saldos[a]=accounts[a]||0; });
  entries.forEach(e=>{
    if(cicloDe(e.date)<=mesISO)return; // solo deshacemos lo que pasó DESPUÉS del mes
    if(!(e.acc in saldos))return;
    if(debtAccs.includes(e.acc)){
      const sign=e.txType==='gasto'?-1:1; // gasto sube deuda, ingreso la baja — reversa es lo opuesto
      saldos[e.acc]+=sign*montoNativo(e,ACCOUNTS_META[e.acc]);
    }else{
      const sign=e.txType==='gasto'?1:-1;
      saldos[e.acc]+=sign*montoNativo(e,ACCOUNTS_META[e.acc]);
    }
  });
  const liquido=liquidAccs.reduce((s,a)=>s+saldos[a],0)+usdAccs.reduce((s,a)=>s+saldos[a]*accounts.trm,0);
  const deuda=debtAccs.reduce((s,a)=>s+saldos[a],0);
  return {liquido,deuda,neto:liquido-deuda};
}

/** Cuentas marcadas como ahorro o como fondo de emergencia. */
function cuentasDeAhorroMarcadas(){
  return todasLasCuentas().filter(k=>ACCOUNTS_META[k].type!=='credito'&&['ahorro','emergencia'].includes(ACCOUNTS_META[k].rol));
}

/**
 * Cuentas donde guardas plata que NO es para gastar: las de ahorro o emergencia y cualquiera
 * vinculada a una meta de ahorro.
 *
 * Una cuenta creada con el botón "Crear cuenta nueva" ya NO cuenta como ahorro por defecto:
 * puede ser perfectamente una cuenta de gasto (ej. donde cae un segundo salario). Antes toda
 * cuenta nueva se trataba como ahorro, y su saldo e ingresos quedaban fuera del "Libre real".
 * Si es un bolsillo de ahorro, se vincula a una meta y desde ahí se reconoce como tal.
 */
function cuentasDeAhorro(){
  const ahorro=new Set(cuentasDeAhorroMarcadas());
  (typeof goals!=='undefined'?goals:[]).forEach(g=>{ if(g.type==='cuenta'&&g.acc)ahorro.add(g.acc); });
  return ahorro;
}

function cuentasDeEmergencia(){ return todasLasCuentas().filter(k=>ACCOUNTS_META[k].rol==='emergencia'); }
function saldoEmergencia(){ return sumarEnCOP(cuentasDeEmergencia()); }

/** Cuentas líquidas de las que sí puedes gastar: todo lo que no es crédito ni ahorro. */
function cuentasDeGastoDiario(){
  const ahorro=cuentasDeAhorro();
  return todasLasCuentas().filter(k=>ACCOUNTS_META[k].type!=='credito'&&!ahorro.has(k));
}

/** Suma en COP de un grupo de cuentas, convirtiendo las que están en dólares. */
function sumarEnCOP(slugs){
  return slugs.reduce((s,slug)=>{
    const meta=ACCOUNTS_META[slug];
    const saldo=accounts[slug]||0;
    if(!meta)return s;
    return s+(meta.currency==='USD'?saldo*accounts.trm:saldo);
  },0);
}

/** Plata disponible para gastar este mes (sin tocar los ahorros). Es lo que muestra el hero. */
function calcularSaldoDisponible(){
  return sumarEnCOP(cuentasDeGastoDiario());
}

/** Todo el dinero líquido, ahorros y cuentas creadas por ti incluidos. Es la base del patrimonio. */
function calcularLiquidezTotal(){
  const slugs=todasLasCuentas().filter(k=>ACCOUNTS_META[k].type!=='credito');
  return sumarEnCOP(slugs);
}

/**
 * Cuánta plata de este ciclo quedó apartada en ahorro: lo que moviste hacia cuentas de ahorro,
 * menos lo que sacaste de ellas, más los ingresos que entraron directo al ahorro.
 *
 * Sirve para que el desglose cuadre. El hero dice "Ingresos − Gastos = Saldo actual", pero si
 * moviste un millón al ahorro esa resta no daba: la plata ni se gastó ni sigue disponible, y el
 * millón simplemente desaparecía de la cuenta sin aparecer en ningún renglón.
 *
 * Limitación: una transferencia solo deja registro en la cuenta de ORIGEN, así que el destino
 * se deduce del nombre que la app misma genera ("Transferencia X → Y"). Si renombras una
 * cuenta, sus transferencias viejas dejan de reconocerse: el número se queda corto, nunca se
 * pasa de largo.
 */
function apartadoAAhorro(ciclo){
  const ahorro=cuentasDeAhorro();
  const delCiclo=entries.filter(e=>cicloDe(e.date)===ciclo);

  // Desde que doTransfer() graba las dos patas de cada transferencia (origen y destino), cada
  // pata se puede juzgar por su PROPIA cuenta: la de origen resta si sale de ahorro, la de
  // destino suma si entra a ahorro. Si las dos son de ahorro (mover plata entre fondos) o
  // las dos son de gasto diario, se cancelan solas — no hace falta saber qué es "la otra punta".
  const slugPorEtiqueta={};
  todasLasCuentas().forEach(k=>{ slugPorEtiqueta[ACCOUNTS_META[k].label]=k; });

  return delCiclo.reduce((suma,e)=>{
    if(e.cat==='Transferencia'){
      if(ahorro.has(e.acc))return suma+(e.txType==='ingreso'?entryCOP(e):-entryCOP(e));
      // Es la pata de origen (no-ahorro). Si tiene su pata de destino registrada (transferencias
      // nuevas), esa otra entrada ya se contó por su cuenta — no hay que hacer nada más aquí.
      if(e.txType!=='gasto')return suma;
      const yaTienePareja=delCiclo.some(o=>o.cat==='Transferencia'&&o.txType==='ingreso'&&o.date===e.date&&o.name===e.name);
      if(yaTienePareja)return suma;
      // Transferencia vieja de una sola pata: se deduce el destino por el nombre, como antes.
      const destino=slugPorEtiqueta[(e.name.split('→')[1]||'').trim()];
      if(destino&&ahorro.has(destino))return suma+entryCOP(e);
      return suma;
    }
    if(esIngresoReal(e)&&ahorro.has(e.acc))return suma+entryCOP(e); // ingreso que cayó directo al ahorro
    return suma;
  },0);
}

/**
 * De dónde sale el saldo de hoy en tus cuentas de gasto, renglón por renglón. Siempre suma exacto:
 * inicio + ingresos − gastos − tarjetas − ahorro + otros = saldo.
 *
 * "Ingresos − Gastos" nunca daba el saldo, porque falta con cuánto empezaste y porque lo comprado
 * con tarjeta es gasto pero no sale de estas cuentas (sale cuando pagas la tarjeta).
 * `inicio` se obtiene por diferencia: es el saldo que ya había antes del primer movimiento del ciclo.
 */
function puenteDelCiclo(ciclo){
  const cuentas=new Set(cuentasDeGastoDiario());
  const p={ingresos:0,gastos:0,tarjetas:0,ahorro:0,otros:0};
  entries.forEach(e=>{
    if(cicloDe(e.date)!==ciclo||!cuentas.has(e.acc))return;
    const v=e.txType==='ingreso'?entryCOP(e):-entryCOP(e);
    if(esIngresoReal(e))p.ingresos+=v;
    else if(esGastoReal(e))p.gastos+=v;
    else if(esPagoTarjeta(e))p.tarjetas+=v;
    else if(e.cat==='Transferencia')p.ahorro+=v; // entre cuentas de gasto se cancelan: queda lo que fue a ahorro
    else p.otros+=v; // TAM, préstamos y ajustes de saldo
  });
  const saldo=calcularSaldoDisponible();
  return{...p,saldo,inicio:saldo-p.ingresos-p.gastos-p.tarjetas-p.ahorro-p.otros};
}

/**
 * Pendientes por pagar que saldrán de las cuentas de gasto diario, en COP. Solo lo de este ciclo, lo
 * atrasado y lo que no tiene fecha: restar las cuotas de meses que no han llegado hundía el Libre real.
 */
function sumarPendientesDeGastoDiario(){
  const actual=cicloActual();
  return pendientes
    .filter(p=>!p.isIncome&&cuentasDeGastoDiario().includes(p.acc)&&(!p.date||cicloDe(p.date)<=actual))
    .reduce((s,p)=>{
      const meta=ACCOUNTS_META[p.acc];
      if(!meta)return s; // cuenta eliminada
      return s+(meta.currency==='USD'?p.amount*accounts.trm:p.amount);
    },0);
}

/**
 * Patrimonio neto = activos − pasivos. Activos: tus cuentas (con ahorro), las inversiones y lo que te
 * deben. Pasivos: la deuda de las tarjetas. Nada de esto cambia el Libre real.
 */
function pintarPatrimonio(){
  const poner=(id,texto)=>{ const el=document.getElementById(id); if(el)el.textContent=texto; };
  const ver=(id,si)=>{ const el=document.getElementById(id); if(el)el.style.display=si?'flex':'none'; };
  const cuentas=calcularLiquidezTotal(), deuda=calcularDeudaTotal();
  const inv=typeof inversiones!=='undefined'?inversiones:null;
  const invCOP=inv?inv.total*accounts.trm:0;
  const porCobrar=typeof prestamos!=='undefined'?totalPorCobrarCOP(prestamos,accounts.trm):0;
  const enBienes=typeof bienes!=='undefined'&&!modoDemo?sumarBienes(bienes):0;
  const activos=cuentas+invCOP+enBienes+porCobrar, neto=activos-deuda;
  poner('nw-liquid',fmtCOP(cuentas));
  ver('nw-inversiones-row',!!inv);
  if(inv){ poner('nw-inversiones-etq',`Inversiones (reporte del ${fmtFechaCorta(inv.fecha)})`); poner('nw-inversiones',fmtCOP(invCOP)); }
  ver('nw-bienes-row',enBienes>0);
  poner('nw-bienes',fmtCOP(enBienes));
  ver('nw-porcobrar-row',porCobrar>0);
  poner('nw-porcobrar',fmtCOP(porCobrar));
  poner('nw-activos',fmtCOP(activos));
  poner('nw-debt',fmtCOP(deuda));
  poner('nw-net',fmtCOP(neto));
  poner('total-patrimonio',fmtCOP(neto));
  const el=document.getElementById('nw-net');
  if(el)el.style.color=neto>=0?'var(--safe)':'var(--danger)';
}

/** Deuda total de tarjetas, en COP. */
function calcularDeudaTotal(){
  const slugs=todasLasCuentas().filter(k=>ACCOUNTS_META[k].type==='credito');
  return sumarEnCOP(slugs);
}

function updateNetWorth(){
  // Antes esto sumaba a mano una lista fija de slugs, así que una cuenta creada por ti no
  // aparecía ni en el patrimonio ni en ningún total: el dinero simplemente no existía.
  pintarPatrimonio();

  // Desglose del mes: ingresos - gastos, sobre las cuentas de gasto diario
  const monthEntries=entries.filter(e=>cicloDe(e.date)===currentMonth);
  const ingresosMes=monthEntries.filter(esIngresoReal).reduce((s,e)=>s+entryCOP(e),0);
  const gastosMes=monthEntries.filter(esGastoReal).reduce((s,e)=>s+entryCOP(e),0);
  const saldoFinal=calcularSaldoDisponible();

  const breakdownEl=document.getElementById('ats-breakdown');
  const simpleEl=document.getElementById('ats-simple');

  const esMesActual=currentMonth===cicloActual();
  const saldoHist=calcularSaldoHistorico(currentMonth);

  const poner=(id,valor)=>{
    const el=document.getElementById(id);
    if(typeof animarCifra==='function')animarCifra(el,valor,fmtCOP); else if(el)el.textContent=fmtCOP(valor);
  };
  const pagadoTarjetas=monthEntries.filter(esPagoTarjeta).reduce((s,e)=>s+entryCOP(e),0);
  poner('ats-ingresos',ingresosMes);
  poner('ats-gastos',gastosMes);
  poner('ats-tarjetas',pagadoTarjetas);
  document.getElementById('ats-tarjetas-caja').style.display=pagadoTarjetas>0?'block':'none';
  const colorLibre=v=>v>500000?'var(--safe)':v>0?'var(--warn)':'var(--danger)';
  const vacioEl=document.getElementById('ats-vacio');
  if(vacioEl)vacioEl.style.display=(esMesActual&&ingresosMes===0&&gastosMes===0)?'block':'none';

  // Mes actual: lo que puedes gastar y de dónde sale. Mes pasado: el saldo reconstruido.
  if(esMesActual){
    breakdownEl.style.display='block';
    simpleEl.style.display='none';
    const pendCOP=sumarPendientesDeGastoDiario();
    const libreReal=saldoFinal-pendCOP;
    poner('ats-saldo-final',saldoFinal);
    poner('ats-pendientes-actual',pendCOP);
    poner('ats-libre-real',libreReal);
    document.getElementById('ats-libre-real').style.color=colorLibre(libreReal);

    const dias=diasDelCiclo(currentMonth)-diasCorridosDelCiclo(currentMonth)+1; // contando hoy
    const quedan=dias===1?'Último día del ciclo':`Quedan ${dias} días de ciclo`;
    document.getElementById('ats-nota').textContent=libreReal>0
      ?(dias===1?quedan:`${quedan} · unos ${fmtCOP(Math.floor(libreReal/dias/1000)*1000)} al día`)
      :libreReal<0?`${quedan} · te faltan ${fmtCOP(Math.abs(libreReal))} para cubrir lo pendiente`:quedan;

    const b=puenteDelCiclo(currentMonth);
    const fila=(texto,v,clase='')=>`<div class="${clase}"><span>${texto}</span><span>${v<0?'−':''}${fmtCOP(Math.abs(v))}</span></div>`;
    const siHay=(texto,v)=>Math.abs(v)>=1?fila(texto,v):'';
    document.getElementById('ats-puente').innerHTML=
      fila('Empezaste el ciclo con',b.inicio)+siHay('Entró a tus cuentas',b.ingresos)+siHay('Gastos pagados de tus cuentas',b.gastos)+
      siHay('Pagos a tarjetas',b.tarjetas)+siHay(b.ahorro<0?'Pasaste a ahorro':'Trajiste de ahorro',b.ahorro)+
      siHay(`${CONFIG.usaReembolsos?esc(CONFIG.etiquetaReembolso)+', préstamos':'Préstamos'} y ajustes`,b.otros)+
      fila('En tus cuentas hoy',b.saldo,'total')+siHay('Pendientes por pagar',-pendCOP)+fila('Libre real',libreReal,'total');
  }else{
    breakdownEl.style.display='none';
    simpleEl.style.display='block';
    const bruto=saldoHist.bruto;
    const pendCOP=saldoHist.esHistorico?0:sumarPendientesDeGastoDiario();
    const libre=bruto-pendCOP;
    document.getElementById('ats-simple-titulo').textContent=saldoHist.esHistorico?'Cerraste el ciclo con':'Libre real';
    poner('ats-value',libre);
    document.getElementById('ats-value').style.color=colorLibre(libre);
    const subEl=document.getElementById('ats-sub');
    if(subEl){
      subEl.innerHTML=saldoHist.fallo
        ?`⚠️ No pudimos reconstruir ese ciclo porque tus movimientos no cargaron. Este es tu saldo de <strong>hoy</strong>. Ve a Diagnóstico y toca "Reintentar carga".`
        :saldoHist.esHistorico
        ?'Calculado hacia atrás desde tus movimientos. Los dólares van a la TRM de hoy.'
        :'Lo que hay en tus cuentas menos lo que tienes por pagar.';
    }
  }

  // Fondo de emergencia — mini progreso en pestaña Cuentas
  const metaEmergencia=CONFIG.metaEmergencia;
  const miniFill=document.getElementById('emergency-mini-fill');
  const miniLabel=document.getElementById('emergency-mini-label');
  if(!metaEmergencia){
    if(miniFill)miniFill.style.width='0%';
    if(miniLabel)miniLabel.textContent='';
  }else{
    const pctReal=saldoEmergencia()/metaEmergencia*100;
    const pct=Math.min(100,Math.round(pctReal));
    const {color,mensaje}=colorYMensajeProgreso(pctReal);
    if(miniFill){ miniFill.style.width=pct+'%'; miniFill.style.background=color; }
    if(miniLabel)miniLabel.innerHTML=`<span style="color:${color};font-weight:600">${mensaje}</span> · ${pct}% de ${fmtCOP(metaEmergencia)}`;
  }

  renderEstadoMes();
  updateFilterBalanceBanner();
  pintarResumenCuentas();
}

/**
 * Cuentas en corto: cada sección plegada deja su total a la vista, y el fondo de emergencia, una vez
 * completo, pasa a Metas (si baja de la meta, vuelve).
 */
function pintarResumenCuentas(){
  const poner=(id,texto)=>{ const el=document.getElementById(id); if(el)el.textContent=texto; };
  const activas=Object.keys(ACCOUNTS_META);
  const ahorro=cuentasDeAhorro();
  const deTipo=esAhorro=>activas.filter(k=>{ const m=ACCOUNTS_META[k]; return m.type!=='credito'&&m.rol!=='emergencia'&&ahorro.has(k)===esAhorro; });
  const deuda=sumarEnCOP(activas.filter(k=>ACCOUNTS_META[k].type==='credito'));
  const vence=cuentasDeCredito().some(k=>venceEnDias(k)<=3);
  poner('total-gastar',fmtCOP(sumarEnCOP(deTipo(false))));
  poner('total-ahorro',fmtCOP(sumarEnCOP(deTipo(true))));
  poner('total-tarjetas',deuda>0?`${vence?'⚠ vence pronto · ':''}debes ${fmtCOP(deuda)}`:'al día');
  ubicarEmergencia(emergenciaCompleta());
}

function emergenciaCompleta(){ return !!CONFIG.metaEmergencia&&saldoEmergencia()>=CONFIG.metaEmergencia; }

function ubicarEmergencia(completo){
  const card=document.getElementById('emergencia-card');
  const destino=completo?document.getElementById('metas-resumen'):document.querySelector('#tab-cuentas .solo-tarjetas');
  if(!card||!card.closest||!destino||!destino.parentNode)return;
  // Solo se mueve al cambiar de estado: reinsertarla en cada guardado le quitaba el foco al saldo
  if(!!card.closest('#tab-metas')===completo)return;
  if(completo)destino.parentNode.insertBefore(card,destino.nextSibling);
  else destino.parentNode.insertBefore(card,destino);
  if(typeof renderGoals==='function')renderGoals();
}

/**
 * Semáforo del estado del mes. Reglas, en orden:
 *  1. Si lo gastado supera lo ingresado, es rojo: no se puede "ir bien" gastando más de lo que entra.
 *  2. Sin ingresos todavía (el sueldo aún no llega) no se juzga: se avisa en neutro.
 *  3. Al inicio del ciclo (menos de 5 días) un solo gasto grande dispara el "ritmo" a 170 % o más
 *     sin significar nada; se queda en neutro salvo que ya se haya pasado todo el presupuesto variable.
 *  4. Ritmo del gasto variable contra el presupuesto: >130 % rojo, >105 % amarillo. Pero si el ciclo
 *     va con superávit y aún no se pasó del presupuesto, el rojo baja a amarillo.
 *  Un ciclo cerrado se describe en pasado, no como "ritmo".
 * Devuelve {estado:'ok'|'ojo'|'mal'|'neutro', texto, pronto, ritmoPct}.
 */
function evaluarSemaforoMes({ingresos,gastos,gastoVariable,topeVariable,dia,dias,cerrado}){
  const ritmoIdeal=topeVariable>0?(topeVariable/dias)*dia:0;
  const ritmoPct=ritmoIdeal>0?Math.round(gastoVariable/ritmoIdeal*100):0;
  const superavit=ingresos>gastos;
  const pasoPresupuesto=topeVariable>0&&gastoVariable>topeVariable;
  if(gastos>ingresos&&gastos>0) return {estado:'mal',texto:cerrado?'Gastaste más de lo que ingresó':'Los gastos ya superan los ingresos',pronto:false,ritmoPct};
  if(cerrado){
    if(pasoPresupuesto) return {estado:superavit?'ojo':'mal',texto:'Te pasaste del presupuesto variable',pronto:false,ritmoPct};
    return {estado:'ok',texto:'Cerraste dentro del presupuesto',pronto:false,ritmoPct};
  }
  if(ingresos<=0) return {estado:'neutro',texto:'Aún sin ingresos este ciclo',pronto:true,ritmoPct};
  if(dia<5&&!pasoPresupuesto) return {estado:'neutro',texto:'Ciclo recién empezando',pronto:true,ritmoPct};
  if(ritmoPct>130) return superavit&&!pasoPresupuesto
    ?{estado:'ojo',texto:'Gasto variable por encima del ritmo',pronto:false,ritmoPct}
    :{estado:'mal',texto:'Gastando más rápido de lo normal',pronto:false,ritmoPct};
  if(ritmoPct>105) return {estado:'ojo',texto:'Cerca del límite de ritmo',pronto:false,ritmoPct};
  return {estado:'ok',texto:'Vas bien',pronto:false,ritmoPct};
}

function renderEstadoMes(){
  const body=document.getElementById('estado-mes-body');
  const semaforoEl=document.getElementById('estado-mes-semaforo');
  if(!body)return;
  if(!currentMonth){ body.innerHTML='<div style="color:var(--text3);font-size:13px">Cargando…</div>'; if(semaforoEl)semaforoEl.textContent=''; return; }

  const monthEntries=entries.filter(e=>cicloDe(e.date)===currentMonth);
  // Sin movimientos no hay nada que medir: mostrar $0 y 0 % se lee como un dato real.
  if(monthEntries.length===0){
    if(semaforoEl)semaforoEl.textContent='';
    body.innerHTML='<div class="empty-estado">Aún no hay movimientos en este ciclo.<br><span>Registra el primero y aquí verás cómo vas.</span></div>';
    return;
  }
  const ingresos=monthEntries.filter(esIngresoReal).reduce((s,e)=>s+entryCOP(e),0);
  const gastos=monthEntries.filter(esGastoReal).reduce((s,e)=>s+entryCOP(e),0);
  const balanceNeto=ingresos-gastos;
  // Sin ingresos en el ciclo no se puede calcular la proporción: mostrar 0% diría "no has
  // comprometido nada" justo cuando ya llevas gastos, que es lo contrario de la verdad.
  const pctComprometido=ingresos>0?Math.round(gastos/ingresos*100):null;

  // Ritmo de gasto: gasto/día actual vs gasto/día "ideal" según presupuesto variable.
  // Los días salen del ciclo de pago, no del mes de calendario: si el ciclo va del 26 al 25,
  // el día 3 de septiembre es el día 9 del ciclo, no el día 3.
  const diasEnMes=diasDelCiclo(currentMonth);
  const diaActual=diasCorridosDelCiclo(currentMonth);
  // Misma lista de categorías controlables que usa "variable vs tope" en Métricas.
  const controlables=new Set(categoriasControlables());
  const gastoVariable=monthEntries.filter(e=>controlables.has(e.cat)&&esGastoReal(e)).reduce((s,e)=>s+entryCOP(e),0);
  const ritmoIdeal=(topeControlable()/diasEnMes)*diaActual;
  const ritmoPct=ritmoIdeal>0?Math.round(gastoVariable/ritmoIdeal*100):0;

  const cerrado=currentMonth!==cicloActual();
  const sem=evaluarSemaforoMes({ingresos,gastos,gastoVariable,topeVariable:topeControlable(),dia:diaActual,dias:diasEnMes,cerrado});
  semaforoEl.innerHTML=`<span class="dot dot-${sem.estado}"></span>${esc(sem.texto)}`;
  const usadoPct=topeControlable()>0?Math.round(gastoVariable/topeControlable()*100):0;
  const colorRitmo=sem.pronto?'var(--text3)':ritmoPct>130?'var(--danger)':ritmoPct>105?'var(--warn)':'var(--safe)';
  const tamPendiente=tamPorReembolsar(entries); // todo el historial: lo que aún te deben, sin importar el ciclo
  const filaRitmo=cerrado
    ?`<span class="networth-label">Presupuesto variable usado</span><span class="networth-value" style="color:${usadoPct>100?'var(--danger)':'var(--safe)'}">${usadoPct}%</span>`
    :`<span class="networth-label">Ritmo de gasto</span><span class="networth-value networth-texto" style="color:${colorRitmo}">${sem.pronto?'Muy pronto para medir':ritmoPct+'% de lo esperado'}</span>`;

  body.innerHTML=`
    <div class="networth-row"><span class="networth-label">Lo que entró menos lo gastado</span><span class="networth-value" style="color:${balanceNeto>=0?'var(--safe)':'var(--danger)'}">${balanceNeto>=0?'+':''}${fmtCOP(balanceNeto)}</span></div>
    <div class="networth-row"><span class="networth-label">Gastado de lo que entró</span><span class="networth-value"${pctComprometido===null?' style="color:var(--warn)"':''}>${pctComprometido===null?'Aún no entra nada':pctComprometido+'%'}</span></div>
    <div class="networth-row">${filaRitmo}</div>
    ${tamPendiente>0?`<div class="networth-row"><span class="networth-label">${esc(CONFIG.etiquetaReembolso)}: por reembolsar</span><span class="networth-value" style="color:var(--brand)">${fmtCOP(tamPendiente)}</span></div>`:''}
    <div style="font-size:12px;color:var(--text3);margin-top:6px">Día ${diaActual} de ${diasEnMes} · ${fmtCOP(gastoVariable)} en gastos que puedes controlar</div>
  `;
}

function esc(str){ return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }

function toastError(msg) {
  const el = document.getElementById('save-toast');
  if (!el) return;
  clearTimeout(el._hideTimer);
  el.textContent = msg;
  el.style.cssText = 'display:block;opacity:1;background:rgba(220,38,38,.15);color:var(--danger);border:1px solid rgba(220,38,38,.4)';
  el._hideTimer = setTimeout(() => {
    el.style.opacity = '0';
    setTimeout(() => { el.style.display = 'none'; }, 300);
  }, 2500);
}

function marcarInvalido(el) {
  if (!el) return;
  el.style.borderColor = 'var(--danger)';
  el.style.boxShadow = '0 0 0 2px rgba(220,38,38,.2)';
  const limpiar = () => {
    el.style.borderColor = '';
    el.style.boxShadow = '';
    el.removeEventListener('input', limpiar);
    el.removeEventListener('change', limpiar);
  };
  el.addEventListener('input', limpiar);
  el.addEventListener('change', limpiar);
  setTimeout(limpiar, 3000);
  el.focus();
}

function todayStr(){
  const fmt=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Bogota',year:'numeric',month:'2-digit',day:'2-digit'});
  return fmt.format(new Date()); // en-CA locale gives YYYY-MM-DD format
}
function fmtDate(s){const p=s.split('-');return p[2]+'/'+p[1]}
function fmtCOP(n){ const r=Math.round(n); return (r<0?'−':'')+'$'+Math.abs(r).toLocaleString('es-CO'); }
function redondear3(n){ return Math.round(n*100)/100; } // máximo 2 decimales en cualquier monto registrado (nombre de función sin cambiar para no romper referencias)
function fmtUSD(n){ return '$'+n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})+' USD'; } // 2 decimales al MOSTRAR (estándar de moneda), incluso si el dato guardado tiene más
function col(cat, name=''){
  if(name && cat==='Suscripciones'){
    const lowerName=name.toLowerCase();
    for(const [key, color] of Object.entries(SUBSCRIPTION_COLORS||{})){
      if(lowerName.includes(key))return color;
    }
  }
  return COLORS[cat]||'#607D8B';
}
function scat(cat){return cat.includes('·')?cat.split('·').slice(1).join('·').trim():cat}

// Las palabras clave van en minúscula y SIN TILDES: el texto que escribes se normaliza
// (NFD + quitar diacríticos) antes de compararlo, así que una palabra con tilde aquí nunca
// llega a coincidir. 'tónico' estuvo así, sin poder activarse nunca.
const KEYWORD_MAP=[
  {keywords:['gas','luz','agua','acueducto','vanti','energia','electricidad','servicio publico'],cat:'Servicios'},
  {keywords:['mercado','super','supermercado','exito','carulla','olimpica','ara','d1','jumbo'],cat:'Alimentación · Mercado'},
  {keywords:['almuerzo','cena','desayuno','restaurante','comida','rappi food','ifood'],cat:null,special:'comida'},
  {keywords:['uber','taxi','bus','transmilenio','metro','cabify','didi'],cat:'Transporte'},
  {keywords:['gasolina','combustible','terpel','esso','biomax'],cat:'Vehículo · Gasolina'},
  {keywords:['parqueadero','parking'],cat:'Vehículo · Parqueadero'},
  {keywords:['taller','mecanico','mantenimiento moto','mantenimiento carro','aceite'],cat:'Vehículo · Taller'},
  {keywords:['lavada','lavado'],cat:'Vehículo · Lavada'},
  {keywords:['netflix','spotify','disney','hbo','suscripcion','capcut','adobe','google one','anthropic','claude'],cat:'Suscripciones'},
  {keywords:['doctor','eps','medicina','farmacia','droga','salud','medico','odontologo'],cat:'Salud'},
  {keywords:['ropa','zapatos','camisa','pantalon'],cat:'Ropa'},
  {keywords:['celular','laptop','computador','tecnologia','amazon'],cat:'Tecnología'},
  {keywords:['ciclismo','bicicleta','bici'],cat:'Deportes · Ciclismo'},
  {keywords:['cine','pelicula','concierto','fiesta','entretenimiento','salida'],cat:'Entretenimiento'},
  {keywords:['corte','peluqueria','barberia','manicure'],cat:'Cuidado personal'},
  {keywords:['skin','serum','protector solar','hidratante','facial','tonico','retinol','colageno','limpiador','fotoprotector','contorno de ojos'],cat:'Cuidado personal · Skin Care'},
  {keywords:['pago tarjeta','pago tc'],cat:'Pago Deuda'},
  {keywords:['donacion','diezmo','ofrenda','caridad'],cat:'Donación'},
  {keywords:['intereses','interes tc','interes tarjeta','mora'],cat:'Costos financieros · Intereses'},
  {keywords:['cuota de manejo','cuota manejo'],cat:'Costos financieros · Cuota de manejo'},
  {keywords:['comision','retiro cajero','costo transferencia'],cat:'Costos financieros · Comisiones'},
  {keywords:['4x1000','4 x 1000','gmf','gravamen'],cat:'Costos financieros · 4x1000'},
  {keywords:['camara','camera','cuerpo camara','sony a7','fx30','fx3','canon r','lumix','gopro','dji osmo'],cat:'Media · Cámaras'},
  {keywords:['lente','objetivo','sigma','tamron','viltrox','filtro nd','filtro variable'],cat:'Media · Lentes'},
  {keywords:['luz led','softbox','aputure','godox','panel led','tubo led','iluminacion','reflector'],cat:'Media · Iluminación'},
  {keywords:['microfono','rode','lavalier','grabadora','zoom h','audifonos de monitoreo','dji mic'],cat:'Media · Audio'},
  {keywords:['smallrig','small rig','jaula','tripode','gimbal','ronin','bateria camara','tarjeta sd','cfexpress','monitor externo','soporte camara','ventilador camara'],cat:'Media · Accesorios'},
  {keywords:['hotel','hostal','airbnb','hospedaje'],cat:'Turismo · Alojamiento'},
  {keywords:['vuelo','avion','aerolinea','tiquete aereo'],cat:'Turismo · Transporte'},
  {keywords:['tour','excursion','entrada museo','paseo turistico'],cat:'Turismo · Actividades'},
  {keywords:['souvenir','recuerdo de viaje','artesania'],cat:'Turismo · Compras'},
];

/**
 * Devuelve la regla de KEYWORD_MAP cuya palabra clave COINCIDENTE MÁS LARGA aparece en el texto.
 *
 * Antes ganaba la primera regla del arreglo, y eso dejaba palabras enteras inalcanzables:
 * "gasolina" contiene "gas" (Servicios) y "combustible" contiene "bus" (Transporte), así que
 * escribir "Gasolina moto" se categorizaba como Servicios. Con la más larga gana siempre la
 * más específica, sin depender del orden en que estén escritas las reglas.
 */
function reglaSugerida(text){
  let mejor=null;
  for(const rule of KEYWORD_MAP){
    for(const k of rule.keywords){
      if(!text.includes(k))continue;
      if(!mejor||k.length>mejor.palabra.length)mejor={rule,palabra:k};
    }
  }
  return mejor?mejor.rule:null;
}

function suggestCategory(){
  const raw=document.getElementById('inp-name').value;
  const text=raw.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim();
  const badge=document.getElementById('suggest-badge');
  const catSelect=document.getElementById('inp-cat');

  if(text.length===0){
    badge.style.display='none';
    return; // texto vacío: no tocar la categoría, el usuario puede elegirla manualmente
  }
  if(text.length<3){
    badge.style.display='none';
    return;
  }

  // Primero lo que tú ya elegiste para ese mismo nombre; la regla general es el respaldo
  const plano=t=>String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim();
  const tipo=document.getElementById('inp-type').value;
  const previo=entries.find(e=>plano(e.name)===text&&e.txType===tipo&&!categoriaOculta(e.cat)&&[...catSelect.options].some(o=>o.value===e.cat));
  if(previo){
    catSelect.value=previo.cat;
    badge.style.display='block';
    badge.textContent=`Sugerido: ${scat(previo.cat)}. Puedes cambiarla.`;
    onCategoryChange();
    return;
  }

  const rule=reglaSugerida(text);
  if(rule){
    let catFinal=rule.cat;
    if(rule.special==='comida'){
      const dow=new Date(document.getElementById('inp-date').value||todayStr()).getUTCDay();
      catFinal=(dow===0||dow===6)?'Alimentación · Comidas afuera · Fin de semana':'Alimentación · Comidas afuera · Entre semana';
    }
    if(categoriaOculta(catFinal)){ badge.style.display='none'; return; }
    catSelect.value=catFinal;
    catSelect.dispatchEvent(new Event('change'));
    badge.style.display='block';
    badge.textContent=`Sugerido: ${scat(catFinal)}. Puedes cambiarla.`;
    if(typeof actualizarBtnCat==='function') actualizarBtnCat('inp-cat');
    return;
  }
  // Sin coincidencia: se respeta la categoría que haya, que normalmente es una que elegiste a mano.
  // Antes se forzaba 'Otro' aquí, así que corregir una letra de la descripción después de elegir
  // "Salud" la devolvía a "Otro" sin avisar.
  badge.style.display='none';
}
// El enganche vive en el atributo oninput de index.html. Antes había además un listener de 'input'
// y otro de 'keyup' en este archivo: la función corría tres veces por cada tecla.

function suggestCategoryPend(){
  const text=document.getElementById('pend-name').value.toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  const badgeEl=document.getElementById('pend-suggest');
  const catSelect=document.getElementById('pend-cat');
  if(text.length<3){ if(badgeEl) badgeEl.style.display='none'; return; }
  const rule=reglaSugerida(text);
  if(rule){
    const opts=[...catSelect.options].map(o=>o.value).filter(v=>!categoriaOculta(v));
    const target=rule.special==='comida'?'Alimentación · Comidas afuera · Entre semana':rule.cat;
    if(opts.includes(target)){
      catSelect.value=target;
      if(typeof actualizarBtnCat==='function') actualizarBtnCat('pend-cat');
      if(badgeEl) badgeEl.style.display='block';
    }
    return;
  }
  if(badgeEl) badgeEl.style.display='none';
}

let vehiculos=[]; // los del usuario; crece cuando agrega uno

function setTipoMovimiento(tipo){
  document.getElementById('inp-type').value=tipo;
  if(typeof ajustarCategoriaAlTipo==='function')ajustarCategoriaAlTipo('inp-cat',tipo);
  actualizarTabsTipo();
  onAccountChange();
}

function actualizarTabsTipo(){
  const tipo=document.getElementById('inp-type').value;
  const tabGasto=document.getElementById('tab-tipo-gasto');
  const tabIngreso=document.getElementById('tab-tipo-ingreso');
  if(tabGasto)tabGasto.classList.toggle('active',tipo==='gasto');
  if(tabIngreso)tabIngreso.classList.toggle('active',tipo==='ingreso');
}

function onCategoryChange(){
  if(typeof actualizarBtnCat==='function') actualizarBtnCat('inp-cat');
  const cat=document.getElementById('inp-cat').value;
  const row=document.getElementById('vehiculo-tag-row');
  row.style.display=cat.startsWith('Vehículo')?'grid':'none';
  const tipoSel=document.getElementById('inp-type');
  if(cat.startsWith('Ingreso ·')){ tipoSel.value='ingreso'; }
  // TAM sirve para los dos: gasto (lo pagas tú) o ingreso (te lo reembolsan). Sin esta excepción,
  // elegir TAM estando en "Ingreso" volvía el movimiento a gasto y el reembolso AUMENTABA lo pendiente.
  else if(tipoSel.value==='ingreso'&&cat!=='TAM'){ tipoSel.value='gasto'; }
  actualizarTabsTipo();
  onAccountChange();
}

function populateVehiculoSelect(){
  const sel=document.getElementById('inp-vehiculo');
  if(!sel)return;
  const actual=sel.value;
  sel.innerHTML=(vehiculos.length?'':'<option value="">Sin especificar</option>')+vehiculos.map(v=>`<option value="${v}">${v}</option>`).join('')+'<option value="__nuevo__">Agregar otro vehículo…</option>';
  if(vehiculos.includes(actual))sel.value=actual;
}

document.getElementById('inp-vehiculo')?.addEventListener('change',function(){
  document.getElementById('inp-vehiculo-nuevo').style.display=this.value==='__nuevo__'?'block':'none';
});

function onAccountChange(){
  const acc=document.getElementById('inp-account').value;
  const meta=ACCOUNTS_META[acc];
  if(!meta)return;
  const hint=document.getElementById('acc-hint');
  const type=document.getElementById('inp-type').value;
  if(meta.type==='credito'){
    hint.textContent=`Esto ${type==='gasto'?'aumentará':'reducirá'} la deuda de ${meta.label}.`;
  }else{
    hint.textContent=`${type==='gasto'?'Se descontará de':'Se sumará a'} ${meta.label} (${meta.currency}).`;
  }
  const curRow=document.getElementById('currency-override-row');
  curRow.style.display=meta.currency==='USD'?'grid':'none';
  if(meta.currency==='USD')document.getElementById('inp-currency').value='USD';
  const amtInp=document.getElementById('inp-amount');
  setAmountInputMode(amtInp,meta.currency==='USD','0');
}

function onEntryCurrencyChange(){
  const chosen=document.getElementById('inp-currency').value;
  setAmountInputMode(document.getElementById('inp-amount'),chosen==='USD','0');
}


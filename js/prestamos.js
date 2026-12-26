// ─── Préstamos · Por cobrar ──────────────────────────────────────────────────
// Plata que prestas y luego cobras. Prestar saca el dinero de una cuenta; cada cobro lo devuelve
// a la cuenta que elijas (puede ser en otra moneda: prestas dólares y te pagan en pesos).
// Los dos movimientos usan la categoría reservada «Préstamo», que mueve saldos pero no cuenta
// como gasto ni ingreso. La lógica de montos vive en constantes.js (aplicadoSugerido, saldoPrestamo…).

let prestamos=[];
let _prestamoCobrarId=null;
let _aplicadoManual=false;
let _recibidoManual=false;
let _planPrestamoId=null;
let _prestamoDetalleId=null;

const _fmtMonto=(monto,moneda)=>moneda==='USD'?fmtUSD(monto):fmtCOP(monto);
const _mismoId=(a,b)=>a!=null&&b!=null&&String(a)===String(b);

const _esTarjeta=slug=>!!ACCOUNTS_META[slug]&&ACCOUNTS_META[slug].type==='credito';

/** Cuentas para un préstamo: se puede prestar desde una tarjeta, pero lo que te pagan llega a una cuenta. */
function _opcionesCuentaPrestamo(sel,preferida,conTarjetas){
  sel.innerHTML='';
  const grupo=(titulo,slugs)=>{
    if(!slugs.length)return;
    const g=document.createElement('optgroup');
    g.label=titulo;
    slugs.forEach(k=>{
      const o=document.createElement('option');
      o.value=k; o.textContent=`${ACCOUNTS_META[k].label} · ${ACCOUNTS_META[k].currency}`;
      g.appendChild(o);
    });
    sel.appendChild(g);
  };
  const todas=Object.keys(ACCOUNTS_META);
  grupo('Cuentas',todas.filter(k=>!_esTarjeta(k)));
  if(conTarjetas)grupo('Tarjetas de crédito',todas.filter(_esTarjeta));
  if(preferida&&ACCOUNTS_META[preferida]&&!cuentaArchivada(preferida)&&(conTarjetas||!_esTarjeta(preferida)))sel.value=preferida;
}

/** Saldo de la cuenta después de prestar: en una cuenta baja; en una tarjeta sube lo que debes. */
function saldoTrasPrestar(acc,monto){
  return redondear3((accounts[acc]||0)+(_esTarjeta(acc)?monto:-monto));
}

/** Qué advertir antes de prestar (o null): cuenta en negativo, o tarjeta por encima del cupo. */
function avisoPrestamo(acc,monto){
  const meta=ACCOUNTS_META[acc], nuevo=saldoTrasPrestar(acc,monto);
  if(_esTarjeta(acc)){
    const cupo=(ACCOUNTS_META[acc]||{}).cupo;
    return cupo&&nuevo>cupo?`Con este préstamo deberías ${_fmtMonto(nuevo,meta.currency)} en ${meta.label}, más que su cupo de ${_fmtMonto(cupo,meta.currency)}. ¿Registrar de todos modos?`:null;
  }
  return nuevo<0?`${meta.label} tiene ${_fmtMonto(accounts[acc]||0,meta.currency)} y vas a prestar ${_fmtMonto(monto,meta.currency)}. Quedaría en negativo. ¿Registrar de todos modos?`:null;
}

function _movDelPrestamo(movId){ return entries.find(e=>_mismoId(e.id,movId))||null; }

/** El préstamo al que pertenece un movimiento (el desembolso o uno de sus cobros). */
function prestamoDeMovimiento(e){
  if(!e||!esPrestamo(e))return null;
  return prestamos.find(p=>_mismoId(p.movId,e.id)||(p.abonos||[]).some(a=>_mismoId(a.mov_id,e.id)))||null;
}

/** El motivo de un fallo en palabras; el código de la base queda entre paréntesis para poder rastrearlo. */
function motivoFallo(e){
  if(esErrorDeRed(e))return'falló la conexión';
  if(e&&e.code==='42501')return'la base no dio permiso (42501)';
  if(e&&(e.code==='PGRST204'||e.code==='42703'))return`falta añadir el campo de cuotas en la base, está en sql/prestamos.sql (${e.code})`;
  if(e&&(e.code==='42P01'||e.code==='PGRST205'))return`falta crear la tabla en la base (${e.code})`;
  return`la base lo rechazó (${(e&&e.code)||'sin código'})`;
}

function _cerrarModalPrestamo(id){ document.getElementById(id).style.display='none'; }

/** Vuelve a leer los préstamos de la base y repinta (red de seguridad tras guardar). */
async function recargarPrestamos(){
  try{
    const {data,error}=await sb.from('fin_prestamos').select('*').order('fecha',{ascending:false});
    if(error)throw error;
    prestamos=(data||[]).map(prestamoDesdeFila);
    renderPrestamos();
  }catch(e){ registrarErrorDiagnostico('fin_prestamos (recarga)',e); }
}

// ─── Lista en Cuentas ───────────────────────────────────────────────────────

function renderPrestamos(){
  const lista=document.getElementById('prestamos-lista');
  if(!lista)return;
  const activos=prestamos.filter(p=>!prestamoSaldado(p));
  const saldados=prestamos.filter(prestamoSaldado);
  const total=totalPorCobrarCOP(prestamos,accounts.trm);
  const totalEl=document.getElementById('prestamos-total');
  if(totalEl)totalEl.textContent=activos.length?fmtCOP(total):'';
  const fila=p=>{
    const saldo=saldoPrestamo(p), pagado=p.monto>0?Math.min(100,Math.round((p.monto-saldo)/p.monto*100)):0;
    const hecho=prestamoSaldado(p), c=proximaCuota(p);
    return `<div class="prest-row${hecho?' prest-saldado':''}" role="button" tabindex="0" onclick="abrirDetallePrestamo('${p.id}')" onkeydown="if(event.key==='Enter')abrirDetallePrestamo('${p.id}')">
      <span class="avatar-square prest-avatar">${esc((p.persona||'?').trim().charAt(0).toUpperCase())}</span>
      <div class="prest-main">
        <div class="prest-top"><span class="prest-nombre">${esc(p.persona)}</span><span class="prest-saldo">${hecho?'Saldado':_fmtMonto(saldo,p.moneda)}</span></div>
        <div class="prest-sub"><span>${hecho?'Prestaste '+_fmtMonto(p.monto,p.moneda):'de '+_fmtMonto(p.monto,p.moneda)+' · '+pagado+'% cobrado'}</span>${hecho?'':`<button type="button" class="prest-cobrar" onclick="event.stopPropagation();abrirCobrarPrestamo('${p.id}')">Cobrar</button>`}</div>
        ${c?`<div class="prest-cuota${c.fecha<todayStr()?' atrasada':''}">${textoCuota(p,c)}</div>`:''}
        ${hecho?'':`<div class="budget-track prest-track"><div class="budget-fill" style="width:${pagado}%;background:var(--brand)"></div></div>`}
      </div>
    </div>`;
  };
  lista.innerHTML=
    (activos.length?activos.map(fila).join(''):'<div class="con-render"><div class="prest-vacio">Nadie te debe nada ahora.</div><img class="render-mini" src="img/mano.webp" alt=""></div>')+
    (saldados.length?`<details class="prest-saldados"><summary>Saldados (${saldados.length})</summary>${saldados.map(fila).join('')}</details>`:'');
  // Resumen patrimonial: aparte de la liquidez, porque aún no es plata disponible
  const nwRow=document.getElementById('nw-porcobrar-row');
  if(nwRow){
    nwRow.style.display=activos.length?'flex':'none';
    document.getElementById('nw-porcobrar').textContent=fmtCOP(total);
  }
  if(typeof renderPendientes==='function')renderPendientes(); // las cuotas también se ven allá
}

// ─── Cuotas ─────────────────────────────────────────────────────────────────

/** Con el año cuando no es el actual: un plan largo cruza de año y «25/03» no diría cuál. */
function _fechaCuotaTxt(f){ return f.slice(0,4)===todayStr().slice(0,4)?fmtDate(f):`${fmtDate(f)}/${f.slice(0,4)}`; }

function textoCuota(p,c){
  const parcial=c.falta<c.valor?' que faltan':'';
  return `${c.fecha<todayStr()?'Atrasada · ':''}Cuota ${c.num} de ${c.de} · ${_fmtMonto(c.falta,p.moneda)}${parcial} · ${_fechaCuotaTxt(c.fecha)}`;
}

/** Recordatorios para Pendientes. No son pendientes guardados: salen del préstamo y abren «Cobrar». */
function htmlCuotasPorRecibir(){
  const filas=prestamos.map(p=>({p,c:proximaCuota(p)})).filter(x=>x.c).sort((a,b)=>a.c.fecha.localeCompare(b.c.fecha));
  if(!filas.length)return'';
  return '<div class="date-group-header"><span>Cuotas por recibir</span></div>'+filas.map(({p,c})=>
    `<div class="cuota-fila"><div class="cuota-datos"><strong>${esc(p.persona)}</strong><span class="${c.fecha<todayStr()?'atrasada':''}">${textoCuota(p,c)}</span></div><button type="button" class="prest-cobrar" onclick="abrirCobrarPrestamo('${p.id}')">Cobrar</button></div>`).join('');
}

/** Los campos del plan; se usan al prestar y al ponerle cuotas a un préstamo que ya existe. */
function camposPlan(pre,plan){
  return `<div class="pend-par">
      <div><label class="prest-label" for="${pre}-n">Cuotas</label><input class="inp inp-num" id="${pre}-n" type="number" inputmode="numeric" min="2" max="48" value="${plan.n}" oninput="pintarResumenPlan('${pre}')"></div>
      <div><label class="prest-label" for="${pre}-cada">Cada cuánto</label><select class="inp" id="${pre}-cada" onchange="pintarResumenPlan('${pre}')"><option value="mes">Cada mes</option><option value="15"${plan.cada==='15'?' selected':''}>Cada 15 días</option></select></div>
    </div>
    <label class="prest-label" for="${pre}-primera">Fecha de la primera cuota</label>
    <input class="inp" id="${pre}-primera" type="date" value="${plan.primera}" onchange="pintarResumenPlan('${pre}')">
    <div class="plan-resumen" id="${pre}-resumen" aria-live="polite"></div>`;
}

/** El plan escrito en los campos, o null si algo falta o no es válido. */
function leerPlan(pre){
  const n=Number(document.getElementById(pre+'-n').value);
  const primera=document.getElementById(pre+'-primera').value;
  if(!Number.isInteger(n)||n<2||n>48||!primera)return null;
  return{n,cada:document.getElementById(pre+'-cada').value==='15'?'15':'mes',primera};
}

function pintarResumenPlan(pre){
  const el=document.getElementById(pre+'-resumen');
  if(!el)return;
  let total, moneda;
  if(pre==='prestar-plan'){
    const meta=ACCOUNTS_META[document.getElementById('prestar-cuenta').value];
    total=parseMontoFormateado(document.getElementById('prestar-monto').value)||0; moneda=meta.currency;
  }else{
    const p=prestamos.find(x=>_mismoId(x.id,_planPrestamoId));
    if(!p)return;
    total=saldoPrestamo(p); moneda=p.moneda;
  }
  const plan=leerPlan(pre);
  if(!plan){ el.textContent='Escribe entre 2 y 48 cuotas y la fecha de la primera.'; return; }
  if(!(total>0)){ el.textContent='Escribe el monto para ver el valor de cada cuota.'; return; }
  const v=repartirEnCuotas(total,plan.n,moneda);
  const reparto=v[0]===v[plan.n-1]?`${plan.n} cuotas de ${_fmtMonto(v[0],moneda)}`:`${plan.n-1} cuotas de ${_fmtMonto(v[0],moneda)} y una última de ${_fmtMonto(v[plan.n-1],moneda)}`;
  el.textContent=`${reparto}. La última, el ${_fechaCuotaTxt(fechaDeCuota(plan,plan.n-1))}.`;
}

const _planNuevo=()=>({n:3,cada:'mes',primera:sumarMesesFecha(todayStr(),1)});

function alternarPlanPrestar(){
  const activo=document.getElementById('prestar-a-cuotas').checked;
  document.getElementById('prestar-plan').style.display=activo?'block':'none';
  if(activo)pintarResumenPlan('prestar-plan');
}

function abrirPlanCuotas(id){
  const p=prestamos.find(x=>_mismoId(x.id,id));
  if(!p)return;
  _planPrestamoId=p.id;
  _cerrarModalPrestamo('prestamo-detalle-modal');
  const c=proximaCuota(p);
  document.getElementById('plan-titulo').textContent=`Cuotas de ${p.persona}`;
  document.getElementById('plan-pendiente').textContent=`Se reparte lo que falta: ${_fmtMonto(saldoPrestamo(p),p.moneda)}`;
  document.getElementById('plan-campos').innerHTML=camposPlan('plan',c?{n:Math.max(2,c.de-c.num+1),cada:p.plan.cada,primera:c.fecha}:_planNuevo());
  pintarResumenPlan('plan');
  document.getElementById('plan-modal').style.display='flex';
}

async function _guardarPlan(p,plan){
  try{ await _guardarEstadoPrestamo(p,{plan}); }
  catch(e){ registrarErrorDiagnostico('fin_prestamos (cuotas)',e); toastError(`No se guardaron las cuotas: ${motivoFallo(e)}.`); return false; }
  p.plan=plan;
  return true;
}

async function confirmarPlan(){
  const p=prestamos.find(x=>_mismoId(x.id,_planPrestamoId));
  if(!p)return;
  const plan=leerPlan('plan');
  if(!plan){ toastError('⚠ Escribe entre 2 y 48 cuotas y la fecha de la primera'); return; }
  plan.base=_redondeo2(p.monto-saldoPrestamo(p));
  if(!await _guardarPlan(p,plan))return;
  _cerrarModalPrestamo('plan-modal');
  renderPrestamos();
  avisarGuardado(`✓ ${p.persona} te paga en ${plan.n} cuotas`);
}

async function quitarPlan(id){
  const p=prestamos.find(x=>_mismoId(x.id,id));
  if(!p)return;
  if(!await customConfirm(`¿Quitar las cuotas de ${p.persona}? El préstamo y sus cobros no cambian.`,{textoSi:'Sí, quitar'}))return;
  if(!await _guardarPlan(p,null))return;
  _cerrarModalPrestamo('prestamo-detalle-modal');
  renderPrestamos();
}

// ─── Prestar ────────────────────────────────────────────────────────────────

function abrirPrestarModal(){
  const sel=document.getElementById('prestar-cuenta');
  _opcionesCuentaPrestamo(sel,cuentaPrincipal(),true);
  document.getElementById('prestar-persona').value='';
  document.getElementById('prestar-monto').value='';
  document.getElementById('prestar-nota').value='';
  document.getElementById('prestar-fecha').value=todayStr();
  const dl=document.getElementById('prestar-personas');
  dl.innerHTML=[...new Set(prestamos.map(p=>p.persona))].map(n=>`<option value="${esc(n)}">`).join('');
  document.getElementById('prestar-a-cuotas').checked=false;
  document.getElementById('prestar-plan').innerHTML=camposPlan('prestar-plan',_planNuevo());
  document.getElementById('prestar-plan').style.display='none';
  onPrestarCuentaChange();
  document.getElementById('prestar-modal').style.display='flex';
  document.getElementById('prestar-persona').focus();
}
function onPrestarCuentaChange(){
  const meta=ACCOUNTS_META[document.getElementById('prestar-cuenta').value];
  const inp=document.getElementById('prestar-monto');
  inp.dataset.currency=meta.currency;
  inp.placeholder=meta.currency==='USD'?'Monto en dólares':'Monto en pesos';
  formatearInputMonto(inp);
  const nota=document.getElementById('prestar-cuenta-nota');
  const slug=document.getElementById('prestar-cuenta').value;
  nota.textContent=_esTarjeta(slug)?`Se suma a lo que debes en ${meta.label}. Cuando te paguen, con esa plata pagas la tarjeta.`:'';
  nota.style.display=nota.textContent?'block':'none';
  pintarResumenPlan('prestar-plan');
}

async function confirmarPrestar(){
  const persona=document.getElementById('prestar-persona').value.trim();
  const acc=document.getElementById('prestar-cuenta').value;
  const meta=ACCOUNTS_META[acc];
  const montoInp=document.getElementById('prestar-monto');
  const monto=redondear3(parseMontoFormateado(montoInp.value));
  const fecha=document.getElementById('prestar-fecha').value||todayStr();
  const nota=document.getElementById('prestar-nota').value.trim();
  if(!persona){ toastError('⚠ ¿A quién le prestas?'); marcarInvalido(document.getElementById('prestar-persona')); return; }
  if(isNaN(monto)||monto<=0){ toastError('⚠ El monto debe ser mayor a 0'); marcarInvalido(montoInp); return; }
  if(!meta){ toastError('⚠ Elige la cuenta de la que sale el dinero'); return; }
  let plan=null;
  if(document.getElementById('prestar-a-cuotas').checked){
    plan=leerPlan('prestar-plan');
    if(!plan){ toastError('⚠ Escribe entre 2 y 48 cuotas y la fecha de la primera'); return; }
    plan.base=0;
  }
  const aviso=avisoPrestamo(acc,monto);
  if(aviso){
    const seguir=await customConfirm(aviso,{textoSi:'Sí, registrar'});
    if(!seguir)return;
  }
  // 1) El registro del préstamo primero: si falta la tabla (sql/prestamos.sql) falla ANTES de mover plata
  let fila;
  try{
    const {data,error}=await sb.from('fin_prestamos').insert({user_id:currentUserId,persona,moneda:meta.currency,monto,fecha,nota:nota||null,...(plan?{plan}:{})}).select().single();
    if(error)throw error;
    fila=data;
  }catch(e){
    registrarErrorDiagnostico('fin_prestamos (crear)',e);
    toastError(`No se guardó el préstamo: ${motivoFallo(e)}. Tus saldos no cambiaron.`);
    return;
  }
  // 2) El movimiento que saca la plata de la cuenta
  let mov;
  try{
    const {data,error}=await sb.from('fin_movimientos').insert({
      user_id:currentUserId,fecha,nombre:`Préstamo a ${persona}`,monto,categoria:CAT_PRESTAMO,
      account_id:accountIdBySlug[acc],tx_type:'gasto',
    }).select().single();
    if(error)throw error;
    mov=data;
    // 3) Enlazar el movimiento con el préstamo
    const {error:e2}=await sb.from('fin_prestamos').update({mov_id:String(mov.id)}).eq('id',fila.id);
    if(e2)throw e2;
  }catch(e){
    registrarErrorDiagnostico('fin_prestamos (desembolso)',e);
    // Todo o nada: se deshace lo que alcanzó a guardarse
    try{ if(mov)await sb.from('fin_movimientos').delete().eq('id',mov.id); }catch(_){}
    try{ await sb.from('fin_prestamos').delete().eq('id',fila.id); }catch(_){}
    toastError(`No se guardó el préstamo: ${motivoFallo(e)}. Tus saldos no cambiaron.`);
    return;
  }
  _cerrarModalPrestamo('prestar-modal'); // solo cuando ya quedó guardado: si falla, lo escrito sigue ahí
  accounts[acc]=saldoTrasPrestar(acc,monto);
  entries.unshift({id:mov.id,date:fecha,name:`Préstamo a ${persona}`,amount:monto,cat:CAT_PRESTAMO,acc,txType:'gasto'});
  prestamos.unshift({id:fila.id,persona,moneda:meta.currency,monto,fecha,nota:nota||'',movId:String(mov.id),abonos:[],saldado:false,plan});
  renderPrestamos(); // primero la lista: que aparezca aunque otra parte del render falle
  try{ fillAccountInputs(); populateMonthSelector(); render(); }catch(e){ registrarErrorDiagnostico('render tras prestar',e); }
  avisarGuardado(`✓ Prestaste ${_fmtMonto(monto,meta.currency)} a ${persona}`);
  await saveAccountsData();
  if(!modoDemo)await recargarPrestamos();
}

// ─── Cobrar ─────────────────────────────────────────────────────────────────

function abrirCobrarPrestamo(id){
  const p=prestamos.find(x=>_mismoId(x.id,id));
  if(!p)return;
  _prestamoCobrarId=p.id; _aplicadoManual=false;
  _cerrarModalPrestamo('prestamo-detalle-modal');
  const sel=document.getElementById('cobrar-cuenta');
  // Por defecto, una cuenta en la moneda del préstamo (casi siempre de la que salió)
  const origen=_movDelPrestamo(p.movId);
  // Si salió de una tarjeta, el cobro llega a tu cuenta de siempre
  _opcionesCuentaPrestamo(sel,origen&&!_esTarjeta(origen.acc)?origen.acc:cuentaPrincipal());
  document.getElementById('cobrar-titulo').textContent=`Cobrar a ${p.persona}`;
  document.getElementById('cobrar-pendiente').textContent=`Te debe ${_fmtMonto(saldoPrestamo(p),p.moneda)}`;
  document.getElementById('cobrar-recibido').value='';
  document.getElementById('cobrar-aplicado').value='';
  document.getElementById('cobrar-saldar').checked=false;
  document.getElementById('cobrar-fecha').value=todayStr();
  _recibidoManual=false;
  onCobrarCuentaChange();
  document.getElementById('cobrar-modal').style.display='flex';
  document.getElementById('cobrar-recibido').focus();
}

function onCobrarCuentaChange(){
  const p=prestamos.find(x=>_mismoId(x.id,_prestamoCobrarId));
  if(!p)return;
  const meta=ACCOUNTS_META[document.getElementById('cobrar-cuenta').value];
  const rec=document.getElementById('cobrar-recibido'), apl=document.getElementById('cobrar-aplicado');
  rec.dataset.currency=meta.currency; apl.dataset.currency=p.moneda;
  rec.placeholder=meta.currency==='USD'?'Monto que recibes (USD)':'Monto que recibes (pesos)';
  const c=proximaCuota(p);
  if(c&&!_recibidoManual){
    // La cuota que toca, en la moneda de la cuenta elegida
    const mismo=meta.currency===p.moneda;
    const v=mismo?c.falta:aplicadoSugerido({recibido:c.falta,monedaPrestamo:meta.currency,monedaDestino:p.moneda,trm:accounts.trm});
    rec.value=v?_textoMonto(v,meta.currency):'';
    actualizarCobrarAplicado();
    if(!mismo&&v&&!_aplicadoManual)apl.value=_textoMonto(c.falta,p.moneda);
    return;
  }
  formatearInputMonto(rec);
  actualizarCobrarAplicado();
}

/** El número como se escribe en los campos de monto. */
function _textoMonto(v,moneda){
  return moneda==='USD'?v.toLocaleString('en-US',{maximumFractionDigits:2}):Math.round(v).toLocaleString('es-CO');
}

function actualizarCobrarAplicado(desdeUsuario){
  const p=prestamos.find(x=>_mismoId(x.id,_prestamoCobrarId));
  if(!p)return;
  const meta=ACCOUNTS_META[document.getElementById('cobrar-cuenta').value];
  const mismaMoneda=meta.currency===p.moneda;
  document.getElementById('cobrar-aplicado-fila').style.display=mismaMoneda?'none':'block';
  document.getElementById('cobrar-aplicado-label').textContent=`Descuenta de la deuda (${p.moneda==='USD'?'dólares':'pesos'})`;
  const apl=document.getElementById('cobrar-aplicado');
  if(desdeUsuario){ _aplicadoManual=true; formatearInputMonto(apl); }
  const recibido=parseMontoFormateado(document.getElementById('cobrar-recibido').value)||0;
  if(!mismaMoneda&&!_aplicadoManual){
    const sug=aplicadoSugerido({recibido,monedaPrestamo:p.moneda,monedaDestino:meta.currency,trm:accounts.trm});
    apl.value=sug?(p.moneda==='USD'?sug.toLocaleString('en-US',{maximumFractionDigits:2}):Math.round(sug).toLocaleString('es-CO')):'';
  }
  const hint=document.getElementById('cobrar-hint');
  hint.textContent=mismaMoneda?'':`Con la TRM de referencia ($${Number(accounts.trm).toLocaleString('es-CO')}). Si cobraste a otra tasa, cambia el monto que descuenta.`;
  const aplicado=mismaMoneda?recibido:parseMontoFormateado(apl.value)||0;
  const nota=document.getElementById('cobrar-cuota-nota');
  nota.textContent=notaDeCuota(p,aplicado);
  nota.style.display=nota.textContent?'block':'none';
}

/** Qué pasa con las cuotas si te pagan `aplicado`: lo que toca, lo que queda o lo que se adelanta. */
function notaDeCuota(p,aplicado){
  const c=proximaCuota(p);
  if(!c)return'';
  const toca=`Cuota ${c.num} de ${c.de}: ${_fmtMonto(c.falta,p.moneda)}.`;
  const dif=_redondeo2(aplicado-c.falta), min=p.moneda==='USD'?0.01:1;
  if(!(aplicado>0))return`${toca} Escribe lo que te pagaron, aunque sea otro monto.`;
  if(aplicado>saldoPrestamo(p)+(p.moneda==='USD'?0.01:1))return`${toca} Eso es más de lo que te deben (${_fmtMonto(saldoPrestamo(p),p.moneda)}).`;
  if(dif<=-min)return`${toca} Quedan ${_fmtMonto(-dif,p.moneda)} de esta cuota.`;
  if(dif>=min)return c.num===c.de?toca:`${toca} La cubre y adelanta ${_fmtMonto(dif,p.moneda)} a las siguientes.`;
  return`${toca} La cubre completa.`;
}

async function confirmarCobrar(){
  const p=prestamos.find(x=>_mismoId(x.id,_prestamoCobrarId));
  if(!p)return;
  const acc=document.getElementById('cobrar-cuenta').value;
  const meta=ACCOUNTS_META[acc];
  const recInp=document.getElementById('cobrar-recibido');
  const recibido=redondear3(parseMontoFormateado(recInp.value));
  const saldar=document.getElementById('cobrar-saldar').checked;
  const fecha=document.getElementById('cobrar-fecha').value||todayStr();
  if(isNaN(recibido)||recibido<=0){ toastError('⚠ Escribe cuánto recibiste'); marcarInvalido(recInp); return; }
  const mismaMoneda=meta.currency===p.moneda;
  let aplicado=mismaMoneda?recibido:redondear3(parseMontoFormateado(document.getElementById('cobrar-aplicado').value));
  if(isNaN(aplicado)||aplicado<=0){ toastError('⚠ Indica cuánto de la deuda cancela este pago'); marcarInvalido(document.getElementById('cobrar-aplicado')); return; }
  const pendiente=saldoPrestamo(p);
  if(aplicado>pendiente+(p.moneda==='USD'?0.01:1)){
    toastError(`⚠ Eso es más de lo que te deben (${_fmtMonto(pendiente,p.moneda)}). Ajusta el monto que descuenta.`);
    marcarInvalido(document.getElementById(mismaMoneda?'cobrar-recibido':'cobrar-aplicado')); return;
  }
  const nombre=`Cobro de ${p.persona}`;
  let mov;
  try{
    const {data,error}=await sb.from('fin_movimientos').insert({
      user_id:currentUserId,fecha,nombre,monto:recibido,categoria:CAT_PRESTAMO,
      account_id:accountIdBySlug[acc],tx_type:'ingreso',
    }).select().single();
    if(error)throw error;
    mov=data;
    const abonos=[...(p.abonos||[]),{mov_id:String(mov.id),acc,recibido,aplicado,fecha}];
    const {error:e2}=await sb.from('fin_prestamos').update({abonos,saldado:saldar||p.saldado}).eq('id',p.id);
    if(e2)throw e2;
    p.abonos=abonos; p.saldado=saldar||p.saldado;
  }catch(e){
    registrarErrorDiagnostico('fin_prestamos (cobrar)',e);
    try{ if(mov)await sb.from('fin_movimientos').delete().eq('id',mov.id); }catch(_){}
    toastError(`No se guardó el cobro: ${motivoFallo(e)}. Tus saldos no cambiaron.`);
    return;
  }
  _cerrarModalPrestamo('cobrar-modal');
  accounts[acc]=redondear3(accounts[acc]+recibido);
  entries.unshift({id:mov.id,date:fecha,name:nombre,amount:recibido,cat:CAT_PRESTAMO,acc,txType:'ingreso'});
  fillAccountInputs(); populateMonthSelector(); render();
  avisarGuardado(prestamoSaldado(p)?`✓ ${p.persona} te pagó todo`:`✓ Cobraste ${_fmtMonto(recibido,meta.currency)} · te quedan debiendo ${_fmtMonto(saldoPrestamo(p),p.moneda)}`);
  await saveAccountsData();
}

// ─── Detalle, deshacer cobros, eliminar ─────────────────────────────────────

function abrirDetallePrestamo(id){
  const p=prestamos.find(x=>_mismoId(x.id,id));
  if(!p)return;
  _prestamoDetalleId=p.id;
  const hecho=prestamoSaldado(p);
  const fmtF=f=>fmtDate(f);
  const abonos=(p.abonos||[]).map((a,i)=>{
    const mC=ACCOUNTS_META[a.acc]?ACCOUNTS_META[a.acc].currency:p.moneda;
    const extra=mC!==p.moneda?` · cancela ${_fmtMonto(a.aplicado,p.moneda)}`:'';
    return `<div class="prest-evento"><span class="prest-ev-fecha">${fmtF(a.fecha)}</span><span class="prest-ev-txt">Cobro · ${_fmtMonto(a.recibido,mC)}${extra}</span><button type="button" class="prest-ev-x" aria-label="Deshacer este cobro" onclick="deshacerCobro('${p.id}',${i})">✕</button></div>`;
  }).join('');
  document.getElementById('prestamo-detalle-cuerpo').innerHTML=`
    <div class="prest-det-titulo"><strong>${esc(p.persona)}</strong><span>${hecho?'Saldado':'Te debe '+_fmtMonto(saldoPrestamo(p),p.moneda)}</span></div>
    ${p.nota?`<div class="prest-det-nota">${esc(p.nota)}</div>`:''}
    <div class="prest-evento"><span class="prest-ev-fecha">${fmtF(p.fecha)}</span><span class="prest-ev-txt">Prestaste ${_fmtMonto(p.monto,p.moneda)}${(_movDelPrestamo(p.movId)&&ACCOUNTS_META[_movDelPrestamo(p.movId).acc])?' · desde '+esc(ACCOUNTS_META[_movDelPrestamo(p.movId).acc].label):''}</span></div>
    ${abonos}
    ${!hecho&&p.plan?'<div class="prest-label" style="margin-top:12px">Cuotas</div>'+cuotasDePrestamo(p).map(c=>`<div class="prest-evento${c.pagada?' cuota-pagada':''}"><span class="prest-ev-fecha">${_fechaCuotaTxt(c.fecha)}</span><span class="prest-ev-txt">${c.num} de ${c.de} · ${_fmtMonto(c.valor,p.moneda)}</span><span class="${!c.pagada&&c.fecha<todayStr()?'atrasada':''}">${c.pagada?'✓ Pagada':c.falta<c.valor?'Faltan '+_fmtMonto(c.falta,p.moneda):c.fecha<todayStr()?'Atrasada':''}</span></div>`).join(''):''}`;
  document.getElementById('prestamo-detalle-acciones').innerHTML=
    (hecho?(p.saldado&&saldoPrestamo(p)>=(p.moneda==='USD'?0.01:1)?`<button class="btn-add is-ghost" style="margin:0 0 8px" onclick="reabrirPrestamo('${p.id}')">Reabrir (aún te deben)</button>`:'')
          :`<button class="btn-add" style="margin:0 0 8px" onclick="abrirCobrarPrestamo('${p.id}')">Registrar cobro</button><button class="btn-add is-ghost" style="margin:0 0 8px" onclick="abrirPlanCuotas('${p.id}')">${p.plan?'Cambiar cuotas':'Poner a cuotas'}</button>${p.plan?`<button class="btn-add is-ghost" style="margin:0 0 8px" onclick="quitarPlan('${p.id}')">Quitar cuotas</button>`:''}<button class="btn-add is-ghost" style="margin:0 0 8px" onclick="darPorSaldado('${p.id}')">Dar por saldado</button>`)+
    `<button class="btn-add is-ghost" style="margin:0 0 8px;color:var(--danger)" onclick="eliminarPrestamo('${p.id}')">Eliminar préstamo</button>`+
    `<button class="btn-add is-ghost" style="margin:0" onclick="_cerrarModalPrestamo('prestamo-detalle-modal')">Cerrar</button>`;
  document.getElementById('prestamo-detalle-modal').style.display='flex';
}

async function _guardarEstadoPrestamo(p,cambios){
  const {error}=await sb.from('fin_prestamos').update(cambios).eq('id',p.id);
  if(error)throw error;
}

async function darPorSaldado(id){
  const p=prestamos.find(x=>_mismoId(x.id,id));
  if(!p)return;
  const resto=saldoPrestamo(p);
  const ok=await customConfirm(resto>0?`¿Dar por saldado el préstamo de ${p.persona}? Quedan ${_fmtMonto(resto,p.moneda)} sin cobrar, que dejarás de contar como por cobrar.`:`¿Dar por saldado el préstamo de ${p.persona}?`,{textoSi:'Sí, saldado'});
  if(!ok)return;
  try{ await _guardarEstadoPrestamo(p,{saldado:true}); p.saldado=true; }
  catch(e){ registrarErrorDiagnostico('fin_prestamos (saldar)',e); toastError('No se guardó el cambio. Inténtalo otra vez.'); return; }
  _cerrarModalPrestamo('prestamo-detalle-modal'); renderPrestamos(); updateNetWorth();
}
async function reabrirPrestamo(id){
  const p=prestamos.find(x=>_mismoId(x.id,id));
  if(!p)return;
  try{ await _guardarEstadoPrestamo(p,{saldado:false}); p.saldado=false; }
  catch(e){ registrarErrorDiagnostico('fin_prestamos (reabrir)',e); toastError('No se guardó el cambio. Inténtalo otra vez.'); return; }
  _cerrarModalPrestamo('prestamo-detalle-modal'); renderPrestamos(); updateNetWorth();
}

/** Quita un movimiento ligado al préstamo (en la nube y en pantalla) y devuelve el saldo a como estaba. */
async function _quitarMovimientoPrestamo(movId){
  const e=_movDelPrestamo(movId);
  if(!e)return;
  _revertirSaldoDeEntry(e);
  entries=entries.filter(x=>x!==e);
  try{ const {error}=await sb.from('fin_movimientos').delete().eq('id',e.id); if(error)throw error; }
  catch(err){ registrarErrorDiagnostico('fin_movimientos (quitar préstamo)',err); }
}

async function deshacerCobro(id,idx){
  const p=prestamos.find(x=>_mismoId(x.id,id));
  const a=p&&(p.abonos||[])[idx];
  if(!a)return;
  const mC=ACCOUNTS_META[a.acc]?ACCOUNTS_META[a.acc].currency:p.moneda;
  if(cuentaArchivada(a.acc)){ await avisarCuentaArchivada(); return; }
  const ok=await customConfirm(`¿Deshacer el cobro de ${_fmtMonto(a.recibido,mC)} del ${fmtDate(a.fecha)}?\n\nSe devuelve ese dinero fuera de ${ACCOUNTS_META[a.acc]?ACCOUNTS_META[a.acc].label:'la cuenta'} y vuelve a quedar por cobrar.`,{textoSi:'Sí, deshacer'});
  if(!ok)return;
  const abonos=p.abonos.filter((_,i)=>i!==idx);
  try{ await _guardarEstadoPrestamo(p,{abonos,saldado:false}); }
  catch(e){ registrarErrorDiagnostico('fin_prestamos (deshacer cobro)',e); toastError('No se pudo deshacer. No cambió nada.'); return; }
  p.abonos=abonos; p.saldado=false;
  await _quitarMovimientoPrestamo(a.mov_id);
  fillAccountInputs(); render();
  _cerrarModalPrestamo('prestamo-detalle-modal');
  await saveAccountsData();
}

async function eliminarPrestamo(id){
  const p=prestamos.find(x=>_mismoId(x.id,id));
  if(!p)return;
  const movs=[p.movId,...(p.abonos||[]).map(a=>a.mov_id)];
  if((p.abonos||[]).some(a=>cuentaArchivada(a.acc))||entries.some(e=>movs.includes(e.id)&&cuentaArchivada(e.acc))){ await avisarCuentaArchivada(); return; }
  const ok=await customConfirm(`¿Eliminar el préstamo de ${p.persona}?\n\nSe borran el préstamo y sus ${(p.abonos||[]).length} cobro(s), y los saldos de tus cuentas y tarjetas vuelven a como estaban antes de prestar.`);
  if(!ok)return;
  try{ const {error}=await sb.from('fin_prestamos').delete().eq('id',p.id); if(error)throw error; }
  catch(e){ registrarErrorDiagnostico('fin_prestamos (eliminar)',e); toastError('No se pudo eliminar. No cambió nada.'); return; }
  for(const a of (p.abonos||[]))await _quitarMovimientoPrestamo(a.mov_id);
  await _quitarMovimientoPrestamo(p.movId);
  prestamos=prestamos.filter(x=>x!==p);
  fillAccountInputs(); render();
  _cerrarModalPrestamo('prestamo-detalle-modal');
  await saveAccountsData();
}

/** Los movimientos de un préstamo se manejan desde «Por cobrar», no desde la lista de movimientos. */
function avisarMovimientoDePrestamo(){
  return customConfirm('Este movimiento pertenece a un préstamo. Para cambiarlo o deshacerlo, ábrelo en «Por cobrar» (tarjeta en la pestaña Cuentas).',{soloOk:true});
}

/** Convierte una fila de fin_prestamos al formato interno. */
function prestamoDesdeFila(r){
  return {id:r.id,persona:r.persona,moneda:r.moneda,monto:Number(r.monto),fecha:r.fecha,nota:r.nota||'',movId:r.mov_id,abonos:Array.isArray(r.abonos)?r.abonos.map(a=>({...a,recibido:Number(a.recibido),aplicado:Number(a.aplicado)})):[],saldado:!!r.saldado,plan:r.plan||null};
}

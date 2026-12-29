let accounts={};
let accountIdBySlug={}; // slug de la cuenta -> UUID real de fin_accounts, necesario para referenciar cuentas desde metas/pendientes/movimientos

let cargaConFallos=false; // true si alguna lectura falló durante loadData — bloquea cualquier siembra automática para no arriesgarse a sobrescribir datos reales con listas "vacías" por error

/** Rechaza si la promesa tarda más de ms: con mala señal, una petición puede quedarse colgada un minuto. */
function conLimite(promesa,ms){
  return Promise.race([promesa,new Promise((_,no)=>setTimeout(()=>no(new Error('timeout: la base no respondió')),ms))]);
}

/** Deja en memoria las cuentas que devolvió la base; la TRM vigente se conserva. */
function cargarCuentasDesdeFilas(filas){
  const trm=accounts.trm;
  accounts={}; accountIdBySlug={};
  registrarCuentas(filas);
  Object.keys(dynamicAccounts).forEach(k=>delete dynamicAccounts[k]);
  filas.forEach(r=>{
    accounts[r.slug]=Number(r.balance);
    accountIdBySlug[r.slug]=r.id;
    if(!r.archived)dynamicAccounts[r.slug]={label:r.label,currency:r.currency};
  });
  accounts.trm=trm&&!isNaN(trm)?trm:4000;
}

/** Lee la configuración del usuario. Lanza si falla: con un día de corte equivocado los meses saldrían mal. */
async function cargarConfiguracion(){
  const {data,error}=await conLimite(sb.from('fin_configuracion').select('*').maybeSingle(),12000);
  if(error)throw error;
  aplicarConfiguracion(data);
  if(data&&Number(data.trm))accounts.trm=Number(data.trm);
  vehiculos=(data&&data.vehiculos)||[];
}

/** Pagos fijos del usuario. Si la lectura falla quedan vacíos y no se siembra nada. */
async function cargarRecurrentes(){
  try{
    const {data,error}=await sb.from('fin_recurrentes').select('*').eq('activo',true);
    if(error)throw error;
    const slugDe=id=>Object.keys(accountIdBySlug).find(s=>accountIdBySlug[s]===id);
    RECURRENTES=(data||[]).map(r=>({id:r.id,name:r.nombre,amount:Number(r.monto),acc:slugDe(r.account_id),
      cat:categoriaVigente(r.categoria),day:r.dia_del_mes,isIncome:!!r.is_income}));
  }catch(e){ RECURRENTES=[]; registrarErrorDiagnostico('fin_recurrentes (lectura)',e); }
}

/** Sin base a mano: la copia de este dispositivo o, si no hay, una pantalla que lo dice claro (nunca datos de ejemplo). */
async function cargarSinBase(error){
  redComprobada=false;
  cargaRechazada=!!error&&!esErrorDeRed(error);
  cargaConFallos=true; // mientras tanto no se escribe en la nube; lo nuevo va a la cola
  document.getElementById('sync-status').style.display='none';
  if(await usarCopia()){ await terminarCarga(); comprobarRed(); return; } // sin esperarla: la copia ya se ve
  mostrarCargaFallida();
}

/** sinRed: ya sabemos que la base no responde; se va directo a la copia. */
async function loadData(sinRed){
  const statusEl=document.getElementById('sync-status');
  await colaLista;
  // El navegador a veces dice «sin conexión» teniendo internet: si no hay copia que mostrar, se intenta igual
  if((sinRed===true||!hayInternet())&&await tieneCopia())return cargarSinBase();
  cargaConFallos=false;
  statusEl.style.display='';
  try{
    let resA=null,resAFallo=null;
    try{
      const {data,error}=await conLimite(sb.from('fin_accounts').select('*'),12000);
      if(error)throw error;
      resA=data;
      redComprobada=true;
    }catch(e){ resAFallo=e; cargaConFallos=true; registrarErrorDiagnostico('fin_accounts (Supabase)',e); }
    if(resAFallo)return cargarSinBase(resAFallo);
    if(resA){
      cargarCuentasDesdeFilas(resA);
      try{ await cargarConfiguracion(); }
      catch(e){ cargaConFallos=true; registrarErrorDiagnostico('fin_configuracion (lectura)',e); return cargarSinBase(e); }
      await cargarRecurrentes();
    }

    let resFallo=null;
    try{
      const {data:movs,error:errMovs}=await leerTodosLosMovimientos();
      if(errMovs)throw errMovs;
      entries=(movs||[]).map(m=>({
        id:m.id,
        date:m.fecha,
        name:m.nombre,
        amount:Number(m.monto),
        cat:categoriaVigente(m.categoria),
        acc:Object.keys(accountIdBySlug).find(slug=>accountIdBySlug[slug]===m.account_id),
        txType:m.tx_type,
        ...(m.moneda_override?{currency:m.moneda_override}:{}),
        ...(m.vehiculo?{vehiculo:m.vehiculo}:{}),
      }));
    }catch(e){ resFallo=e; registrarErrorDiagnostico('fin_movimientos (lectura)',e); }
    if(resFallo)return cargarSinBase(resFallo);

    try{
      const {data:topes,error:errTopes}=await sb.from('fin_presupuesto_topes').select('*');
      if(errTopes)throw errTopes;
      reiniciarTopes();
      (topes||[]).forEach(t=>{ CAPS[t.categoria]=Number(t.tope); });
    }catch(e){ registrarErrorDiagnostico('fin_presupuesto_topes (lectura)',e); }

    try{
      const {data:pends,error:errPends}=await sb.from('fin_pendientes').select('*');
      if(errPends)throw errPends;
      pendientes=(pends||[]).map(p=>({
        id:p.id,
        name:p.nombre,
        amount:Number(p.monto),
        date:p.fecha,
        acc:Object.keys(accountIdBySlug).find(slug=>accountIdBySlug[slug]===p.account_id),
        cat:categoriaVigente(p.categoria),
        isIncome:p.is_income,
      }));
    }catch(e){ cargaConFallos=true; registrarErrorDiagnostico('fin_pendientes (lectura)',e); }

    try{
      const {data:metas,error:errMetas}=await sb.from('fin_metas').select('*');
      if(errMetas)throw errMetas;
      goals=(metas||[]).map(m=>({
        id:m.id,
        name:m.nombre,
        type:m.tipo,
        acc:m.tipo==='cuenta'?Object.keys(accountIdBySlug).find(slug=>accountIdBySlug[slug]===m.account_id):undefined,
        cat:m.tipo==='categoria'?m.categoria:undefined,
        target:Number(m.monto_objetivo),
        accumulated:m.tipo==='categoria'?Number(m.acumulado):undefined,
        color:m.color||undefined,
        // Si la columna fecha_objetivo todavía no existe en Supabase (sql/meta-fecha-limite.sql), se usa la copia de este dispositivo
        deadline:m.fecha_objetivo||fechasMetaLocales()[m.id]||null,
      }));
      goals.filter(g=>g.type==='categoria').forEach(g=>{ if(g.color)COLORS[g.cat]=g.color; });
    }catch(e){ registrarErrorDiagnostico('fin_metas (lectura)',e); }

    // Préstamos: si la tabla aún no existe (sql/prestamos.sql) la app sigue funcionando sin esta sección
    try{
      const {data:prs,error:errPr}=await sb.from('fin_prestamos').select('*').order('fecha',{ascending:false});
      if(errPr)throw errPr;
      prestamos=(prs||[]).map(prestamoDesdeFila);
    }catch(e){ prestamos=[]; registrarErrorDiagnostico('fin_prestamos (lectura)',e); }

    datosDeCopia=false;
    ['cuentas','movimientos','metas'].forEach(aplicarCola); // lo que registraste sin internet y aún no sube
    if(cargaConFallos){
      statusEl.innerHTML='No se cargaron tus pendientes. <a href="#" onclick="event.preventDefault();reintentarCarga()" style="color:inherit;text-decoration:underline">Reintentar</a>';
      statusEl.className='sync-status error';
    }else{
      statusEl.textContent='✓ Al día';
      statusEl.className='sync-status ok';
      setTimeout(()=>{statusEl.style.opacity='0.35'},1200);
    }
  }catch(err){
    registrarErrorDiagnostico('carga de datos',err);
    return cargarSinBase(err);
  }
  await terminarCarga();
  subirCola();
}

/** Pinta la app con lo que haya quedado en memoria (de la nube o de la copia). */
async function terminarCarga(){
  pintarCuentas();
  refreshAllAccountSelectors();
  fillAccountInputs();
  populateMonthSelector();
  await autoSeedRecurrentes();
  refreshGoalCategoryOptions();
  populateVehiculoSelect();
  render();
  renderPendientes();
  if(typeof actualizarBadgePendientes==='function') actualizarBadgePendientes();
  if(typeof mostrarNotificacionPendientes==='function') mostrarNotificacionPendientes();
  if(typeof actualizarBtnNotif==='function') actualizarBtnNotif();
  ocultarCarga();
  pintarRed();
  if(typeof cargarInversiones==='function')cargarInversiones(); // sin esperarla: nada depende de ella
  if(typeof cargarBandeja==='function')cargarBandeja(); // igual: solo pinta su tarjeta
  revisarMetasCumplidas(true);
  revisarUmbrales(true); // deja registrado el estado de hoy sin avisar de lo que ya estaba
  if(esquemaPendiente){
    const s=document.getElementById('sync-status');
    s.style.display='block'; s.style.opacity='1'; s.className='sync-status error';
    s.textContent='Falta actualizar la base de datos para esta versión (SQL de configuración).';
  }
}

/** Pagos fijos del ciclo que todavía no están ni en Pendientes ni en los movimientos. */
function pendientesFijosQueFaltan(ciclo){
  const yaExisten=new Set(pendientes.filter(p=>p.date&&cicloDe(p.date)===ciclo).map(p=>p.name));
  const yaGastados=new Set(entries.filter(e=>cicloDe(e.date)===ciclo).map(e=>e.name));
  // fechaEnCiclo, no `${ciclo}-${dd}`: un recurrente del día 26 puede pertenecer al mes
  // ANTERIOR al que da nombre al ciclo.
  return RECURRENTES.filter(r=>r.acc&&!cuentaArchivada(r.acc)&&!yaExisten.has(r.name)&&!yaGastados.has(r.name))
    .map(r=>({name:r.name,amount:r.amount,date:fechaEnCiclo(ciclo,r.day),acc:r.acc,cat:r.cat,isIncome:r.isIncome}));
}

/** Guarda estos pendientes y los deja en memoria. Devuelve cuántos quedaron. */
async function crearPendientesFijos(nuevos){
  if(!nuevos.length)return 0;
  try{
    const {data:filas,error}=await sb.from('fin_pendientes').insert(nuevos.map(n=>({
      user_id:currentUserId,
      nombre:n.name,
      monto:n.amount,
      fecha:n.date,
      account_id:accountIdBySlug[n.acc],
      categoria:n.cat,
      is_income:n.isIncome,
    }))).select();
    if(error)throw error;
    filas.forEach((fila,i)=>{ pendientes.push(Object.assign({},nuevos[i],{id:fila.id})); });
    return filas.length;
  }catch(e){ registrarErrorDiagnostico('fin_pendientes (siembra automática)',e); return 0; }
}

async function autoSeedRecurrentes(){
  if(esquemaPendiente||!RECURRENTES.length)return; // sin pagos fijos no se marca el mes como sembrado
  if(cargaConFallos)return; // sin la base completa no se sabe qué pendientes ya existen: sembrar podría duplicarlos
  const mesActual=cicloActual();
  let seeded=[];
  try{
    const {data,error}=await sb.from('fin_configuracion').select('seeded_months').maybeSingle();
    if(error)throw error;
    if(data&&data.seeded_months)seeded=data.seeded_months;
  }catch(e){ registrarErrorDiagnostico('fin_configuracion (lectura seeded_months)',e); }
  if(seeded.includes(mesActual))return;

  const nuevos=pendientesFijosQueFaltan(mesActual);
  seeded.push(mesActual);
  const agregados=await crearPendientesFijos(nuevos);
  try{
    const {error}=await sb.from('fin_configuracion').upsert(
      {user_id:currentUserId,trm:accounts.trm,vehiculos,seeded_months:seeded},
      {onConflict:'user_id'}
    );
    if(error)throw error;
  }catch(e){ registrarErrorDiagnostico('fin_configuracion (guardar seeded_months)',e); }
  if(agregados>0){
    const statusEl=document.getElementById('sync-status');
    statusEl.textContent=`✓ ${agregados} pendientes de cada mes agregados`;
    statusEl.style.opacity='1';
  }
}

function populateMonthSelector(){
  const months=new Set(entries.map(e=>cicloDe(e.date)));
  months.add(cicloActual());
  const sortedMonths=[...months].sort().reverse();
  const sel=document.getElementById('month-select');
  // Se etiqueta con el rango real del ciclo para que no se confunda con el mes de calendario:
  // "Sep 2026 · 26 ago – 25 sep" deja claro de dónde a dónde va la plata de ese período.
  sel.innerHTML=sortedMonths.map(m=>`<option value="${m}">${etiquetaCiclo(m)}</option>`).join('');
  if(!currentMonth||!sortedMonths.includes(currentMonth)){
    currentMonth=cicloActual();
  }
  sel.value=currentMonth;
}
function onMonthChange(){
  currentMonth=document.getElementById('month-select').value;
  render();
}

function fillAccountInputs(){
  Object.keys(ACCOUNTS_META).forEach(key=>{
    if(accounts[key]===undefined)accounts[key]=0;
    const inp=document.getElementById('acc-'+key);
    if(inp)inp.value=ACCOUNTS_META[key].currency==='USD'?fmtUSD(accounts[key]):fmtCOP(accounts[key]);
  });
  const trm=document.getElementById('acc-trm');
  if(trm)trm.value=textoTRM(accounts.trm);
  const trInp=document.getElementById('tr-trm');
  if(trInp)trInp.value=textoCampoTransferencia(accounts.trm,true);
  updateNetWorth();
  checkLowBalances();
  updateDueDates();
  updateDeudaTotalTarjetas();
  if(typeof actualizarProgresoCuentas==='function')actualizarProgresoCuentas();
}

function updateDeudaTotalTarjetas(){
  const el=document.getElementById('deuda-total-tarjetas');
  if(!el)return;
  const totalCOP=Object.keys(ACCOUNTS_META).filter(k=>ACCOUNTS_META[k].type==='credito').reduce((sum,k)=>{
    const meta=ACCOUNTS_META[k];
    const saldo=accounts[k]||0;
    return sum+(meta.currency==='USD'?saldo*accounts.trm:saldo);
  },0);
  el.textContent=fmtCOP(totalCOP);
}

/** Días que faltan para pagar una tarjeta; Infinity si no tiene día o ya se pagó. */
function venceEnDias(acc){
  const dia=ACCOUNTS_META[acc].diaPago;
  if(!dia||!(accounts[acc]>0)||estadoPagoMinimo(acc).hecho)return Infinity;
  const hoy=new Date(), d=hoy.getDate();
  return dia>=d?dia-d:new Date(hoy.getFullYear(),hoy.getMonth()+1,0).getDate()-d+dia;
}

function updateDueDates(){
  const hoy=new Date();
  const diaHoy=hoy.getDate();
  cuentasDeCredito().forEach(acc=>{
    const el=document.getElementById('due-'+acc);
    if(!el)return;
    const dia=ACCOUNTS_META[acc].diaPago;
    if(!dia){ el.textContent=''; return; }
    if(estadoPagoMinimo(acc).hecho){
      // Ya se pagó este mes, esperar al siguiente
      el.textContent='✓ Pago mínimo registrado';
      el.style.color='var(--accent)';
      return;
    }
    const faltan=dia>=diaHoy?dia-diaHoy:new Date(hoy.getFullYear(),hoy.getMonth()+1,0).getDate()-diaHoy+dia;
    el.textContent=faltan===0?`⚠ Vence HOY (día ${dia})`:faltan<=3?`⚠ Vence en ${faltan} día(s) — día ${dia}`:`Vence día ${dia} · faltan ${faltan} días`;
    el.style.color=faltan<=3?'var(--danger)':'var(--text3)';
  });
}

function checkLowBalances(){
  Object.keys(ACCOUNTS_META).forEach(key=>{
    const card=document.getElementById('card-'+key);
    if(!card)return;
    const umbral=ACCOUNTS_META[key].saldoMinimo||0;
    const bajo=umbral>0&&accounts[key]<umbral&&accounts[key]>=0;
    const negativo=ACCOUNTS_META[key].type!=='credito'&&accounts[key]<0;
    const texto=negativo?'En negativo':bajo?'Saldo bajo':'';
    let badge=card.querySelector('.low-balance-badge');
    card.classList.toggle('low-balance',bajo);
    card.classList.toggle('negativo',negativo);
    if(texto){
      if(!badge){ badge=document.createElement('span'); card.appendChild(badge); }
      badge.className=negativo?'low-balance-badge es-negativo':'low-balance-badge';
      badge.textContent=texto;
    }else if(badge){
      badge.remove();
    }
  });
}

// Lee un monto escrito o formateado por la app ("$3.039.260", "$231.28 USD", "800.000").
// Antes hacía parseFloat() directo sobre el texto con los puntos de miles todavía puestos,
// así que "$3.039.260" se leía como 3.039: bastaba con entrar y salir de un campo de saldo
// para que la app creyera que la cuenta había bajado a $3. Ahora limpia el símbolo de moneda
// y delega en parseMontoFormateado(), que ya distingue separador de miles de decimal.
/** TRM para el campo editable. Con decimales va sin separador de miles: así parseNum la lee igual que se escribió. */
function textoTRM(trm){ return Number.isInteger(Number(trm))?fmtCOP(Number(trm)):'$'+trm; }

function parseNum(str){
  const limpio=String(str).replace(/−/g,'-').replace(/[^\d.,-]/g,'').replace(/,/g,'');
  return parseMontoFormateado(limpio);
}

const FIELD_TO_ID={trm:'acc-trm'}; // las cuentas usan «acc-<slug>»

// ─── Pantalla según las cuentas del usuario ─────────────────────────────────

const SELECTORES_CUENTA={
  'inp-account':{credito:true,corto:true},'pend-account':{credito:true},
  'tr-origen':{},'tr-destino':{},
};
/** Las listas de cuentas salen de las cuentas del usuario; se conserva lo que estaba elegido. */
function pintarSelectores(){
  Object.entries(SELECTORES_CUENTA).forEach(([id,op])=>{
    const sel=document.getElementById(id);
    if(!sel)return;
    const elegida=sel.value;
    const todas=Object.keys(ACCOUNTS_META);
    const debito=todas.filter(k=>ACCOUNTS_META[k].type!=='credito');
    const grupos=[
      [op.corto?'Pesos (COP)':'Cuentas en pesos (COP)',debito.filter(k=>ACCOUNTS_META[k].currency!=='USD')],
      [op.corto?'Crédito':'Tarjetas de crédito',op.credito?todas.filter(k=>ACCOUNTS_META[k].type==='credito'):[]],
      [op.corto?'USD':'Dólares (USD)',debito.filter(k=>ACCOUNTS_META[k].currency==='USD')],
    ];
    sel.innerHTML=grupos.filter(([,l])=>l.length).map(([titulo,l])=>
      `<optgroup label="${titulo}">${l.map(k=>`<option value="${k}">${esc(ACCOUNTS_META[k].label)}</option>`).join('')}</optgroup>`).join('');
    sel.value=ACCOUNTS_META[elegida]&&!cuentaArchivada(elegida)?elegida:cuentaPrincipal();
  });
}

/** La categoría de reembolsos solo aparece para quien la usa, con el nombre que le puso. */
const _opcionReembolso={};
function pintarReembolsos(){
  ['inp-cat','pend-cat'].forEach(id=>{
    const sel=document.getElementById(id);
    if(!sel||!sel.querySelector)return;
    let op=sel.querySelector('option[value="TAM"]');
    if(op)_opcionReembolso[id]={op,grupo:op.parentElement};
    if(!CONFIG.usaReembolsos){ if(op)op.remove(); return; }
    if(!op&&_opcionReembolso[id]){ ({op}=_opcionReembolso[id]); _opcionReembolso[id].grupo.appendChild(op); }
    if(op)op.textContent=`${CONFIG.etiquetaReembolso} (te lo reembolsan)`;
  });
}

/** Tarjetas de cuenta y secciones visibles según lo que el usuario tiene. */
function pintarCuentas(){
  const cuerpo=document.body;
  if(cuerpo&&cuerpo.classList){
    const lista=Object.values(ACCOUNTS_META);
    cuerpo.classList.toggle('sin-cuentas',!lista.length);
    cuerpo.classList.toggle('con-tarjetas',lista.some(m=>m.type==='credito'));
    cuerpo.classList.toggle('con-emergencia',lista.some(m=>m.rol==='emergencia'));
    cuerpo.classList.toggle('con-dolares',lista.some(m=>m.currency==='USD'));
  }
  if(document.querySelectorAll)document.querySelectorAll('.acc-card[data-cuenta]').forEach(c=>{ if(!ACCOUNTS_META[c.dataset.cuenta]||cuentaArchivada(c.dataset.cuenta))c.remove(); });
  Object.keys(ACCOUNTS_META).forEach(renderDynamicAccountCard);
  pintarReembolsos();
}

let accounts={};
let accountIdBySlug={}; // slug ('nequi','davtc',...) -> UUID real de fin_accounts, necesario para referenciar cuentas desde metas/pendientes/movimientos

let cargaConFallos=false; // true si alguna lectura falló durante loadData — bloquea cualquier siembra automática para no arriesgarse a sobrescribir datos reales con listas "vacías" por error

/**
 * Lee los montos que ajustaste para los próximos meses. Va en su propia consulta: si la columna
 * `recurrentes` todavía no existe en Supabase (sql/recurrentes-montos.sql), esto falla solo y no
 * arrastra la lectura de TRM/vehículos. Mientras tanto se usa la copia de este dispositivo.
 */
let nombresRenombrados=[]; // slugs de cuentas de fábrica con nombre propio; se pintan al terminar de cargar

/** Rechaza si la promesa tarda más de ms: con mala señal, una petición puede quedarse colgada un minuto. */
function conLimite(promesa,ms){
  return Promise.race([promesa,new Promise((_,no)=>setTimeout(()=>no(new Error('timeout: la base no respondió')),ms))]);
}

async function cargarRecurrentesMontos(){
  let local={};
  try{ local=JSON.parse(localStorage.getItem(CLAVE_RECURRENTES_LOCAL)||'{}')||{}; }catch(e){}
  recurrentesMontos=local;
  try{
    const {data,error}=await sb.from('fin_configuracion').select('recurrentes').maybeSingle();
    if(error)throw error;
    if(data&&data.recurrentes&&typeof data.recurrentes==='object')recurrentesMontos=data.recurrentes;
  }catch(e){ /* sin columna todavía: se queda con la copia local */ }
}

/** Guarda los montos ajustados. Devuelve true si quedaron en Supabase, false si solo en este dispositivo. */
async function guardarRecurrentesMontos(){
  if(typeof modoDemo!=='undefined'&&modoDemo)return false;
  try{ localStorage.setItem(CLAVE_RECURRENTES_LOCAL,JSON.stringify(recurrentesMontos)); }catch(e){}
  if(!currentUserId)return false;
  try{
    const {error}=await sb.from('fin_configuracion').upsert(
      {user_id:currentUserId,trm:accounts.trm,vehiculos:vehiculos&&vehiculos.length?vehiculos:['Moto'],recurrentes:recurrentesMontos},
      {onConflict:'user_id'}
    );
    if(error)throw error;
    return true;
  }catch(e){
    registrarErrorDiagnostico('fin_configuracion (montos recurrentes)',e);
    return false;
  }
}

/** Sin base a mano: la copia de este dispositivo o, si no hay, una pantalla que lo dice claro (nunca datos de ejemplo). */
async function cargarSinBase(error){
  cargaRechazada=!!error&&!esErrorDeRed(error);
  cargaConFallos=true; // mientras tanto no se escribe en la nube; lo nuevo va a la cola
  document.getElementById('sync-status').style.display='none';
  if(await usarCopia()){ await terminarCarga(); return; }
  mostrarCargaFallida();
}

/** sinRed: ya sabemos que la base no responde; se va directo a la copia. */
async function loadData(sinRed){
  const statusEl=document.getElementById('sync-status');
  await colaLista;
  if(sinRed===true||!hayInternet())return cargarSinBase();
  cargaConFallos=false;
  nombresRenombrados=[];
  statusEl.style.display='';
  try{
    let resA=null,resAFallo=null;
    try{
      const {data,error}=await conLimite(sb.from('fin_accounts').select('*').eq('archived',false),12000);
      if(error)throw error;
      resA=data;
    }catch(e){ resAFallo=e; cargaConFallos=true; registrarErrorDiagnostico('fin_accounts (Supabase)',e); }
    if(resAFallo)return cargarSinBase(resAFallo);
    if(resA){
      accounts={};
      resA.forEach(row=>{
        accounts[row.slug]=Number(row.balance);
        accountIdBySlug[row.slug]=row.id;
        if(row.is_dynamic){
          ACCOUNTS_META[row.slug]={label:row.label,currency:row.currency,type:row.account_type};
          dynamicAccounts[row.slug]={label:row.label,currency:row.currency};
        }else if(ACCOUNTS_META[row.slug]&&row.label&&row.label!==ACCOUNTS_META[row.slug].label&&ACCOUNTS_META[row.slug].type!=='credito'){
          // Una cuenta de fábrica (Nu, Lulo…) que renombraste: el nombre guardado manda sobre el del código.
          ACCOUNTS_META[row.slug].label=row.label;
          nombresRenombrados.push(row.slug);
        }
      });
      aplicarPerfil(resA.map(r=>r.slug));
      ajustarTopes();
      if(accounts.trm===undefined)accounts.trm=4000; // valor de respaldo si la lectura de abajo también falla
      try{
        const {data:cfg,error:errCfg}=await sb.from('fin_configuracion').select('trm,vehiculos').maybeSingle();
        if(!errCfg&&cfg){
          accounts.trm=Number(cfg.trm);
          if(cfg.vehiculos&&cfg.vehiculos.length)vehiculos=cfg.vehiculos;
        }
      }catch(e){ registrarErrorDiagnostico('fin_configuracion (lectura TRM/vehículos)',e); }
      await cargarRecurrentesMontos();
      nombresRenombrados.forEach(k=>aplicarNombreCuentaEnPantalla(k));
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
  marcarPerfil();
  fillAccountInputs();
  populateMonthSelector();
  await autoSeedRecurrentes();
  refreshGoalCategoryOptions();
  populateVehiculoSelect();
  Object.keys(dynamicAccounts).forEach(key=>renderDynamicAccountCard(key));
  refreshAllAccountSelectors();
  render();
  renderPendientes();
  if(typeof actualizarBadgePendientes==='function') actualizarBadgePendientes();
  if(typeof mostrarNotificacionPendientes==='function') mostrarNotificacionPendientes();
  if(typeof actualizarBtnNotif==='function') actualizarBtnNotif();
  ocultarCarga();
  pintarRed();
  revisarMetasCumplidas(true);
  revisarUmbrales(true); // deja registrado el estado de hoy sin avisar de lo que ya estaba
}

async function autoSeedRecurrentes(){
  if(!perfilPropio)return; // los pagos fijos escritos en el código no son de este usuario
  if(cargaConFallos)return; // sin la base completa no se sabe qué pendientes ya existen: sembrar podría duplicarlos
  const mesActual=cicloActual();
  let seeded=[];
  try{
    const {data,error}=await sb.from('fin_configuracion').select('seeded_months').maybeSingle();
    if(error)throw error;
    if(data&&data.seeded_months)seeded=data.seeded_months;
  }catch(e){ registrarErrorDiagnostico('fin_configuracion (lectura seeded_months)',e); }
  if(seeded.includes(mesActual))return;

  const yaExisten=new Set(pendientes.filter(p=>p.date&&cicloDe(p.date)===mesActual).map(p=>p.name));
  const yaGastados=new Set(entries.filter(e=>cicloDe(e.date)===mesActual).map(e=>e.name));
  const nuevos=[];
  RECURRENTES.forEach(r=>{
    if(yaExisten.has(r.name)||yaGastados.has(r.name))return;
    // fechaEnCiclo, no `${mesActual}-${dd}`: un recurrente del día 26 pertenece al mes
    // ANTERIOR al que da nombre al ciclo.
    nuevos.push({name:r.name,amount:montoRecurrente(r),date:conDiaDelMes(fechaEnCiclo(mesActual,diaRecurrente(r)),diaRecurrente(r)),acc:cuentaRecurrente(r),cat:r.cat,isIncome:r.isIncome||false});
  });
  seeded.push(mesActual);
  let agregados=0;
  if(nuevos.length>0){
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
      agregados=filas.length;
    }catch(e){ registrarErrorDiagnostico('fin_pendientes (siembra automática)',e); }
  }
  try{
    const {error}=await sb.from('fin_configuracion').upsert(
      {user_id:currentUserId,trm:accounts.trm,vehiculos:vehiculos&&vehiculos.length?vehiculos:['Moto'],seeded_months:seeded},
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
  if(accounts.lulo===undefined)accounts.lulo=0; // migración para sesiones que no tenían esta cuenta
  document.getElementById('acc-nequi').value=fmtCOP(accounts.nequi);
  document.getElementById('acc-debito').value=fmtCOP(accounts.debito);
  document.getElementById('acc-nu').value=fmtCOP(accounts.nu);
  document.getElementById('acc-lulo').value=fmtCOP(accounts.lulo);
  document.getElementById('acc-arq').value=fmtUSD(accounts.arq);
  document.getElementById('acc-ontop').value=fmtUSD(accounts.ontop);
  document.getElementById('acc-trm').value=textoTRM(accounts.trm);
  document.getElementById('acc-davtc').value=fmtCOP(accounts.davtc);
  document.getElementById('acc-rappitc').value=fmtCOP(accounts.rappitc);
  const trInp=document.getElementById('tr-trm');
  if(trInp)trInp.value=textoCampoTransferencia(accounts.trm,true);
  Object.keys(dynamicAccounts).forEach(key=>{
    const inp=document.getElementById('acc-'+key);
    if(inp){
      const meta=ACCOUNTS_META[key];
      inp.value=meta.currency==='USD'?fmtUSD(accounts[key]):fmtCOP(accounts[key]);
    }
  });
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

function updateDueDates(){
  const hoy=new Date();
  const diaHoy=hoy.getDate();
  const diaVencimiento=10; // Davivienda TC y Rappi Card vencen el día 10 de cada mes

  let diasFaltantes=diaVencimiento-diaHoy;
  if(diasFaltantes<0){
    const diasEnMes=new Date(hoy.getFullYear(),hoy.getMonth()+1,0).getDate();
    diasFaltantes=diasEnMes-diaHoy+diaVencimiento;
  }

  const tarjetas={davtc:{id:'due-davtc',nombre:'Davivienda TC'},rappitc:{id:'due-rappitc',nombre:'Rappi Card'}};
  Object.entries(tarjetas).forEach(([acc,info])=>{
    const el=document.getElementById(info.id);
    if(!el)return;

    const pagado=estadoPagoMinimo(acc).hecho;
    if(pagado){
      // Ya se pagó este mes, esperar al siguiente
      el.textContent='✓ Pago mínimo registrado';
      el.style.color='var(--accent)';
    }else{
      // Aún no se ha pagado
      const texto=diasFaltantes===0?'⚠ Vence HOY (día 10)':diasFaltantes<=3?`⚠ Vence en ${diasFaltantes} día(s) — día 10`:`Vence día 10 · faltan ${diasFaltantes} días`;
      const color=diasFaltantes<=3?'var(--danger)':'var(--text3)';
      el.textContent=texto;
      el.style.color=color;
    }
  });
}

const LOW_BALANCE_THRESHOLD={nequi:50000,debito:150000,nu:500000,arq:20,ontop:20};
function checkLowBalances(){
  Object.keys(LOW_BALANCE_THRESHOLD).forEach(key=>{
    const card=document.getElementById('card-'+key);
    if(!card)return;
    const umbral=LOW_BALANCE_THRESHOLD[key];
    const bajo=umbral>0&&accounts[key]<umbral&&accounts[key]>=0;
    const existente=card.querySelector('.low-balance-badge');
    card.classList.toggle('low-balance',bajo);
    if(bajo&&!existente){
      const badge=document.createElement('span');
      badge.className='low-balance-badge';
      badge.textContent='Saldo bajo';
      card.appendChild(badge);
    }else if(!bajo&&existente){
      existente.remove();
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

const FIELD_TO_ID={nequi:'acc-nequi',debito:'acc-debito',nu:'acc-nu',lulo:'acc-lulo',arq:'acc-arq',ontop:'acc-ontop',trm:'acc-trm',davtc:'acc-davtc',rappitc:'acc-rappitc'};

// Las listas de cuentas del HTML traen las de fábrica escritas: a quien no las tiene se le quitan.
const _listasOriginales={};
/** Ajusta la pantalla al perfil: qué tarjetas, secciones y opciones de cuenta se ven. */
function marcarPerfil(){
  const cuerpo=document.body;
  if(!cuerpo||!cuerpo.classList)return;
  cuerpo.classList.toggle('sin-fabrica',!perfilPropio);
  cuerpo.classList.toggle('sin-cuentas',!Object.keys(ACCOUNTS_META).length);
  ['inp-account','express-account','tr-origen','tr-destino','pend-account'].forEach(id=>{
    const sel=document.getElementById(id);
    if(!sel||(perfilPropio&&!(id in _listasOriginales)))return; // el perfil propio no se toca
    if(!(id in _listasOriginales))_listasOriginales[id]=sel.innerHTML;
    const elegida=sel.value;
    sel.innerHTML=_listasOriginales[id];
    sel.querySelectorAll('option').forEach(o=>{ if(o.value in CUENTAS_FABRICA&&!ACCOUNTS_META[o.value])o.remove(); });
    sel.querySelectorAll('optgroup').forEach(g=>{ if(!g.querySelector('option'))g.remove(); });
    Object.keys(dynamicAccounts).forEach(k=>{
      if(sel.querySelector(`option[value="${k}"]`))return;
      const o=document.createElement('option'); o.value=k; o.textContent=dynamicAccounts[k].label; sel.appendChild(o);
    });
    if(ACCOUNTS_META[elegida])sel.value=elegida;
  });
}
